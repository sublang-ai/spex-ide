// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Whose stopped work a new conversation takes up (DR-275, DR-134): the
// clone of a synced project holds other computers' conversations beside
// this one's. The core, Playbook's shell, its store and the CODE playbook
// are real; the provider alone is not.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createSessionStore } from "@sublang/playbook/session-store";
import { createRecordsHarness, projectBranch } from "./testing/records-harness.js";
import { failingScript } from "./testing/demo.js";
import { fakeAdapterImports } from "./testing/fake-adapter.js";
import { readSessionManifest } from "./testing/session-storage.js";
import { holdValidation } from "./testing/session-reader.js";

const { git, bareRepo, addFolder, startHome, connect, firstSync, peerClone, peerPush, runTurn, sleep, snapshot, dispose } = createRecordsHarness();
test.after(() => dispose());

const THIS = "00000000-0000-4000-8000-0000000000aa";
const OTHER = "00000000-0000-4000-8000-0000000000bb";

type Home = Awaited<ReturnType<typeof startHome>>;

/** A home whose CODE runs stop at their failing step. `starting` runs
 * inside each session's construction, before Playbook looks for stopped
 * work. */
const start = (name: string, options: { dataDir?: string; progressive?: boolean; watch?: boolean; starting?: () => Promise<void> } = {}): Promise<Home> => startHome(name, {
  playbooks: "real",
  progressive: options.progressive,
  ...(options.dataDir !== undefined ? { dataDir: options.dataDir, project: false } : {}),
  extra: {
    captainFactory: options.starting === undefined ? undefined : async () => ({ init: async () => { await options.starting?.(); }, handleBossTurn: async () => {}, dispose: async () => {} }),
    adapterImports: fakeAdapterImports(failingScript()).imports,
    ...(options.watch ? { watchConfig: true } : {}),
  },
});

/** The home runs on computer `device` from its next start. */
function runOn(home: Home, device: string): void {
  const file = join(home.dataDir, "home.yaml");
  writeFileSync(file, readFileSync(file, "utf8").replace(/^device: .*$/m, `device: ${device}`));
}

/** What a session holds for a later one to take up. */
async function stoppedWork(clone: string, id: string): Promise<string[]> {
  return Object.keys((await readSessionManifest(join(clone, "sessions", `${id}.json`)) as { retainedGenerations?: Record<string, unknown> }).retainedGenerations ?? {});
}

/** Every file of a session's own, with its bytes. */
const filesOf = (clone: string, id: string): [string, string][] =>
  [...snapshot(join(clone, "sessions"))].filter(([name]) => name.startsWith(id)).map(([name, bytes]) => [name, bytes.toString("base64")]);

/** No lease of the session stands in the clone: retired ones alone,
 * which Git ignores. */
function assertNoLease(clone: string, id: string): void {
  assert.deepEqual(readdirSync(join(clone, "sessions")).filter((name) => name.startsWith(`.${id}.`) && !name.startsWith(`.${id}.lock.retired.`)), []);
  assert.doesNotMatch(git(clone, "status", "--porcelain", "--untracked-files=all"), /\.lock/);
}

/** A home with one project where `device` left a CODE run stopped. */
async function stopOn(t: { after(fn: () => unknown): void }, device: string): Promise<{ home: Home; key: string; clone: string; stopped: string }> {
  const home = await start("takeover");
  t.after(() => home.stop());
  git(home.projectDir, "commit", "-q", "--allow-empty", "-m", "baseline");
  const { key, clone } = await addFolder(home, home.projectDir);
  await home.stop();
  runOn(home, device);
  const again = await start("takeover-stop", { dataDir: home.dataDir });
  t.after(() => again.stop());
  const stopped = await runTurn(again, key, "/code Rename the helper");
  assert.deepEqual(await stoppedWork(clone, stopped), ["code"]);
  await again.stop();
  return { home, key, clone, stopped };
}

test("space-162, core-service-173: a new conversation takes up this computer's stopped work", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, THIS);
  const again = await start("takeover-own", { dataDir: home.dataDir });
  t.after(() => again.stop());
  const { id } = await again.client.expectOk("session.create", { projectId: key });
  assert.deepEqual([await stoppedWork(clone, stopped), await stoppedWork(clone, id)], [[], ["code"]]);
});

test("space-162, core-service-173, core-service-189: a new conversation leaves another computer's stopped work as it stands", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, OTHER);
  runOn(home, THIS);
  const before = filesOf(clone, stopped);
  // While the start keeps it, the other computer's session reads as ever.
  const listed = async () => (await again.client.expectOk("session.list", {})).find((session) => session.id === stopped);
  let during: unknown;
  let lease: string | undefined;
  let read = false;
  const gate = holdValidation(t, stopped);
  const again = await start("takeover-other", { dataDir: home.dataDir, progressive: true, watch: true, starting: async () => {
    if (lease !== undefined) return;
    lease = await createSessionStore({ sessionsDir: join(clone, "sessions") }).readLeaseState(stopped);
    await sleep(600);
    during = await listed();
    read = (await again.client.command("history.get", { sessionId: stopped })).ok;
  } });
  t.after(() => again.stop());
  await gate.reached;
  const opening = again.client.expectOk("session.create", { projectId: key });
  assert.equal(await listed(), undefined);
  gate.release();
  const { id: fresh } = await opening;
  const idle = await listed();
  assert.ok(idle?.runsOn && !idle.live && !idle.continuable, JSON.stringify(idle));
  const next = await runTurn(again, key, "/code Something else", fresh);
  assert.equal(lease, "active", "kept while the session starts");
  assert.ok(read, "its history reads meanwhile");
  assert.deepEqual(during, idle);
  assert.deepEqual(await listed(), idle);
  assert.deepEqual(filesOf(clone, stopped), before);
  assertNoLease(clone, stopped);
  // The next one meets this computer's own stopped work first.
  assert.deepEqual(await stoppedWork(clone, next), ["code"]);
  const { id } = await again.client.expectOk("session.create", { projectId: key });
  assert.deepEqual([await stoppedWork(clone, next), await stoppedWork(clone, id)], [[], ["code"]]);
  assert.deepEqual(filesOf(clone, stopped), before);
});

test("core-service-173: this computer's stopped work behind another computer's newer one stays with its conversation", async (t) => {
  const { home, key, clone, stopped: own } = await stopOn(t, THIS);
  runOn(home, OTHER);
  const there = await start("takeover-there", { dataDir: home.dataDir });
  t.after(() => there.stop());
  const theirs = await runTurn(there, key, "/code Work elsewhere");
  await there.stop();
  runOn(home, THIS);
  const before = [filesOf(clone, own), filesOf(clone, theirs)];
  assert.deepEqual([await stoppedWork(clone, own), await stoppedWork(clone, theirs)], [["code"], ["code"]]);
  const again = await start("takeover-behind", { dataDir: home.dataDir });
  t.after(() => again.stop());
  const { id } = await again.client.expectOk("session.create", { projectId: key });
  assert.deepEqual(await stoppedWork(clone, id), [], "Playbook tries the newest alone");
  assert.deepEqual([filesOf(clone, own), filesOf(clone, theirs)], before);
  const listed = await again.client.expectOk("session.list", {});
  assert.deepEqual([own, theirs].map((session) => listed.find((entry) => entry.id === session)?.continuable ?? false), [true, false]);
  assertNoLease(clone, theirs);
});

test("core-service-173: a conversation that fails to start lets go of another computer's", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, OTHER);
  runOn(home, THIS);
  const before = filesOf(clone, stopped);
  let failing = true;
  const again = await start("takeover-fails", { dataDir: home.dataDir, starting: async () => { if (failing) throw new Error("the runtime did not start"); } });
  t.after(() => again.stop());
  await again.client.expectError("session.create", { projectId: key }, "invalid_config", /the runtime did not start/);
  assertNoLease(clone, stopped);
  failing = false;
  // What keeps a lease from being had is no reason to go on without it.
  writeFileSync(join(clone, "sessions", `.${stopped}.lock`), "");
  await again.client.expectError("session.create", { projectId: key }, "busy", /cannot acquire Captain session/);
  assert.deepEqual(filesOf(clone, stopped), before);
});

for (const { loosened, at, mode } of [
  { loosened: "a sessions folder others may read", at: () => "", mode: 0o755 },
  { loosened: "another computer's session others may read", at: (id: string) => `${id}.json`, mode: 0o644 },
]) {
  test(`core-service-173: ${loosened} refuses no new conversation, and its work stays`, async (t) => {
    const { home, key, clone, stopped } = await stopOn(t, OTHER);
    runOn(home, THIS);
    const before = filesOf(clone, stopped);
    const again = await start("takeover-loosened", { dataDir: home.dataDir });
    t.after(() => again.stop());
    chmodSync(join(clone, "sessions", at(stopped)), mode);
    const { id } = await again.client.expectOk("session.create", { projectId: key });
    assert.deepEqual(await stoppedWork(clone, id), []);
    assert.deepEqual(filesOf(clone, stopped), before);
    assertNoLease(clone, stopped);
  });
}

test("core-service-173: a new conversation starts empty beside another computer's that a program holds", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, OTHER);
  runOn(home, THIS);
  const before = filesOf(clone, stopped);
  const again = await start("takeover-held", { dataDir: home.dataDir });
  t.after(() => again.stop());
  const holder = await createSessionStore({ sessionsDir: join(clone, "sessions") }).acquireManagement(stopped);
  const { id } = await again.client.expectOk("session.create", { projectId: key });
  await holder.assertOwner();
  assert.deepEqual(await stoppedWork(clone, id), []);
  assert.deepEqual(filesOf(clone, stopped), before);
  await holder.release();
  assertNoLease(clone, stopped);
});

test("core-service-173: a lease that could not be released is released at the next try", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, OTHER);
  runOn(home, THIS);
  const again = await start("takeover-release", { dataDir: home.dataDir });
  t.after(() => again.stop());
  const store = again.service["store"];
  const release = await store.keepFromTakeover(key, home.projectDir);
  // A folder where Playbook puts the released lease stands in its way.
  const lock = join(clone, "sessions", `.${stopped}.lock`);
  const { ownerToken } = JSON.parse(readFileSync(join(lock, "owner.json"), "utf8")) as { ownerToken: string };
  mkdirSync(`${lock}.retired.${ownerToken}`, { mode: 0o700 });
  await release();
  assert.throws(() => assertNoLease(clone, stopped), "the lease still stands");
  (await store.sessionsTurn(key))();
  rmSync(`${lock}.retired.${ownerToken}`, { recursive: true });
  await release();
  assertNoLease(clone, stopped);
});

test("core-service-173: a deletion waits for the start that takes up the conversation's work", async (t) => {
  const { home, key, clone, stopped } = await stopOn(t, THIS);
  const before = filesOf(clone, stopped);
  let deletion: Promise<{ ok: boolean }> | undefined;
  const again = await start("takeover-delete", { dataDir: home.dataDir, starting: async () => {
    if (deletion) return;
    deletion = again.client.command("session.delete", { sessionId: stopped });
    await sleep(500);
    assert.deepEqual(filesOf(clone, stopped), before);
  } });
  t.after(() => again.stop());
  const { id } = await again.client.expectOk("session.create", { projectId: key });
  assert.equal((await deletion)?.ok, true);
  assert.deepEqual(await stoppedWork(clone, id), ["code"]);
  assert.deepEqual(filesOf(clone, stopped), []);
});

for (const when of ["while a conversation starts", "just before one starts"] as const) {
  test(`core-service-173: work a sync brings ${when} stays the other computer's`, async (t) => {
    const { home, key, clone, stopped } = await stopOn(t, OTHER);
    // Playbook takes work over only between homes of the same paths, so
    // this home plays both: the other computer's session leaves it here,
    // and comes back through the repository.
    const portable = filesOf(clone, stopped).filter(([name]) => !name.endsWith(".hints.json"));
    const sent = join(home.projectDir, "..", `sent-${stopped}`);
    for (const name of readdirSync(join(clone, "sessions")).filter((entry) => entry.includes(stopped))) {
      if (!name.startsWith(".") && !name.endsWith(".hints.json")) cpSync(join(clone, "sessions", name), join(sent, name), { recursive: true });
      rmSync(join(clone, "sessions", name), { recursive: true });
    }
    runOn(home, THIS);
    let starting: (() => Promise<void>) | undefined;
    const here = await start("takeover-sync", { dataDir: home.dataDir, starting: async () => { await starting?.(); } });
    t.after(() => here.stop());
    const bare = bareRepo();
    await connect(here, bare);
    assert.equal((await firstSync(here, key)).sync.phase, "done");
    await peerPush(peerClone(bare, projectBranch(key)), (dir) => cpSync(sent, join(dir, "sessions"), { recursive: true }));
    const create = async (): Promise<string> => (await here.client.expectOk("session.create", { projectId: key })).id;
    let created: string | undefined;
    let sync: ReturnType<typeof here.client.sync> | undefined;
    if (when === "while a conversation starts") {
      // The start has chosen what it keeps, so what arrives waits for it.
      let applying = false;
      here.hooks.beforeStep = ({ step }) => { applying ||= step === "apply"; };
      starting = async () => {
        if (sync) return;
        sync = here.client.sync(key);
        const deadline = Date.now() + 20_000;
        while (!applying) {
          assert.ok(Date.now() < deadline, "the sync did not reach its apply step within 20 seconds");
          await sleep(10);
        }
        await sleep(500);
        assert.deepEqual(filesOf(clone, stopped), []);
      };
      created = await create();
    } else {
      // Written, and not yet read into the core's listing.
      here.hooks.beforeStep = async ({ step }) => {
        if (step !== "refresh") return;
        assert.deepEqual(filesOf(clone, stopped), portable);
        assert.ok(!(await here.client.expectOk("session.list", {})).some((session) => session.id === stopped));
        created = await create();
      };
      sync = here.client.sync(key);
    }
    assert.equal((await sync)?.sync.phase, "done");
    assert.ok(created);
    assert.deepEqual(await stoppedWork(clone, created), []);
    assert.deepEqual(filesOf(clone, stopped), portable);
    assertNoLease(clone, stopped);
  });
}
