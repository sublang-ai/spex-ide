// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills stored in the agents' skill folders (core-service-174 to
// core-service-176, DR-274), read by a real core over the protocol from
// real folders.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WebSocket } from "ws";

import { getNativeSkillSupport } from "@sublang/cligent";
import { makeRelease } from "@sublang/spex/testing";

import { CoreService } from "./service.js";
import { adapterNameSchema, type Command, type CommandResults, type SkillFolder } from "./protocol.js";
import { SKILL_ENTRY_LIMIT } from "./skills.js";
import { publicRegistryAt } from "./testing/default-playbooks.js";
import { scratchDir } from "./testing/scratch.js";

/** Modes and links are POSIX here, and root reads past every mode. */
const posixTest = process.platform === "win32" || process.getuid?.() === 0 ? test.skip : test;

type Fields<T extends Command["type"]> = Omit<Extract<Command, { type: T }>, "type" | "id">;
type Reply<T extends Command["type"]> = { ok: true; result: CommandResults[T] } | { ok: false; error: { code: string } };
type ReadFolder = Extract<SkillFolder, { state: "read" }>;

/** A real core on a scratch device home, and a client of its own. */
async function start(t: TestContext) {
  const home = scratchDir("spex-skills-home-");
  const service = await CoreService.start({
    token: "test",
    watchConfig: false,
    dataDir: join(home, ".spex"),
    home,
    env: {},
    registryFetch: publicRegistryAt("http://127.0.0.1:9"),
  });
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  t.after(async () => {
    socket.close();
    await service.stop();
  });
  const waiting = new Map<string, (reply: Reply<Command["type"]>) => void>();
  socket.on("message", (data) => {
    const message = JSON.parse(String(data)) as { type: string; id: string } & Reply<Command["type"]>;
    if (message.type === "reply") waiting.get(message.id)?.(message);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  let sent = 0;
  const command = <T extends Command["type"]>(type: T, fields: Fields<T>): Promise<Reply<T>> =>
    new Promise((resolve, reject) => {
      const id = `s${(sent += 1)}`;
      const timer = setTimeout(() => reject(new Error(`timeout on ${type}`)), 60_000);
      waiting.set(id, (reply) => { clearTimeout(timer); resolve(reply as Reply<T>); });
      socket.send(JSON.stringify({ type, id, ...fields }));
    });
  const expectOk = async <T extends Command["type"]>(type: T, fields: Fields<T>): Promise<CommandResults[T]> => {
    const reply = await command(type, fields);
    assert.ok(reply.ok, `${type}: ${JSON.stringify(reply)}`);
    return reply.result;
  };
  const project = async (): Promise<{ id: string; path: string }> => {
    const folder = scratchDir("spex-skills-project-");
    execFileSync("git", ["init", "-q", folder]);
    const { id, path } = await expectOk("project.register", { path: folder });
    return { id, path };
  };
  const read = async (projectId?: string): Promise<SkillFolder[]> =>
    (await expectOk("skills.get", projectId === undefined ? {} : { projectId })).folders;
  return { home, command, expectOk, project, read };
}

/** A folder holding a `SKILL.md`. */
function skill(folder: string): string {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "SKILL.md"), "Any words: no front matter is read.\n");
  return folder;
}

function folderOf(folders: SkillFolder[], label: string): SkillFolder {
  const found = folders.find((folder) => folder.label === label);
  assert.ok(found, `${label} in ${JSON.stringify(folders)}`);
  return found;
}

function heldBy(folders: SkillFolder[], label: string): ReadFolder {
  const folder = folderOf(folders, label);
  assert.equal(folder.state, "read", JSON.stringify(folder));
  return folder as ReadFolder;
}

test("core-service-177: a hand-installed skill shows with no package or lock, in each folder that holds a copy, from the folders Cligent names", async (t) => {
  const { home, command, expectOk, project, read } = await start(t);
  // [core-service-174] every adapter's folder, each once for those that
  // share it, by the path read; none of them is there yet.
  const before = await read();
  assert.deepEqual(before, [
    { path: join(home, ".claude", "skills"), label: "~/.claude/skills", adapters: ["claude"], state: "absent" },
    { path: join(home, ".agents", "skills"), label: "~/.agents/skills", adapters: ["codex", "opencode"], state: "absent" },
  ]);
  for (const adapter of adapterNameSchema.options) {
    const label = getNativeSkillSupport(adapter)?.folders.user;
    assert.ok(label !== undefined && folderOf(before, label).adapters.includes(adapter), adapter);
  }

  skill(join(home, ".claude", "skills", "my-notes"));
  skill(join(home, ".agents", "skills", "my-notes"));
  const user = await read();
  for (const label of ["~/.claude/skills", "~/.agents/skills"]) {
    assert.deepEqual([heldBy(user, label).skills, heldBy(user, label).unread], [["my-notes"], []], label);
  }

  // A project's are its own, under its working folder.
  const { id, path } = await project();
  skill(join(path, ".agents", "skills", "house-style"));
  await expectOk("environment.resolve", { repository: id, wait: true });
  for (const file of ["spex.yaml", "spex.lock"]) rmSync(join(path, file));
  assert.deepEqual(await read(id), [
    { path: join(path, ".claude", "skills"), label: ".claude/skills", adapters: ["claude"], state: "absent" },
    { path: join(path, ".agents", "skills"), label: ".agents/skills", adapters: ["codex", "opencode"], state: "read", skills: ["house-style"], unread: [] },
  ]);
  assert.equal(existsSync(join(path, "spex.lock")), false);

  // The answer for a project states the working folder read, also once
  // the project is paired with another; the user's states none.
  const moved = scratchDir("spex-skills-moved-");
  execFileSync("git", ["init", "-q", moved]);
  skill(join(moved, ".agents", "skills", "moved-in"));
  assert.equal((await expectOk("skills.get", { projectId: id })).projectPath, path);
  const paired = await expectOk("project.rebind", { projectId: id, path: moved });
  assert.notEqual(paired.path, path);
  const elsewhere = await expectOk("skills.get", { projectId: id });
  assert.equal(elsewhere.projectPath, paired.path);
  assert.deepEqual(heldBy(elsewhere.folders, ".agents/skills").skills, ["moved-in"]);
  assert.deepEqual(Object.keys(await expectOk("skills.get", {})), ["folders"]);

  const unknown = await command("skills.get", { projectId: "tester/nowhere-spex" });
  assert.equal(!unknown.ok && unknown.error.code, "not_found");
  // The core alone chooses the paths.
  const named = await command("skills.get", { path: home } as never);
  assert.equal(named.ok, false);
  const placed = await command("skills.get", { projectId: id, projectPath: home } as never);
  assert.equal(placed.ok, false);
});

test("core-service-177: a package's skill shows by the name it is stored by, whatever the record of placed skills says", async (t) => {
  const { expectOk, project, read } = await start(t);
  const { id, path } = await project();
  await makeRelease(join(path, "kits", "kit"), {
    format: 3, org: "acme", name: "kit", version: "0.1.0", description: "A kit", license: "Apache-2.0", main: ["skills/fmt"],
  }, { "skills/fmt/SKILL.md": "---\nname: fmt\ndescription: Format code\n---\nFormat.\n" });
  await expectOk("environment.request", {
    repository: id, name: "acme/kit", wait: true,
    request: { kind: "path", path: "kits/kit", alias: { "skills/fmt": "format-code" } },
  });
  const folder = join(path, ".claude", "skills");
  skill(join(folder, "my-own"));
  const held = await read(id);
  assert.deepEqual(heldBy(held, ".claude/skills").skills, ["format-code", "my-own"]);
  assert.deepEqual(heldBy(held, ".agents/skills").skills, ["format-code"]);

  const record = join(folder, ".spex-exports.json");
  assert.ok(existsSync(record), "the install recorded what it placed");
  writeFileSync(record, "{ not JSON");
  assert.deepEqual(await read(id), held);
  rmSync(record);
  assert.deepEqual(await read(id), held);
});

posixTest("core-service-178: an absent, an empty and an unreadable folder and an unreadable entry are told apart", async (t) => {
  const { home, project, read } = await start(t);
  const claude = join(home, ".claude", "skills");
  const agents = join(home, ".agents", "skills");
  mkdirSync(claude, { recursive: true });
  let user = await read();
  assert.deepEqual([heldBy(user, "~/.claude/skills").skills, heldBy(user, "~/.claude/skills").unread], [[], []], "empty");
  assert.equal(folderOf(user, "~/.agents/skills").state, "absent");

  // What is no skill is left out; what could not be looked at is not.
  skill(join(claude, "zeta"));
  skill(join(claude, "alpha"));
  mkdirSync(join(claude, "drafts"));
  writeFileSync(join(claude, "SKILL.md"), "A file, not a folder.\n");
  mkdirSync(join(claude, "odd", "SKILL.md"), { recursive: true });
  symlinkSync(skill(join(home, "tools", "linked")), join(claude, "linked"));
  symlinkSync(join(home, "gone"), join(claude, "broken"));
  symlinkSync(join(claude, "SKILL.md", "beyond"), join(claude, "through"));
  const closed = skill(join(claude, "closed"));
  t.after(() => { for (const folder of [claude, closed]) chmodSync(folder, 0o700); });
  chmodSync(closed, 0);
  mkdirSync(join(home, ".agents"));
  writeFileSync(agents, "");
  user = await read();
  assert.deepEqual(heldBy(user, "~/.claude/skills").skills, ["alpha", "linked", "zeta"]);
  assert.deepEqual(heldBy(user, "~/.claude/skills").unread, [{ name: "broken", cause: "broken_link" }, { name: "closed", cause: "denied" }, { name: "through", cause: "broken_link" }]);
  assert.deepEqual({ ...folderOf(user, "~/.agents/skills") }, { path: agents, label: "~/.agents/skills", adapters: ["codex", "opencode"], state: "unread", cause: "not_folder" });

  chmodSync(claude, 0);
  rmSync(agents);
  symlinkSync(join(home, "gone"), agents);
  user = await read();
  assert.deepEqual(user.map((folder) => folder.state === "unread" && folder.cause), ["denied", "broken_link"]);

  // A file on the way to a folder is no missing folder.
  rmSync(join(home, ".agents"), { recursive: true });
  writeFileSync(join(home, ".agents"), "");
  assert.deepEqual({ ...folderOf(await read(), "~/.agents/skills") }, { path: agents, label: "~/.agents/skills", adapters: ["codex", "opencode"], state: "unread", cause: "not_folder" });
  const { id, path } = await project();
  writeFileSync(join(path, ".claude"), "");
  assert.deepEqual((await read(id)).map((folder) => folder.state === "unread" ? folder.cause : folder.state), ["not_folder", "absent"]);
});

posixTest("core-service-178: a project's read stays in its working folder, through a folder, an entry, a SKILL.md or the way to the folder", async (t) => {
  const { project, read } = await start(t);
  const { id, path } = await project();
  const outside = scratchDir("spex-skills-outside-");
  const inProject = join(path, ".claude", "skills");
  skill(join(inProject, "kept"));
  symlinkSync(skill(join(path, "tools", "near")), join(inProject, "near"));
  symlinkSync(skill(join(outside, "far")), join(inProject, "far"));
  mkdirSync(join(inProject, "half"));
  symlinkSync(join(outside, "far", "SKILL.md"), join(inProject, "half", "SKILL.md"));
  // Where a link leads is all that is asked of what lies outside, so one
  // that leads nowhere says that.
  symlinkSync(join(outside, "gone"), join(inProject, "lost"));
  mkdirSync(join(path, ".agents"));
  symlinkSync(outside, join(path, ".agents", "skills"));
  let held = await read(id);
  assert.deepEqual(heldBy(held, ".claude/skills").skills, ["kept", "near"]);
  assert.deepEqual(heldBy(held, ".claude/skills").unread, [{ name: "far", cause: "outside" }, { name: "half", cause: "outside" }, { name: "lost", cause: "broken_link" }]);
  const shared = folderOf(held, ".agents/skills");
  assert.deepEqual([shared.state, shared.state === "unread" && shared.cause], ["unread", "outside"]);
  rmSync(join(path, ".agents"), { recursive: true });
  symlinkSync(outside, join(path, ".agents"));
  held = await read(id);
  assert.equal(folderOf(held, ".agents/skills").state, "unread", "the way there leads out, so it is not told whether the folder exists");
});

test("core-service-178: a folder with more entries than the bound says so", async (t) => {
  const { home, read } = await start(t);
  const folder = join(home, ".claude", "skills");
  const first = skill(join(folder, "s0000"));
  for (let n = 1; n < SKILL_ENTRY_LIMIT; n += 1) cpSync(first, join(folder, `s${String(n).padStart(4, "0")}`), { recursive: true });
  assert.equal(heldBy(await read(), "~/.claude/skills").limit, undefined, "at the bound nothing is left out");
  skill(join(folder, "zz-last"));
  const cut = heldBy(await read(), "~/.claude/skills");
  assert.deepEqual([cut.limit, cut.skills.length, cut.skills.includes("zz-last")], [SKILL_ENTRY_LIMIT, SKILL_ENTRY_LIMIT, false]);
});
