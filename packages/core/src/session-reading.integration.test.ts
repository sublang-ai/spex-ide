// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createSessionStore } from "@sublang/playbook/session-store";
import { SessionReader } from "./session-reader.js";
import { seedHistorySession } from "./testing/demo.js";
import { createRecordsHarness } from "./testing/records-harness.js";
import { holdValidation } from "./testing/session-reader.js";

const fixture = createRecordsHarness();
const { scratch, addFolder, startHome, snapshot, turnRecords } = fixture;
test.after(() => fixture.dispose());

test("core-service-190: concurrent worker reads retain Playbook's results and storage refusals", async (t) => {
  const sessionsDir = join(scratch, "reading");
  const id = await seedHistorySession(sessionsDir, scratch, turnRecords("concurrent", 1));
  const earlier = randomUUID();
  writeFileSync(join(sessionsDir, `${earlier}.json`), JSON.stringify({ schemaVersion: 8 }), { mode: 0o600 });
  const before = snapshot(sessionsDir);
  const reader = new SessionReader();
  t.after(() => reader.close());
  const read = reader.store({ sessionsDir });
  const direct = createSessionStore({ sessionsDir });
  const [manifest, validation, bundle] = await Promise.all([
    read.readManifest(id), read.validate(id), read.exportBundle(id),
    assert.rejects(read.validate(earlier), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /session storage schema 8 is unsupported/);
      assert.equal(error.name, "UnsupportedSessionStorageError");
      assert.equal((error as { storageVersion?: number }).storageVersion, 8);
      return true;
    }),
  ]);
  assert.deepEqual(manifest, await direct.readManifest(id));
  assert.deepEqual(validation, await direct.validate(id));
  assert.deepEqual(bundle, await direct.exportBundle(id));
  assert.deepEqual(snapshot(sessionsDir), before);
});

test("core-service-190: losing the worker at open still lists the valid session without damage", async (t) => {
  const first = await startHome("reader-loss");
  t.after(() => first.stop());
  const { key, clone } = await addFolder(first, first.projectDir);
  await first.stop();
  const sessionsDir = join(clone, "sessions");
  const id = await seedHistorySession(sessionsDir, first.projectDir, turnRecords("read on restart", 1));
  const before = snapshot(sessionsDir);
  const gate = holdValidation(t, id);
  const opening = startHome("reader-restart", { dataDir: first.dataDir, project: false });
  await (await gate.reached).terminate();
  const home = await opening;
  t.after(() => home.stop());
  const session = (await home.client.expectOk("session.list", {})).find((row) => row.id === id);
  assert.ok(session);
  assert.equal(session.projectId, key);
  assert.equal(session.turns, 1);
  assert.ok(!(await home.client.expectOk("storage.diagnostics", {})).some((item) => item.file.includes(id)));
  assert.deepEqual(snapshot(sessionsDir), before);
});

test("core-service-190: the core answers while its worker is held and stop cancels the pending read", async (t) => {
  const id = randomUUID();
  const gate = holdValidation(t, id);
  const home = await startHome("reader-stop");
  t.after(() => home.stop());
  const { key } = await addFolder(home, home.projectDir);
  const shared = home.service["store"].sessionStore(key);
  await seedHistorySession(shared.sessionsDir, home.projectDir, turnRecords("large ".repeat(100_000), 1), id);
  const cancelled = assert.rejects(shared.validate(id), /Session reader closed/);
  const worker = await gate.reached;
  assert.ok((await home.client.expectOk("project.list", {})).some((row) => row.id === key));
  await home.stop();
  await cancelled;
  assert.equal(worker.threadId, -1);
  await assert.rejects(shared.readManifest(id), /Session reader closed/);
});
