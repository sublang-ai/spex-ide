// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Skill folder coverage (core-service-173 to core-service-176, DR-274):
// `skills.get` over the protocol from a real core, over a scratch device
// home and projects whose agent folders hold skills Spex placed beside
// the person's own, links and files that cannot be read. What arrives
// during a read is settled by holding it between two entries.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { makeRelease } from "@sublang/spex/testing";
import { WebSocket } from "ws";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import type { Command, CommandResults, SkillFolderInfo, SkillInfo } from "./protocol.js";
import { CoreService } from "./service.js";
import type { SkillFolderReads } from "./skills.js";
import { environmentsSettled } from "./testing/environments-settled.js";
import { scratchDir } from "./testing/scratch.js";
import { countSkillFiles, holdSkillReads, openedDuring, type HeldReads } from "./testing/skill-files.js";

const posixTest = process.platform === "win32" ? test.skip : test;
const OWN = "tester";
const PROJECT_FOLDERS = [".claude/skills", ".agents/skills"];
const LEADS_OUT = "not read — a link leads out of the project folder";

type Fields<T extends Command["type"]> = Omit<Extract<Command, { type: T }>, "type" | "id">;

interface Core {
  service: CoreService;
  call<T extends Command["type"]>(type: T, fields: Fields<T>): Promise<{ ok: true; result: CommandResults[T] } | { ok: false; error: { code: string; message: string } }>;
  ok<T extends Command["type"]>(type: T, fields: Fields<T>): Promise<CommandResults[T]>;
  /** Hold the core's reads of the skill folders between two entries. */
  hold(): HeldReads;
  stop(): Promise<void>;
}

/** A core whose device home is `<dir>/home`, its global environment
 * asking for nothing, so no registry is asked. */
async function startCore(dir: string): Promise<Core> {
  const dataDir = join(dir, "state");
  write(join(dataDir, "workspace", OWN, `${OWN}-spex`, "spex.yaml"), stringifyYaml({ format: 2, registry: "http://127.0.0.1:9", packages: {} }));
  const service = await CoreService.start({
    token: "test", watchConfig: false, dataDir, configPath: join(dir, "playbook.config.yaml"),
    home: join(dir, "home"), own: OWN, env: {},
  });
  await environmentsSettled(service);
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  const waiting = new Map<string, (reply: unknown) => void>();
  socket.on("message", (data) => {
    const message = JSON.parse(String(data)) as { type: string; id?: string };
    if (message.type !== "reply" || message.id === undefined) return;
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  await new Promise<void>((resolve, reject) => { socket.once("open", () => resolve()); socket.once("error", reject); });
  let sequence = 0;
  const call: Core["call"] = (type, fields) => new Promise((resolve, reject) => {
    const id = `s${(sequence += 1)}`;
    const timer = setTimeout(() => reject(new Error(`timeout on ${type}`)), 60_000);
    const ended = (): void => { clearTimeout(timer); reject(new Error(`the connection closed before the reply to ${type}`)); };
    socket.once("close", ended);
    waiting.set(id, (reply) => { clearTimeout(timer); socket.off("close", ended); resolve(reply as never); });
    socket.send(JSON.stringify({ type, id, ...fields }));
  });
  return {
    service, call,
    ok: async (type, fields) => {
      const reply = await call(type, fields);
      if (!reply.ok) throw new Error(`${type} failed: ${reply.error.code} ${reply.error.message}`);
      return reply.result;
    },
    hold: () => holdSkillReads((service as unknown as { skillFolders: SkillFolderReads }).skillFolders),
    stop: async () => { socket.close(); await service.stop(); },
  };
}

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const skillText = (name: string, description: string): string => `---\nname: ${name}\ndescription: ${description}\n---\n\nThe body of ${name}.\n`;

/** Every entry under `dir`: a folder, a link by its target, or a file by
 * its bytes. */
function entriesOf(dir: string, rel = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) Object.assign(out, { [path]: "folder" }, entriesOf(dir, path));
    else out[path] = entry.isSymbolicLink() ? `-> ${readlinkSync(join(dir, path))}` : readFileSync(join(dir, path)).toString("base64");
  }
  return out;
}

function gitFolder(path: string): string {
  mkdirSync(path, { recursive: true });
  execFileSync("git", ["init", "-q", path]);
  return path;
}

const folderAt = (folders: SkillFolderInfo[], path: string): SkillFolderInfo => {
  const found = folders.find((folder) => folder.path === path);
  assert.ok(found, `${path} in ${JSON.stringify(folders.map((folder) => folder.path))}`);
  return found;
};
const skillAt = (folder: SkillFolderInfo, entry: string): SkillInfo => {
  const found = folder.skills.find((skill) => skill.entry === entry);
  assert.ok(found, `${entry} in ${JSON.stringify(folder.skills.map((skill) => skill.entry))}`);
  return found;
};

posixTest("core-service-173: skills.get gives the skills in the agents' folders, the person's own beside Spex's, reads a project inside its working folder alone and writes nothing", { timeout: 120_000 }, async () => {
  const dir = scratchDir("spex-skills-");
  const home = join(dir, "home");
  const userSkills = join(home, ".claude", "skills");
  // The second character of each pair is outside the basic plane, so a
  // cut by UTF-16 units would show.
  const long = "界😀".repeat(1000);
  write(join(userSkills, "mine", "SKILL.md"), skillText("My skill", "What I do."));
  write(join(home, "kept", "linked", "SKILL.md"), skillText(long, long));
  symlinkSync(join(home, "kept", "linked"), join(userSkills, "linked"));
  write(join(userSkills, "notes", "README.md"), "no skill\n");
  write(join(userSkills, "unparsed", "SKILL.md"), "---\nname: a: b\n---\n");
  symlinkSync(join(home, "nowhere"), join(userSkills, "broken"));
  write(join(userSkills, "twice", "SKILL.md"), "---\nname: Stated\nname: Stated again\n---\n");
  write(join(userSkills, "wordy", "SKILL.md"), `---\nname: wordy\n# ${"x".repeat(16_384)}\n---\n`);

  const outside = join(dir, "outside");
  write(join(outside, "secret", "SKILL.md"), skillText("Outside name", "Outside words."));

  const core = await startCore(dir);
  try {
    const first = gitFolder(join(dir, "first"));
    const { id: firstId } = await core.ok("project.register", { path: first });
    await makeRelease(join(first, "tools", "tidy"), { format: 3, org: "acme", name: "tidy", version: "0.1.0", main: ["skills/tidy"] },
      { "skills/tidy/SKILL.md": skillText("tidy", "Tidy up.") });
    await core.ok("environment.request", { repository: firstId, name: "acme/tidy", request: { kind: "path", path: "tools/tidy" }, wait: true });
    for (const folder of PROJECT_FOLDERS) {
      write(join(first, folder, "ours", "SKILL.md"), skillText("ours", `Ours in ${folder}.`));
      symlinkSync(join(outside, "secret"), join(first, folder, "away"));
      write(join(first, folder, "huge", "SKILL.md"), skillText("huge", "Too large.") + "x".repeat(262_144));
    }
    const second = gitFolder(join(dir, "second"));
    const { id: secondId } = await core.ok("project.register", { path: second });
    mkdirSync(join(second, ".claude"), { recursive: true });
    symlinkSync(outside, join(second, ".claude", "skills"));
    const third = gitFolder(join(dir, "third"));
    const { id: thirdId } = await core.ok("project.register", { path: third });
    const many = Array.from({ length: 200 }, (_, index) => `s${1000 + index}`);
    for (const entry of many) write(join(third, ".agents", "skills", entry, "SKILL.md"), skillText(entry, "One of many."));
    await environmentsSettled(core.service);
    // A record of what Spex placed, past the size it is taken at.
    write(join(third, ".claude", "skills", "claimed", "SKILL.md"), skillText("claimed", "Named by the record."));
    write(join(third, ".claude", "skills", "claimed", ".spex-placed"), "Placed by Spex\n");
    write(join(third, ".claude", "skills", ".spex-exports.json"), JSON.stringify({ format: 2, skills: ["claimed"] }).padEnd(65_537));

    const before = [home, first, second, third, outside].map((path) => entriesOf(path));

    const { folders: user } = await core.ok("skills.get", {});
    assert.deepEqual(user.map(({ scope, path, agents }) => ({ scope, path, agents })), [
      { scope: "user", path: "~/.claude/skills", agents: ["claude"] },
      { scope: "user", path: "~/.agents/skills", agents: ["codex", "gemini", "kimi", "opencode"] },
    ], "[core-service-172] each user-level folder once, with the agents it is given to");
    assert.deepEqual(user[1], { scope: "user", path: "~/.agents/skills", agents: user[1]!.agents, skills: [] },
      "[core-service-172] a folder that does not exist has no skill and no cause");
    const claude = folderAt(user, "~/.claude/skills");
    assert.equal(claude.unread, undefined);
    assert.deepEqual(claude.skills.map((skill) => skill.entry), ["broken", "linked", "mine", "twice", "unparsed", "wordy"],
      "[core-service-172] in name order, the entry with no SKILL.md left out");
    assert.deepEqual(skillAt(claude, "mine"), { entry: "mine", name: "My skill", description: "What I do.", standing: "own" },
      "[core-service-172] the person's own skill with its stated name and description");
    assert.deepEqual(skillAt(claude, "linked"), { entry: "linked", name: "界😀".repeat(128), description: "界😀".repeat(512), standing: "own" },
      "[core-service-172] the linked skill, its name cut to 256 characters and its description to 1024");
    const { name: twice, unread: twiceUnread } = skillAt(claude, "twice");
    assert.ok(twice?.startsWith("Stated") && twiceUnread === undefined, "[core-service-172] a repeated key is no cause");
    assert.deepEqual(skillAt(claude, "wordy"), { entry: "wordy", standing: "own", unread: "the front matter of SKILL.md is over 16 KiB" },
      "[core-service-172] front matter over its bound by name with the cause");
    const { unread: unparsed, ...unparsedRest } = skillAt(claude, "unparsed");
    assert.deepEqual(unparsedRest, { entry: "unparsed", standing: "own" });
    assert.match(unparsed ?? "", /^the front matter of SKILL\.md could not be read: .* at line 2, column \d+$/,
      "[core-service-172] front matter that does not parse is the cause, with its place");
    assert.deepEqual(skillAt(claude, "broken"), { entry: "broken", standing: "own", unread: "the link leads to nothing" },
      "[core-service-172] a link to nothing by its name with the cause");

    const firstReply = await core.ok("skills.get", { projectId: firstId });
    assert.deepEqual(firstReply.folders.map(({ scope, path, agents, unread }) => ({ scope, path, agents, unread })), [
      { scope: "project", path: ".claude/skills", agents: ["claude"], unread: undefined },
      { scope: "project", path: ".agents/skills", agents: ["codex", "gemini", "kimi", "opencode"], unread: undefined },
    ], "[core-service-172] each project-level folder once");
    for (const path of PROJECT_FOLDERS) {
      assert.deepEqual(folderAt(firstReply.folders, path).skills, [
        { entry: "away", standing: "own", unread: LEADS_OUT },
        { entry: "huge", standing: "own", unread: "SKILL.md is over 256 KiB" },
        { entry: "ours", name: "ours", description: `Ours in ${path}.`, standing: "own" },
        { entry: "tidy", name: "tidy", description: "Tidy up.", standing: "managed" },
      ], `[core-service-172] ${path}: the managed skill, the person's own as theirs, the link out and the oversized one with their causes`);
    }
    assert.doesNotMatch(JSON.stringify(firstReply), /Outside/, "[core-service-172] none of the outside file's words");

    const secondReply = await core.ok("skills.get", { projectId: secondId });
    assert.deepEqual(secondReply.folders, [
      { scope: "project", path: ".claude/skills", agents: ["claude"], skills: [], unread: LEADS_OUT },
      { scope: "project", path: ".agents/skills", agents: ["codex", "gemini", "kimi", "opencode"], skills: [] },
    ], "[core-service-172] a folder that a link leads out is not read, and nothing of it is carried");

    // A read held between two entries has listed the first folder, so a
    // skill added there now is in no reply but a later read's. What is
    // sent on one connection arrives in order, so once the three other
    // requests are answered both requests before them have arrived.
    const held = core.hold();
    const answered: string[] = [];
    const heard = <T>(name: string, reply: Promise<T>): Promise<T> => reply.then((result) => { answered.push(name); return result; });
    const asked = heard("skills", core.ok("skills.get", { projectId: thirdId }));
    await held.reached();
    write(join(third, ".claude", "skills", "late", "SKILL.md"), skillText("late", "Added during the read."));
    const further = [1, 2].map(() => heard("skills", core.ok("skills.get", { projectId: thirdId })));
    for (const name of ["first", "second", "third"]) await heard(name, core.ok("project.list", {}));
    assert.deepEqual(answered, ["first", "second", "third"], "[core-service-172] other requests are answered between two entries of a read");
    held.release();
    const one = await asked;
    const [later, latest] = await Promise.all(further);
    assert.deepEqual(folderAt(one.folders, ".agents/skills").skills.map((skill) => skill.entry), many);
    const claimed = {
      entry: "claimed", name: "claimed", description: "Named by the record.", standing: "unestablished",
      unestablished: "the record of what Spex placed in this folder: .spex-exports.json is over 64 KiB",
    };
    assert.deepEqual(folderAt(one.folders, ".claude/skills").skills, [claimed],
      "[core-service-172] under a record over its bound, whose the skill is is not established");
    const late = { entry: "late", name: "late", description: "Added during the read.", standing: claimed.standing, unestablished: claimed.unestablished };
    assert.deepEqual(folderAt(later!.folders, ".claude/skills").skills, [claimed, late], "[core-service-172] no reply is older than its request");
    assert.deepEqual(latest, later);

    const unknown = await core.call("skills.get", { projectId: `${OWN}/nowhere-spex` });
    assert.ok(!unknown.ok && unknown.error.code === "not_found", `[core-service-172] an unknown project is refused: ${JSON.stringify(unknown)}`);

    // The working folder gone from this device, the project still known.
    renameSync(second, join(dir, "second-gone"));
    assert.deepEqual(await core.ok("skills.get", { projectId: secondId }), { folders: [] },
      "[core-service-172] a project whose working folder is gone has no folder here");
    // Its records still here, and no working folder paired with them.
    const pairs = join(dir, "state", "home.yaml");
    write(pairs, stringifyYaml({ ...parseYaml(readFileSync(pairs, "utf8")), folders: [] }));
    assert.deepEqual(await core.ok("skills.get", { projectId: secondId }), { folders: [] },
      "[core-service-172] a project that this device pairs with no working folder has no folder here");

    // What the test itself added, and nothing else.
    rmSync(join(third, ".claude", "skills", "late"), { recursive: true });
    assert.deepEqual([home, first, join(dir, "second-gone"), third, outside].map((path) => entriesOf(path)), before,
      "[core-service-172] every file stands byte for byte after the last request");
  } finally {
    await core.stop();
  }
});

test("core-service-174: a read under way and one waiting are refused once their project is paired with another folder or removed", { timeout: 120_000 }, async (t) => {
  const dir = scratchDir("spex-skills-pairing-");
  const core = await startCore(dir);
  try {
    const [a, b] = ["a", "b"].map((name) => {
      const folder = gitFolder(join(dir, name));
      write(join(folder, ".claude", "skills", `in-${name}`, "SKILL.md"), skillText(name, `Of ${name}.`));
      return folder;
    }) as [string, string];
    const { id: projectId } = await core.ok("project.register", { path: a });
    const entries = async (): Promise<string[]> => folderAt((await core.ok("skills.get", { projectId })).folders, ".claude/skills").skills.map((skill) => skill.entry);
    const opened = countSkillFiles(t);
    /** What a read held between two entries and one waiting on it bring,
     * once the pairing has changed under both. */
    const across = async (change: () => Promise<unknown>): Promise<unknown[]> => {
      const held = core.hold();
      const active = core.call("skills.get", { projectId });
      await held.reached();
      const queued = core.call("skills.get", { projectId });
      await change();
      held.release();
      return Promise.all([active, queued]);
    };
    const conflict = { code: "conflict", message: "the project's folder changed while its skills were being read; retry" };
    const unknown = { code: "not_found", message: `no project ${projectId}` };
    const isRefused = (replies: unknown[], error: object, what: string): void => {
      for (const reply of replies as { ok: boolean; error?: object }[]) assert.deepEqual([reply.ok, reply.error], [false, error], `[core-service-172] ${what}`);
    };

    const before = opened();
    isRefused(await across(() => core.ok("project.rebind", { projectId, path: b })), conflict, "paired with another folder");
    assert.equal(opened() - before, 1, "[core-service-172] the waiting read of the earlier folder never started");
    assert.deepEqual(await entries(), ["in-b"], "[core-service-172] a request after it reads the folder now paired");

    // Asked as the earlier pairing stood, and in between for the new one.
    let meanwhile: Promise<string[]> | undefined;
    isRefused(await across(async () => {
      await core.ok("project.rebind", { projectId, path: a });
      meanwhile = entries();
      await core.ok("project.list", {});
    }), conflict, "paired back");
    assert.deepEqual(await meanwhile, ["in-a"]);

    const last = opened();
    isRefused(await across(() => core.ok("project.remove", { projectId, confirm: true })), unknown, "removed");
    assert.equal(opened() - last, 1, "[core-service-172] nor does the waiting read of a project removed");
    const gone = await core.call("skills.get", { projectId });
    assert.deepEqual(gone.ok ? gone : gone.error, unknown);
  } finally {
    await core.stop();
  }
});

test("core-service-175: a core that stops ends a read of the skill folders under way, its refusals sent before the connection closes", { timeout: 120_000 }, async (t) => {
  const dir = scratchDir("spex-skills-stop-");
  for (let index = 0; index < 5; index += 1) write(join(dir, "home", ".agents", "skills", `s${index}`, "SKILL.md"), skillText("s", "One of many."));
  const core = await startCore(dir);
  const opened = countSkillFiles(t);
  const held = core.hold();
  const active = core.call("skills.get", {});
  await held.reached();
  const queued = core.call("skills.get", {});
  await core.ok("project.list", {});
  // The reads go on only once the stop has nothing else to wait for
  // before it closes the connections.
  const { media } = core.service as unknown as { media: { close(): Promise<void> } };
  const close = media.close.bind(media);
  media.close = async () => { await close(); setImmediate(() => held.release()); };
  const stopped = core.service.stop();
  // A reply the connection closed before would reject here.
  for (const reply of await Promise.all([active, queued])) {
    assert.deepEqual(reply.ok ? reply : reply.error, { code: "busy", message: "The core is stopping." }, "[core-service-172]");
  }
  await stopped;
  assert.equal(opened(), 0, "[core-service-172] no entry is read once the core stops");
});

test("core-service-176: the skills the global environment placed are managed by Spex, and a project's read opens nothing outside its working folder, the global records repository's own included", { timeout: 120_000 }, async () => {
  const dir = scratchDir("spex-skills-global-");
  // Claude has been used here, so global skills are placed for it.
  mkdirSync(join(dir, "home", ".claude"), { recursive: true });
  await makeRelease(join(dir, "state", "workspace", OWN, `${OWN}-spex`, "tools", "kit"),
    { format: 3, org: "acme", name: "kit", version: "0.1.0", main: ["spec", "skills/lint"] },
    { "spec/kit.md": "# kit: Kit\n\n## Intent\n\nA kit.\n\n## External Behavior\n\n### kit-1\n\nThe kit shall fit.\n\n## Verification\n\n### kit-2\n\nWhen tried, the kit shall fit [[kit-1](#kit-1)].\n",
      "skills/lint/SKILL.md": skillText("lint", "Lint the code.") });
  const core = await startCore(dir);
  try {
    const own = `${OWN}/${OWN}-spex`;
    await core.ok("environment.request", { repository: own, name: "acme/kit", request: { kind: "path", path: "tools/kit" }, wait: true });
    assert.deepEqual(folderAt((await core.ok("skills.get", {})).folders, "~/.claude/skills").skills.map(({ entry, standing }) => [entry, standing]),
      [["acme-kit", "managed"], ["lint", "managed"]], "[core-service-172] a skill generated for a spec included");

    // Its environment lies in the clone, outside this working folder. A
    // second project has one of its own, in its working folder.
    const working = gitFolder(join(dir, "working"));
    await core.ok("project.rebind", { projectId: own, path: working });
    const project = gitFolder(join(dir, "project"));
    const { id: projectId } = await core.ok("project.register", { path: project });
    await makeRelease(join(project, "tools", "tidy"), { format: 3, org: "acme", name: "tidy", version: "0.1.0", main: ["skills/tidy"] },
      { "skills/tidy/SKILL.md": skillText("tidy", "Tidy up.") });
    await core.ok("environment.request", { repository: projectId, name: "acme/tidy", request: { kind: "path", path: "tools/tidy" }, wait: true });
    await environmentsSettled(core.service);
    // What the core opens to learn its projects and their folders.
    const known = await openedDuring(() => core.ok("project.list", {}));
    for (const [asked, folder, placed] of [[own, working, ["acme-kit", "lint"]], [projectId, project, ["tidy"]]] as const) {
      const within = realpathSync.native(folder);
      let folders: SkillFolderInfo[] = [];
      const opened = await openedDuring(async () => { folders = (await core.ok("skills.get", { projectId: asked })).folders; });
      assert.deepEqual(folderAt(folders, ".claude/skills").skills.map(({ entry, standing }) => [entry, standing]), placed.map((entry) => [entry, "managed"]));
      for (const entry of placed) assert.ok(opened.includes(join(within, ".claude", "skills", entry, "SKILL.md")), JSON.stringify(opened));
      assert.deepEqual(opened.filter((path) => !path.startsWith(within) && !known.includes(path)), [],
        "[core-service-172] nothing outside the working folder is opened");
      assert.deepEqual(opened.filter((path) => /spex\.(?:yaml|lock)$/.test(path)), [], "[core-service-172] nor what the environment asks for or locks");
    }

    // The global records repository let go of its folder during a read is
    // no project any more, its records standing.
    const held = core.hold();
    const active = core.call("skills.get", { projectId: own });
    await held.reached();
    await core.ok("project.remove", { projectId: own, confirm: true });
    held.release();
    const reply = await active;
    assert.deepEqual(reply.ok ? reply : reply.error, { code: "not_found", message: `no project ${own}` }, "[core-service-172]");
  } finally {
    await core.stop();
  }
});
