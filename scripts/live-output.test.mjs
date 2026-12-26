// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkDesktopTeardown, installDesktopCleanup } from "./desktop-teardown.mjs";
import { livePlayerOutput, releasedAfterAbort } from "./live-output.mjs";

const prompt = { sessionId: "session", seq: 10, record: { turnId: 1, type: "player_prompt", playerId: "dev.coder" } };
const event = (seq, type, payload = {}) => ({
  sessionId: "session", seq,
  record: { turnId: 1, type: "player_event", playerId: "dev.coder", event: { type, payload } },
});

test("initialization followed by interruption does not pass the live gate", () => {
  const init = event(11, "init", { model: "model", tools: [], capabilities: {} });
  assert.equal(livePlayerOutput([init], prompt), undefined);
  assert.throws(() => livePlayerOutput([
    init, event(12, "error", { code: "unavailable", message: "provider unavailable" }),
    event(13, "done", { status: "interrupted", usage: { toolUses: 0 } }),
  ], prompt), /ended \(interrupted\).*unavailable: provider unavailable/);
});

test("meaningful provider responses pass after empty streaming fragments", () => {
  for (const [type, payload] of [
    ["text", { content: "Ready" }], ["text_delta", { delta: "Hello" }],
    ["thinking", { summary: "Inspecting the repository" }],
    ["tool_use", { toolUseId: "call", toolName: "read_file", input: {} }],
    ["tool_result", { toolUseId: "call", toolName: "read_file", output: "" }],
  ]) {
    const output = event(14, type, payload);
    assert.equal(livePlayerOutput([
      event(11, "init"), event(12, "text_delta", { delta: " " }),
      event(13, "thinking", { summary: "" }), output,
    ], prompt), output);
  }
});

test("other sessions, earlier calls and other players cannot satisfy the gate", () => {
  const otherPlayer = event(12, "text", { content: "Other player" });
  otherPlayer.record.playerId = "dev.reviewer";
  const otherSession = { ...event(13, "text", { content: "Other session" }), sessionId: "other" };
  assert.equal(livePlayerOutput([
    event(9, "text", { content: "Earlier call" }), otherPlayer, otherSession,
    event(14, "permission_request", { toolName: "read", toolUseId: "approval" }),
  ], prompt), undefined);
});

test("player or enclosing turn completion fails without waiting for a timeout", () => {
  for (const record of [
    { type: "player_finished", playerId: "dev.coder", result: { status: "error" } },
    { type: "turn_finished" }, { type: "turn_aborted" },
  ]) {
    assert.throws(() => livePlayerOutput([{ sessionId: "session", seq: 11, record: { turnId: 1, ...record } }], prompt), /before provider output/);
  }
});

test("live smoke requires the dispatched turn's Boss abort and a continuable release", () => {
  const output = livePlayerOutput([event(11, "text", { content: "Ready" })], prompt);
  const reply = { aborted: true };
  const terminal = {
    type: "record", sessionId: "session", seq: 12,
    record: { type: "turn_aborted", turnId: 1, reason: "aborted by the Boss" },
  };
  const release = {
    type: "session.state",
    session: { id: "session", live: false, turnActive: false, continuable: true, parked: { reason: "failure" } },
  };
  const failure = { ...terminal, record: { ...terminal.record, reason: "runtime failure" } };
  const uncertain = {
    ...release, session: { ...release.session, continuable: false, recovery: { state: "uncertain" } },
  };
  const check = (...messages) => releasedAfterAbort(messages, output, reply);
  assert.throws(() => check(failure, uncertain), /runtime failure/);
  assert.throws(() => check(failure, release), /runtime failure/);
  assert.throws(() => check(terminal, uncertain), /cannot continue/);
  assert.throws(() => check(terminal, { ...release, session: { ...release.session, continuable: false } }), /cannot continue/);
  assert.throws(() => releasedAfterAbort([terminal, release], output, { aborted: false }), /ended before/);
  assert.equal(check({ ...terminal, sessionId: "other" }, release), false);
  assert.equal(check({ ...terminal, record: { ...terminal.record, turnId: 2 } }, release), false);
  assert.equal(check(release, terminal), false);
  assert.equal(check(terminal, { ...release, session: { ...release.session, live: true } }), false);
  assert.equal(check(terminal, release), true);
});

test("live desktop teardown requires SIGTERM status and the same retired root lease", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "spex-teardown-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const token = randomUUID();
  const lease = join(home, ".lease");
  const retired = join(home, ".lease.retired", token);
  const normal = { code: 143, signal: null };
  mkdirSync(lease);
  writeFileSync(join(lease, "owner.json"), JSON.stringify({ token }));
  const send = (signal) => {
    assert.equal(signal, "SIGTERM");
    return true;
  };
  await assert.rejects(checkDesktopTeardown(home, () => false, normal), /could not send/);
  await assert.rejects(checkDesktopTeardown(home, send, new Promise(() => {}), 10), /did not exit/);
  for (const exit of [{ code: 0 }, { code: 1 }, { code: 130 }, { code: null, signal: "SIGTERM" }]) {
    await assert.rejects(checkDesktopTeardown(home, send, { signal: null, ...exit }), /expected exit 143/);
  }
  await assert.rejects(checkDesktopTeardown(home, send, normal), /lease held/);
  mkdirSync(join(home, ".lease.retired"));
  const retire = (destination) => (signal) => {
    renameSync(lease, destination);
    return send(signal);
  };
  const other = join(home, ".lease.retired", randomUUID());
  await assert.rejects(checkDesktopTeardown(home, retire(other), normal), /ENOENT/);
  renameSync(other, lease);
  await assert.rejects(checkDesktopTeardown(home, (signal) => {
    retire(retired)(signal);
    writeFileSync(join(retired, "owner.json"), "{}");
    return true;
  }, normal), /does not match/);
  renameSync(retired, lease);
  writeFileSync(join(lease, "owner.json"), JSON.stringify({ token }));
  await checkDesktopTeardown(home, retire(retired), Promise.resolve(normal));
});

test("an interrupt during a successful Node restore keeps the live profile", async (t) => {
  const profile = mkdtempSync(join(tmpdir(), "spex-restore-"));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  const host = new EventEmitter();
  const messages = [];
  host.stderr = { write: (message) => messages.push(message) };
  host.exit = t.mock.fn();
  const restore = Promise.withResolvers();
  const rebuild = t.mock.fn(() => restore.promise);
  const finish = installDesktopCleanup({
    scratch: () => profile, interrupt: assert.fail, restore: rebuild,
  }, host);

  const done = finish();
  assert.equal(rebuild.mock.callCount(), 1);
  host.emit("SIGTERM");
  assert.equal(host.exit.mock.callCount(), 0);
  restore.resolve(true);
  await done;
  assert.equal(rebuild.mock.callCount(), 1);
  assert.deepEqual(host.exit.mock.calls.map(({ arguments: args }) => args), [[143]]);
  assert.equal(existsSync(profile), true);
  assert.deepEqual(messages, [`scratch kept for debugging: ${profile}\n`]);
});
