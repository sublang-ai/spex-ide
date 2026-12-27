// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The quiet sync (DR-275): what the core sends and takes by itself as it
// starts, after a turn and after saved settings, and everything it leaves
// to the reader.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { join } from "node:path";
import { createRecordsHarness, ownClone, OWN_KEY, projectBranch, repositoryOf } from "./testing/records-harness.js";
import { holdValidation } from "./testing/session-reader.js";
import type { RecordsStepEvent } from "./records.js";

const fixture = createRecordsHarness();
const { scratch, git, bareRepo, gitFolder, addFolder, holdingGit, sleep, connect, pointAt, firstSync, startHome, runTurn, peerClone, peerPush } = fixture;
test.after(() => fixture.dispose());

type Home = Awaited<ReturnType<typeof startHome>>;

/** A home whose quiet sync runs `ms` after a turn ends or settings are
 * saved, and as it starts. */
const quietly = (name: string, ms: number, options: Parameters<typeof startHome>[1] = {}): Promise<Home> =>
  startHome(name, { ...options, extra: { ...options.extra, recordsQuietMs: ms } });

/** A home with one project sent, closed again: its data folder. */
async function sent(name: string): Promise<{ dataDir: string; bare: string; key: string; clone: string; branch: string }> {
  const bare = bareRepo();
  const home = await startHome(name);
  try {
    await connect(home, bare);
    const { key, clone } = await addFolder(home, home.projectDir);
    assert.equal((await firstSync(home, key)).sync.phase, "done");
    return { dataDir: home.dataDir, bare, key, clone, branch: projectBranch(key) };
  } finally { await home.stop(); }
}

/** The first quiet round's end: the listing's time stands, and no clone runs. */
const roundEnded = (home: Home, from: number) => home.client.waitRecords(from, (state) => state.repository !== null
  && (state.repository.checkedAt !== null || state.repository.check.phase === "failed") && state.repositories.every((row) => row.sync.phase !== "running"));

/** Holds a step of one clone until released. */
function gate(home: Home, matches: (event: RecordsStepEvent) => boolean): { reached: Promise<void>; release: () => void } {
  let release = (): void => {};
  let arrive = (): void => {};
  const held = new Promise<void>((resolveHeld) => { release = resolveHeld; });
  const reached = new Promise<void>((resolveReached) => { arrive = resolveReached; });
  let once = false;
  home.hooks.beforeStep = (event) => { if (once || !matches(event)) return; once = true; arrive(); return held; };
  return { reached, release };
}

test("space-160: a start lists the records repository once and syncs only the clones one side of which moved", async (t) => {
  const first = await sent("quiet-start");
  // Nothing moved: one listing, and no clone goes further.
  const log = join(mkdtempSync(join(scratch, "quiet-calls-")), "calls");
  const shim = holdingGit("never", { log });
  const calls = (command: string): number => readFileSync(log, "utf8").split("\n").filter((line) => line.includes(` ${command} `)).length;
  let home = await quietly("quiet-still", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: shim.path } });
  t.after(() => home.stop());
  await roundEnded(home, 0);
  assert.deepEqual([calls("ls-remote"), calls("fetch"), calls("push"), calls("commit-tree")], [1, 0, 0, 0]);
  assert.equal((await home.client.repository(first.key)).sync.phase, "idle");
  await home.stop();
  // The project changed here; the global records did not.
  writeFileSync(join(first.clone, "notes.txt"), "written while closed\n");
  writeFileSync(log, "");
  home = await quietly("quiet-send", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: shim.path } });
  const row = await home.client.waitRepository(0, first.key, (candidate) => candidate.sync.phase === "done");
  assert.ok(row.sync.phase === "done" && row.sync.pushed && row.sync.sent === 1, JSON.stringify(row.sync));
  assert.deepEqual([calls("ls-remote"), calls("push")], [1, 1], "the one listing serves its check");
  assert.equal(git(first.bare, "show", `${first.branch}:notes.txt`), "written while closed");
  const state = await home.client.expectOk("records.get", {});
  assert.equal(repositoryOf(state, OWN_KEY).sync.phase, "idle");
  assert.ok(home.client.messages.some((message) => message.type === "records.state" && message.state.repositories.some((entry) => entry.sync.phase === "running" && entry.sync.quiet)), "a running row says it is quiet");
  await home.stop();
  // Changed there: brought here.
  await peerPush(peerClone(first.bare, first.branch), (dir) => { writeFileSync(join(dir, "theirs.txt"), "from there\n"); });
  home = await quietly("quiet-receive", 60_000, { dataDir: first.dataDir, project: false });
  const received = await home.client.waitRepository(0, first.key, (candidate) => candidate.sync.phase === "done");
  assert.ok(received.sync.phase === "done" && received.sync.received === 1 && !received.sync.pushed, JSON.stringify(received.sync));
  assert.equal(readFileSync(join(first.clone, "theirs.txt"), "utf8"), "from there\n");
});

test("space-160: a clone still being read joins the startup quiet round once its exclusions are known", async (t) => {
  const first = await sent("quiet-reading");
  const id = await fixture.writeForeignSession(first.clone, first.clone, "Saved while closed");
  const stream = "sessions/11111111-1111-4111-8111-111111111111.records.jsonl";
  writeFileSync(join(first.clone, stream), "earlier format\n");
  const rules = join(first.clone, ".gitignore");
  writeFileSync(rules, "# authored\n");
  writeFileSync(join(ownClone(first.dataDir), "notes.txt"), "ready\n");
  const log = join(mkdtempSync(join(scratch, "quiet-reading-")), "calls");
  const held = holdValidation(t, id);
  const home = await quietly("quiet-reading-again", 60_000, {
    dataDir: first.dataDir, project: false, progressive: true, env: { PATH: holdingGit("never", { log }).path },
  });
  t.after(() => home.stop());
  const files = () => git(first.bare, "ls-tree", "-r", "--name-only", first.branch).split("\n");
  try {
    await held.reached;
    await home.client.waitRepository(0, OWN_KEY, (row) => row.sync.phase === "done");
    assert.equal(git(first.bare, "show", "spex:notes.txt"), "ready");
    assert.equal((await home.client.repository(first.key)).sync.phase, "idle");
    assert.equal(readFileSync(rules, "utf8"), "# authored\n");
    assert.ok(!files().includes(`sessions/${id}.json`));
  } finally { held.release(); }
  const row = await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "done" || row.sync.phase === "stopped");
  assert.equal(row.sync.phase, "done", JSON.stringify(row.sync));
  assert.ok(files().includes(`sessions/${id}.json`));
  assert.ok(!files().includes(stream));
  assert.ok(readFileSync(rules, "utf8").includes(`/${stream}`));
  assert.equal(readFileSync(log, "utf8").split("\n").filter((line) => line.includes(" ls-remote ")).length, 1);
});

test("core-service-190: the core answers while quiet sync validates an incoming session", async (t) => {
  const first = await sent("quiet-worker");
  const peer = peerClone(first.bare, first.branch);
  let id!: string;
  await peerPush(peer, async (dir) => {
    id = await fixture.writeForeignSession(dir, first.clone, "Incoming session ".repeat(65_536));
  });
  const held = holdValidation(t, id);
  const home = await quietly("quiet-worker-again", 60_000, { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  const finished = home.client.waitRepository(0, first.key, (row) => row.sync.phase === "done" || row.sync.phase === "stopped");
  try {
    await Promise.race([held.reached, finished.then((row) => assert.fail(JSON.stringify(row.sync)))]);
    assert.ok((await home.client.expectOk("project.list", {})).some((project) => project.id === first.key));
    assert.ok(!existsSync(join(first.clone, "sessions", `${id}.json`)), "Apply still awaits validation");
  } finally { held.release(); }
  const row = await finished;
  assert.equal(row.sync.phase, "done", JSON.stringify(row.sync));
  assert.ok((await home.client.expectOk("session.list", {})).some((session) => session.id === id));
});

test("space-160: a quiet sync opens no sign-in window, and the reader's own may", { skip: process.platform === "win32" }, async (t) => {
  const first = await sent("quiet-silent");
  // A `git` that notes what it was told of windows, and which program it
  // would ask for a password, before it runs.
  const bin = mkdtempSync(join(scratch, "noting-git-"));
  const log = join(bin, "log");
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  writeFileSync(join(bin, "git"), `#!/bin/sh\nprintf '%s %s\\n' "\${GCM_INTERACTIVE:-asks}\${GIT_ASKPASS-:unset}\${SSH_ASKPASS-:unset}" "$*" >> "${log}"\nexec "${real}" "$@"\n`, { mode: 0o755 });
  const told = (): string[] => [...new Set(readFileSync(log, "utf8").split("\n").filter((line) => / (?:ls-remote|fetch|push) /.test(line)).map((line) => `${line.split(" ")[0]} ${/ (ls-remote|fetch|push) /.exec(line)![1]}`))].sort();
  writeFileSync(join(first.clone, "notes.txt"), "written while closed\n");
  await peerPush(peerClone(first.bare, first.branch), (dir) => { writeFileSync(join(dir, "theirs.txt"), "from there\n"); });
  const home = await quietly("quiet-silent", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: `${bin}:${process.env.PATH ?? ""}`, GIT_ASKPASS: ":git", SSH_ASKPASS: ":ssh" } });
  t.after(() => home.stop());
  const row = await home.client.waitRepository(0, first.key, (candidate) => candidate.sync.phase === "done");
  assert.ok(row.sync.phase === "done" && row.sync.pushed, JSON.stringify(row.sync));
  assert.deepEqual(told(), ["never fetch", "never ls-remote", "never push"]);
  await roundEnded(home, 0);
  writeFileSync(log, "");
  writeFileSync(join(first.clone, "notes.txt"), "and again\n");
  assert.equal((await home.client.sync(first.key)).sync.phase, "done");
  assert.deepEqual(told(), ["asks:git:ssh ls-remote", "asks:git:ssh push"]);
});

test("space-160: a turn's work is sent once its project has rested, and a project the reader never sent stays here", async (t) => {
  const bare = bareRepo();
  const home = await quietly("quiet-turn", 1_500);
  t.after(() => home.stop());
  await connect(home, bare);
  const { key } = await addFolder(home, home.projectDir);
  const local = await addFolder(home, gitFolder("quiet-local"));
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const started: number[] = [];
  home.hooks.beforeStep = ({ step, repository, at }) => { if (repository === key && step === "save" && !at) started.push(Date.now()); };
  const id = await runTurn(home, key, "First thing");
  await sleep(700);
  await runTurn(home, key, "Second thing", id);
  const rested = Date.now();
  const from = home.client.mark();
  const row = await home.client.waitRepository(from, key, (candidate) => candidate.sync.phase === "done" && candidate.sync.pushed && candidate.sync.at >= rested);
  assert.equal(row.sync.phase === "done" && row.sync.sent, 1);
  assert.equal(started.length, 1, "one sync for both turns");
  assert.ok(started[0]! - rested > 1_000, `it waited: ${started[0]! - rested} ms`);
  assert.match(git(bare, "ls-tree", "-r", "--name-only", projectBranch(key)), new RegExp(id));
  await runTurn(home, local.key, "Kept here");
  await sleep(2_500);
  assert.deepEqual(git(bare, "for-each-ref", "--format=%(refname:short)").split("\n"), [projectBranch(key), "spex"]);
});

test("space-160: a turn running, or begun while the quiet sync runs, keeps its project's records from it", async (t) => {
  const first = await sent("quiet-during");
  writeFileSync(join(first.clone, "notes.txt"), "waiting\n");
  const home = await quietly("quiet-during-again", 800, { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  // Held at its first step, the quiet sync meets a turn there.
  const held = gate(home, ({ repository, step }) => repository === first.key && step === "save");
  t.after(() => held.release());
  await held.reached;
  const head = git(first.clone, "rev-parse", "HEAD");
  const { id } = await home.client.expectOk("session.create", { projectId: first.key });
  await home.client.expectOk("turn.submit", { sessionId: id, text: "slow: take your time" });
  await home.client.waitFor((message) => message.type === "session.state" && message.session.id === id && !!message.session.turnActive);
  const from = home.client.mark();
  held.release();
  const gone = await home.client.waitRepository(from, first.key, (row) => row.sync.phase !== "running");
  assert.equal(gone.sync.phase, "idle", "it leaves the row as it found it");
  assert.equal(git(first.clone, "rev-parse", "HEAD"), head, "nothing of the turn was saved half-written");
  // The turn over and the project rested, all of it goes.
  const row = await home.client.waitRepository(from, first.key, (candidate) => candidate.sync.phase === "done");
  assert.ok(row.sync.phase === "done" && row.sync.pushed && row.sync.sent === 2, JSON.stringify(row.sync));
  assert.equal((await home.client.expectOk("session.list", {})).find((entry) => entry.id === id)?.turnActive, false);
});

test("space-160: a deletion, a choice and a removed branch wait for the reader, and stay as they are over the next rounds", async (t) => {
  const first = await sent("quiet-asks");
  const peer = peerClone(first.bare, first.branch);
  writeFileSync(join(first.clone, "notes.txt"), "kept\n");
  let home = await quietly("quiet-asks-send", 60_000, { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "done");
  await home.stop();
  await peerPush(peer, (dir) => { rmSync(join(dir, "notes.txt")); writeFileSync(join(dir, "also.txt"), "new\n"); });
  home = await quietly("quiet-asks-deleted", 60_000, { dataDir: first.dataDir, project: false });
  const asked = await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "deletions");
  assert.deepEqual(asked.incoming.map(({ unit, change }) => [unit, change]).sort(), [["also.txt", "new"], ["notes.txt", "deleted"]]);
  assert.ok(existsSync(join(first.clone, "notes.txt")) && !existsSync(join(first.clone, "also.txt")), "nothing of it is applied");
  // An ordinary Sync takes it.
  assert.equal((await home.client.sync(first.key)).sync.phase, "done");
  assert.ok(!existsSync(join(first.clone, "notes.txt")) && existsSync(join(first.clone, "also.txt")));
  await home.stop();

  await peerPush(peer, (dir) => { writeFileSync(join(dir, "also.txt"), "theirs\n"); });
  writeFileSync(join(first.clone, "also.txt"), "mine\n");
  home = await quietly("quiet-asks-choice", 400, { dataDir: first.dataDir, project: false });
  const choices = await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "choices");
  assert.deepEqual(choices.conflicts.map((conflict) => conflict.unit.unit), ["also.txt"]);
  // Another project's turn begins a round, which leaves the question.
  const steps: string[] = [];
  const other = await addFolder(home, gitFolder("quiet-other"));
  home.hooks.beforeStep = ({ repository, step }) => { steps.push(`${repository} ${step}`); };
  const from = home.client.mark();
  await runTurn(home, other.key, "Elsewhere");
  await home.client.waitRecords(from, (state) => (state.repository?.checkedAt ?? 0) > (choices.checkedAt ?? 0));
  await sleep(500);
  assert.deepEqual(steps, []);
  assert.equal((await home.client.repository(first.key)).sync.phase, "choices");
  assert.equal(readFileSync(join(first.clone, "also.txt"), "utf8"), "mine\n");
  assert.equal((await home.client.sync(first.key, { choices: { "also.txt": "mine" } })).sync.phase, "done");
  await home.stop();

  // A branch deleted there is not made again.
  git(first.bare, "update-ref", "-d", `refs/heads/${first.branch}`);
  writeFileSync(join(first.clone, "more.txt"), "more\n");
  home = await quietly("quiet-asks-removed", 60_000, { dataDir: first.dataDir, project: false });
  await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "removed");
  assert.equal(git(first.bare, "for-each-ref", "--format=%(refname:short)"), "spex");
});

test("space-160: saved settings are sent after the wait with no turn run, several in one round, and an agent set for this computer alone sends nothing", async (t) => {
  const bare = bareRepo();
  const home = await quietly("quiet-settings", 1_200);
  t.after(() => home.stop());
  await connect(home, bare);
  const { key } = await addFolder(home, home.projectDir);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const started: string[] = [];
  home.hooks.beforeStep = ({ step, repository, at }) => { if (step === "save" && !at) started.push(repository); };
  const configOf = (branch: string): string => git(bare, "show", `${branch}:config/playbook.config.yaml`);
  await sleep(1_500);
  await home.client.expectOk("config.edit", { op: { kind: "computer.agent.set", agentId: "dev.coder", patch: { model: "claude-here" } } });
  await sleep(2_500);
  assert.deepEqual(started, [], "nothing of it is sent");

  let from = home.client.mark();
  await home.client.expectOk("config.edit", { op: { kind: "captain.set", patch: { model: "claude-first" } } });
  await sleep(600);
  const state = await home.client.expectOk("config.get", {});
  assert.ok(state.status === "valid");
  const saved = Date.now();
  await home.client.expectOk("config.batch", { ops: [{ kind: "captain.set", patch: { model: "claude-second" } }], revision: state.revision! });
  const row = await home.client.waitRepository(from, OWN_KEY, (candidate) => candidate.sync.phase === "done" && candidate.sync.pushed && candidate.sync.at >= saved);
  assert.ok(row.sync.phase === "done" && row.sync.at - saved >= 1_000, "it waited");
  assert.match(configOf("spex"), /claude-second/);
  assert.doesNotMatch(configOf("spex"), /claude-here/);
  assert.deepEqual(started, [OWN_KEY], "one sync for both saves");

  from = home.client.mark();
  await home.client.expectOk("config.edit", { op: { kind: "playbook.add", playbookId: "code", roles: { coder: "dev.coder" } }, repository: key });
  await home.client.waitRepository(from, key, (candidate) => candidate.sync.phase === "done" && candidate.sync.pushed && candidate.sync.at >= saved);
  assert.match(configOf(projectBranch(key)), /coder: dev\.coder/);
  assert.deepEqual(started, [OWN_KEY, key]);
});

test("core-service-181: a config another computer sent changes the file and not what this computer runs", async (t) => {
  const bare = bareRepo();
  const home = await startHome("quiet-computer");
  t.after(() => home.stop());
  await connect(home, bare);
  for (const agentId of ["captain", "dev.coder"]) {
    await home.client.expectOk("config.edit", { op: { kind: "computer.agent.set", agentId, patch: { adapter: "codex", model: "codex-here" } } });
  }
  // Tuning Codex could not take: on the player, on its role, and on a role
  // the Captain stands in for, its player being undeclared.
  await peerPush(peerClone(bare, "spex"), (dir) => {
    const file = join(dir, "config", "playbook.config.yaml");
    writeFileSync(file, readFileSync(file, "utf8")
      .replaceAll("model: claude-test", "model: claude-sent")
      .replace("    model: claude-sent\n", "    model: claude-sent\n    ultracode: true\n")
      .replace("coder: dev.coder", "coder:\n        player: dev.coder\n        ultracode: true\n  review:\n    roles:\n      coder: dev.coder\n      reviewer:\n        player: dev.gone\n        ultracode: true"));
  });
  const row = await home.client.sync(OWN_KEY);
  assert.ok(row.sync.phase === "done" && row.sync.received === 1, JSON.stringify(row.sync));
  assert.match(readFileSync(home.configPath, "utf8"), /claude-sent/);
  const state = await home.client.expectOk("config.get", {});
  assert.ok(state.status === "valid", JSON.stringify(state));
  const here = { adapter: "codex", model: "codex-here" };
  assert.deepEqual([state.summary.captain, state.summary.players.find(({ id }) => id === "dev.coder")?.agent], [here, here]);
  const rolesOf = (id: string) => state.summary.playbooks.find((playbook) => playbook.id === id)?.roles;
  assert.deepEqual([rolesOf("code")?.coder, rolesOf("review")?.reviewer], [{ playerId: "dev.coder", display: "codex-here" }, { playerId: "dev.gone", display: "codex-here" }]);
  assert.deepEqual(state.summary.globalAgents, {
    captain: { adapter: "claude", model: "claude-sent" },
    "dev.coder": { adapter: "claude", model: "claude-sent", ultracode: true },
  });
});

test("space-160: a failure shows once and is tried again only in the next round", async (t) => {
  const first = await sent("quiet-fails");
  writeFileSync(join(first.clone, "notes.txt"), "to send\n");
  const hook = join(first.bare, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\necho no >&2\nexit 1\n", { mode: 0o755 });
  const log = join(mkdtempSync(join(scratch, "quiet-fails-")), "calls");
  const shim = holdingGit("never", { log });
  const calls = (command: string): number => readFileSync(log, "utf8").split("\n").filter((line) => line.includes(` ${command} `)).length;
  const home = await quietly("quiet-fails-again", 300, { dataDir: first.dataDir, project: false, env: { PATH: shim.path } });
  t.after(() => home.stop());
  const stopped = await home.client.waitRepository(0, first.key, (row) => row.sync.phase === "stopped");
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.step === "push", JSON.stringify(stopped.sync));
  const pushes = calls("push");
  await sleep(1_500);
  assert.equal(calls("push"), pushes);
  assert.equal(calls("ls-remote"), 1 + (pushes - 1), "listed once, and once more where a push was checked again");
  rmSync(hook);
  // The records repository itself out of reach: said on its own line.
  renameSync(first.bare, `${first.bare}-away`);
  const from = home.client.mark();
  await runTurn(home, first.key, "Offline");
  const failed = await home.client.waitRecords(from, (state) => state.repository?.check.phase === "failed");
  assert.ok(failed.repository?.check.phase === "failed" && failed.repository.check.command?.startsWith("git ls-remote "), JSON.stringify(failed.repository));
  assert.equal(repositoryOf(failed, first.key).sync.phase, "stopped", "the row says what it said");
  const listed = calls("ls-remote");
  await sleep(1_500);
  assert.equal(calls("ls-remote"), listed);
  renameSync(`${first.bare}-away`, first.bare);
  const later = home.client.mark();
  await runTurn(home, first.key, "Back");
  await home.client.waitRepository(later, first.key, (row) => row.sync.phase === "done");
});

test("space-160: the reader's own Sync, a change of repository and quitting take over from a quiet sync that hangs, which never says it was stopped", async (t) => {
  const first = await sent("quiet-yields");
  writeFileSync(join(first.clone, "notes.txt"), "to send\n");
  const shim = holdingGit("push --progress", {});
  shim.hold();
  const home = await quietly("quiet-yields-again", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: shim.path } });
  t.after(() => { shim.release(); return home.stop(); });
  await shim.held();
  const done = await home.client.sync(first.key);
  assert.ok(done.sync.phase === "done" && done.sync.pushed, JSON.stringify(done.sync));
  assert.ok(!home.client.messages.some((message) => message.type === "records.state" && message.state.repositories.some((row) => row.sync.phase === "stopped")));
  await home.stop();

  writeFileSync(join(first.clone, "notes.txt"), "again\n");
  const again = holdingGit("push --progress", {});
  again.hold();
  const other = await quietly("quiet-switch", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: again.path } });
  t.after(() => { again.release(); return other.stop(); });
  await again.held();
  const second = bareRepo();
  assert.deepEqual(await other.client.expectOk("records.connect", { url: second, confirmed: true }), { status: "connected" });
  await other.client.waitRepository(0, first.key, (row) => row.sync.phase === "done");
  assert.equal(git(second, "show", `${first.branch}:notes.txt`), "again");
  assert.equal(git(first.bare, "show", `${first.branch}:notes.txt`), "to send", "the former repository got none of it");
  await other.stop();

  writeFileSync(join(first.clone, "notes.txt"), "last\n");
  const last = holdingGit("push --progress", {});
  last.hold();
  const quitting = await quietly("quiet-quit", 60_000, { dataDir: first.dataDir, project: false, env: { PATH: last.path } });
  t.after(() => { last.release(); return quitting.stop(); });
  await last.held();
  const asked = Date.now();
  await quitting.stop();
  assert.ok(Date.now() - asked < 5_000, `it quit in ${Date.now() - asked} ms`);
});

test("space-160: a records repository that never answers holds up neither the start nor a client nor quitting, and nothing is sent at quit", async (t) => {
  const first = await sent("quiet-silent");
  const sockets = new Set<Socket>();
  const silent = createServer((socket) => { sockets.add(socket); socket.on("error", () => {}); });
  await new Promise<void>((resolveListen) => silent.listen(0, "127.0.0.1", resolveListen));
  t.after(() => { for (const socket of sockets) socket.destroy(); silent.close(); });
  pointAt(first, `http://127.0.0.1:${(silent.address() as AddressInfo).port}/records.git`);
  const asked = Date.now();
  const home = await quietly("quiet-silent-again", 60_000, { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  assert.ok(Date.now() - asked < 15_000);
  for (let i = 0; i < 400 && sockets.size === 0; i += 1) await sleep(25);
  assert.equal(sockets.size, 1, "the quiet sync reads the repository");
  await home.client.expectOk("project.list", {});
  await runTurn(home, first.key, "Work goes on");
  const quitting = Date.now();
  await home.stop();
  assert.ok(Date.now() - quitting < 5_000, `it quit in ${Date.now() - quitting} ms`);
  assert.ok(!git(first.bare, "ls-tree", "-r", "--name-only", first.branch).includes("sessions/"));
});

test("space-160: projects that settle together each sync once at a time, whatever rounds they begin", async (t) => {
  const bare = bareRepo();
  const home = await quietly("quiet-many", 100);
  t.after(() => home.stop());
  await connect(home, bare);
  const keys: string[] = [];
  for (const name of ["many-one", "many-two", "many-three"]) {
    const { key } = await addFolder(home, gitFolder(name));
    assert.equal((await firstSync(home, key)).sync.phase, "done");
    keys.push(key);
  }
  const running = new Set<string>();
  const overlaps: string[] = [];
  home.hooks.beforeStep = async ({ repository, step, at }) => {
    if (step !== "save" || at) return;
    if (running.has(repository)) overlaps.push(repository);
    running.add(repository);
    await sleep(150);
    running.delete(repository);
  };
  const ids = await Promise.all(keys.map(async (key) => { const id = await runTurn(home, key, "One"); return runTurn(home, key, "Two", id); }));
  const read = (key: string): string => git(bare, "ls-tree", "-r", "--name-only", projectBranch(key));
  for (let i = 0; i < 600 && !keys.every((key, at) => read(key).includes(ids[at]!)); i += 1) await sleep(50);
  for (const [at, key] of keys.entries()) {
    assert.ok(read(key).includes(ids[at]!), key);
    // Quiet at last, both sides are one.
    await home.client.waitRepository(0, key, (row) => row.sync.phase === "done");
  }
  await sleep(1_000);
  for (const key of keys) {
    const row = await home.client.repository(key);
    assert.deepEqual([row.sync.phase, row.ahead, row.behind, row.local.length], ["done", 0, 0, 0], JSON.stringify(row));
  }
  assert.deepEqual(overlaps, []);
});
