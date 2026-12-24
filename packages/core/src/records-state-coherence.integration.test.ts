// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { clonePath, createRecordsHarness, OWN, projectBranch, RECORDS_REF, repositoryOf } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { startHome, addFolder, bareRepo, connect, firstSync, git, peerClone, peerPush, gitFolder, holdingGit } = fixture;
test.after(() => fixture.dispose());

/** A read taking the commit it holds of the records repository. */
const TIP = `rev-parse -q --verify ${RECORDS_REF}^{commit}`;

/** One synced project whose branch another computer then advanced. The
 * Git command `match` names can be held in that project's clone. */
async function advanced(name: string, match: string, options: { after?: boolean } = {}) {
  const dataDir = mkdtempSync(join(fixture.scratch, `${name}-`));
  const clone = clonePath(dataDir, `${OWN}/atlas-spex`);
  const shim = holdingGit(`-C ${clone} ${match}`, options);
  const home = await startHome(name, { dataDir, project: false, env: { PATH: shim.path } });
  const { key } = await addFolder(home, gitFolder("atlas"));
  const bare = bareRepo();
  await connect(home, bare);
  const synced = await firstSync(home, key);
  assert.equal(synced.sync.phase, "done", JSON.stringify(synced.sync));
  await peerPush(peerClone(bare, projectBranch(key)), (dir) => { writeFileSync(join(dir, "from-peer.md"), "from the peer\n"); });
  return { home, key, clone, bare, shim };
}

test("space-105: a read held while its counts are read cannot pair a completed Refresh with the earlier lists", async (t) => {
  const { home, key, clone, shim } = await advanced("coherent-ending", "rev-list --left-right --count");
  t.after(() => { shim.release(); return home.stop(); });
  // Both sides hold commits of their own, so the count walks real history.
  git(clone, "commit", "--allow-empty", "-qm", "ahead of the records repository");
  shim.hold();
  const reading = home.client.expectOk("records.get", {});
  await shim.held();
  await home.client.refresh();
  shim.release();
  const row = repositoryOf(await reading, key);
  assert.deepEqual([row.ahead, row.behind, row.incoming.map((unit) => unit.unit)], [1, 1, ["from-peer.md"]]);
});

test("space-105: an older recomputing read cannot replace a completed Refresh's plan", async (t) => {
  const { home, key, shim } = await advanced("coherent-plan", TIP, { after: true });
  t.after(() => { shim.release(); return home.stop(); });
  shim.hold();
  const reading = home.client.expectOk("records.get", {});
  await shim.held();
  const checked = repositoryOf(await home.client.refresh(), key);
  assert.deepEqual(checked.incoming.map((unit) => unit.unit), ["from-peer.md"]);
  shim.release();
  await reading;
  // Diff consumes the retained plan without another recomputing get,
  // so a fresh read cannot hide an obsolete read overwriting that plan.
  const diff = await home.client.expectOk("records.diff", { repository: key, unit: "from-peer.md", path: "from-peer.md", side: "remote" });
  assert.match(diff.patch, /^\+from the peer$/m);
});

test("space-105: branch counts and incoming units share captured commits when a tracking ref moves during a read", async (t) => {
  const { home, key, clone, shim } = await advanced("coherent-refs", TIP, { after: true });
  t.after(() => { shim.release(); return home.stop(); });
  const checked = repositoryOf(await home.client.refresh(), key);
  assert.deepEqual(checked.incoming.map((unit) => unit.unit), ["from-peer.md"]);
  const before = git(clone, "rev-parse", RECORDS_REF);
  const head = git(clone, "rev-parse", "HEAD");
  shim.hold();
  const reading = home.client.expectOk("records.get", {});
  await shim.held();
  git(clone, "update-ref", RECORDS_REF, head, before);
  shim.release();
  const row = repositoryOf(await reading, key);
  const incoming = row.incoming.map((unit) => unit.unit);
  assert.deepEqual([row.behind, incoming], incoming.includes("from-peer.md") ? [1, ["from-peer.md"]] : [0, []]);
});

test("space-105: an older idle read cannot replace a newer idle read's completed plan", async (t) => {
  const { home, key, clone, bare, shim } = await advanced("coherent-idle-plan", TIP, { after: true });
  t.after(() => { shim.release(); return home.stop(); });
  shim.hold();
  const older = home.client.expectOk("records.get", {});
  await shim.held();
  // Only the fixture's Git advances this clone's tracking ref; there is
  // no core operation whose boundary could invalidate the older read.
  git(clone, "fetch", "-q", "--no-tags", bare, `+refs/heads/${projectBranch(key)}:${RECORDS_REF}`);
  const newer = await home.client.repository(key);
  assert.deepEqual(newer.incoming.map((unit) => unit.unit), ["from-peer.md"]);
  shim.release();
  await older;
  const diff = await home.client.expectOk("records.diff", { repository: key, unit: "from-peer.md", path: "from-peer.md", side: "remote" });
  assert.match(diff.patch, /^\+from the peer$/m);
});
