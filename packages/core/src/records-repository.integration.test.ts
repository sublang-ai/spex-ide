// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader's records repository between computers (DR-275): real cores
// on scratch homes, each a computer of its own, sharing one local bare
// repository. What connecting refuses, a project sent from one computer
// and opened on another, and what a stop or a crash on the way leaves.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { basename, dirname, join } from "node:path";
import { startGitHttpHost } from "./testing/git-http-host.js";
import { clonePath, copySessionSnapshot, createRecordsHarness, OWN_KEY, ownClone, prefsOf, projectBranch, RECORDS_REF, repositoryOf, stringsOf } from "./testing/records-harness.js";
import type { RepositoryState } from "./protocol.js";
import { recordsIn } from "./records-units.js";
import { SessionReader } from "./session-reader.js";
import { holdValidation } from "./testing/session-reader.js";
import { sessionsRead } from "./testing/session-listing.js";

const fixture = createRecordsHarness();
const { scratch, git, bareRepo, otherDevice, gitFolder, addFolder, holdingGit, sleep, connect, firstSync, startHome, runTurn, snapshot, peerClone, peerPush } = fixture;
test.after(() => fixture.dispose());

type Home = Awaited<ReturnType<typeof startHome>>;

const fresh = (name: string): string => join(mkdtempSync(join(scratch, `${name}-`)), name);
const headsOf = (bare: string): string[] => git(bare, "for-each-ref", "--format=%(refname:short)").split("\n").filter(Boolean);

/** A bare code repository with one commit, and a working folder of it. */
function codeProject(name: string): { bare: string; folder: string } {
  const bare = bareRepo();
  const folder = gitFolder(name);
  writeFileSync(join(folder, "README.md"), `# ${name}\n`);
  git(folder, "add", "-A");
  git(folder, "commit", "-q", "-m", "Code");
  git(folder, "push", "-q", bare, "HEAD:refs/heads/spex");
  git(folder, "remote", "add", "origin", bare);
  return { bare, folder };
}

/** Open a project of the records repository and wait until its row stops
 * moving. */
async function open(home: Home, branch: string, folder?: string): Promise<RepositoryState> {
  const from = home.client.mark();
  assert.deepEqual(await home.client.expectOk("records.open", { branch, ...(folder !== undefined ? { folder } : {}) }), { accepted: true });
  return settled(home, from, branch, folder !== undefined);
}
async function settled(home: Home, from: number, branch: string, code: boolean): Promise<RepositoryState> {
  const state = await home.client.waitRecords(from, (candidate) => candidate.repositories.some((row) => row.branch === branch
    && (row.sync.phase === "stopped" || (row.sync.phase === "done" && (!code || row.folder !== null)))));
  return state.repositories.find((row) => row.branch === branch)!;
}

// ---------------------------------------------------------------------------
// Two computers, one repository
// ---------------------------------------------------------------------------

test("space-158: a second computer takes up the first's global records, opens its project with its code, reads its conversation and leaves that conversation to the first", async (t) => {
  const bare = bareRepo();
  const { bare: codeBare, folder: codeFolder } = codeProject("Café 项目");
  const a = await startHome("one", { model: "claude-one", project: false });
  t.after(() => a.stop());
  const { key } = await addFolder(a, codeFolder);
  const sessionId = await runTurn(a, key, "Plan the menu");
  await connect(a, bare);
  assert.deepEqual(headsOf(bare), ["spex"], "the project waits for the reader");
  const branch = "project/café-项目";
  assert.equal((await a.client.repository(key)).suggestedBranch, branch);
  assert.equal((await firstSync(a, key, { branch })).sync.phase, "done");

  // The second computer holds nothing of its own yet: it takes the first's.
  const b = await startHome("two", { starter: true, project: false, env: otherDevice("two") });
  t.after(() => b.stop());
  const own = await connect(b, bare);
  assert.equal(own.sync.phase, "done", JSON.stringify(own.sync));
  assert.match(readFileSync(b.configPath, "utf8"), /claude-one/);
  const state = await b.client.expectOk("records.get", {});
  assert.deepEqual(state.elsewhere, [{ branch, name: "café-项目" }]);

  const folder = fresh("menu");
  const opened = await open(b, branch, folder);
  assert.deepEqual([opened.name, opened.folder, opened.branch, opened.sync.phase], ["Café 项目", folder, branch, "done"], JSON.stringify(opened));
  assert.equal(opened.lastSync?.sent, 0);
  const clone = clonePath(b.dataDir, opened.key);
  assert.equal(git(clone, "rev-parse", "spex"), git(bare, "rev-parse", branch));
  assert.equal(git(clone, "config", "--local", "--get-regexp", "^(remote|spex|branch)[.]"), `spex.recordsbranch ${branch}`, "no remote, no address");
  assert.equal(git(folder, "remote", "get-url", "origin"), codeBare);
  assert.equal(readFileSync(join(folder, "README.md"), "utf8"), "# Café 项目\n");
  assert.deepEqual((await b.client.expectOk("records.get", {})).elsewhere, []);

  // The conversation reads whole, and runs on the first alone.
  const session = (await b.client.expectOk("session.list", {})).find((entry) => entry.id === sessionId);
  assert.ok(session && session.projectId === opened.key && !session.continuable && session.runsOn, JSON.stringify(session));
  assert.ok((await b.client.expectOk("history.get", { sessionId })).records.some((entry) => entry.record.type === "turn_started"));
  const kept = [...snapshot(join(clone, "sessions"))].filter(([name]) => name.startsWith(sessionId));
  assert.ok(kept.length >= 2);
  await b.client.expectError("turn.submit", { sessionId, text: "Take over" }, "invalid_request");
  // Another conversation here, sent back: the first's stays byte for byte.
  await runTurn(b, opened.key, "Work beside it");
  const sent = await b.client.sync(opened.key);
  assert.ok(sent.sync.phase === "done" && sent.sync.pushed, JSON.stringify(sent.sync));
  const after = snapshot(join(clone, "sessions"));
  for (const [name, bytes] of kept) assert.ok(after.get(name)?.equals(bytes), `${name} is as the first wrote it`);
  const back = await a.client.sync(key);
  assert.ok(back.sync.phase === "done" && back.sync.received > 0, JSON.stringify(back.sync));
  await runTurn(a, key, "And the wine", sessionId);
});

test("space-39: two computers that reach a project's code by different addresses leave the one its records name", async (t) => {
  const bare = bareRepo();
  const code = (address: string): string => { const folder = gitFolder("shared-code"); git(folder, "remote", "add", "origin", address); return folder; };
  const a = await startHome("spelled-ssh", { project: false });
  t.after(() => a.stop());
  await connect(a, bare);
  const { key, clone } = await addFolder(a, code("git@git.example.test:Team/site.git"));
  const branch = projectBranch(key);
  assert.equal((await firstSync(a, key)).sync.phase, "done");
  const b = await startHome("spelled-https", { starter: true, project: false, env: otherDevice("spelled-https") });
  t.after(() => b.stop());
  await connect(b, bare);
  const folder = code("https://git.example.test/team/site");
  const opened = await open(b, branch, folder);
  const tip = git(bare, "rev-parse", branch);
  const same = await b.client.sync(opened.key);
  assert.ok(same.sync.phase === "done" && !same.sync.pushed, JSON.stringify(same.sync));
  assert.equal((await a.client.sync(key)).sync.phase, "done");
  assert.equal(git(bare, "rev-parse", branch), tip, "neither writes its own over the other's");
  assert.equal(JSON.parse(readFileSync(join(clone, "project.json"), "utf8")).remote, "git@git.example.test:Team/site.git");
  // Another repository is another address.
  git(folder, "remote", "set-url", "origin", "https://git.example.test/team/site-two");
  const moved = await b.client.sync(opened.key);
  assert.ok(moved.sync.phase === "done" && moved.sync.sent === 1, JSON.stringify(moved.sync));
  assert.equal(JSON.parse(git(bare, "show", `${branch}:project.json`)).remote, "https://git.example.test/team/site-two");
});

test("space-159: two projects sent from two computers at once push to branches of their own, with neither checked again", async (t) => {
  const bare = bareRepo();
  const a = await startHome("east");
  t.after(() => a.stop());
  await connect(a, bare);
  const b = await startHome("west", { starter: true, project: true, env: otherDevice("west") });
  t.after(() => b.stop());
  await connect(b, bare);
  const [one, two] = [await addFolder(a, a.projectDir), await addFolder(b, b.projectDir)];
  const checks: string[] = [];
  for (const home of [a, b]) home.hooks.beforeStep = ({ step, repository }) => { if (step === "check" && repository !== OWN_KEY) checks.push(repository); };
  const [first, second] = await Promise.all([firstSync(a, one.key), firstSync(b, two.key)]);
  for (const row of [first, second]) assert.ok(row.sync.phase === "done" && row.sync.pushed, JSON.stringify(row.sync));
  assert.deepEqual(headsOf(bare), [projectBranch(one.key), projectBranch(two.key), "spex"].sort());
  await Promise.all([runTurn(a, one.key, "East work"), runTurn(b, two.key, "West work")]);
  checks.length = 0;
  const rows = await Promise.all([a.client.sync(one.key), b.client.sync(two.key)]);
  for (const row of rows) assert.ok(row.sync.phase === "done" && row.sync.pushed, JSON.stringify(row.sync));
  assert.deepEqual(checks.sort(), [one.key, two.key].sort(), "one check each");
});

test("space-159: Sync all takes the global records, then each project with a branch in turn, past one that asks", async (t) => {
  const home = await startHome("all");
  t.after(() => home.stop());
  const bare = bareRepo();
  await home.client.expectError("records.syncAll", {}, "invalid_request", /^Connect a records repository first$/);
  await connect(home, bare);
  const one = await addFolder(home, gitFolder("all-one"));
  const two = await addFolder(home, gitFolder("all-two"));
  const local = await addFolder(home, home.projectDir);
  for (const { key } of [one, two]) assert.equal((await firstSync(home, key)).sync.phase, "done");
  // One project has something to choose, the other something to send.
  writeFileSync(join(one.clone, "notes.txt"), "here\n");
  await peerPush(peerClone(bare, projectBranch(one.key)), (dir) => { writeFileSync(join(dir, "notes.txt"), "there\n"); });
  writeFileSync(join(two.clone, "notes.txt"), "sent\n");
  const order: string[] = [];
  home.hooks.beforeStep = ({ step, repository }) => { if (step === "save" && order.at(-1) !== repository) order.push(repository); };
  const from = home.client.mark();
  assert.deepEqual(await home.client.expectOk("records.syncAll", {}), { accepted: true });
  assert.deepEqual(await home.client.expectOk("records.syncAll", {}), { accepted: true }, "asked again, it is one run");
  const state = await home.client.waitRecords(from, (candidate) => { const row = repositoryOf(candidate, two.key); return row.sync.phase === "done" && row.sync.pushed && row.sync.sent === 1; });
  assert.equal(repositoryOf(state, one.key).sync.phase, "choices");
  assert.deepEqual(order, [OWN_KEY, one.key, two.key]);
  assert.equal(repositoryOf(state, local.key).branch, null);
  assert.equal(git(bare, "show", `${projectBranch(two.key)}:notes.txt`), "sent");
  assert.ok(!headsOf(bare).includes(projectBranch(local.key)), "a project the reader never sent stays here");
  // A records repository out of reach is told once, on the global records.
  renameSync(bare, `${bare}-away`);
  order.length = 0;
  const failed = home.client.mark();
  await home.client.expectOk("records.syncAll", {});
  await home.client.waitRepository(failed, OWN_KEY, (row) => row.sync.phase === "stopped");
  await sleep(300);
  assert.deepEqual(order, [OWN_KEY]);
});

// ---------------------------------------------------------------------------
// Connecting: what it refuses, and a change of repository cut short
// ---------------------------------------------------------------------------

test("space-156: a project's code repository is refused for records, however its address is spelled", async (t) => {
  const home = await startHome("code-refused", { project: false });
  t.after(() => home.stop());
  const { bare, folder } = codeProject("shop");
  await addFolder(home, folder);
  const hosted = gitFolder("hosted");
  git(hosted, "remote", "add", "origin", "git@github.com:Ada/Site.git");
  git(hosted, "remote", "add", "work", "ssh://git@git.example.test:2222/team/site");
  await addFolder(home, hosted);
  for (const [url, name] of [
    [bare, "shop"], [`file://${bare}`, "shop"], [`${bare}/`, "shop"], [folder, "shop"],
    ["https://github.com/ada/site", "hosted"], ["ssh://git@ssh.github.com:443/ada/site.git", "hosted"], ["https://git.example.test/team/site.git", "hosted"],
  ] as const) {
    await home.client.expectError("records.connect", { url, confirmed: true }, "invalid_request", new RegExp(`^This repository holds the code of ${name} — create one for your records alone$`));
  }
  assert.equal((await home.client.expectOk("records.get", {})).repository, null, "nothing is connected");
});

test("space-156: a project whose code is in the connected records repository is refused when it is added or given that folder, and before any sync of it", async (t) => {
  const { bare, folder } = codeProject("app");
  const home = await startHome("code-later", { project: false });
  t.after(() => home.stop());
  // Connected first: no project is here to refuse it.
  await connect(home, bare);
  const refusal = (name: string): RegExp => new RegExp(`^Your records repository holds the code of ${name} — connect another one for your records alone$`);
  await home.client.expectError("project.register", { path: folder }, "invalid_request", refusal("app"));
  assert.deepEqual(await home.client.expectOk("project.list", {}), []);
  // A project of other code is not given this folder either.
  const elsewhere = gitFolder("elsewhere");
  const { key } = await addFolder(home, elsewhere);
  await runTurn(home, key, "Kept private");
  await home.client.expectError("project.rebind", { projectId: key, path: folder }, "invalid_request", refusal("elsewhere"));
  assert.equal((await home.client.repository(key)).folder, elsewhere);
  // Its code moved there since, under any name: no sync sends a word,
  // the first or, once it synced, a later one.
  const first = { branch: { name: projectBranch(key), existing: false } };
  git(elsewhere, "remote", "add", "work", `file://${bare}/`);
  const stopped = await home.client.sync(key, first);
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.step === "save" && stopped.sync.cause === "validation" && !stopped.sync.retry, JSON.stringify(stopped.sync));
  assert.match(stopped.sync.message, refusal("elsewhere"));
  assert.equal(stopped.sync.guidance, "Nothing was sent. Choose Change… and name another repository, then Sync");
  assert.deepEqual(headsOf(bare), ["spex"]);
  git(elsewhere, "remote", "remove", "work");
  assert.equal((await home.client.sync(key, first)).sync.phase, "done");
  const tip = git(bare, "rev-parse", projectBranch(key));
  git(elsewhere, "remote", "add", "origin", bare);
  await runTurn(home, key, "Kept private too");
  assert.equal((await home.client.sync(key)).sync.phase, "stopped");
  assert.equal(git(bare, "rev-parse", projectBranch(key)), tip);
});

test("space-156: a repository strangers can read is refused, read with nothing of the reader's; one they cannot is connected with not a word of it", async (t) => {
  const bare = bareRepo();
  const root = dirname(bare);
  const secret = "s3cret-token";
  const [open, closed] = [
    await startGitHttpHost({ root, username: "ada", password: secret, anonymous: true }),
    await startGitHttpHost({ root, username: "ada", password: secret }),
  ];
  t.after(() => Promise.all([open.close(), closed.close()]));
  // Every way Git could learn who the reader is, each naming the secret.
  const askpass = join(scratch, "askpass.sh");
  writeFileSync(askpass, `#!/bin/sh\necho ${secret}\n`, { mode: 0o755 });
  const config = join(scratch, "reader.gitconfig");
  writeFileSync(config, [
    "[credential]", `\thelper = "!f() { echo username=ada; echo password=${secret}; }; f"`,
    "[core]", `\taskPass = ${askpass}`,
    "[http]", `\textraHeader = "Authorization: Basic ${Buffer.from(`ada:${secret}`).toString("base64")}"`, "",
  ].join("\n"));
  const readerHome = mkdtempSync(join(scratch, "reader-home-"));
  writeFileSync(join(readerHome, ".netrc"), `machine 127.0.0.1 login ada password ${secret}\n`, { mode: 0o600 });
  let stranger = `${open.url}/${basename(bare)}`;
  const home = await startHome("strangers", {
    project: false,
    env: { GIT_CONFIG_GLOBAL: config, GIT_ASKPASS: askpass, SSH_ASKPASS: askpass, HOME: readerHome, GIT_CONFIG_KEY_1: "http.extraHeader", GIT_CONFIG_VALUE_1: "X-Reader: yes", GIT_CONFIG_COUNT: "2" },
    extra: { recordsPublicAddress: () => stranger },
  });
  t.after(() => home.stop());
  await home.client.expectError("records.connect", { url: bare, confirmed: true }, "invalid_request", /^Anyone can read this repository — make it private, then Connect$/);
  assert.equal(open.credentialed, 0, "the reader's access never goes with it");
  assert.equal((await home.client.expectOk("records.get", {})).repository, null);
  stranger = `${closed.url}/${basename(bare)}`;
  const own = await connect(home, bare);
  assert.equal(own.sync.phase, "done");
  assert.ok(closed.refused > 0, "asked, and refused there");
  assert.equal(closed.credentialed, 0);
  const said = stringsOf(home.client.messages);
  assert.ok(!said.some((text) => text.includes(secret) || text.includes(closed.url)), "neither the read nor a credential is told");
});

test("space-156: a stranger's read that never answers holds connecting up for its bound alone, and not at all where the reader's own fails", async (t) => {
  const silent = createServer((socket) => { socket.on("error", () => {}); });
  await new Promise<void>((resolveListen) => silent.listen(0, "127.0.0.1", resolveListen));
  t.after(() => silent.close());
  const home = await startHome("silent", { project: false, extra: { recordsPublicAddress: () => `http://127.0.0.1:${(silent.address() as AddressInfo).port}/records.git` } });
  t.after(() => home.stop());
  let asked = Date.now();
  const nowhere = join(scratch, "nowhere.git");
  const refused = await home.client.command("records.connect", { url: nowhere });
  assert.ok(!refused.ok);
  assert.deepEqual(refused.error.details, { command: `git ls-remote ${nowhere}` });
  assert.ok(Date.now() - asked < 8_000, "the reader's own failure is told at once");
  asked = Date.now();
  await connect(home, bareRepo());
  assert.ok(Date.now() - asked < 25_000);
});

test("space-156: a change of repository cut short at either write is finished by connecting again, with no project's records taken for deleted", async (t) => {
  const [first, second] = [bareRepo(), bareRepo()];
  const home = await startHome("switch");
  t.after(() => home.stop());
  const one = await addFolder(home, home.projectDir);
  const two = await addFolder(home, gitFolder("switch-two"));
  await connect(home, first);
  for (const { key } of [one, two]) assert.equal((await firstSync(home, key)).sync.phase, "done");
  await home.stop();
  // Killed between the clones: one forgot the former repository, the
  // other and the address stand.
  git(one.clone, "update-ref", "-d", RECORDS_REF);
  const again = await startHome("switch-again", { dataDir: home.dataDir, project: false });
  t.after(() => again.stop());
  const resumed = await again.client.sync(one.key);
  assert.ok(resumed.sync.phase === "done" && !resumed.sync.pushed, "still with the former one, it takes up where it was");
  await again.stop();
  // Killed once the new address was written: nothing is pushed there yet.
  for (const dir of [ownClone(home.dataDir), one.clone, two.clone]) git(dir, "update-ref", "-d", RECORDS_REF);
  git(ownClone(home.dataDir), "config", "remote.records.url", second);
  const later = await startHome("switch-later", { dataDir: home.dataDir, project: false });
  t.after(() => later.stop());
  const from = later.client.mark();
  assert.deepEqual(await later.client.expectOk("records.connect", { url: second }), { status: "connected" }, "the address stands: nothing is left to confirm");
  for (const { key } of [one, two]) {
    const row = await later.client.waitRepository(from, key, (candidate) => candidate.sync.phase === "done");
    assert.ok(row.sync.phase === "done" && row.sync.pushed, JSON.stringify(row.sync));
  }
  assert.deepEqual(headsOf(second), headsOf(first));
});

// ---------------------------------------------------------------------------
// Opening: refusals, stops, crashes
// ---------------------------------------------------------------------------

/** A records repository holding one project another computer sent. */
async function sentProject(name: string, code = true): Promise<{ bare: string; branch: string; codeBare: string }> {
  const bare = bareRepo();
  const project = codeProject(name);
  if (!code) git(project.folder, "remote", "remove", "origin");
  const sender = await startHome(`${name}-sender`, { project: false, env: otherDevice(`${name}-sender`) });
  try {
    await connect(sender, bare);
    const { key } = await addFolder(sender, project.folder);
    assert.equal((await firstSync(sender, key)).sync.phase, "done");
    return { bare, branch: projectBranch(key), codeBare: project.bare };
  } finally { await sender.stop(); }
}
const stagesOf = (home: Home): string[] => readdirSync(dirname(ownClone(home.dataDir))).filter((name) => name.startsWith("."));

test("space-158: opening refuses what is no project's branch, a folder in use, and a project here already; without a folder it brings the records alone", async (t) => {
  const { bare, branch } = await sentProject("refuse");
  const home = await startHome("open-refuse", { starter: true });
  t.after(() => home.stop());
  await home.client.expectError("records.open", { branch }, "invalid_request", /^Connect a records repository first$/);
  await connect(home, bare);
  for (const name of ["spex", "main", "project/", "project/a..b", "refs/heads/project/x"]) await home.client.expectError("records.open", { branch: name }, "invalid_request", /is not a branch name Spex can use/);
  const other = await addFolder(home, home.projectDir);
  await home.client.expectError("records.open", { branch, folder: home.projectDir }, "invalid_request", /is the folder of .* already — if these are its records, choose Sync… on it, then One already there$/);
  const full = fresh("full");
  mkdirSync(full);
  writeFileSync(join(full, "keep.txt"), "mine\n");
  await home.client.expectError("records.open", { branch, folder: full }, "invalid_request", /holds other files — choose the project's Git folder or an empty one$/);
  assert.deepEqual(readdirSync(full), ["keep.txt"]);
  // A branch no longer there stops on its row, retried by the same act
  // and dropped by a Refresh.
  const gone = await open(home, "project/gone");
  assert.ok(gone.sync.phase === "stopped" && gone.sync.op === "open" && gone.sync.retry, JSON.stringify(gone.sync));
  assert.ok(!(await home.client.refresh()).repositories.some((row) => row.branch === "project/gone"));
  // Neither is one that holds no project.
  git(bare, "update-ref", "refs/heads/project/stray", "spex");
  const stray = await open(home, "project/stray");
  assert.ok(stray.sync.phase === "stopped" && stray.sync.cause === "validation", JSON.stringify(stray.sync));
  assert.match(stray.sync.phase === "stopped" ? stray.sync.message : "", /^project\/stray holds no project records Spex can read: project\.json: /);
  assert.ok(!existsSync(clonePath(home.dataDir, stray.key)));

  const records = await open(home, branch);
  assert.deepEqual([records.sync.phase, records.folder], ["done", null], JSON.stringify(records));
  assert.ok(existsSync(join(clonePath(home.dataDir, records.key), "project.json")));
  await home.client.expectError("records.open", { branch }, "invalid_request", /is on this computer already$/);
  // Its folder named later, one there already is paired as it stands.
  const { folder } = codeProject("refuse-code");
  const paired = await open(home, branch, folder);
  assert.equal(paired.folder, folder);
  await home.client.expectError("records.open", { branch, folder }, "invalid_request", /is on this computer already$/);
  assert.equal((await home.client.repository(other.key)).folder, home.projectDir);
  assert.deepEqual(stagesOf(home), []);
});

test("space-158: a project already here is not opened beside itself, but told to sync with the branch; no other project is taken for it", async (t) => {
  const bare = bareRepo();
  const home = await startHome("open-twice");
  t.after(() => home.stop());
  await connect(home, bare);
  const { key } = await addFolder(home, home.projectDir);
  const name = basename(home.projectDir);
  const branch = projectBranch(key);
  const sessionId = await runTurn(home, key, "Plan the menu");
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  await home.client.expectOk("records.stop", { repository: key });
  assert.deepEqual((await home.client.refresh()).elsewhere.map((entry) => entry.branch), [branch]);
  // Its own folder is refused at once; another, once the records came.
  await home.client.expectError("records.open", { branch, folder: home.projectDir }, "invalid_request", new RegExp(`is the folder of ${name} already — if these are its records, choose Sync… on it, then One already there$`));
  const folder = fresh("menu-again");
  const refused = await open(home, branch, folder);
  assert.ok(refused.sync.phase === "stopped" && refused.sync.op === "open" && refused.sync.step === "check" && !refused.sync.retry, JSON.stringify(refused.sync));
  assert.deepEqual([refused.sync.message, refused.sync.guidance], [`${name} holds these records on this computer already`, `Choose Sync… on ${name}, then One already there and ${branch}`]);
  assert.ok(!existsSync(folder) && !existsSync(clonePath(home.dataDir, refused.key)));
  assert.deepEqual(stagesOf(home), []);
  assert.deepEqual((await home.client.expectOk("project.list", {})).map((project) => project.id), [key]);
  await runTurn(home, key, "And the wine", sessionId);
  // The way named is open: the branch is offered, and once the project
  // syncs with it the opening has no row left.
  assert.deepEqual((await home.client.expectOk("records.get", {})).elsewhere.map((entry) => entry.branch), [branch]);
  const back = await firstSync(home, key, { existing: true });
  assert.ok(back.sync.phase === "done" && back.sync.pushed, JSON.stringify(back.sync));
  const state = await home.client.expectOk("records.get", {});
  assert.deepEqual([state.repositories.map((row) => row.key), state.elsewhere], [[OWN_KEY, key], []]);
  // Synced with a branch of another name, it is told apart from there too.
  git(bare, "update-ref", "refs/heads/project/copy", `refs/heads/${branch}`);
  const copy = await open(home, "project/copy");
  assert.ok(copy.sync.phase === "stopped", JSON.stringify(copy.sync));
  assert.equal(copy.sync.guidance, `${name} syncs with ${branch}. Choose Stop syncing on it, then Sync…, One already there and project/copy`);
  // A project of the same name with records of its own opens beside it.
  const other = await startHome("open-twice-other", { env: otherDevice("open-twice-other") });
  t.after(() => other.stop());
  await connect(other, bare);
  const theirs = await addFolder(other, other.projectDir);
  await runTurn(other, theirs.key, "Another menu");
  assert.equal((await firstSync(other, theirs.key)).sync.phase, "done");
  assert.equal((await open(home, projectBranch(theirs.key))).sync.phase, "done");
});

test("space-157: a project is not synced with a branch whose records another project here holds, at its first sync or once another computer combined the two", async (t) => {
  const bare = bareRepo();
  const home = await startHome("sync-twice");
  t.after(() => home.stop());
  await connect(home, bare);
  const { key, clone } = await addFolder(home, home.projectDir);
  const name = basename(home.projectDir);
  const branch = projectBranch(key);
  const sessionId = await runTurn(home, key, "Plan the menu");
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  await home.client.expectOk("records.stop", { repository: key });
  const other = await addFolder(home, gitFolder("sync-twice-other"));
  const otherSession = await runTurn(home, other.key, "Another matter");
  const heads = headsOf(bare);
  const listing = async (): Promise<Record<string, string>> => Object.fromEntries((await home.client.expectOk("session.list", {})).map((session) => [session.id, session.projectId]));
  const mine = { [sessionId]: key, [otherSession]: other.key };

  const refused = await firstSync(home, other.key, { branch, existing: true });
  assert.deepEqual(refused.sync, { phase: "stopped", op: "sync", step: "check", cause: "validation", message: `${name} holds these records on this computer already`, guidance: `Choose Sync… on ${name}, then One already there and ${branch}`, retry: false });
  assert.deepEqual([refused.branch, refused.lastSync], [null, null], "it stays on this computer only");
  // Asked to combine at once, or again, it is refused alike.
  const joined = await home.client.sync(other.key, { branch: { name: branch, existing: true }, join: true });
  assert.ok(joined.sync.phase === "stopped" && joined.branch === null, JSON.stringify(joined));
  assert.deepEqual(headsOf(bare), heads);
  assert.ok(!existsSync(join(other.clone, "sessions", `${sessionId}.json`)));
  assert.deepEqual(await listing(), mine);
  await runTurn(home, key, "And the wine", sessionId);
  assert.equal((await firstSync(home, key, { existing: true })).sync.phase, "done");

  // Each on its branch, another computer puts the first's records in the second's.
  assert.equal((await firstSync(home, other.key)).sync.phase, "done");
  const theirs = peerClone(bare, projectBranch(other.key));
  cpSync(join(clone, "sessions"), join(theirs, "sessions"), { recursive: true });
  git(theirs, "add", "-A");
  git(theirs, "commit", "-qm", "combined");
  git(theirs, "push", "-q", "origin", `HEAD:refs/heads/${projectBranch(other.key)}`);
  const combined = headsOf(bare);
  const stopped = await home.client.sync(other.key);
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.step === "check" && stopped.sync.retry, JSON.stringify(stopped.sync));
  assert.deepEqual([stopped.sync.message, stopped.sync.guidance, stopped.branch], [
    `${name} holds these records on this computer already`,
    `Another computer combined the two projects. Choose Stop syncing on this one to keep them apart here, or remove ${name} from this computer, then Retry`,
    projectBranch(other.key),
  ]);
  assert.deepEqual(headsOf(bare), combined);
  assert.deepEqual(await listing(), mine);
  await runTurn(home, key, "And the bread", sessionId);
  // The first removed, its records are the second's here too.
  await home.client.expectOk("project.remove", { projectId: key, confirm: true });
  assert.equal((await home.client.sync(other.key)).sync.phase, "done");
  assert.deepEqual(await listing(), { [sessionId]: other.key, [otherSession]: other.key });
});

test("projects-10: a conversation another project's clone holds too is listed there once the first is removed", async (t) => {
  const home = await startHome("remove-twin");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const sessionId = await runTurn(home, key, "Plan the menu");
  const other = await addFolder(home, gitFolder("twin-of-it"));
  await home.stop();
  // As an earlier build's sync could leave them.
  copySessionSnapshot(join(clone, "sessions"), join(other.clone, "sessions"), sessionId);
  const again = await startHome("remove-twin-again", { dataDir: home.dataDir, project: false });
  t.after(() => again.stop());
  const listed = async (): Promise<string[]> => (await again.client.expectOk("session.list", {})).map((session) => `${session.id} ${session.projectId}`);
  assert.deepEqual(await listed(), [`${sessionId} ${other.key}`]);
  // Pairing again scans all clones. It must not switch copies and back.
  const from = again.client.mark();
  await again.client.expectOk("project.register", { path: home.projectDir });
  assert.deepEqual(await listed(), [`${sessionId} ${other.key}`]);
  assert.ok(!again.client.messages.slice(from).some((m) => m.type === "session.state" && m.session.id === sessionId));
  await again.client.expectOk("project.remove", { projectId: other.key, confirm: true });
  assert.deepEqual(await listed(), [`${sessionId} ${key}`]);
  await runTurn(again, key, "And the wine", sessionId);
});

test("projects-46: overlapping removals of two clones leave their shared conversation readable once under the third", async (t) => {
  const home = await startHome("remove-triples", { project: false });
  t.after(() => home.stop());
  const survivor = await addFolder(home, gitFolder("a-survivor"));
  const middle = await addFolder(home, gitFolder("b-middle"));
  const selected = await addFolder(home, gitFolder("c-selected"));
  const sessionId = await runTurn(home, survivor.key, "Plan the menu");
  await home.stop();
  for (const { clone } of [middle, selected]) {
    copySessionSnapshot(join(survivor.clone, "sessions"), join(clone, "sessions"), sessionId);
  }

  // Admit the middle removal before the selected one makes both copies
  // unread. Let it take its real lease only when its own copy is being
  // validated, so both removals discover the survivor in the same read.
  const sessionsDir = join(middle.clone, "sessions");
  const validation = holdValidation(t, sessionId, (dir) => dir === sessionsDir);
  let admitted!: () => void;
  const leasing = new Promise<void>((resolve) => { admitted = resolve; });
  const store = SessionReader.prototype.store;
  t.mock.method(SessionReader.prototype, "store", function (this: SessionReader, options: Parameters<typeof store>[0]) {
    const shared = store.call(this, options);
    if (options?.sessionsDir !== sessionsDir) return shared;
    const acquireManagement: typeof shared.acquireManagement = async (...args) => {
      admitted();
      await validation.reached;
      return shared.acquireManagement(...args);
    };
    return { ...shared, acquireManagement };
  });
  const again = await startHome("remove-triples-again", { dataDir: home.dataDir, project: false });
  t.after(() => again.stop());
  const { client } = again;
  const listed = async () => (await client.expectOk("session.list", {})).map(({ id, projectId }) => [id, projectId]);
  assert.deepEqual(await listed(), [[sessionId, selected.key]]);
  const from = client.mark();
  const removing = client.expectOk("project.remove", { projectId: middle.key, confirm: true }).finally(validation.release);
  await Promise.race([leasing, removing]);
  await Promise.all([removing, client.expectOk("project.remove", { projectId: selected.key, confirm: true })]);
  assert.ok(client.messages.slice(from).some((message) => message.type === "sessions.reading"
    && message.projectIds.includes(middle.key) && message.projectIds.includes(survivor.key)));
  await client.waitFor((message) => sessionsRead(message) && client.messages.indexOf(message) >= from);
  assert.deepEqual(await listed(), [[sessionId, survivor.key]]);
  assert.equal((await client.expectOk("history.get", { sessionId })).records.filter(({ record }) => record.type === "turn_started").length, 1);
});

test("space-63: records are told apart by the identity they keep, an authoring session by its instance", () => {
  const session = "11111111-1111-4111-8111-111111111111";
  const folder = (instance: string): string => {
    const dir = mkdtempSync(join(scratch, "records-in-"));
    for (const name of ["sessions", "intents", "authoring"]) mkdirSync(join(dir, name));
    for (const name of [`sessions/${session}.json`, "sessions/notes.txt", `intents/${session}.json`, "authoring/broken.json"]) writeFileSync(join(dir, name), "{");
    writeFileSync(join(dir, "authoring", "triage.json"), JSON.stringify({ format: 1, id: "triage", instance, createdAt: 1, touchedAt: 1, package: "spex-packages/ada/triage", queued: [], failures: 0 }));
    return dir;
  };
  const [one, two] = ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  assert.deepEqual([...recordsIn(folder(one))].sort(), [one, `intents/${session}`, `sessions/${session}`]);
  assert.ok(!recordsIn(folder(two)).has(one), "two projects may each have an authoring session of one name");
  assert.equal(recordsIn(join(scratch, "nowhere")).size, 0);
});

test("space-158: a project that names no code, or code out of reach, keeps its records and says so on its row until a folder is chosen", async (t) => {
  const local = await sentProject("nocode", false);
  const home = await startHome("open-nocode", { starter: true, project: false });
  t.after(() => home.stop());
  await connect(home, local.bare);
  const folder = fresh("nocode");
  const from = home.client.mark();
  await home.client.expectOk("records.open", { branch: local.branch, folder });
  const row = (await home.client.waitRecords(from, (state) => state.repositories.some((entry) => entry.branch === local.branch && entry.sync.phase === "stopped"))).repositories.find((entry) => entry.branch === local.branch)!;
  assert.deepEqual(row.sync, { phase: "stopped", op: "open", step: "code", cause: "gone", message: "The records name no address for the code", guidance: "The records are here — Choose folder… for the code", retry: false });
  assert.ok(!existsSync(folder), "nothing is made in its place");
  assert.ok(existsSync(join(clonePath(home.dataDir, row.key), "project.json")));
  const chosen = codeProject("nocode-chosen").folder;
  await home.client.expectOk("project.rebind", { projectId: row.key, path: chosen });
  const bound = await home.client.repository(row.key);
  assert.deepEqual([bound.folder, bound.sync.phase], [chosen, "idle"], "chosen, there is nothing left to say");

  const away = await sentProject("away");
  renameSync(away.codeBare, `${away.codeBare}-away`);
  await home.client.expectOk("records.connect", { url: away.bare, confirmed: true });
  const place = fresh("away");
  const stopped = await open(home, away.branch, place);
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.step === "code" && !stopped.sync.retry && stopped.sync.command?.startsWith("git clone "), JSON.stringify(stopped.sync));
  assert.deepEqual(readdirSync(dirname(place)), [], "no part of a clone stays");
  // Back in reach, the same act brings the code alone.
  renameSync(`${away.codeBare}-away`, away.codeBare);
  assert.equal((await open(home, away.branch, place)).folder, place);
  assert.ok(existsSync(join(place, "README.md")));
});

test("space-63: an opening whose place is taken meanwhile takes the next free one and leaves the other as it is; asked twice, it is one", async (t) => {
  const { bare, branch } = await sentProject("taken");
  const home = await startHome("open-taken", { starter: true, project: false });
  t.after(() => home.stop());
  await connect(home, bare);
  let release = (): void => {};
  const held = new Promise<void>((resolveHeld) => { release = resolveHeld; });
  t.after(() => release());
  let reached = (): void => {};
  const publishing = new Promise<void>((resolveReached) => { reached = resolveReached; });
  let openings = 0;
  home.hooks.beforeStep = ({ op, at }) => { if (op !== "open") return; if (at === "publish") { reached(); return held; } openings += 1; };
  const from = home.client.mark();
  await home.client.expectOk("records.open", { branch });
  await publishing;
  await home.client.expectOk("records.open", { branch });
  const row = (await home.client.expectOk("records.get", {})).repositories.find((entry) => entry.branch === branch)!;
  assert.deepEqual([row.sync.phase, row.code, row.folder], ["running", null, null]);
  assert.deepEqual((await home.client.expectOk("records.get", {})).elsewhere, [], "being opened, it is not elsewhere");
  // Another project takes its very place while it waits.
  const taker = await addFolder(home, gitFolder("taken"));
  assert.equal(taker.key, row.key);
  writeFileSync(join(taker.clone, "mine.txt"), "written meanwhile\n");
  release();
  const opened = await settled(home, from, branch, false);
  assert.notEqual(opened.key, taker.key);
  assert.equal(git(clonePath(home.dataDir, opened.key), "rev-parse", "spex"), git(bare, "rev-parse", branch));
  assert.equal(readFileSync(join(taker.clone, "mine.txt"), "utf8"), "written meanwhile\n");
  assert.equal(openings, 1);
  assert.deepEqual(stagesOf(home), []);
});

test("space-158: an opening stopped by the reader keeps nothing and is retried; one cut short by a crash is cleared at the next start, at whichever step it fell", async (t) => {
  const { bare, branch } = await sentProject("crash");
  const shim = holdingGit("fetch --progress --no-tags --no-write-fetch-head");
  const home = await startHome("open-crash", { starter: true, project: false, env: { PATH: shim.path } });
  t.after(() => { shim.release(); return home.stop(); });
  await connect(home, bare);
  shim.hold();
  const from = home.client.mark();
  await home.client.expectOk("records.open", { branch });
  await shim.held();
  const running = (await home.client.waitRecords(from, (state) => state.repositories.some((row) => row.branch === branch && row.sync.phase === "running" && row.sync.cancelable))).repositories.find((row) => row.branch === branch)!;
  assert.deepEqual(await home.client.expectOk("records.cancel", { repository: running.key }), { stopped: true });
  const stopped = await settled(home, from, branch, false);
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.cause === "stopped" && stopped.sync.retry, JSON.stringify(stopped.sync));
  assert.deepEqual(stagesOf(home), []);
  shim.release();
  await home.stop();
  // Killed while the branch was fetched: its private folder stays behind.
  const workspace = dirname(ownClone(home.dataDir));
  const stage = join(workspace, ".open-abc123", "clone");
  mkdirSync(stage, { recursive: true });
  writeFileSync(join(stage, "project.json"), "half");
  const again = await startHome("open-crash-again", { dataDir: home.dataDir, project: false });
  t.after(() => again.stop());
  assert.deepEqual(stagesOf(again), []);
  // Killed once the records stood, before the code: opened again with its
  // folder it takes the code alone, an earlier part of it thrown away.
  const records = await open(again, branch);
  const head = git(clonePath(again.dataDir, records.key), "rev-parse", "spex");
  await again.stop();
  const folder = fresh("crash");
  mkdirSync(join(dirname(folder), `.${basename(folder)}.spex-open`));
  writeFileSync(join(dirname(folder), `.${basename(folder)}.spex-open`, "half"), "half");
  const later = await startHome("open-crash-later", { dataDir: home.dataDir, project: false });
  t.after(() => later.stop());
  const row = await open(later, branch, folder);
  assert.deepEqual([row.key, row.folder], [records.key, folder]);
  assert.equal(git(clonePath(later.dataDir, row.key), "rev-parse", "spex"), head);
  assert.deepEqual(readdirSync(dirname(folder)), [basename(folder)]);
});

test("space-32: an opening's clone is written for its owner alone while the core's own umask stays as it was", { skip: process.platform === "win32" }, async (t) => {
  const { bare, branch } = await sentProject("private");
  const shim = holdingGit("fetch --progress --no-tags --no-write-fetch-head");
  // The ordinary umask a desktop starts under; read back by setting it
  // again, synchronously.
  const readUmask = (): number => { const mask = process.umask(0o022); process.umask(mask); return mask; };
  const previous = process.umask(0o022);
  const home = await startHome("open-umask", { starter: true, project: false, env: { PATH: shim.path } });
  t.after(() => { shim.release(); process.umask(previous); return home.stop(); });
  await connect(home, bare);
  shim.hold();
  const from = home.client.mark();
  await home.client.expectOk("records.open", { branch });
  assert.equal(await shim.held(), "0077");
  assert.equal(readUmask(), 0o022, "the core's own is back while the child runs");
  shim.release();
  const { key } = await settled(home, from, branch, false);
  const clone = clonePath(home.dataDir, key);
  const wide = (dir: string): string[] => [dir, ...readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? wide(join(dir, entry.name)) : [join(dir, entry.name)]))]
    .filter((path) => (statSync(path).mode & 0o077) !== 0);
  assert.deepEqual(wide(join(clone, ".git", "objects")), []);
  assert.equal(statSync(clone).mode & 0o077, 0);
});

test("projects-45, projects-44: public GitHub code the records name by SSH is cloned over HTTPS with no credential", async (t) => {
  const { bare: codeBare, folder: codeFolder } = codeProject("site");
  const root = mkdtempSync(join(scratch, "public-"));
  mkdirSync(join(root, "ada"));
  git(root, "clone", "-q", "--bare", codeBare, join(root, "ada", "site.git"));
  const host = await startGitHttpHost({ root, username: "x", password: "y", anonymous: true });
  t.after(() => host.close());
  const bare = bareRepo();
  const sender = await startHome("public-sender", { project: false, env: otherDevice("public-sender") });
  git(codeFolder, "remote", "set-url", "origin", "git@github.com:ada/site.git");
  await connect(sender, bare);
  const { key } = await addFolder(sender, codeFolder);
  assert.equal((await firstSync(sender, key)).sync.phase, "done");
  await sender.stop();
  const home = await startHome("public-opener", {
    starter: true, project: false,
    // This computer's Git reaches the stand-in in github.com's place, and
    // has no SSH there at all.
    env: { GIT_SSH_COMMAND: "false", GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_1: `url.${host.url}/.insteadOf`, GIT_CONFIG_VALUE_1: "https://github.com/" },
  });
  t.after(() => home.stop());
  await connect(home, bare);
  const folder = fresh("site");
  const row = await open(home, projectBranch(key), folder);
  assert.equal(row.sync.phase, "done", JSON.stringify(row.sync));
  assert.equal(git(folder, "config", "remote.origin.url"), "https://github.com/ada/site.git");
  assert.equal(readFileSync(join(folder, "README.md"), "utf8"), "# site\n");
  assert.equal(host.credentialed, 0);
});

// ---------------------------------------------------------------------------
// What is too large to send
// ---------------------------------------------------------------------------

test("space-161: a record holding a file over 50,000,000 bytes stays out of the commit, is listed, and is sent once it is smaller; one sent before is never taken for deleted", async (t) => {
  const bare = bareRepo();
  const home = await startHome("large");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const branch = projectBranch(key);
  await connect(home, bare);
  // A new record: a package of two files, the one beside the large file
  // held with it.
  mkdirSync(join(clone, "assets"));
  writeFileSync(join(clone, "big.bin"), "");
  truncateSync(join(clone, "big.bin"), 50_000_001);
  writeFileSync(join(clone, "fits.bin"), "");
  truncateSync(join(clone, "fits.bin"), 50_000_000);
  writeFileSync(join(clone, "small.txt"), "one\n");
  const before = await home.client.repository(key);
  assert.deepEqual(before.tooLarge, [{ unit: "big.bin", label: "big.bin", size: 50_000_001 }], "listed before any sync");
  assert.ok(!before.local.some((unit) => unit.unit === "big.bin"));
  rmSync(join(clone, "fits.bin"));
  const first = await firstSync(home, key);
  assert.equal(first.sync.phase, "done", JSON.stringify(first.sync));
  assert.deepEqual(first.tooLarge.map((entry) => entry.unit), ["big.bin"]);
  assert.equal(git(bare, "ls-tree", "--name-only", branch, "big.bin", "small.txt"), "small.txt");
  // One sent before, grown since: the repository keeps what it has.
  truncateSync(join(clone, "small.txt"), 60_000_000);
  const grown = await home.client.sync(key);
  assert.ok(grown.sync.phase === "done" && !grown.sync.pushed, JSON.stringify(grown.sync));
  assert.deepEqual(grown.tooLarge, [
    { unit: "small.txt", label: "small.txt", size: 60_000_000 }, { unit: "big.bin", label: "big.bin", size: 50_000_001 },
  ]);
  assert.deepEqual(grown.local, []);
  assert.equal(git(bare, "show", `${branch}:small.txt`), "one");
  assert.equal(statSync(join(clone, "small.txt")).size, 60_000_000, "and this computer what it holds");
  // Changed there as well, neither side may win.
  await peerPush(peerClone(bare, branch), (dir) => { writeFileSync(join(dir, "small.txt"), "two\n"); });
  const both = await home.client.sync(key);
  assert.ok(both.sync.phase === "stopped" && both.sync.cause === "size_limit" && both.sync.step === "compare", JSON.stringify(both.sync));
  assert.match(both.sync.phase === "stopped" ? both.sync.message : "", /^“small\.txt” is too large to sync, and it changed at the records repository too$/);
  assert.equal(statSync(join(clone, "small.txt")).size, 60_000_000);
  // Small again, each goes.
  writeFileSync(join(clone, "small.txt"), "one\n");
  writeFileSync(join(clone, "big.bin"), "not so big\n");
  const last = await home.client.sync(key);
  assert.ok(last.sync.phase === "done" && last.sync.pushed, JSON.stringify(last.sync));
  assert.deepEqual(last.tooLarge, []);
  assert.equal(git(bare, "show", `${branch}:big.bin`), "not so big");
  assert.equal(readFileSync(join(clone, "small.txt"), "utf8"), "two\n");
});

test("space-161: a conversation is held back whole, by its title, and counts among what removing its project would lose", async (t) => {
  const bare = bareRepo();
  const home = await startHome("large-session");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const branch = projectBranch(key);
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const id = await runTurn(home, key, "Record the talk");
  const assets = join(clone, "sessions", `${id}.assets`);
  mkdirSync(assets, { recursive: true, mode: 0o700 });
  const talk = join(assets, "talk.bin");
  writeFileSync(talk, "", { mode: 0o600 });
  truncateSync(talk, 70_000_000);
  const other = await runTurn(home, key, "Something short");
  const row = await home.client.sync(key);
  assert.deepEqual(row.tooLarge, [{ unit: `sessions/${id}`, label: "Record the talk", size: 70_000_000 }], JSON.stringify(row.sync));
  const files = git(bare, "ls-tree", "-r", "--name-only", branch);
  assert.ok(!files.includes(id), "no part of it is sent");
  assert.ok(files.includes(other));
  await home.client.expectError("project.remove", { projectId: key }, "conflict", /^1 record is only on this computer\.$/);
  rmSync(talk);
  if (readdirSync(assets).length === 0) rmSync(assets, { recursive: true });
  const sent = await home.client.sync(key);
  assert.deepEqual([sent.sync.phase, sent.tooLarge], ["done", []], JSON.stringify(sent.sync));
  assert.ok(git(bare, "ls-tree", "-r", "--name-only", branch).includes(id));
});

test("space-15, space-50: a repository's own refusal of a file's size is told as one, not as missing access, with no word of its hook", async (t) => {
  const bare = bareRepo();
  const home = await startHome("size-refused");
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  const hook = join(bare, "hooks", "pre-receive");
  const refuse = (words: string): void => writeFileSync(hook, `#!/bin/sh\necho "${words}" >&2\necho "https://ada:s3cret-token@git.example.test/x" >&2\nexit 1\n`, { mode: 0o755 });
  refuse("GitLab: You are attempting to check in one or more blobs which exceed the 100MiB limit:");
  writeFileSync(join(clone, "photo.bin"), "bytes\n");
  const sized = await home.client.sync(key);
  assert.ok(sized.sync.phase === "stopped", JSON.stringify(sized.sync));
  assert.deepEqual([sized.sync.step, sized.sync.cause], ["push", "size_limit"], JSON.stringify(sized.sync));
  assert.match(sized.sync.message, /100MiB/);
  refuse("Nothing is taken today");
  const plain = await home.client.sync(key);
  assert.ok(plain.sync.phase === "stopped" && plain.sync.cause !== "size_limit" && plain.sync.step === "push", JSON.stringify(plain.sync));
  assert.ok(!stringsOf(home.client.messages).some((text) => text.includes("s3cret-token")), "a credential in Git's words goes nowhere");
  rmSync(hook);
  assert.ok((await home.client.sync(key)).sync.phase === "done", "what was saved is sent once it may be");
  assert.equal(prefsOf(home.dataDir)[`records:${key}:last`] !== undefined, true);
});
