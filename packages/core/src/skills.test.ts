// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader of the agents' skill folders (core-service-172) over what
// its integration test leaves out: what establishes that Spex placed a
// skill, entries that cannot be read, the edges of the front matter's
// bounds and which read answers a request.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { speak } from "./i18n.js";
import { readSkillFolders, SKILL_FRONT_MATTER_LIMIT, SKILL_MANIFEST_LIMIT, SKILL_NAME_LIMIT, SkillFolderReads } from "./skills.js";
import type { SkillFolderInfo, SkillInfo } from "./protocol.js";
import { scratchDir } from "./testing/scratch.js";
import { countSkillFiles } from "./testing/skill-files.js";

const posixTest = process.platform === "win32" ? test.skip : test;
const PACKAGES = new Map([["lint", "acme/kit"]]);

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A working folder whose `.claude/skills` holds `lint` as Spex places
 * a skill: listed by the manifest and marked. */
function placedLint(manifest: unknown = { format: 2, skills: ["lint"] }): { root: string; dir: string; claude: () => Promise<SkillFolderInfo> } {
  const root = join(scratchDir("spex-skill-folders-"), "project");
  const dir = join(root, ".claude", "skills");
  write(join(dir, "lint", "SKILL.md"), "---\nname: lint\n---\n");
  write(join(dir, "lint", ".spex-placed"), "Placed by Spex\n");
  write(join(dir, ".spex-exports.json"), JSON.stringify(manifest));
  return { root, dir, claude: async () => (await readSkillFolders("project", root, PACKAGES)).find((folder) => folder.path === ".claude/skills")! };
}

const LINT = { entry: "lint", name: "lint", placed: true, package: "acme/kit" };
const LINT_OWN = { entry: "lint", name: "lint", placed: false };

test("core-service-172: a folder the person put in a placed skill's place is theirs, with no package", async () => {
  const { dir, claude } = placedLint();
  assert.deepEqual((await claude()).skills, [LINT]);
  rmSync(join(dir, "lint", ".spex-placed"));
  assert.deepEqual((await claude()).skills, [LINT_OWN]);
});

test("core-service-172: a manifest naming a path that is no entry of the folder establishes no placement", async () => {
  assert.deepEqual((await placedLint({ format: 2, skills: ["lint", "../../../elsewhere"] }).claude()).skills, [LINT_OWN]);
  assert.deepEqual((await placedLint(null).claude()).skills, [LINT_OWN]);
});

test("core-service-172: a manifest establishes placement up to its bound, and past it none", async () => {
  // Spaces after the value are part of no name and still of the file.
  const { dir, claude } = placedLint();
  const text = JSON.stringify({ format: 2, skills: ["lint"] });
  write(join(dir, ".spex-exports.json"), text.padEnd(SKILL_MANIFEST_LIMIT));
  assert.deepEqual((await claude()).skills, [LINT]);
  write(join(dir, ".spex-exports.json"), text.padEnd(SKILL_MANIFEST_LIMIT + 1));
  assert.deepEqual((await claude()).skills, [LINT_OWN]);
});

posixTest("core-service-172: in a project a manifest or a SKILL.md that a link leads out of the working folder is not read", async () => {
  const { root, dir, claude } = placedLint();
  const outside = join(dirname(root), "outside");
  write(join(outside, "manifest.json"), JSON.stringify({ format: 2, skills: ["lint"] }));
  write(join(outside, "SKILL.md"), "---\nname: Outside\n---\n");
  rmSync(join(dir, ".spex-exports.json"));
  symlinkSync(join(outside, "manifest.json"), join(dir, ".spex-exports.json"));
  mkdirSync(join(dir, "away"));
  symlinkSync(join(outside, "SKILL.md"), join(dir, "away", "SKILL.md"));
  const unread = "not read — a link leads out of the project folder";
  assert.deepEqual((await claude()).skills, [
    { entry: ".spex-exports.json", placed: false, unread },
    { entry: "away", placed: false, unread },
    LINT_OWN,
  ]);
});

posixTest("core-service-172: a link that stays in the working folder is followed, and one that leads to nothing is a cause", async () => {
  const root = join(scratchDir("spex-skill-folders-"), "project");
  write(join(root, "shared", "fmt", "SKILL.md"), "no front matter\n");
  mkdirSync(join(root, ".claude"));
  symlinkSync("../shared", join(root, ".claude", "skills"));
  symlinkSync("nowhere", join(root, ".agents"));
  assert.deepEqual((await readSkillFolders("project", root, PACKAGES)).map(({ skills, unread }) => ({ skills, unread })), [
    { skills: [{ entry: "fmt", placed: false }], unread: undefined },
    { skills: [], unread: "the link leads to nothing" },
  ]);
});

test("core-service-172: a file where an agent's folder belongs is a folder that does not exist, the rest standing", async () => {
  const home = scratchDir("spex-skill-home-");
  write(join(home, ".claude"), "a file\n");
  write(join(home, ".agents", "skills", "fmt", "SKILL.md"), "---\nname: fmt\n---\n");
  for (const scope of ["user", "project"] as const) {
    assert.deepEqual((await readSkillFolders(scope, home, PACKAGES)).map(({ skills, unread }) => ({ skills, unread })), [
      { skills: [], unread: undefined },
      { skills: [{ entry: "fmt", name: "fmt", placed: false }], unread: undefined },
    ]);
  }
});

posixTest("core-service-172: a pipe, a folder, an unclosed front matter and an unreadable file where a SKILL.md belongs are each a cause", async (t) => {
  const home = scratchDir("spex-skill-home-");
  const dir = join(home, ".agents", "skills");
  mkdirSync(join(dir, "pipe"), { recursive: true });
  execFileSync("mkfifo", [join(dir, "pipe", "SKILL.md")]);
  mkdirSync(join(dir, "nested", "SKILL.md"), { recursive: true });
  write(join(dir, "open", "SKILL.md"), "---\nname: open\n");
  write(join(dir, "file"), "not a folder\n");
  const shared = async (): Promise<SkillFolderInfo> => (await readSkillFolders("user", home, PACKAGES))[1]!;
  const read = async (): Promise<Record<string, string | undefined>> => Object.fromEntries((await shared()).skills.map((skill) => [skill.entry, skill.unread]));
  assert.deepEqual(await read(), {
    nested: "SKILL.md is not a regular file",
    open: "the front matter of SKILL.md has no closing ---",
    pipe: "SKILL.md is not a regular file",
  });
  if (process.getuid?.() === 0) return;
  write(join(dir, "shut", "SKILL.md"), "---\nname: shut\n---\n");
  chmodSync(join(dir, "shut", "SKILL.md"), 0);
  assert.match((await read()).shut ?? "", /^could not be read: EACCES/);
  chmodSync(dir, 0);
  t.after(() => chmodSync(dir, 0o755));
  assert.deepEqual((await shared()).skills, []);
  assert.match((await shared()).unread ?? "", /^could not be read: EACCES/);
});

/** What a `SKILL.md` of this text is read as, under a user-level folder. */
async function skillOf(text: string): Promise<Omit<SkillInfo, "entry" | "placed">> {
  const home = scratchDir("spex-skill-home-");
  write(join(home, ".claude", "skills", "one", "SKILL.md"), text);
  const { entry: _entry, placed: _placed, ...stated } = (await readSkillFolders("user", home, PACKAGES))[0]!.skills[0]!;
  return stated;
}

test("core-service-172: front matter is parsed up to its bound in bytes, and past it that is the cause", async () => {
  // Two bytes a character, so a bound in characters would show.
  const filled = (bytes: number): string => {
    const fields = "name: full\n#";
    return `---\n${fields}${"é".repeat((bytes - fields.length) / 2)}\n---\n\n${"The body is no part of it. ".repeat(1000)}`;
  };
  assert.equal(SKILL_FRONT_MATTER_LIMIT % 2, 0);
  assert.deepEqual(await skillOf(filled(SKILL_FRONT_MATTER_LIMIT)), { name: "full" });
  assert.deepEqual(await skillOf(filled(SKILL_FRONT_MATTER_LIMIT + 2)), { unread: "the front matter of SKILL.md is over 16 KiB" });
});

test("core-service-172: a repeated key is no cause, and a name is cut by whole characters", async () => {
  assert.deepEqual(await skillOf("---\nname: first\nname: last\ndescription: Said once.\n---\n"), { name: "last", description: "Said once." });
  assert.deepEqual(await skillOf(`---\nname: ${"😀".repeat(SKILL_NAME_LIMIT + 1)}\n---\n`), { name: "😀".repeat(SKILL_NAME_LIMIT) });
});

test("core-service-172: a key that is itself a map is never written out as text", async () => {
  // Written out, each such key costs what every one within it does: some
  // hundreds of them, in two kilobytes, take the parser a minute. It
  // warns when it does so.
  const warnings: string[] = [];
  const heard = (warning: Error): void => void warnings.push(warning.message);
  process.on("warning", heard);
  try {
    assert.deepEqual(await skillOf(`---\nname: nested\n${"? ".repeat(50)}a\n---\n`), { name: "nested" });
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    process.off("warning", heard);
  }
  assert.deepEqual(warnings.filter((warning) => warning.includes("collection values")), []);
});

test("core-service-172: the event loop turns between one entry and the next", async () => {
  const home = scratchDir("spex-skill-home-");
  const entries = 40;
  for (let index = 0; index < entries; index += 1) write(join(home, ".claude", "skills", `s${index}`, "SKILL.md"), "---\nname: s\n---\n");
  let turns = 0;
  let reading = true;
  const count = (): void => { if (reading) { turns += 1; setImmediate(count); } };
  setImmediate(count);
  const [claude] = await readSkillFolders("user", home, PACKAGES);
  reading = false;
  assert.equal(claude!.skills.length, entries);
  assert.ok(turns >= entries - 1, `${turns} turns over ${entries} entries`);
});

test("core-service-172: what is asked during a read is answered from one further read that starts after it, and in another language or for others from its own", async (t) => {
  const home = scratchDir("spex-skill-home-");
  const file = join(home, ".claude", "skills", "one", "SKILL.md");
  const named = (name: string): void => write(file, `---\nname: ${name}\n---\n`);
  // A read lists its first folder as it starts, so what is added there
  // after that is what it misses.
  const add = (entry: string): void => write(join(home, ".claude", "skills", entry, "SKILL.md"), "---\nname: added\n---\n");
  named("one");
  const reads = new SkillFolderReads();
  // The requests whose asking started a read, in order.
  let started: string[] = [];
  const ask = async (label: string, scope: "user" | "project" = "user"): Promise<SkillInfo[]> =>
    (await reads.read(scope, home, () => { started.push(label); return PACKAGES; }))[0]!.skills;
  const entries = async (asked: Promise<SkillInfo[]>): Promise<string[]> => (await asked).map((skill) => skill.entry);

  const first = entries(ask("first"));
  add("two");
  const waiting = [entries(ask("second")), entries(ask("third"))];
  assert.deepEqual(started, ["first"]);
  assert.deepEqual(await first, ["one"]);
  // Asked during the further read, which has listed the folder already.
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started, ["first", "second"]);
  add("three");
  const last = entries(ask("fourth"));
  assert.deepEqual(await Promise.all(waiting), [["one", "two"], ["one", "two"]]);
  assert.deepEqual(await last, ["one", "three", "two"]);
  assert.deepEqual(started, ["first", "second", "fourth"]);

  // Nothing is kept once it has replied.
  add("four");
  assert.ok((await entries(ask("after"))).includes("four"));
  started = [];
  const apart = [ask("user"), ask("project", "project")];
  assert.deepEqual(started, ["user", "project"]);
  await Promise.all(apart);

  // A read that fails keeps none of those that follow it.
  const failing = reads.read("user", home, () => { throw new Error("no packages"); });
  const next = ask("next");
  await assert.rejects(failing, /no packages/);
  assert.equal((await next).length, 4);

  // The causes are worded in the language the read was asked in.
  write(file, "---\nname: one\n");
  t.after(() => speak("en"));
  started = [];
  const english = ask("english");
  speak("zh");
  const chinese = ask("chinese");
  assert.deepEqual(started, ["english", "chinese"]);
  assert.equal((await chinese).find((skill) => skill.entry === "one")!.unread, "SKILL.md 开头的元数据缺少结尾的 ---");
  await english;
});

test("a read of the skill folders ends at its next turn once stopped, and no further read starts", async (t) => {
  const home = scratchDir("spex-skill-home-");
  const entries = 200;
  for (let index = 0; index < entries; index += 1) write(join(home, ".claude", "skills", `s${index}`, "SKILL.md"), "---\nname: s\n---\n");
  const opened = countSkillFiles(t);
  const reads = new SkillFolderReads();
  let started = 0;
  const ask = (): Promise<SkillFolderInfo[]> => reads.read("user", home, () => { started += 1; return PACKAGES; });
  const refused = [ask(), ask()].map((asked) => assert.rejects(asked, /stopping/));
  await new Promise((resolve) => setImmediate(resolve));
  reads.stop(new Error("stopping"));
  await Promise.all(refused);
  await assert.rejects(ask(), /stopping/);
  assert.equal(started, 1);
  assert.ok(opened() <= 2, `${opened()} of ${entries} entries read`);
});
