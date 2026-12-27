// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createSessionStore } from "@sublang/playbook/session-store";
import { Home } from "./home.js";
import { currentSession } from "./session.js";
import type { ServerMessage } from "./protocol.js";
import { SessionReader } from "./session-reader.js";
import { seedHistorySession } from "./testing/demo.js";
import { Client, copySessionSnapshot, createRecordsHarness } from "./testing/records-harness.js";
import { sessionsRead } from "./testing/session-listing.js";
import { holdValidation, pauseValidation } from "./testing/session-reader.js";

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

async function reopen(t: TestContext, dataDir: string, watchConfig = false) {
  const home = await startHome("reader-restart", { dataDir, project: false, progressive: true, extra: { watchConfig } });
  t.after(() => home.stop());
  return home;
}

async function opening(client: Client) {
  await client.waitFor((m) => m.type === "sessions.reading");
  const [hello, reading] = client.messages;
  assert.ok(hello.type === "hello");
  assert.equal(hello.protocolVersion, 39);
  assert.ok(reading.type === "sessions.reading");
  return reading.projectIds;
}

test("core-service-189: ready history and a partial ledger survive reconnect while a dispatch waits", async (t) => {
  const first = await startHome("reader-dispatch");
  t.after(() => first.stop());
  const ready = await addFolder(first, fixture.gitFolder("a-ready"));
  const pending = await addFolder(first, fixture.gitFolder("b-pending"));
  const readyId = await fixture.runTurn(first, ready.key, "Already here");
  const projectId = pending.key;
  const intent = await first.client.expectOk("intent.queue", { projectId, text: "Once only" });
  const sessionId = (await first.client.expectOk("session.create", { projectId })).id;
  const submission = { sessionId, intentId: intent.id, text: intent.text };
  await first.client.expectOk("turn.submit", submission);
  await first.client.waitFor((m) => m.type === "session.state" && m.session.id === sessionId && !m.session.live && m.session.turns === 1);
  const original = await first.client.expectOk("ledger.get", {});
  const stamp = original.intents.find((row) => row.intent.id === intent.id)?.intent.dispatched;
  assert.equal(stamp?.sessionId, sessionId);
  assert.ok(original.attention.some((row) => row.intentId === intent.id));
  await first.stop();
  const sessionsDir = join(pending.clone, "sessions");
  const before = snapshot(sessionsDir);
  const gate = holdValidation(t, sessionId);
  const home = await reopen(t, first.dataDir);
  await gate.reached;
  assert.ok((await opening(home.client)).includes(projectId));
  home.client.close();
  const client = new Client(home.service.port());
  t.after(() => client.close());
  await client.open();
  assert.deepEqual(await opening(client), [projectId]);
  assert.ok((await client.expectOk("project.list", {})).some((row) => row.id === projectId));
  assert.deepEqual((await client.expectOk("session.list", {})).map((row) => row.id), [readyId]);
  const readyHistory = await client.expectOk("history.get", { sessionId: readyId });
  assert.ok(readyHistory.records.some(({ record }) => record.type === "turn_started"));
  await client.expectOk("config.get", {});

  client.sendRaw(JSON.stringify({ type: "history.get", id: "history", sessionId }));
  client.sendRaw(JSON.stringify({ type: "ledger.history", id: "page", projectId }));
  client.sendRaw(JSON.stringify({ type: "intent.edit", id: "edit", intentId: intent.id, text: "Should remain history" }));
  client.sendRaw(JSON.stringify({ type: "turn.submit", id: "repeat", ...submission }));
  const partial = await client.expectOk("ledger.get", {});
  assert.deepEqual(partial.reading, [projectId]);
  assert.ok(!partial.intents.some((row) => row.intent.projectId === projectId));
  assert.deepEqual(partial.attention, original.attention.filter((row) => row.projectId !== projectId));
  assert.equal(partial.badge, partial.attention.length);
  assert.ok(!client.messages.some((m) => m.type === "reply" && ["history", "page", "edit", "repeat"].includes(m.id)));
  gate.release();

  const done = await client.waitFor(sessionsRead);
  const published = client.messages.findIndex((m) => m.type === "session.state" && m.session.id === sessionId);
  assert.ok(published >= 0 && published < client.messages.indexOf(done));
  const history = await client.waitFor((m) => m.type === "reply" && m.id === "history");
  assert.ok(history.type === "reply" && history.ok);
  assert.deepEqual(history.result, await client.expectOk("history.get", { sessionId }));
  const page = await client.waitFor((m) => m.type === "reply" && m.id === "page");
  assert.ok(page.type === "reply" && page.ok);
  const edit = await client.waitFor((m) => m.type === "reply" && m.id === "edit");
  assert.ok(edit.type === "reply" && !edit.ok);
  assert.equal(edit.error.code, "conflict");
  const repeat = await client.waitFor((m) => m.type === "reply" && m.id === "repeat");
  assert.ok(repeat.type === "reply" && !repeat.ok);
  assert.equal(repeat.error.code, "conflict");
  assert.match(repeat.error.message, /already dispatched/);
  const ledger = await client.expectOk("ledger.get", {});
  assert.deepEqual(ledger.reading ?? [], []);
  assert.deepEqual(ledger.intents.find((row) => row.intent.id === intent.id)?.intent.dispatched, stamp);
  assert.deepEqual(ledger.attention, original.attention);
  const current = currentSession(await client.expectOk("session.list", {}), projectId);
  assert.equal(current?.id, sessionId);
  assert.equal(current?.turns, 1);
  assert.deepEqual(snapshot(sessionsDir), before);
});

for (const removal of ["file", "project"]) {
  test(`core-service-189: a shared dispatch survives ${removal} removal during validation`, async (t) => {
    const first = await startHome("shared-dispatch", { project: false });
    t.after(() => first.stop());
    const original = await addFolder(first, fixture.gitFolder("b-original"));
    const copy = await addFolder(first, fixture.gitFolder("c-copy"));
    const unrelated = await addFolder(first, fixture.gitFolder(removal === "file" ? "a-ready" : "d-pending"));
    const otherId = await fixture.runTurn(first, unrelated.key, "Unrelated");
    const projectId = original.key;
    const intent = await first.client.expectOk("intent.queue", { projectId, text: "Dispatch once" });
    const sessionId = (await first.client.expectOk("session.create", { projectId })).id;
    await first.client.expectOk("turn.submit", { sessionId, intentId: intent.id, text: intent.text });
    await first.client.waitFor((m) => m.type === "session.state" && m.session.id === sessionId && !m.session.live && m.session.turns === 1);
    await first.stop();
    copySessionSnapshot(join(original.clone, "sessions"), join(copy.clone, "sessions"), sessionId);
    const gate = pauseValidation(t, removal === "file" ? sessionId : otherId, "after");
    const { client } = await reopen(t, first.dataDir);
    await gate.reached;
    if (removal === "file") {
      await client.expectOk("project.remove", { projectId: unrelated.key, confirm: true });
      rmSync(join(copy.clone, "sessions", sessionId + ".json"));
    } else {
      assert.equal((await client.expectOk("session.list", {})).find((s) => s.id === sessionId)?.projectId, copy.key);
      await client.expectOk("project.remove", { projectId: copy.key, confirm: true });
    }
    const partial = await client.expectOk("ledger.get", {});
    assert.deepEqual(partial.reading?.slice().sort(), [original.key, removal === "file" ? copy.key : unrelated.key]);
    assert.ok(!partial.intents.some((row) => row.intent.id === intent.id));
    gate.release();
    await client.waitFor(sessionsRead);
    const listed = await client.expectOk("session.list", {});
    assert.deepEqual(listed.filter((s) => s.id === sessionId).map((s) => s.projectId), [original.key]);
    const ledger = await client.expectOk("ledger.get", {});
    assert.ok(ledger.attention.some((row) => row.intentId === intent.id));
  });
}

test("core-service-190: an unreadable last copy keeps the other clone's history without allowing continuation", async (t) => {
  const first = await startHome("damaged-copy", { project: false });
  t.after(() => first.stop());
  const path = fixture.gitFolder("a-readable");
  const original = await addFolder(first, path);
  const copy = await addFolder(first, fixture.gitFolder("b-unreadable"));
  const sessionId = await fixture.runTurn(first, original.key, "Keep the history");
  const history = await first.client.expectOk("history.get", { sessionId });
  await first.stop();
  copySessionSnapshot(join(original.clone, "sessions"), join(copy.clone, "sessions"), sessionId);
  const root = join(copy.clone, "sessions", sessionId + ".json");
  const intact = readFileSync(root);
  writeFileSync(root, "{");
  const again = await startHome("damaged-copy-again", { dataDir: first.dataDir, project: false });
  t.after(() => again.stop());
  const { client } = again;
  const listed = async () => (await client.expectOk("session.list", {}))
    .map((s) => [s.id, s.projectId, !!s.continuable]);
  assert.deepEqual(await listed(), [[sessionId, original.key, false]]);
  assert.deepEqual(await client.expectOk("history.get", { sessionId }), history);
  assert.ok((await client.expectOk("storage.diagnostics", {})).some((d) => d.file === root && d.blocking));
  await client.expectError("turn.submit", { sessionId, text: "Do not write" }, "invalid_request");
  // A newly damaged copy on a rescan follows the same rule as at open.
  writeFileSync(root, intact);
  await client.expectOk("project.register", { path });
  assert.deepEqual(await listed(), [[sessionId, copy.key, false]]);
  assert.ok(!(await client.expectOk("storage.diagnostics", {})).some((d) => d.file === root));
  writeFileSync(root, "{");
  await client.expectOk("project.register", { path });
  assert.deepEqual(await listed(), [[sessionId, original.key, false]]);
  assert.ok((await client.expectOk("storage.diagnostics", {})).some((d) => d.file === root && d.blocking));
  await client.expectOk("project.remove", { projectId: copy.key, confirm: true });
  assert.deepEqual(await listed(), [[sessionId, original.key, true]]);
  assert.ok(!(await client.expectOk("storage.diagnostics", {})).some((d) => d.file === root));
});

async function savedHistory(t: TestContext, prompt = "Prior history", sessionId?: string) {
  const first = await startHome("reader-history");
  t.after(() => first.stop());
  const { key, clone } = await addFolder(first, first.projectDir);
  await first.stop();
  const sessionsDir = join(clone, "sessions");
  const id = await seedHistorySession(sessionsDir, first.projectDir, turnRecords(prompt, 1), sessionId);
  return { key, sessionsDir, id, dataDir: first.dataDir, cwd: first.projectDir };
}

test("core-service-189: a named history is read ahead of its idle neighbour", async (t) => {
  const { key, id, dataDir, sessionsDir, cwd } = await savedHistory(t, "First", "10000000-0000-4000-8000-000000000001");
  const idle = await seedHistorySession(sessionsDir, cwd, turnRecords("Idle", 1), "20000000-0000-4000-8000-000000000002");
  const requested = await seedHistorySession(sessionsDir, cwd, turnRecords("Requested", 1), "30000000-0000-4000-8000-000000000003");
  const first = pauseValidation(t, id, "before");
  const next = holdValidation(t, idle);
  const { client } = await reopen(t, dataDir);
  await first.reached;
  const channel = { kind: "session", sessionId: requested };
  for (const type of ["subscribe", "unsubscribe"]) client.sendRaw(JSON.stringify({ type, id: type, channel }));
  client.sendRaw(JSON.stringify({ type: "history.get", id: "requested", sessionId: requested }));
  assert.deepEqual(await client.expectOk("session.list", {}), []);
  first.release();
  await next.reached;
  const reply = await client.waitFor((m) => m.type === "reply" && m.id === "requested", 10_000);
  assert.ok(reply.type === "reply" && reply.ok);
  assert.deepEqual(client.messages.flatMap((m) => m.type === "reply" && m.ok &&
    ["subscribe", "unsubscribe"].includes(m.id) ? [m.id] : []), ["subscribe", "unsubscribe"]);
  assert.deepEqual((await client.expectOk("session.list", {})).map((row) => row.id).sort(), [id, requested]);
  assert.deepEqual((await client.expectOk("ledger.get", {})).reading, [key]);
  next.release();
  await client.waitFor(sessionsRead);
});

test("core-service-189: a new conversation starts beside unread idle history of its project", async (t) => {
  const { key, id, dataDir } = await savedHistory(t);
  const gate = holdValidation(t, id);
  const { client } = await reopen(t, dataDir);
  await gate.reached;
  assert.deepEqual(await opening(client), [key]);
  const path = fixture.gitFolder("another-project");
  assert.equal((await client.expectOk("project.register", { path })).path, path);
  const queued = await client.expectOk("intent.queue", { projectId: key, text: "Unsent" });
  const edited = await client.expectOk("intent.edit", { intentId: queued.id, text: "Still unsent" });
  assert.equal(edited.text, "Still unsent");
  await client.expectOk("intent.close", { intentId: queued.id, as: "dropped" });
  const fresh = await client.expectOk("session.create", { projectId: key });
  assert.notEqual(fresh.id, id);
  assert.deepEqual((await client.expectOk("session.list", {})).map((row) => row.id), [fresh.id]);
  assert.deepEqual((await client.expectOk("ledger.get", {})).reading, [key]);
  gate.release();
  await client.waitFor(sessionsRead);
  assert.deepEqual((await client.expectOk("session.list", {})).map((row) => row.id).sort(), [fresh.id, id].sort());
});

test("core-service-190: a writer appending faster than validation leaves both projects readable", async (t) => {
  const first = await startHome("reader-append", { project: false });
  t.after(() => first.stop());
  const busy = await addFolder(first, fixture.gitFolder("a-busy"));
  const idle = await addFolder(first, fixture.gitFolder("b-idle"));
  const id = await fixture.runTurn(first, busy.key, "Already saved");
  const other = await fixture.runTurn(first, idle.key, "Other project");
  await first.stop();

  const lease = await createSessionStore({ sessionsDir: join(busy.clone, "sessions") }).acquire(id);
  t.after(() => lease.release());
  let written = 0;
  const append = () => lease.append({ type: "captain_reply", timestamp: Date.now(), turnId: 1, text: `Progress ${++written}` });
  await append();
  // Append to the open segment before every validation can return,
  // independent of the machine's speed. Bound the writer on regression.
  const store = SessionReader.prototype.store;
  t.mock.method(SessionReader.prototype, "store", function (this: SessionReader, options: Parameters<typeof store>[0]) {
    const shared = store.call(this, options);
    const validate: typeof shared.validate = async (...args) => {
      const result = await shared.validate(...args);
      if (args[0] === id && written < 20) {
        await append();
        await append();
      }
      return result;
    };
    return { ...shared, validate };
  });
  const { client } = await reopen(t, first.dataDir, true);
  await client.waitFor(sessionsRead, 20_000);
  const listed = await client.expectOk("session.list", {});
  assert.ok(written >= 3 && written < 20, "both sessions arrived while the writer kept appending");
  assert.deepEqual(listed.map((row) => row.id).sort(), [id, other].sort());
  assert.equal(listed.find((row) => row.id === id)?.externalWriter, "active");
  const history = await client.expectOk("history.get", { sessionId: id });
  assert.ok(history.records.some(({ record }) => record.type === "captain_reply" && record.text === "Progress 1"));
  assert.deepEqual((await client.expectOk("ledger.get", {})).reading ?? [], []);
  await lease.assertOwner();
});

test("core-service-189: a writer on unread history still holds its project", async (t) => {
  const { key, id, dataDir, sessionsDir } = await savedHistory(t);
  const lease = await createSessionStore({ sessionsDir }).acquireManagement(id);
  t.after(() => lease.release());
  const gate = holdValidation(t, id);
  const { client } = await reopen(t, dataDir);
  await gate.reached;
  client.sendRaw(JSON.stringify({ type: "session.create", id: "create", projectId: key }));
  assert.deepEqual(await client.expectOk("session.list", {}), []);
  assert.ok(!client.messages.some((m) => m.type === "reply" && m.id === "create"));
  gate.release();
  const reply = await client.waitFor((m) => m.type === "reply" && m.id === "create");
  assert.ok(reply.type === "reply" && !reply.ok);
  assert.equal(reply.error.code, "busy");
  const listed = await client.expectOk("session.list", {});
  assert.deepEqual(listed.map((row) => [row.id, row.externalWriter]), [[id, "active"]]);
  await lease.assertOwner();
});

test("core-service-189: an unpaired clone reports incomplete previews and an ignored clone still refreshes the ledger", async (t) => {
  const first = await startHome("reader-repairs");
  t.after(() => first.stop());
  const cwd = fixture.gitFolder("a-unpaired");
  const unpaired = await addFolder(first, cwd);
  const damaged = await addFolder(first, fixture.gitFolder("b-damaged"));
  const earlier = await addFolder(first, fixture.gitFolder("c-earlier"));
  await first.stop();
  const file = Home.load(first.dataDir);
  file.unpair(unpaired.key);
  file.save();
  const id = await seedHistorySession(join(unpaired.clone, "sessions"), cwd, turnRecords("Preview", 1));
  const invalid = randomUUID();
  const ignored = randomUUID();
  for (const { clone } of [damaged, earlier]) mkdirSync(join(clone, "sessions"), { recursive: true, mode: 0o700 });
  writeFileSync(join(damaged.clone, "sessions", invalid + ".json"), "{", { mode: 0o600 });
  writeFileSync(join(earlier.clone, "sessions", ignored + ".json"), JSON.stringify({ schemaVersion: 8 }), { mode: 0o600 });
  const gate = holdValidation(t, id);
  const { client } = await reopen(t, first.dataDir);
  await gate.reached;
  assert.deepEqual(new Set(await opening(client)), new Set([unpaired.key, damaged.key, earlier.key]));
  const pending = await client.expectOk("storage.diagnostics", {});
  assert.equal(pending.find((row) => row.repair?.repository === unpaired.key)?.repair?.reading, true);
  assert.ok(!pending.some((row) => row.file.includes(invalid)));
  const from = client.mark();
  gate.release();
  await client.waitFor(sessionsRead);
  await client.waitFor((m) => client.messages.indexOf(m) >= from && m.type === "intents.changed" && m.projectIds.includes(earlier.key));
  const diagnostics = await client.expectOk("storage.diagnostics", {});
  const repair = diagnostics.find((row) => row.repair?.repository === unpaired.key)?.repair;
  assert.equal(repair?.reading, undefined);
  assert.equal(repair?.sessions, 1);
  assert.equal(repair?.conversations?.[0]?.id, id);
  assert.ok(diagnostics.some((row) => row.file.includes(invalid) && row.blocking));
  assert.ok(!diagnostics.some((row) => row.file.includes(ignored)));
  assert.deepEqual((await client.expectOk("session.list", {})).map((row) => row.id), [id]);
});

test("core-service-190: losing the worker at open still lists the valid session without damage", async (t) => {
  const { key, id, dataDir, sessionsDir } = await savedHistory(t);
  const before = snapshot(sessionsDir);
  const gate = holdValidation(t, id);
  const { client } = await reopen(t, dataDir);
  const worker = await gate.reached;
  assert.deepEqual(await opening(client), [key]);
  await worker.terminate();
  await client.waitFor(sessionsRead);
  const session = (await client.expectOk("session.list", {})).find((row) => row.id === id);
  assert.ok(session);
  assert.equal(session.projectId, key);
  assert.equal(session.turns, 1);
  assert.ok(!(await client.expectOk("storage.diagnostics", {})).some((item) => item.file.includes(id)));
  assert.deepEqual(snapshot(sessionsDir), before);
});

for (const change of ["replacement", "removal"] as const) {
  test(`core-service-190: ${change} during validation discards the first result before publication`, async (t) => {
    const { key, id, dataDir, sessionsDir, cwd } = await savedHistory(t, "First", "10000000-0000-4000-8000-000000000001");
    const idle = await seedHistorySession(sessionsDir, cwd, turnRecords("Idle", 1), "20000000-0000-4000-8000-000000000002");
    const gate = pauseValidation(t, id, "after");
    const { client } = await reopen(t, dataDir, true);
    await gate.reached;
    assert.deepEqual(await opening(client), [key]);
    client.sendRaw(JSON.stringify({ type: "history.get", id: "waiting", sessionId: id }));
    assert.deepEqual(await client.expectOk("session.list", {}), []);
    rmSync(join(sessionsDir, id + ".json"));
    rmSync(join(sessionsDir, id + ".replay"), { recursive: true });
    if (change === "replacement") await seedHistorySession(sessionsDir, cwd, turnRecords("New history", 1), id);
    gate.release();
    const done = await client.waitFor(sessionsRead);
    const history = await client.waitFor((m) => m.type === "reply" && m.id === "waiting");
    assert.ok(history.type === "reply");
    const listed = await client.expectOk("session.list", {});
    const states = client.messages.filter((m) => m.type === "session.state" && m.session.id === id);
    const first = client.messages.find((m) => m.type === "session.state");
    assert.ok(first?.type === "session.state" && first.session.id === idle, "a retry gives the idle session a turn");
    if (change === "removal") {
      assert.deepEqual(states, []);
      assert.deepEqual(listed.map((row) => row.id), [idle]);
      assert.ok(!history.ok);
      assert.equal(history.error.code, "not_found");
    } else {
      assert.ok(states.length && client.messages.indexOf(states[0]) < client.messages.indexOf(done));
      for (const state of states) assert.ok(state.type === "session.state" && state.session.title === "New history");
      assert.deepEqual(listed.map((row) => row.title).sort(), ["Idle", "New history"]);
      const fresh = await client.expectOk("history.get", { sessionId: id });
      assert.deepEqual(fresh.records.map(({ seq, record }) => [seq, record.type]), [[1, "turn_started"], [2, "turn_finished"]]);
      assert.ok(history.ok);
      assert.deepEqual(history.result, fresh);
    }
    assert.ok(!(await client.expectOk("storage.diagnostics", {})).some((item) => item.file.includes(id)));
  });
}

test("core-service-190: stop cancels history waiting on a large validation and leaves no worker or publication", async (t) => {
  const { key, id, dataDir, sessionsDir } = await savedHistory(t, "large ".repeat(100_000));
  const before = snapshot(sessionsDir);
  const gate = holdValidation(t, id);
  const home = await reopen(t, dataDir);
  const worker = await gate.reached;
  const { client, service } = home;
  assert.deepEqual(await opening(client), [key]);
  client.sendRaw(JSON.stringify({ type: "history.get", id: "waiting", sessionId: id }));
  assert.ok((await client.expectOk("project.list", {})).some((row) => row.id === key));
  assert.ok(!client.messages.some((m) => m.type === "reply" && m.id === "waiting"));
  const shared = service["store"].sessionStore(key);
  const cancelled = assert.rejects(shared.validate(id), /Session reader closed/);
  const waiting = assert.rejects(service["store"].unread.waitForSession(id), { code: "busy" });
  const broadcasts = t.mock.method(service as unknown as { broadcast(message: ServerMessage): void }, "broadcast");
  const start = Date.now();
  await home.stop();
  await Promise.all([waiting, cancelled]);
  assert.ok(Date.now() - start < 15_000);
  assert.equal(worker.threadId, -1);
  await assert.rejects(shared.readManifest(id), /Session reader closed/);
  assert.ok(!broadcasts.mock.calls.some(({ arguments: [m] }) => m.type === "session.state" || m.type === "sessions.reading"));
  assert.deepEqual(snapshot(sessionsDir), before);
});
