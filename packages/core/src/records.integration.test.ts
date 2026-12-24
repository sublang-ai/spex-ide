// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Core coverage of the records repository (space-37, space-39, space-51):
// real cores with substitute agents on scratch homes whose configuration
// lies in the global records, a bare repository standing in for the
// reader's Git repository, an isolated Git configuration through the
// core's environment, and a sleeping GIT_SSH_COMMAND for the transport
// limit and Stop. The sync loop over two homes owns a file of its own.

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { basename, join } from "node:path";
import { createSessionStore } from "@sublang/playbook/session-store";
import { WebSocket } from "ws";
import { seedHistorySession } from "./testing/demo.js";
import { FIRST_SEGMENT } from "./testing/session-storage.js";
import { Home } from "./home.js";
import type { RecordsState } from "./protocol.js";
import { clonePath, createRecordsHarness, OWN, OWN_KEY, ownClone, prefsOf, projectBranch, repositoryOf } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { scratch, git, bareRepo, gitFolder, addFolder, sleepingSsh, holdingGit, sleep, sleeperPid, hangingCompileSpawner, COMPILE_INPUT, startHome, runTurn, peerClone, peerPush, turnRecords, connect, pointAt, firstSync } = fixture;
test.after(() => fixture.dispose());

// ---------------------------------------------------------------------------
// space-37: the global records, local projects, and the first sync
// ---------------------------------------------------------------------------

test("space-37: a fresh home lists its global records alone, no records repository connected, and the git guidance without git", async (t) => {
  const home = await startHome("fresh", { project: false });
  t.after(() => home.stop());
  const state = await home.client.expectOk("records.get", {});
  assert.ok(state.git.ok);
  assert.equal(state.home, home.dataDir);
  assert.equal(state.repository, null, "no records repository");
  assert.deepEqual(state.repositories.map((repository) => repository.key), [OWN_KEY]);
  const own = state.repositories[0];
  assert.equal(own.name, OWN);
  assert.equal(own.own, true);
  assert.deepEqual([own.branch, own.suggestedBranch, own.lastSync, own.checkedAt], [null, null, null, null], "nothing to sync with yet");
  assert.equal(own.code, null);
  assert.equal(own.folder, null);
  assert.equal(own.sync.phase, "idle");
  assert.equal(own.mergePending, false);
  assert.equal(git(ownClone(home.dataDir), "symbolic-ref", "--short", "HEAD"), "spex");
  assert.ok(git(ownClone(home.dataDir), "ls-files").split("\n").includes("config/playbook.config.yaml"));
  const empty = mkdtempSync(join(scratch, "nogit-"));
  const bare = await startHome("nogit", { env: { PATH: empty }, project: false });
  t.after(() => bare.stop());
  const without = await bare.client.expectOk("records.get", {});
  assert.equal(without.git.ok, false);
  assert.match((without.git as { guidance: string }).guidance, /Git is not installed/);
  assert.equal(without.repository, null, "no records repository read without git");
});

test("space-37: a working folder added pairs with a spex repository on this computer only whose commits hold only portable files", async (t) => {
  const home = await startHome("init");
  t.after(() => home.stop());
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  const key = project.id;
  const clone = clonePath(home.dataDir, key);
  assert.equal(key, `${OWN}/${basename(home.projectDir)}-spex`);
  assert.deepEqual(project.repository, { key, name: `${basename(home.projectDir)}-spex` });
  const state = await home.client.expectOk("records.get", {});
  assert.deepEqual(state.repositories.map((repository) => repository.key).sort(), [OWN_KEY, key].sort());
  const row = repositoryOf(state, key);
  assert.deepEqual([row.branch, row.suggestedBranch], [null, projectBranch(key)], "on this computer only, its branch offered");
  assert.equal(row.own, false);
  assert.equal(row.folder, home.projectDir);
  assert.equal(git(home.projectDir, "rev-parse", "--is-inside-work-tree"), "true", "the project is already a Git repository");
  assert.equal(row.code, null, "the missing remote does not mean the folder is not a Git repository or has no other copies");
  assert.equal(row.sync.phase, "idle");
  // Its clone begins on `spex` with one commit of the managed rules and
  // project.json, under the fallback identity, its environment
  // requesting nothing, at the working folder's root,
  // never in the clone (space-32, storage-17, storage-6,
  // environments-26).
  assert.equal(git(clone, "symbolic-ref", "--short", "HEAD"), "spex");
  assert.equal(git(clone, "rev-list", "--count", "HEAD"), "1");
  assert.deepEqual(git(clone, "ls-files").split("\n"), [".gitattributes", ".gitignore", "project.json"]);
  assert.ok(existsSync(join(home.projectDir, "spex.yaml")) && existsSync(join(home.projectDir, "spex.lock")), "the environment stands in the working folder");
  assert.deepEqual(JSON.parse(readFileSync(join(clone, "project.json"), "utf8")), { format: 1, name: basename(home.projectDir), remote: null });
  assert.match(readFileSync(join(clone, ".gitignore"), "utf8"), /# BEGIN Spex managed storage rules/);
  assert.equal(git(clone, "log", "-1", "--format=%cn <%ce>"), `Spex <spex@${hostname()}>`);
  // Committed here is not shared: no records repository holds it (space-23).
  const mark = async (path: string) => (await home.client.expectOk("records.tree", { repository: key })).entries.find((entry) => entry.path === path)?.sync;
  assert.deepEqual([await mark("project.json"), await mark(".gitignore")], ["pending", "pending"]);
  // A turn, provider hints and a viewed marker: the sync commits the
  // session and nothing that stays on this device (space-12).
  const sessionId = await runTurn(home, key, "First work");
  assert.ok(existsSync(join(clone, "sessions", `${sessionId}.json`)), "the session lives in its project's clone");
  writeFileSync(join(clone, "sessions", `${sessionId}.hints.json`), "{}");
  await home.client.expectOk("session.viewed", { sessionId, turnId: 1 });
  await connect(home, bareRepo());
  const done = await firstSync(home, key);
  assert.equal(done.sync.phase, "done", JSON.stringify(done.sync));
  assert.deepEqual([await mark("project.json"), await mark("sessions"), await mark(".gitignore")], ["shared", "shared", "shared"], "what the first sync sent reads shared");
  assert.equal(done.code, null, "records sync succeeds while the project's code remote remains unconfigured");
  assert.ok((await home.client.expectOk("session.list", {})).some((session) => session.id === sessionId), "saved sessions remain listed with no code remote");
  assert.ok((await home.client.expectOk("history.get", { sessionId })).records.length > 0, "saved session history remains readable with no code remote");
  const tracked = git(clone, "ls-files").split("\n");
  assert.ok(tracked.includes(`sessions/${sessionId}.json`) && tracked.includes(`sessions/${sessionId}.replay/${FIRST_SEGMENT}`));
  // The environment's lock is the one tracked `.lock` (storage-1).
  for (const file of tracked.filter((path) => path !== "spex.lock")) assert.doesNotMatch(file, /\.hints\.json$|\.lock|^\.spex-/, `must not track ${file}`);
  assert.equal(prefsOf(home.dataDir)[`viewed:${sessionId}`], 1, "the viewed marker stays in this device's preferences");
  assert.match(git(clone, "log", "-1", "--format=%s"), /^Sync from /);
  assert.equal(git(clone, "log", "-1", "--format=%cn <%ce>"), `Spex <spex@${hostname()}>`);
});

test("space-37, space-156: connecting names one records repository, its address kept once, and refuses malformed, credentialed and unprotected ones", async (t) => {
  const log = join(scratch, "connect-calls");
  const home = await startHome("connect", { env: { PATH: holdingGit("never", { log }).path } });
  t.after(() => home.stop());
  const read = (): number => readFileSync(log, "utf8").split("\n").filter((line) => line.includes("ls-remote")).length;
  const { key, clone } = await addFolder(home, home.projectDir);
  await home.client.expectError("records.refresh", {}, "invalid_request", /^Connect a records repository first$/);
  await home.client.expectError("records.sync", { repository: key }, "invalid_request", /^Connect a records repository first$/);
  await home.client.expectError("records.sync", { repository: "tester/nowhere-spex" }, "not_found", /^nowhere is not on this computer — Refresh, then Retry$/);
  const bare = bareRepo();
  const own = await connect(home, bare);
  assert.ok(own.sync.phase === "done" && own.sync.pushed, "the global records sync at once");
  assert.equal(own.branch, "spex");
  assert.deepEqual(git(bare, "for-each-ref", "--format=%(refname)").split("\n"), ["refs/heads/spex"], "one branch, no tag");
  const global = ownClone(home.dataDir);
  const named = (dir: string) => git(dir, "config", "--local", "--list").split("\n").filter((line) => /^(remote|branch|spex)[.]/.test(line));
  assert.deepEqual(named(global), [`remote.records.url=${bare}`], "the address, and no upstream or refspec");
  let state = await home.client.expectOk("records.get", {});
  assert.deepEqual([state.repository?.url, state.repository?.check.phase, typeof state.repository?.checkedAt], [bare, "idle", "number"]);
  assert.equal(repositoryOf(state, key).branch, null, "the project stays on this computer");
  await home.client.expectError("records.sync", { repository: key }, "invalid_request");
  const reads = read();
  assert.ok(reads > 0);
  for (const [url, pattern] of [["  ", /malformed/], ["git@example.com:a b.git", /malformed/], ["--upload-pack=x@example.com:x.git", /malformed/], ["records.git", /^The address is malformed: use https:\/\/, ssh:\/\/, git@host:path or an absolute local path$/], ["https://user:secret@example.com/x.git", /credential/], ["http://example.com/x.git", /^http:\/\/ sends your records unprotected/],
    ["git://127.0.0.1:1/x.git", /^git:\/\/ sends your records unprotected — use the https:\/\/ or SSH address$/], ["ftp://example.com/x.git", /^The address is malformed/], ["foo://example.com/x.git", /^The address is malformed/],
    ["git@-oProxyCommand=x:path", /^The address is malformed/], ["ssh://-oProxyCommand=x/path", /^The address is malformed/], ["https://example.com/x.git?private_token=s3cret", /^The address carries more than the repository — remove everything from the \? or # on$/]] as const) {
    await home.client.expectError("records.connect", { url }, "invalid_request", pattern);
    assert.deepEqual(named(global), [`remote.records.url=${bare}`], `unchanged after ${JSON.stringify(url)}`);
  }
  assert.equal(read(), reads, "each refused before Git ran");
  // One that does not answer is refused with a command to run, and
  // changes nothing.
  const missing = join(scratch, "no-such-repository.git");
  const unread = await home.client.command("records.connect", { url: missing, confirmed: true });
  assert.ok(!unread.ok && unread.error.code === "invalid_request", JSON.stringify(unread));
  assert.deepEqual(unread.error.details, { command: `git ls-remote ${missing}` });
  assert.deepEqual(named(global), [`remote.records.url=${bare}`]);
  // The project's clone names its branch alone, and no address.
  const synced = await firstSync(home, key);
  assert.equal(synced.sync.phase, "done", JSON.stringify(synced.sync));
  assert.equal(synced.branch, projectBranch(key));
  assert.deepEqual(named(clone), [`spex.recordsbranch=${projectBranch(key)}`]);
  assert.equal(git(clone, "rev-parse", "refs/remotes/records/spex"), git(bare, "rev-parse", projectBranch(key)));
  // Connecting the same address again asks nothing and syncs.
  assert.deepEqual(await home.client.expectOk("records.connect", { url: bare }), { status: "connected" });
  // Disconnect forgets the address alone.
  const heads = git(bare, "for-each-ref");
  state = await home.client.expectOk("records.disconnect", {});
  assert.equal(state.repository, null);
  assert.deepEqual(named(global), []);
  assert.deepEqual(named(clone), [`spex.recordsbranch=${projectBranch(key)}`], "the project keeps its branch");
  assert.equal(git(bare, "for-each-ref"), heads, "nothing at the repository changes");
  await home.client.expectError("records.sync", { repository: key }, "invalid_request", /^Connect a records repository first$/);
  // Connected again, the project syncs with the branch it kept.
  await home.client.expectOk("records.connect", { url: bare, confirmed: true });
  assert.equal((await home.client.sync(key)).sync.phase, "done");
});

test("space-5, space-156: connecting asks before a repository of other content and before uploading projects to another one, which starts each from nothing held", async (t) => {
  const home = await startHome("connect-confirm");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const first = bareRepo();
  assert.deepEqual(await home.client.expectOk("records.connect", { url: first }), { status: "connected" }, "an empty repository asks nothing");
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const held = git(clone, "rev-parse", "refs/remotes/records/spex");
  // Another repository, holding someone's code.
  const second = bareRepo();
  const code = gitFolder("someones-code");
  git(code, "-c", "user.name=Someone", "-c", "user.email=someone@example.test", "commit", "-q", "--allow-empty", "-m", "Their code");
  git(code, "push", "-q", second, "HEAD:refs/heads/main");
  assert.deepEqual(await home.client.expectOk("records.connect", { url: second }), {
    status: "confirm", reasons: [{ kind: "other_content", branches: ["main"] }, { kind: "uploads", projects: 1 }],
  });
  assert.equal(git(ownClone(home.dataDir), "config", "remote.records.url"), first, "asked, nothing is written");
  assert.equal(git(clone, "rev-parse", "refs/remotes/records/spex"), held);
  // Confirmed, every project is uploaded, each under the branch it kept
  // and from nothing it held of the former repository.
  let before = "";
  home.hooks.beforeStep = ({ repository, step }) => { if (repository === key && step === "save") before = git(clone, "for-each-ref", "refs/remotes"); };
  const asked = Date.now();
  await connect(home, second);
  const uploaded = await home.client.waitRepository(0, key, (row) => row.sync.phase === "done" && row.sync.pushed && row.sync.at >= asked);
  assert.equal(before, "");
  assert.equal(uploaded.branch, projectBranch(key));
  assert.ok(uploaded.sync.phase === "done" && uploaded.sync.pushed && uploaded.sync.received === 0, JSON.stringify(uploaded.sync));
  assert.equal(git(second, "rev-parse", projectBranch(key)), git(clone, "rev-parse", "spex"));
  assert.equal(git(second, "rev-parse", "main"), git(code, "rev-parse", "HEAD"), "their branch is untouched");
  assert.equal(git(first, "rev-parse", projectBranch(key)), held, "and so is the former repository");
});

test("space-37, space-22, storage-5: a project's first sync pushes its branch and records its last sync, which a restart reads again and another repository clears", async (t) => {
  const home = await startHome("first-push");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  await runTurn(home, key, "Push me");
  const bare = bareRepo();
  await connect(home, bare);
  const branch = projectBranch(key);
  const done = await firstSync(home, key);
  assert.equal(done.sync.phase, "done", JSON.stringify(done.sync));
  assert.ok(done.sync.phase === "done" && done.sync.pushed);
  assert.ok(done.sync.phase === "done" && done.sync.sent > 0);
  assert.equal(git(bare, "rev-parse", branch), git(clone, "rev-parse", "spex"));
  assert.deepEqual([done.branch, done.ahead, done.behind], [branch, 0, 0]);
  const last = prefsOf(home.dataDir)[`records:${key}:last`] as { at: number; sent: number; received: number };
  assert.equal(typeof last.at, "number");
  assert.equal(last.sent, done.sync.phase === "done" ? done.sync.sent : -1);
  assert.deepEqual(done.lastSync, last);
  assert.deepEqual(done.local, []);
  assert.equal(git(clone, "status", "--porcelain"), "", "nothing of the sync stands uncommitted");
  const again = await home.client.sync(key);
  assert.ok(again.sync.phase === "done" && !again.sync.pushed && again.sync.sent === 0 && again.sync.received === 0, JSON.stringify(again.sync));
  // A restarted core holds no check but still reports the last sync; a
  // different records repository clears it.
  await home.stop();
  const restarted = await startHome("first-push-restart", { dataDir: home.dataDir, project: false });
  t.after(() => restarted.stop());
  const reread = await restarted.client.repository(key);
  assert.equal(reread.checkedAt, null);
  assert.deepEqual([reread.lastSync, reread.branch, reread.ahead, reread.behind], [again.lastSync, branch, 0, 0]);
  // Held at its first step there, the project has no last sync.
  let release = (): void => {};
  const held = new Promise<void>((resolveHeld) => { release = resolveHeld; });
  restarted.hooks.beforeStep = ({ repository }) => (repository === key ? held : undefined);
  t.after(() => release());
  await connect(restarted, bareRepo());
  assert.equal((await restarted.client.repository(key)).lastSync, null);
  assert.equal(prefsOf(home.dataDir)[`records:${key}:last`], undefined);
  release();
});

test("space-157: a project's branch is named once by the reader, is one project's alone, and follows its name's letters and digits", async (t) => {
  const home = await startHome("branches", { project: false });
  t.after(() => home.stop());
  const bare = bareRepo();
  await connect(home, bare);
  const { key, clone } = await addFolder(home, gitFolder("Ünïcode 项目 No.7"));
  assert.equal((await home.client.repository(key)).suggestedBranch, "project/ünïcode-项目-no-7");
  for (const name of ["main", "spex", "project/", "project/two words", "project/a..b", "refs/heads/x"]) {
    await home.client.expectError("records.sync", { repository: key, branch: { name, existing: false } }, "invalid_request");
  }
  const done = await firstSync(home, key, { branch: "project/ünïcode-项目-no-7" });
  assert.equal(done.sync.phase, "done", JSON.stringify(done.sync));
  assert.equal(git(bare, "rev-parse", "refs/heads/project/ünïcode-项目-no-7"), git(clone, "rev-parse", "spex"));
  assert.doesNotMatch(git(clone, "for-each-ref", "--format=%(refname)"), /project/, "the name becomes no local ref");
  await home.client.expectError("records.sync", { repository: key, branch: { name: "project/other", existing: false } }, "invalid_request");
  // A second project can take neither that branch nor one the repository holds as new.
  const second = await addFolder(home, gitFolder("second"));
  await home.client.expectError("records.sync", { repository: second.key, branch: { name: "project/ünïcode-项目-no-7", existing: true } }, "invalid_request", /No\.7|no-7/i);
});

test("space-157: a branch deleted at the records repository is never made again quietly: the reader stops syncing or pushes it again", async (t) => {
  const home = await startHome("removed");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const bare = bareRepo();
  await connect(home, bare);
  const branch = projectBranch(key);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  git(bare, "update-ref", "-d", `refs/heads/${branch}`);
  assert.equal((await home.client.sync(key)).sync.phase, "removed");
  assert.equal((await home.client.sync(key)).sync.phase, "removed", "a plain Sync asks again");
  assert.equal(git(bare, "for-each-ref", "--format=%(refname:short)"), "spex");
  const pushed = await home.client.sync(key, { pushAgain: true });
  assert.ok(pushed.sync.phase === "done" && pushed.sync.pushed, JSON.stringify(pushed.sync));
  assert.equal(git(bare, "rev-parse", branch), git(clone, "rev-parse", "spex"));
  // A Refresh finds it gone as well.
  git(bare, "update-ref", "-d", `refs/heads/${branch}`);
  assert.equal(repositoryOf(await home.client.refresh(), key).sync.phase, "removed");
  const head = git(clone, "rev-parse", "spex");
  const stopped = repositoryOf(await home.client.expectOk("records.stop", { repository: key }), key);
  assert.deepEqual([stopped.branch, stopped.sync.phase, stopped.lastSync], [null, "idle", null]);
  assert.equal(git(clone, "rev-parse", "spex"), head, "the records here stand");
  assert.equal(git(clone, "for-each-ref", "refs/remotes"), "");
  // Stopped with its branch standing, both copies stay, and the project
  // is listed among those the repository holds.
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const state = await home.client.expectOk("records.stop", { repository: key });
  assert.deepEqual(state.elsewhere, [{ branch, name: branch.slice("project/".length) }]);
  assert.equal(git(bare, "rev-parse", branch), head);
  await home.client.expectError("records.stop", { repository: OWN_KEY }, "invalid_request", /Disconnect/);
  // As a new branch it is refused, the name standing there; as that very
  // project it takes up where it was.
  const existing = await firstSync(home, key, { existing: true });
  assert.ok(existing.sync.phase === "done" && !existing.sync.pushed, JSON.stringify(existing.sync));
});

/** Release a lease in a test's cleanup: one already gone with its clone
 * — a removal that went through — answers ENOENT, which must not replace
 * the failed assertion that let it go through. */
async function releaseLease(lease: { release(): Promise<unknown> } | undefined): Promise<void> {
  try { await lease?.release(); }
  catch (error) {
    const gone = (error as NodeJS.ErrnoException).code === "ENOENT" || ((error as { cause?: NodeJS.ErrnoException }).cause)?.code === "ENOENT";
    if (!gone) throw error;
  }
}

test("space-37: a running compile and an out-of-band lease refuse no sync", async (t) => {
  const home = await startHome("unrefused", { env: { SPEX_SLC: "fake-slc" }, extra: { compileSpawner: hangingCompileSpawner() } });
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const sessionId = await runTurn(home, key, "Settle first");
  await connect(home, bareRepo());
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const synced = async (why: string): Promise<void> => {
    const done = await home.client.sync(key);
    assert.equal(done.sync.phase, "done", `${why}: ${JSON.stringify(done.sync)}`);
  };
  // A running compile belongs to the project whose working folder holds
  // its spec package (environments-10): it refuses no sync (space-21).
  const compile = home.client.command("compile.run", { ...COMPILE_INPUT, projectId: key });
  await home.client.waitFor((m) => m.type === "compile.progress" && m.line === "slc: working");
  await synced("a compile refuses no sync");
  // A management lease taken out of band: the sync, which writes no
  // session here, proceeds (space-11).
  const shared = createSessionStore({ sessionsDir: join(clone, "sessions") });
  await shared.prepare();
  const lease = await shared.acquireManagement(sessionId);
  try { await synced("a lease refuses no sync"); }
  finally { await releaseLease(lease); }
  await home.client.expectOk("compile.abort", { playbookId: "demo" });
  await compile;
});

test("projects-33: a removal is refused at its own instant by a session's lease alone, a clone gone while its leasing waits is a change, and released it completes beside a compile", async (t) => {
  const home = await startHome("removal", { env: { SPEX_SLC: "fake-slc" }, extra: { compileSpawner: hangingCompileSpawner() } });
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const sessionId = await runTurn(home, key, "Settle first");
  const compile = home.client.command("compile.run", { ...COMPILE_INPUT, projectId: key });
  await home.client.waitFor((m) => m.type === "compile.progress" && m.line === "slc: working");
  // A management lease taken out of band refuses the removal, which would
  // delete it, at its own instant (projects-10).
  const shared = createSessionStore({ sessionsDir: join(clone, "sessions") });
  await shared.prepare();
  const lease = await shared.acquireManagement(sessionId);
  try {
    await home.client.expectError("project.remove", { projectId: key, confirm: true }, "busy", /running turn/);
    assert.ok(existsSync(clone), "nothing is deleted under a held lease");
  } finally { await releaseLease(lease); }
  // A session standing only as a live writer's lease, before any record,
  // refuses it as well.
  const leaseOnly = await shared.acquireManagement(randomUUID());
  try {
    await home.client.expectError("project.remove", { projectId: key, confirm: true }, "busy", /running turn/);
    assert.ok(existsSync(clone), "nothing is deleted under a lease-only session");
  } finally { await releaseLease(leaseOnly); }
  // A session appearing while the removal takes its leases is refused at
  // its final check as changed meanwhile.
  const repositoryOfStore = (): { store: typeof shared } => (Reflect.get(home.service, "store") as { repository(key: string): { store: typeof shared } }).repository(key);
  let repository = repositoryOfStore();
  let sessions = repository.store;
  let entered!: () => void, release!: () => void;
  const leasing = new Promise<void>((resolve) => { entered = resolve; });
  const barrier = new Promise<void>((resolve) => { release = resolve; });
  repository.store = { ...sessions, acquireManagement: async (id: string) => {
    const held = await sessions.acquireManagement(id);
    entered(); await barrier;
    return held;
  } };
  let appeared: Awaited<ReturnType<typeof shared.acquireManagement>> | undefined;
  try {
    const removal = home.client.expectError("project.remove", { projectId: key, confirm: true }, "conflict", /changed meanwhile/);
    await Promise.race([leasing, removal]);
    appeared = await shared.acquireManagement(randomUUID());
    release();
    await removal;
  } finally {
    release();
    repository.store = sessions;
    await releaseLease(appeared);
  }
  assert.ok(existsSync(clone), "the clone stands after the conflict");
  // The clone moved away while the removal's leasing waits before the
  // real acquisition: the removal is a change, never a running turn, and
  // the acquisition makes nothing where the clone stood.
  const away = `${clone}.away`;
  const pausing = new Promise<void>((resolve) => { entered = resolve; });
  const paused = new Promise<void>((resolve) => { release = resolve; });
  repository.store = { ...sessions, acquireManagement: async (id: string) => {
    entered(); await paused;
    return sessions.acquireManagement(id);
  } };
  try {
    const removal = home.client.expectError("project.remove", { projectId: key, confirm: true }, "conflict", /changed meanwhile/);
    await Promise.race([pausing, removal]);
    renameSync(clone, away);
    release();
    await removal;
    assert.ok(!existsSync(clone), "nothing is made where the clone stood");
    assert.ok(existsSync(join(away, "sessions", `${sessionId}.json`)), "the moved clone keeps its session");
  } finally {
    release();
    repository.store = sessions;
    if (existsSync(away) && !existsSync(clone)) renameSync(away, clone);
  }
  // The store reads the clone where it stands again, by a new handle.
  repository = repositoryOfStore();
  sessions = repository.store;
  // The home file going while the removal takes its leases refuses it at
  // its final check too; the file is not written back.
  const homeFile = Home.file(home.dataDir);
  const homeBytes = readFileSync(homeFile);
  const leasingAgain = new Promise<void>((resolve) => { entered = resolve; });
  const barrierAgain = new Promise<void>((resolve) => { release = resolve; });
  repository.store = { ...sessions, acquireManagement: async (id: string) => {
    const held = await sessions.acquireManagement(id);
    entered(); await barrierAgain;
    return held;
  } };
  try {
    const removal = home.client.expectError("project.remove", { projectId: key, confirm: true }, "invalid_request", /home\.yaml changed meanwhile; retry/);
    await Promise.race([leasingAgain, removal]);
    rmSync(homeFile);
    release();
    await removal;
    assert.ok(!existsSync(homeFile), "the home file is not written back from memory");
  } finally {
    release();
    repository.store = sessions;
    writeFileSync(homeFile, homeBytes);
  }
  assert.ok(existsSync(clone), "the clone stands after the home refusal");
  // Released, the removal runs with the compile still running: it waits
  // for no other work.
  assert.equal(await home.client.expectOk("project.remove", { projectId: key, confirm: true }), null);
  assert.ok(!existsSync(clone), "the clone is gone");
  await home.client.expectOk("compile.abort", { playbookId: "demo" });
  await compile;
});

test("space-37: while a check runs, writes beneath that clone are admitted, a second Sync joins it, and Stop ends the child", async (t) => {
  const { script, pidFile } = sleepingSsh();
  const home = await startHome("unrefused-check", { env: { GIT_SSH_COMMAND: script }, extra: { recordsTransportTimeoutMs: 60_000 } });
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const sessionId = await runTurn(home, key, "Beside the check");
  pointAt(home, "ssh://localhost/x");
  const before = git(clone, "rev-parse", "HEAD");
  await home.client.expectOk("intent.queue", { projectId: key, text: "Saved by the sync" });
  const from = home.client.mark();
  assert.deepEqual(await home.client.expectOk("records.sync", { repository: key, branch: { name: projectBranch(key), existing: false } }), { accepted: true });
  // Stop is offered once the step's Git child runs (space-16).
  const running = await home.client.waitRepository(from, key, (repository) => repository.sync.phase === "running" && repository.sync.step === "check" && repository.sync.cancelable);
  assert.ok(running.sync.phase === "running" && running.sync.cancelable);
  // Nothing beneath the clone is refused (space-21): a turn, a viewed
  // marker, an intent, a pairing and a settings edit all land, the
  // runtime's own rules alone deciding the turn.
  await runTurn(home, key, "Admitted beside the check", sessionId);
  await home.client.expectOk("session.viewed", { sessionId, turnId: 1 });
  const queued = await home.client.expectOk("intent.queue", { projectId: key, text: "Admitted beside the check" });
  assert.ok(existsSync(join(clone, "intents", `${queued.id}.json`)), "the intent is written");
  await home.client.expectOk("project.rebind", { projectId: key, path: home.projectDir });
  await home.client.expectOk("config.edit", { op: { kind: "captain.set", patch: { model: "claude-test-edited" } } });
  // A second Sync joins the running one rather than being refused.
  assert.deepEqual(await home.client.expectOk("records.sync", { repository: key }), { accepted: true });
  const pid = await sleeperPid(pidFile);
  assert.deepEqual(await home.client.expectOk("records.cancel", { repository: key }), { stopped: true });
  const after = await home.client.waitRepository(from, key, (repository) => repository.sync.phase === "stopped");
  assert.ok(after.sync.phase === "stopped" && after.sync.step === "check" && after.sync.cause === "stopped", JSON.stringify(after.sync));
  assert.ok(after.sync.phase === "stopped" && after.sync.retry);
  assert.notEqual(git(clone, "rev-parse", "HEAD"), before, "the Save commit stands");
  assert.match(git(clone, "log", "-1", "--format=%s"), /^Sync from /);
  for (let i = 0; i < 100; i += 1) {
    try { process.kill(pid, 0); await sleep(50); } catch { break; }
  }
  assert.throws(() => process.kill(pid, 0), "the sleeping child is gone");
  assert.deepEqual(await home.client.expectOk("records.cancel", { repository: key }), { stopped: false });
});

test("space-37: a Sync asked while a Refresh fetches the clone's branch makes no Save commit until that fetch ends, then saves and completes", async (t) => {
  // The Refresh's fetch, held inside Git before it runs.
  const shim = holdingGit("fetch");
  const home = await startHome("follows-refresh", { env: { PATH: shim.path } });
  t.after(() => { shim.release(); return home.stop(); });
  const { key, clone } = await addFolder(home, home.projectDir);
  const bare = bareRepo();
  const branch = projectBranch(key);
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  await peerPush(peerClone(bare, branch), (dir) => { writeFileSync(join(dir, "from-peer.txt"), "peer\n"); });
  const queued = await home.client.expectOk("intent.queue", { projectId: key, text: "Saved once the fetch ends" });
  const before = git(clone, "rev-parse", "HEAD");
  shim.hold();
  const from = home.client.mark();
  assert.deepEqual(await home.client.expectOk("records.refresh", {}), { accepted: true });
  await shim.held();
  // The Sync follows the fetch (space-21): accepted at once, and through
  // a bounded watch from that reply no Save lands and no step begins.
  assert.deepEqual(await home.client.expectOk("records.sync", { repository: key }), { accepted: true });
  const accepted = Date.now();
  while (Date.now() - accepted < 3_000) {
    assert.equal(git(clone, "rev-parse", "HEAD"), before, "no Save commit while the fetch stands");
    const syncing = home.client.messages.slice(from).some((message) => message.type === "records.state" && message.state.repositories.some((repository) => repository.key === key && repository.sync.phase === "running"));
    assert.equal(syncing, false, "the sync has not begun while the fetch runs");
    await sleep(100);
  }
  shim.release();
  const done = await home.client.waitRepository(from, key, (repository) => (repository.sync.phase === "done" && repository.sync.at > accepted) || repository.sync.phase === "stopped");
  assert.ok(done.sync.phase === "done" && done.sync.received === 1, JSON.stringify(done.sync));
  assert.ok(git(clone, "ls-files").split("\n").includes(`intents/${queued.id}.json`));
  assert.equal(git(bare, "rev-parse", branch), git(clone, "rev-parse", "spex"));
});

test("space-8: Refresh reads the records repository once for every clone, lists projects held elsewhere, and says why it failed", async (t) => {
  const home = await startHome("refresh");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const bare = bareRepo();
  const branch = projectBranch(key);
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  await peerPush(peerClone(bare, branch), (dir) => { writeFileSync(join(dir, "from-peer.txt"), "peer\n"); });
  git(bare, "update-ref", "refs/heads/project/other-work", "spex");
  const head = git(clone, "rev-parse", "HEAD");
  const state = await home.client.refresh();
  const row = repositoryOf(state, key);
  assert.deepEqual([row.ahead, row.behind], [0, 1]);
  assert.deepEqual(row.incoming.map((unit) => unit.label), ["from-peer.txt"]);
  assert.equal(git(clone, "rev-parse", "HEAD"), head, "nothing here changes");
  assert.deepEqual(state.elsewhere, [{ branch: "project/other-work", name: "other-work" }]);
  const moved = `${bare}-moved`;
  renameSync(bare, moved);
  const failed = await home.client.refresh();
  assert.ok(failed.repository?.check.phase === "failed" && failed.repository.check.command === `git ls-remote ${bare}`, JSON.stringify(failed.repository));
  assert.equal(failed.repository?.checkedAt, state.repository?.checkedAt, "what was last read stands, with its time");
  assert.equal(repositoryOf(failed, key).behind, 1);
  renameSync(moved, bare);
  assert.equal((await home.client.refresh()).repository?.check.phase, "idle");
});

test("space-37: a MERGE_HEAD planted in a clone reads as a pending merge and refuses its sync", async (t) => {
  const first = await startHome("merge");
  const { key, clone } = await addFolder(first, first.projectDir);
  await first.stop();
  writeFileSync(join(clone, ".git", "MERGE_HEAD"), `${git(clone, "rev-parse", "HEAD")}\n`);
  const home = await startHome("merge-again", { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  const state = await home.client.expectOk("records.get", {});
  assert.equal(repositoryOf(state, key).mergePending, true);
  assert.equal(repositoryOf(state, OWN_KEY).mergePending, false);
  assert.ok(state.diagnostics.some((d) => d.file === `workspace/${key}/.git/MERGE_HEAD` && /merge is pending/.test(d.reason) && !d.blocking), JSON.stringify(state.diagnostics));
  await connect(home, bareRepo());
  await home.client.expectError("records.sync", { repository: key, branch: { name: projectBranch(key), existing: false } }, "invalid_request", /Finish or abort the merge/);
});

// ---------------------------------------------------------------------------
// space-39: listings and the explorer
// ---------------------------------------------------------------------------

const PROJECT_CONFIG = "playbooks:\n  code:\n    roles:\n      coder: dev.coder\n";
const PEER_CONFIG = "playbooks:\n  review:\n    roles:\n      reviewer: dev.reviewer\n";


test("space-37: a blocking diagnostic of one clone's session refuses that clone's sync alone, a clone whose path prefixes it admitted", async (t) => {
  const first = await startHome("blocking-scope", { project: false });
  const short = await addFolder(first, gitFolder("scope"));
  const long = await addFolder(first, gitFolder("scope-spex-b"));
  assert.ok(long.clone.startsWith(short.clone), "one clone's path is a string prefix of the other's");
  await first.stop();
  const damaged = join(long.clone, "sessions", `${randomUUID()}.json`);
  writeFileSync(damaged, "{ not a manifest", { mode: 0o600 });
  const home = await startHome("blocking-scope-again", { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  const state = await home.client.expectOk("records.get", {});
  assert.ok(state.diagnostics.some((d) => d.blocking && d.file.endsWith(basename(damaged))), JSON.stringify(state.diagnostics));
  await connect(home, bareRepo());
  const admitted = await firstSync(home, short.key);
  assert.equal(admitted.sync.phase, "done", JSON.stringify(admitted.sync));
  await home.client.expectError("records.sync", { repository: long.key, branch: { name: projectBranch(long.key), existing: false } }, "invalid_request", new RegExp(basename(damaged)));
});

test("space-39: local changes of every unit kind list in order, incoming units after a peer pushes, diffs, and the explorer", async (t) => {
  const bare = bareRepo();
  const home = await startHome("explorer");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const name = basename(home.projectDir);
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  // A directory of a tracked kind holding nothing yet — intents/ before the
  // first queued intent — is not yet shared, never "Stays here" (space-23).
  mkdirSync(join(clone, "intents"), { recursive: true });
  const vacantIntents = (await home.client.expectOk("records.tree", { repository: key })).entries.find((e) => e.path === "intents");
  assert.equal(vacantIntents?.kind, "dir");
  assert.equal(vacantIntents?.family, "intents");
  assert.equal(vacantIntents?.count, 0);
  assert.equal(vacantIntents?.sync, "pending");
  assert.deepEqual(repositoryOf(await home.client.expectOk("records.get", {}), key).local, []);
  // Local changes of every unit kind.
  const sessionId = await runTurn(home, key, "Fix the login redirect");
  const intent = await home.client.expectOk("intent.queue", { projectId: key, text: "Ship the parser\nwith its tests" });
  mkdirSync(join(clone, "authoring"), { recursive: true });
  writeFileSync(join(clone, "authoring", "triage.json"), JSON.stringify({ format: 1, id: "triage", createdAt: 1, touchedAt: 2, package: "spex-packages/triage", queued: [{ text: "Draft a triage workflow" }], failures: 0 }));
  writeFileSync(join(clone, "authoring", "triage.records.jsonl"), "");
  writeFileSync(join(clone, "spex.yaml"), "format: 1\nrequests:\n  - builtin\n");
  writeFileSync(join(clone, "spex.lock"), "format: 1\n");
  mkdirSync(join(clone, "config"), { recursive: true });
  writeFileSync(join(clone, "config", "playbook.config.yaml"), PROJECT_CONFIG);
  writeFileSync(join(clone, "project.json"), JSON.stringify({ format: 1, name, remote: "git@example.com:acme/app.git" }));
  writeFileSync(join(clone, ".gitignore"), `${readFileSync(join(clone, ".gitignore"), "utf8")}# authored\n/scratch/\n`);
  writeFileSync(join(clone, "notes.txt"), "stray\n");
  // A spec package's folder: one row with every file under it.
  mkdirSync(join(clone, "mine", "notes", "skills", "notes"), { recursive: true });
  writeFileSync(join(clone, "mine", "notes", "meta.yaml"), "format: 3\norg: tester\nname: notes\nversion: 0.1.0\nmain: [skills/notes]\n");
  writeFileSync(join(clone, "mine", "notes", "skills", "notes", "SKILL.md"), "---\nname: notes\ndescription: Notes.\n---\n");
  const listed = await home.client.repository(key);
  assert.equal(listed.code, "git@example.com:acme/app.git", "the row shows the code remote the records name");
  const local = listed.local;
  assert.deepEqual(local.map((u) => u.kind), ["session", "intent", "authoring", "environment", "settings", "code", "rules", "other", "other"], JSON.stringify(local));
  const [session, queued, authoring, environment, settings, code, rules, folder, other] = local;
  assert.equal(session.label, "Fix the login redirect");
  assert.equal(session.change, "new");
  assert.equal(session.sessionId, sessionId);
  assert.match(session.detail ?? "", /1 turn/);
  assert.equal(session.diff, false);
  assert.equal(queued.label, "Ship the parser", "an intent by its text's first line");
  assert.equal(queued.intentId, intent.id);
  assert.equal(queued.change, "new");
  assert.equal(queued.diff, false);
  assert.equal(authoring.label, "Draft a triage workflow");
  assert.equal(authoring.unit, "authoring/triage");
  assert.equal(authoring.diff, false);
  assert.equal(environment.label, "Spec packages changed");
  assert.equal(environment.unit, "environment");
  assert.equal(environment.detail, "spex.lock, spex.yaml");
  assert.equal(environment.diff, true);
  assert.equal(settings.label, "Settings changed");
  assert.equal(settings.change, "new");
  assert.equal(settings.diff, true);
  assert.equal(code.label, "Code remote changed");
  assert.equal(code.change, "updated");
  assert.equal(rules.label, "Sync rules updated");
  assert.equal(rules.unit, ".gitignore");
  assert.equal(folder.label, "mine/notes/");
  assert.equal(folder.unit, "mine/notes/");
  assert.equal(folder.change, "new");
  assert.deepEqual(folder.paths, ["mine/notes/meta.yaml", "mine/notes/skills/notes/SKILL.md"]);
  assert.equal(other.label, "notes.txt");
  assert.equal(other.change, "new");
  // A peer pushes: a differing configuration, a new session and an intent.
  const peer = peerClone(bare, projectBranch(key));
  const peerSession = randomUUID();
  const peerIntent = randomUUID();
  await peerPush(peer, async (dir) => {
    mkdirSync(join(dir, "config"), { recursive: true });
    writeFileSync(join(dir, "config", "playbook.config.yaml"), PEER_CONFIG);
    mkdirSync(join(dir, "sessions"), { recursive: true, mode: 0o700 });
    await seedHistorySession(join(dir, "sessions"), home.projectDir, turnRecords("Peer's session", 1), peerSession);
    mkdirSync(join(dir, "intents"), { recursive: true });
    writeFileSync(join(dir, "intents", `${peerIntent}.json`), JSON.stringify({ format: 1, id: peerIntent, text: "Review the parser", createdAt: 1 }));
  });
  const line = repositoryOf(await home.client.refresh(), key);
  assert.deepEqual([line.ahead, line.behind], [0, 1]);
  assert.deepEqual(line.incoming.map((u) => u.kind), ["session", "intent"], JSON.stringify(line.incoming));
  assert.equal(line.incoming[0].label, "Peer's session");
  assert.equal(line.incoming[0].change, "new");
  assert.equal(line.incoming[1].label, "Review the parser");
  assert.equal(line.incoming[1].intentId, peerIntent);
  assert.deepEqual(line.conflicts.map((c) => c.unit.unit), ["config/playbook.config.yaml"]);
  assert.ok(line.conflicts[0].mine.diff && line.conflicts[0].remote.diff);
  assert.deepEqual(line.local.map((u) => u.kind), ["session", "intent", "authoring", "environment", "code", "rules", "other", "other"]);
  const mine = await home.client.expectOk("records.diff", { repository: key, unit: "config/playbook.config.yaml", path: "config/playbook.config.yaml", side: "mine" });
  assert.match(mine.patch, /^\+.*coder: dev\.coder/m);
  assert.equal(mine.truncated, false);
  const remote = await home.client.expectOk("records.diff", { repository: key, unit: "config/playbook.config.yaml", path: "config/playbook.config.yaml", side: "remote" });
  assert.match(remote.patch, /^\+.*reviewer: dev\.reviewer/m);
  const requests = await home.client.expectOk("records.diff", { repository: key, unit: "environment", path: "spex.yaml", side: "mine" });
  assert.match(requests.patch, /^\+requests:$/m, "a new file diffs against the ancestor");
  const codeDiff = await home.client.expectOk("records.diff", { repository: key, unit: "project.json", path: "project.json", side: "mine" });
  assert.match(codeDiff.patch, /^\+.*acme\/app\.git/m);
  await home.client.expectError("records.diff", { repository: key, unit: `sessions/${sessionId}`, path: `sessions/${sessionId}.json`, side: "mine" }, "invalid_request", /no text diff/);
  await home.client.expectError("records.diff", { repository: key, unit: `intents/${intent.id}`, path: `intents/${intent.id}.json`, side: "mine" }, "invalid_request", /no text diff/);
  await home.client.expectError("records.diff", { repository: key, unit: "config/playbook.config.yaml", path: "other", side: "mine" }, "invalid_request", /^other is not part of config\/playbook\.config\.yaml$/);
  await home.client.expectError("records.diff", { repository: key, unit: "nope", path: "nope", side: "mine" }, "invalid_request", /^nope is not among the changes — Sync again$/);
  git(bare, "update-ref", "-d", `refs/heads/${projectBranch(key)}`);
  const removed = repositoryOf(await home.client.refresh(), key);
  assert.equal(removed.sync.phase, "removed");
  // The explorer.
  mkdirSync(join(clone, "packages", "builtin"), { recursive: true });
  writeFileSync(join(clone, "packages", "builtin", "spex.yaml"), "format: 1\n");
  // An installed package’s manifest is outside the project’s editable
  // spec package folders (environments-26, storage-1).
  mkdirSync(join(clone, ".spex", "packages", "acme", "kit"), { recursive: true });
  writeFileSync(join(clone, ".spex", "packages", "acme", "kit", "meta.yaml"), "format: 3\n");
  mkdirSync(join(clone, "intents", `${intent.id}.assets`), { recursive: true });
  symlinkSync(home.projectDir, join(clone, "link"));
  writeFileSync(join(clone, "sessions", `${sessionId}.hints.json`), "{}");
  // A record past the per-file bound is kept in blob parts; a desktop
  // sidecar is a legacy file that stays here, while a session in an
  // earlier format and the originals Playbook's conversion keeps are
  // ignored as if absent (DR-254).
  const large = await seedHistorySession(join(clone, "sessions"), home.projectDir, turnRecords(`Large ${"x".repeat(9 * 1024 * 1024)}`, 1));
  writeFileSync(join(clone, "sessions", `${sessionId}.spex.json`), "{}");
  mkdirSync(join(clone, ".legacy-sessions", "sessions"), { recursive: true });
  writeFileSync(join(clone, ".legacy-sessions", "sessions", `${randomUUID()}.json`), "{}");
  const earlier = randomUUID();
  writeFileSync(join(clone, "sessions", `${earlier}.json`), JSON.stringify({ schemaVersion: 7, kind: "captain-session", sessionId: earlier, cwd: home.projectDir, createdAt: "2026-09-05T00:00:00.000Z", updatedAt: "2026-09-05T00:00:00.000Z", state: "history-only", reason: "earlier", contextSeq: null, replay: { seq: 0, sha256: "0".repeat(64), incomplete: false } }));
  writeFileSync(join(clone, "sessions", `${earlier}.records.jsonl`), "");
  mkdirSync(join(clone, "sessions", `${earlier}.assets`));
  writeFileSync(join(clone, "sessions", `${earlier}.assets`, "attachment.txt"), "attachment\n");
  await home.service["syncForeignSessions"]();
  writeFileSync(join(clone, "README.md"), "# Demo\n");
  writeFileSync(join(clone, "big.log"), Array.from({ length: 3_500 }, (_, i) => `line ${String(i).padStart(6, "0")} ${"x".repeat(80)}`).join("\n") + "\n");
  const root = await home.client.expectOk("records.tree", { repository: key });
  assert.equal(root.path, "");
  const entry = (path: string) => { const found = root.entries.find((e) => e.path === path); assert.ok(found, `missing ${path} in ${root.entries.map((e) => e.path).join(", ")}`); return found; };
  assert.equal(entry(".git").kind, "git");
  assert.equal(entry(".git").sync, "git");
  assert.equal(entry(".git").family, "Git data");
  assert.equal(entry(".git").count, undefined);
  assert.equal(entry("sessions").kind, "dir");
  assert.equal(entry("sessions").family, "session bundles");
  assert.ok((entry("sessions").count ?? 0) >= 3);
  assert.equal(entry("intents").family, "intents");
  assert.equal(entry("authoring").family, "authoring sessions");
  assert.equal(entry("packages").family, "installed spec packages");
  assert.equal(entry("packages").sync, "local", "installed spec packages stay here");
  assert.equal(entry(".spex").family, "installed spec packages");
  assert.equal(entry(".spex").sync, "local", "the installed tree under .spex/ stays here");
  assert.equal(entry("config").family, "Settings");
  assert.equal(entry("spex.yaml").family, "spec package requests");
  assert.equal(entry("spex.yaml").sync, "pending");
  assert.equal(entry("spex.lock").family, "spec package lock");
  assert.equal(entry("project.json").family, "code remote");
  assert.equal(entry("project.json").sync, "pending", "changed since the last commit");
  assert.equal(entry(".gitignore").family, "sync rules");
  assert.equal(entry(".gitattributes").sync, "shared");
  assert.equal(entry("notes.txt").family, "Not a Spex file");
  assert.equal(entry("notes.txt").sync, "pending");
  // A spec package's folder, and every path under it, reads as one; the
  // folder above it is none (space-35).
  assert.equal(entry("mine").family, "Not a Spex folder");
  const packageFolder = (await home.client.expectOk("records.tree", { repository: key, path: "mine" })).entries.find((e) => e.name === "notes");
  assert.equal(packageFolder?.family, "spec package");
  assert.equal(packageFolder?.sync, "pending");
  const packageFiles = await home.client.expectOk("records.tree", { repository: key, path: "mine/notes" });
  assert.equal(packageFiles.entries.find((e) => e.name === "meta.yaml")?.family, "spec package");
  assert.equal(packageFiles.entries.find((e) => e.name === "skills")?.family, "spec package");
  assert.equal(entry("link").kind, "file");
  assert.equal(entry("link").preview, "none");
  assert.equal(entry("big.log").preview, "text");
  assert.ok(root.entries.findIndex((e) => e.kind !== "dir" && e.kind !== "git") > root.entries.findIndex((e) => e.kind === "dir"), "directories first");
  await home.client.expectError("records.tree", { repository: key, path: "link" }, "invalid_request", /symbolic link/);
  await home.client.expectError("records.tree", { repository: key, path: "link/README.md" }, "invalid_request", /symbolic link/);
  await home.client.expectError("records.tree", { repository: key, path: "../" }, "invalid_request", /^the path leads outside these records$/);
  await home.client.expectError("records.tree", { repository: key, path: ".git" }, "invalid_request", /Git data/);
  await home.client.expectError("records.tree", { repository: key, path: "nope" }, "not_found");
  const sessions = await home.client.expectOk("records.tree", { repository: key, path: "sessions" });
  const manifest = sessions.entries.find((e) => e.name === `${sessionId}.json`);
  assert.equal(manifest?.family, "session manifest");
  assert.equal(manifest?.sync, "pending", "not committed since the session began");
  assert.equal(manifest?.preview, "text");
  assert.deepEqual(manifest?.owner, { sessionId, title: "Fix the login redirect" });
  const hints = sessions.entries.find((e) => e.name === `${sessionId}.hints.json`);
  assert.equal(hints?.family, "provider hints");
  assert.equal(hints?.sync, "local");
  assert.equal(hints?.preview, "withheld");
  const records = sessions.entries.find((e) => e.name === `${sessionId}.replay`);
  assert.equal(records?.kind, "dir");
  assert.equal(records?.family, "session records");
  assert.deepEqual(records?.owner, { sessionId, title: "Fix the login redirect" });
  const segments = await home.client.expectOk("records.tree", { repository: key, path: `sessions/${sessionId}.replay` });
  assert.ok(segments.entries.some((entry) => entry.name === FIRST_SEGMENT));
  assert.ok(segments.entries.every((entry) => entry.family === "session records" && entry.owner?.sessionId === sessionId));
  const segment = segments.entries.find((entry) => entry.name === FIRST_SEGMENT);
  assert.ok((segment?.size ?? 0) > 0 && typeof segment?.mtime === "number");
  const blobs = sessions.entries.find((e) => e.name === `${large}.blobs`);
  assert.equal(blobs?.family, "session chunks");
  assert.equal(blobs?.owner?.sessionId, large);
  const blobFiles = await home.client.expectOk("records.tree", { repository: key, path: `sessions/${large}.blobs` });
  assert.ok(blobFiles.entries.length > 0);
  assert.ok(blobFiles.entries.every((entry) => entry.family === "session chunks" && entry.owner?.sessionId === large));
  const sidecar = sessions.entries.find((e) => e.name === `${sessionId}.spex.json`);
  assert.equal(sidecar?.family, "legacy session sidecar");
  assert.equal(sidecar?.sync, "local");
  assert.equal(sessions.entries.some((e) => e.name.startsWith(`${earlier}.`)), false, "an earlier-format session is not shown");
  assert.equal(root.entries.some((e) => e.path === ".legacy-sessions"), false, "nor are the originals a conversion kept");
  // A folder or file of them asked for by its path is absent as well.
  for (const path of [`sessions/${earlier}.assets`, `sessions/${earlier}.json`, ".legacy-sessions", ".legacy-sessions/sessions"]) {
    const listed = await home.client.command("records.tree", { repository: key, path });
    assert.ok(!listed.ok && listed.error.code === "not_found", `${path}: ${JSON.stringify(listed)}`);
  }
  for (const path of [`sessions/${earlier}.assets/attachment.txt`, `sessions/${earlier}.records.jsonl`]) {
    const read = await home.client.command("records.read", { repository: key, path });
    assert.ok(!read.ok && read.error.code === "not_found", `${path}: ${JSON.stringify(read)}`);
  }
  const intents = await home.client.expectOk("records.tree", { repository: key, path: "intents" });
  const intentEntry = intents.entries.find((e) => e.name === `${intent.id}.json`);
  assert.equal(intentEntry?.family, "intent");
  assert.equal(intentEntry?.sync, "pending");
  assert.deepEqual(intentEntry?.owner, { intentId: intent.id, title: "Ship the parser" });
  const attachments = intents.entries.find((e) => e.name === `${intent.id}.assets`);
  assert.equal(attachments?.family, "intent attachments");
  assert.deepEqual(attachments?.owner, { intentId: intent.id, title: "Ship the parser" });
  const drafts = await home.client.expectOk("records.tree", { repository: key, path: "authoring" });
  assert.equal(drafts.entries.find((e) => e.name === "triage.json")?.family, "authoring session");
  assert.equal(drafts.entries.find((e) => e.name === "triage.records.jsonl")?.family, "authoring records");
  const installed = await home.client.expectOk("records.tree", { repository: key, path: "packages" });
  assert.equal(installed.entries[0]?.family, "installed spec packages");
  assert.equal(installed.entries[0]?.sync, "local");
  const pretty = await home.client.expectOk("records.read", { repository: key, path: `sessions/${sessionId}.json` });
  assert.ok(pretty.kind === "text" && pretty.text.startsWith("{\n  \"") && !pretty.truncated);
  const yaml = await home.client.expectOk("records.read", { repository: key, path: "config/playbook.config.yaml" });
  assert.ok(yaml.kind === "text" && yaml.text === PROJECT_CONFIG);
  const markdown = await home.client.expectOk("records.read", { repository: key, path: "README.md" });
  assert.ok(markdown.kind === "text" && markdown.text === "# Demo\n" && markdown.lines === 1);
  const stream = await home.client.expectOk("records.read", { repository: key, path: `sessions/${sessionId}.replay/${FIRST_SEGMENT}` });
  assert.ok(stream.kind === "text" && stream.lines >= 2 && stream.text.split("\n")[0].startsWith("{"));
  const cut = await home.client.expectOk("records.read", { repository: key, path: "big.log" });
  assert.ok(cut.kind === "text" && cut.truncated && cut.lines <= 2_000 && cut.text.endsWith("\n") && Buffer.byteLength(cut.text) <= 256 * 1024);
  assert.ok(cut.kind === "text" && cut.text.split("\n").every((line) => line === "" || /^line \d{6} x{80}$/.test(line)), "cut on a complete line");
  assert.deepEqual(await home.client.expectOk("records.read", { repository: key, path: `sessions/${sessionId}.hints.json` }), { kind: "withheld", reason: "May hold provider tokens — not shown" });
  await home.client.expectError("records.read", { repository: key, path: "../etc/passwd" }, "invalid_request", /^the path leads outside these records$/);
  await home.client.expectError("records.read", { repository: key, path: ".git/HEAD" }, "invalid_request", /Git data/);
  await home.client.expectError("records.read", { repository: key, path: "sessions" }, "invalid_request", /not a file/);
  await home.client.expectError("records.read", { repository: key, path: "link" }, "invalid_request", /symbolic link/);
  await home.client.expectError("records.read", { repository: key, path: "absent.txt" }, "not_found");
});

test("space-130: overlapping reads share one recomputation, and a session's files are read in one batch, once", async (t) => {
  const log = join(mkdtempSync(join(scratch, "git-calls-")), "calls");
  const shim = holdingGit("cat-file --batch", { log });
  const home = await startHome("relist", { env: { PATH: shim.path } });
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  await runTurn(home, key, "Fix the login redirect");
  // Each logged line is `-C <dir> <command…>`; the working tree's
  // recomputation stages it under a temporary index with `add -A`.
  const calls = (command: string): string[] => {
    const prefix = `-C ${clone} ${command}`;
    return readFileSync(log, "utf8").split("\n").filter((line) => line === prefix || line.startsWith(`${prefix} `));
  };
  const recomputed = (): number => calls("add -A").length;
  const titled = (state: RecordsState): string | undefined => repositoryOf(state, key).local.find((unit) => unit.kind === "session")?.label;
  const before = { recomputed: recomputed(), batches: calls("cat-file --batch").length };
  shim.hold();
  const first = home.client.expectOk("records.get", {});
  await shim.held();
  const later = [home.client.expectOk("records.get", {}), home.client.expectOk("records.get", {})];
  // Both later reads reach the held clone and wait on its recomputation:
  // no Git child has started for a while then.
  for (let size = -1; size !== statSync(log).size; await sleep(1_000)) size = statSync(log).size;
  assert.equal(recomputed(), before.recomputed + 1, "nothing recomputes beside the held one");
  shim.release();
  for (const state of await Promise.all([first, ...later])) assert.equal(titled(state), "Fix the login redirect");
  assert.equal(recomputed(), before.recomputed + 2, "the held recomputation and one the two later reads share (space-31)");
  // The session's files: one batch, never a child per file (space-32), and
  // the shared recomputation read none of them again (space-33).
  const sessionFiles = git(clone, "ls-files", "--others", "--exclude-standard", "--", "sessions").split("\n").filter((file) => file && !file.includes(".assets/"));
  assert.ok(sessionFiles.some((file) => file.includes(".replay/")), sessionFiles.join("\n"));
  const oids = new Set(git(clone, "hash-object", "--", ...sessionFiles).split("\n"));
  assert.deepEqual(calls("cat-file blob").filter((line) => oids.has(line.split(" ").at(-1)!)), [], "no session file read alone");
  assert.equal(calls("cat-file --batch").length, before.batches + 1, "one batch across the three reads");
  assert.equal(titled(await home.client.expectOk("records.get", {})), "Fix the login redirect");
  assert.equal(recomputed(), before.recomputed + 3);
  assert.equal(calls("cat-file --batch").length, before.batches + 1, "an unchanged session is not read again (space-33)");
});

// ---------------------------------------------------------------------------
// space-51: a clone no folder pairs, and the repair the reader answers
// ---------------------------------------------------------------------------

test("space-51: deferred folder review survives restart and changed checks, with history readable before rebind resolves it", async (t) => {
  const first = await startHome("repairs");
  const { key } = await addFolder(first, first.projectDir);
  const sessionId = await runTurn(first, key, "Work before the move");
  await first.stop();
  // The folder's pair is forgotten on this device; its clone stays.
  const unpaired = Home.load(first.dataDir); unpaired.unpair(key); unpaired.save();
  let home = await startHome("repairs-again", { dataDir: first.dataDir, project: false });
  t.after(() => home.stop());
  const state = await home.client.expectOk("records.get", {});
  const repair = state.diagnostics.find((d) => d.repair?.repository === key);
  assert.ok(repair, JSON.stringify(state.diagnostics));
  assert.equal(repair.repair?.kind, "repository");
  assert.equal(repair.repair?.name, `${basename(first.projectDir)}-spex`);
  assert.deepEqual(repair.repair?.directories, [first.projectDir]);
  assert.equal(repair.repair?.sessions, 1);
  assert.ok(repair.repair?.key.length, "a repair carries its own key (space-54)");
  assert.equal(repair.repair?.declined, undefined, "unanswered, so it counts");
  assert.equal(repositoryOf(state, key).folder, null);
  // The core checked the folder the repair names — here a work tree no
  // pair claims — and proposes it, searching for none (space-53).
  const checked = repair.repair?.checked ?? [];
  assert.ok(checked.some((c) => c.path === first.projectDir && c.here && c.repo && !c.claimedBy), JSON.stringify(checked));
  assert.deepEqual(repair.repair?.proposal, { path: first.projectDir, from: "recorded" });
  assert.ok(checked.every((c) => repair.repair!.directories.includes(c.path)), "only paths the repair names");
  const unpairedSession = (await home.client.expectOk("session.list", {})).find((s) => s.id === sessionId);
  assert.ok(unpairedSession, "saved conversation is listed before its files are located");
  assert.equal(unpairedSession.continuable, undefined, "locating files is separate from reading history");
  const savedHistory = await home.client.expectOk("history.get", { sessionId });
  assert.ok(savedHistory.records.some((r) => r.record.type === "turn_started"));
  assert.ok(!(await home.client.expectOk("project.list", {})).some((project) => project.id === key), "reading history registers no project");
  // Only the reader's act settles a repair, and it is this device's alone.
  const before = await home.client.expectOk("records.get", {});
  assert.equal(before.issues, before.diagnostics.length, "an unanswered repair counts");
  const status = git(clonePath(home.dataDir, key), "status", "--porcelain");
  const declined = await home.client.expectOk("records.repair.decline", { repair: repair.repair!.key, declined: true });
  const declinedAt = declined.diagnostics.find((d) => d.repair?.repository === key)?.repair?.declined;
  assert.equal(typeof declinedAt, "number");
  assert.equal(declined.issues, before.issues - 1, "a repair not added counts no more");
  assert.equal(typeof prefsOf(home.dataDir)[`space:repair:${repair.repair!.key}`], "object", "the answer is a preference");
  assert.equal(git(clonePath(home.dataDir, key), "status", "--porcelain"), status, "and never a tracked file");
  // A changed check is not a new task: the recorded folder, not its
  // current availability or proposal, identifies this answer.
  const temporarilyMoved = `${first.projectDir}-aside`;
  renameSync(first.projectDir, temporarilyMoved);
  try {
    const absent = await home.client.expectOk("records.get", {});
    const postponed = absent.diagnostics.find((d) => d.repair?.repository === key)?.repair;
    assert.equal(postponed?.key, repair.repair!.key);
    assert.equal(postponed?.declined, declinedAt);
    assert.equal(postponed?.checked?.find((entry) => entry.path === first.projectDir)?.here, false);
    assert.equal(postponed?.proposal, undefined);
    assert.equal(absent.issues, declined.issues, "changed checks never raise a postponed task again");
  } finally {
    renameSync(temporarilyMoved, first.projectDir);
  }
  // The persisted answer survives both a fresh core and a proposal
  // becoming available again. The card and its history remain reachable.
  await home.stop();
  home = await startHome("repairs-deferred-restart", { dataDir: first.dataDir, project: false });
  const restarted = await home.client.expectOk("records.get", {});
  const postponed = restarted.diagnostics.find((d) => d.repair?.repository === key)?.repair;
  assert.equal(postponed?.key, repair.repair!.key);
  assert.equal(postponed?.declined, declinedAt);
  assert.equal(restarted.issues, declined.issues, "the reduced review count survives restart");
  assert.deepEqual(postponed?.proposal, { path: first.projectDir, from: "recorded" });
  assert.equal(repositoryOf(restarted, key).folder, null);
  assert.deepEqual(await home.client.expectOk("history.get", { sessionId }), savedHistory, "Not now preserves readable history across restart");
  const restored = await home.client.expectOk("records.repair.decline", { repair: repair.repair!.key, declined: false });
  assert.equal(restored.issues, before.issues, "brought back, it counts again");
  await home.client.expectError("records.repair.decline", { repair: "no-such-repair", declined: true }, "invalid_request");
  await home.client.expectOk("records.repair.decline", { repair: repair.repair!.key, declined: true });
  // A deferred card can locate its folder directly, without first
  // restoring its review count. Rebind retires the task and its answer.
  const checkout = gitFolder("repairs-checkout");
  const bound = await home.client.expectOk("project.rebind", { projectId: key, path: checkout, aliases: [first.projectDir] });
  assert.equal(bound.id, key);
  assert.equal(bound.path, checkout);
  const after = await home.client.expectOk("records.get", {});
  assert.ok(!after.diagnostics.some((d) => d.repair?.repository === key), "one rebind resolves the repair");
  assert.equal(prefsOf(home.dataDir)[`space:repair:${repair.repair!.key}`], undefined, "resolved task leaves no postponed answer");
  assert.equal(after.issues, declined.issues, "resolving a deferred task does not raise the count");
  assert.equal(repositoryOf(after, key).folder, checkout);
  const listed = (await home.client.expectOk("session.list", {})).find((s) => s.id === sessionId);
  assert.equal(listed?.title, "Work before the move");
  assert.equal(listed?.projectId, key);
  const history = await home.client.expectOk("history.get", { sessionId });
  assert.ok(history.records.some((r) => r.record.type === "turn_started"));
});
