// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader of the agents' skill folders (core-service-172) over what
// its integration test leaves out: what establishes whose a skill is,
// entries that cannot be read, the edges of the front matter's bounds
// and which read answers a request.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs, { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join } from "node:path";

import { speak } from "./i18n.js";
import {
  readSkillFolders,
  SKILL_FILE_LIMIT,
  SKILL_FRONT_MATTER_LIMIT,
  SKILL_MANIFEST_LIMIT,
  SKILL_NAME_LIMIT,
  SkillFolderReads,
  type SkillFolderBase,
} from "./skills.js";
import type { SkillFolderInfo, SkillInfo } from "./protocol.js";
import { scratchDir } from "./testing/scratch.js";
import { countSkillFiles, holdSkillReads } from "./testing/skill-files.js";

const posixTest = process.platform === "win32" ? test.skip : test;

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
  return { root, dir, claude: async () => (await readSkillFolders("project", root)).find((folder) => folder.path === ".claude/skills")! };
}

const LINT = { entry: "lint", name: "lint", standing: "managed" };
const LINT_OWN = { entry: "lint", name: "lint", standing: "own" };
const lintUnestablished = (cause: string) =>
  ({ entry: "lint", name: "lint", standing: "unestablished", unestablished: `the record of what Spex placed in this folder: ${cause}` });
const LEADS_OUT = "not read — a link leads out of the project folder";

test("core-service-172: a folder the person put in a placed skill's place is theirs", async () => {
  const { dir, claude } = placedLint();
  assert.deepEqual((await claude()).skills, [LINT]);
  rmSync(join(dir, "lint", ".spex-placed"));
  assert.deepEqual((await claude()).skills, [LINT_OWN]);
  // Marked still, and the folder with no record any more.
  write(join(dir, "lint", ".spex-placed"), "Placed by Spex\n");
  rmSync(join(dir, ".spex-exports.json"));
  assert.deepEqual((await claude()).skills, [LINT_OWN]);
});

test("core-service-172: a record that lists anything but entries of the folder tells nothing of any skill there", async () => {
  const malformed = lintUnestablished("it is damaged, or names something outside this folder");
  for (const record of [{ format: 2, skills: ["lint", "../../../elsewhere"] }, { format: 2, skills: ["lint", 1] }, { format: 2 }, null]) {
    assert.deepEqual((await placedLint(record).claude()).skills, [malformed], JSON.stringify(record));
  }
  const { dir, claude } = placedLint();
  write(join(dir, ".spex-exports.json"), '{"format": 2, "skills": ["li');
  assert.deepEqual((await claude()).skills, [malformed]);
});

test("core-service-172: a record is taken up to its bound, and past it tells nothing", async () => {
  // Spaces after the value are part of no name and still of the file.
  const { dir, claude } = placedLint();
  const text = JSON.stringify({ format: 2, skills: ["lint"] });
  write(join(dir, ".spex-exports.json"), text.padEnd(SKILL_MANIFEST_LIMIT));
  assert.deepEqual((await claude()).skills, [LINT]);
  write(join(dir, ".spex-exports.json"), text.padEnd(SKILL_MANIFEST_LIMIT + 1));
  assert.deepEqual((await claude()).skills, [lintUnestablished(".spex-exports.json is over 64 KiB")]);
});

test("core-service-172: a record that is another once the library has read it tells nothing", async (t) => {
  const { dir, claude } = placedLint();
  const record = join(dir, ".spex-exports.json");
  // As an installation that ends just after the library's own reading.
  const original = fs.readFileSync;
  t.after(() => { fs.readFileSync = original; syncBuiltinESMExports(); });
  let writes: () => void = () => {};
  fs.readFileSync = ((path: string, ...rest: []) => {
    const read = original(path, ...rest);
    if (String(path).endsWith(".spex-exports.json")) writes();
    return read;
  }) as typeof fs.readFileSync;
  syncBuiltinESMExports();
  const changed = lintUnestablished("it changed while it was read");
  writes = () => writeFileSync(record, JSON.stringify({ format: 2, skills: ["lint", "new"] }));
  assert.deepEqual((await claude()).skills, [changed]);
  writes = () => rmSync(record);
  assert.deepEqual((await claude()).skills, [changed]);
});

posixTest("core-service-172: in a project a record or a SKILL.md that a link leads out of the working folder is not read", async () => {
  const { root, dir, claude } = placedLint();
  const outside = join(dirname(root), "outside");
  write(join(outside, "manifest.json"), JSON.stringify({ format: 2, skills: ["lint"] }));
  write(join(outside, "SKILL.md"), "---\nname: Outside\n---\n");
  rmSync(join(dir, ".spex-exports.json"));
  symlinkSync(join(outside, "manifest.json"), join(dir, ".spex-exports.json"));
  mkdirSync(join(dir, "away"));
  symlinkSync(join(outside, "SKILL.md"), join(dir, "away", "SKILL.md"));
  const { standing, unestablished } = lintUnestablished(LEADS_OUT);
  assert.deepEqual((await claude()).skills, [{ entry: "away", unread: LEADS_OUT, standing, unestablished }, lintUnestablished(LEADS_OUT)]);
});

posixTest("core-service-172: whatever stands at the record's own name is no skill, and the folder's skills are not established", async () => {
  const { root, dir, claude } = placedLint();
  const record = join(dir, ".spex-exports.json");
  write(join(root, "kept", "SKILL.md"), "---\nname: kept\n---\n");
  for (const [what, put, cause] of [
    ["a link out of the working folder", () => symlinkSync(dirname(root), record), LEADS_OUT],
    ["a link to nothing", () => symlinkSync("nowhere", record), "the link leads to nothing"],
    ["a link to a skill", () => symlinkSync(join(root, "kept"), record), "kept is not a regular file"],
    ["a skill", () => write(join(record, "SKILL.md"), "---\nname: record\n---\n"), ".spex-exports.json is not a regular file"],
  ] as const) {
    rmSync(record, { recursive: true });
    put();
    assert.deepEqual((await claude()).skills, [lintUnestablished(cause)], what);
  }
});

posixTest("core-service-172: a link that stays in the working folder is followed, and one that leads to nothing is a cause", async () => {
  const root = join(scratchDir("spex-skill-folders-"), "project");
  write(join(root, "shared", "fmt", "SKILL.md"), "no front matter\n");
  mkdirSync(join(root, ".claude"));
  symlinkSync("../shared", join(root, ".claude", "skills"));
  symlinkSync("nowhere", join(root, ".agents"));
  assert.deepEqual((await readSkillFolders("project", root)).map(({ skills, unread }) => ({ skills, unread })), [
    { skills: [{ entry: "fmt", standing: "own" }], unread: undefined },
    { skills: [], unread: "the link leads to nothing" },
  ]);
});

test("core-service-172: a file where an agent's folder belongs is a folder that does not exist, the rest standing", async () => {
  const home = scratchDir("spex-skill-home-");
  write(join(home, ".claude"), "a file\n");
  write(join(home, ".agents", "skills", "fmt", "SKILL.md"), "---\nname: fmt\n---\n");
  for (const scope of ["user", "project"] as const) {
    assert.deepEqual((await readSkillFolders(scope, home)).map(({ skills, unread }) => ({ skills, unread })), [
      { skills: [], unread: undefined },
      { skills: [{ entry: "fmt", name: "fmt", standing: "own" }], unread: undefined },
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
  const shared = async (): Promise<SkillFolderInfo> => (await readSkillFolders("user", home))[1]!;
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
async function skillOf(text: string): Promise<Omit<SkillInfo, "entry" | "standing">> {
  const home = scratchDir("spex-skill-home-");
  write(join(home, ".claude", "skills", "one", "SKILL.md"), text);
  const { entry: _entry, standing: _standing, ...stated } = (await readSkillFolders("user", home))[0]!.skills[0]!;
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
  const [claude] = await readSkillFolders("user", home);
  reading = false;
  assert.equal(claude!.skills.length, entries);
  assert.ok(turns >= entries - 1, `${turns} turns over ${entries} entries`);
});

test("core-service-172: what is asked during a read is answered from one further read that starts after it, and what asks for others from its own", async () => {
  const home = scratchDir("spex-skill-home-");
  const add = (entry: string): void => write(join(home, ".claude", "skills", entry, "SKILL.md"), `---\nname: ${entry}\n---\n`);
  add("one");
  const reads = new SkillFolderReads();
  // The requests whose asking started a read, in order.
  let started: string[] = [];
  const entries = async (label: string, asked: SkillFolderBase = { scope: "user", base: home }): Promise<string[]> =>
    (await reads.read(asked, () => { started.push(label); }))[0]!.skills.map((skill) => skill.entry);

  // A read held at its turn has listed the folder, so what is added
  // there then is what it misses.
  const held = holdSkillReads(reads);
  const first = entries("first");
  await held.reached();
  add("two");
  const waiting = [entries("second"), entries("third")];
  assert.deepEqual(started, ["first"]);
  held.step();
  assert.deepEqual(await first, ["one"]);
  await held.reached();
  assert.deepEqual(started, ["first", "second"]);
  add("three");
  const last = entries("fourth");
  assert.deepEqual(started, ["first", "second"]);
  held.release();
  assert.deepEqual(await Promise.all(waiting), [["one", "two"], ["one", "two"]]);
  assert.deepEqual(await last, ["one", "three", "two"]);
  assert.deepEqual(started, ["first", "second", "fourth"]);

  // Nothing is kept once it has replied.
  add("four");
  assert.ok((await entries("after")).includes("four"));
  // Another project's read, or that of one paired with another folder,
  // waits for none.
  started = [];
  const project = (projectId: string, base = home) => entries(`${projectId} ${base === home}`, { scope: "project", base, projectId });
  const apart = [entries("user"), project("a"), project("b"), project("a", dirname(home))];
  assert.deepEqual(started, ["user", "a true", "b true", "a false"]);
  await Promise.all(apart);

  // A read that is refused as it starts keeps none of those that follow it.
  const refused = reads.read({ scope: "user", base: home }, () => { throw new Error("no longer paired"); });
  const next = entries("next");
  await assert.rejects(refused, /no longer paired/);
  assert.equal((await next).length, 4);
});

posixTest("core-service-172: every cause in a reply is in the language in force as it is composed", async (t) => {
  t.after(() => speak("en"));
  const home = scratchDir("spex-skill-home-");
  const dir = join(home, ".claude", "skills");
  write(join(dir, "open", "SKILL.md"), "---\nname: open\n");
  write(join(dir, "over", "SKILL.md"), "x".repeat(SKILL_FILE_LIMIT + 1));
  symlinkSync("nowhere", join(dir, "a-link"));
  write(join(dir, ".spex-exports.json"), "{}");
  symlinkSync("nowhere", join(home, ".agents"));
  const reads = new SkillFolderReads();
  const causes = async (): Promise<(string | undefined)[]> => {
    const [claude, shared] = await reads.read({ scope: "user", base: home });
    return [...claude!.skills.map((skill) => skill.unread), ...new Set(claude!.skills.map((skill) => skill.unestablished)), shared!.unread];
  };
  const english = [
    "the link leads to nothing", "the front matter of SKILL.md has no closing ---", "SKILL.md is over 256 KiB",
    "the record of what Spex placed in this folder: it is damaged, or names something outside this folder", "the link leads to nothing",
  ];
  const chinese = [
    "链接目标不存在", "SKILL.md 开头的元数据缺少结尾的 ---", "SKILL.md 超过 256 KiB",
    "Spex 在此文件夹中放入内容的记录：已损坏，或列出了此文件夹之外的内容", "链接目标不存在",
  ];
  assert.deepEqual(await causes(), english);
  // The language changes with one cause met and the others still ahead.
  const held = holdSkillReads(reads);
  const before = causes();
  await held.reached();
  held.step();
  await held.reached();
  speak("zh");
  const after = causes();
  held.release();
  assert.deepEqual(await before, chinese);
  assert.deepEqual(await after, chinese);
});

test("core-service-172: a read of the skill folders ends at its next turn once stopped, and no further read starts", async (t) => {
  const home = scratchDir("spex-skill-home-");
  for (let index = 0; index < 5; index += 1) write(join(home, ".claude", "skills", `s${index}`, "SKILL.md"), "---\nname: s\n---\n");
  const opened = countSkillFiles(t);
  const reads = new SkillFolderReads();
  let started = 0;
  const ask = (): Promise<SkillFolderInfo[]> => reads.read({ scope: "user", base: home }, () => { started += 1; });
  const held = holdSkillReads(reads);
  const refused = [ask(), ask()].map((asked) => assert.rejects(asked, /stopping/));
  await held.reached();
  held.step();
  await held.reached();
  reads.stop(new Error("stopping"));
  held.release();
  await Promise.all(refused);
  await assert.rejects(ask(), /stopping/);
  assert.equal(started, 1);
  assert.equal(opened(), 1);
});
