// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";

import { PACKAGE_LICENSE_PATTERN, parseCommand, PROTOCOL_VERSION, REPOSITORY_KEY_PATTERN } from "./protocol.js";

test("protocol version is a positive integer", () => {
  assert.ok(Number.isInteger(PROTOCOL_VERSION) && PROTOCOL_VERSION >= 1);
});

test("parseCommand accepts a valid command from JSON text", () => {
  const parsed = parseCommand(
    JSON.stringify({ type: "turn.submit", id: "c1", sessionId: "s1", text: "go" }),
  );
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.equal(parsed.command.type, "turn.submit");
    assert.equal(parsed.command.id, "c1");
  }
});

test("parseCommand accepts subscribe with a channel", () => {
  const parsed = parseCommand({
    type: "subscribe",
    id: "c2",
    channel: { kind: "debug", sessionId: "s1" },
  });
  assert.ok(parsed.ok);
});

test("parseCommand rejects non-JSON text without a state change", () => {
  const parsed = parseCommand("{nope");
  assert.ok(!parsed.ok);
  if (!parsed.ok) assert.match(parsed.error, /JSON/);
});

test("parseCommand rejects unknown command types but recovers the id", () => {
  const parsed = parseCommand({ type: "definitely.not.a.command", id: "c3" });
  assert.ok(!parsed.ok);
  if (!parsed.ok) assert.equal(parsed.id, "c3");
});

test("parseCommand rejects missing required fields", () => {
  const parsed = parseCommand({ type: "turn.submit", id: "c4", sessionId: "s1" });
  assert.ok(!parsed.ok);
  if (!parsed.ok) assert.match(parsed.error, /text/);
});

test("parseCommand rejects empty submission text", () => {
  const parsed = parseCommand({
    type: "turn.submit",
    id: "c5",
    sessionId: "s1",
    text: "",
  });
  assert.ok(!parsed.ok);
});

test("space-29: parseCommand accepts the records commands and their optional fields", () => {
  const repository = "alice/a-spex";
  for (const command of [
    { type: "records.get", id: "r1" },
    { type: "records.connect", id: "r2", url: "git@example.com:ada/records.git" },
    { type: "records.connect", id: "r3", url: "https://example.com/ada/records.git", confirmed: true },
    { type: "records.disconnect", id: "r4" },
    { type: "records.refresh", id: "r5" },
    { type: "records.sync", id: "r6", repository },
    { type: "records.sync", id: "r7", repository, branch: { name: "project/a", existing: false } },
    { type: "records.sync", id: "r8", repository, choices: { "sessions/a": "remote" }, join: true, pushAgain: true },
    { type: "records.syncAll", id: "r9" },
    { type: "records.stop", id: "r10", repository },
    { type: "records.open", id: "r11", branch: "project/a", folder: "~/code/a" },
    { type: "records.cancel", id: "r12", repository },
    { type: "records.diff", id: "r13", repository, unit: ".gitignore", path: ".gitignore", side: "mine" },
    { type: "records.tree", id: "r14", repository: "acme/platform/a-spex" },
    { type: "records.read", id: "r15", repository, path: "project.json" },
    { type: "records.repair.decline", id: "r16", repair: "pair:x", declined: true },
  ]) {
    const parsed = parseCommand(command);
    assert.ok(parsed.ok, `${command.type}: ${parsed.ok ? "" : parsed.error}`);
  }
});

test("space-29: a records command missing what it names, or naming more, is refused by its id", () => {
  const repository = "alice/a-spex";
  for (const command of [
    { type: "records.get", id: "x1", verbose: true },
    { type: "records.connect", id: "x2" },
    { type: "records.connect", id: "x3", url: "" },
    { type: "records.disconnect", id: "x4", repository },
    { type: "records.sync", id: "x5" },
    { type: "records.sync", id: "x6", repository, branch: "project/a" },
    { type: "records.sync", id: "x7", repository, branch: { name: "", existing: false } },
    { type: "records.sync", id: "x8", repository, branch: { name: "project/a" } },
    { type: "records.sync", id: "x9", repository, choices: { "sessions/a": "theirs" } },
    { type: "records.open", id: "x10", folder: "~/code/a" },
    { type: "records.diff", id: "x11", repository, unit: ".gitignore", path: ".gitignore", side: "theirs" },
    { type: "records.read", id: "x12", repository },
    { type: "records.repair.decline", id: "x13", repair: "pair:x" },
  ]) {
    const parsed = parseCommand(command);
    assert.ok(!parsed.ok, JSON.stringify(command));
    if (!parsed.ok) assert.equal(parsed.id, command.id);
  }
});

test("space-29: a records command names its clone by key", () => {
  for (const repository of [undefined, "a-spex/", "alice/a", "../a-spex", ""]) {
    const parsed = parseCommand({ type: "records.sync", id: "k1", ...(repository !== undefined ? { repository } : {}) });
    assert.ok(!parsed.ok, String(repository));
  }
});

test("storage: a key's segments are of letters, digits, `.`, `_` and `-`", () => {
  // Letters of either case: a segment stands as an earlier Spex spelled it.
  for (const key of ["alice/a-spex", "a-spex", "Alice/a-spex", "Acme.Corp/platform_team/web.app-spex", "_ops/x_y-spex", "acme/sub.group/a..b-spex"]) {
    assert.ok(REPOSITORY_KEY_PATTERN.test(key), key);
    assert.ok(parseCommand({ type: "records.sync", id: "k1", repository: key }).ok, key);
  }
  // Never a segment starting with a dot or a hyphen, never an empty
  // segment, never a name without `-spex`, nothing outside the set.
  for (const key of [".hidden/a-spex", "alice/.a-spex", "alice/..-spex", "-x/a-spex", "alice/-spex", "alice//a-spex", "/alice/a-spex", "alice/a b-spex", "alice/a+b-spex", "alice/a-spex.git", "alice/a-Spex", "-spex"]) {
    assert.ok(!REPOSITORY_KEY_PATTERN.test(key), key);
    assert.ok(!parseCommand({ type: "records.sync", id: "k1", repository: key }).ok, key);
  }
});

test("storage: a key may begin with the folder of the service an earlier Spex synced with, and only there may a segment begin with @", () => {
  // `@<host>` in lowercase with `_<port>` where its origin named one, as
  // the key's first segment alone.
  for (const key of ["@spex.pub/acme/a-spex", "@127.0.0.1_4100/ada/x-spex", "@internal.spex.pub/acme/platform/web-spex", "@a-b.example_65535/ada/x-spex", "@h_1/acme/a-spex"]) {
    assert.ok(REPOSITORY_KEY_PATTERN.test(key), key);
    assert.ok(parseCommand({ type: "records.sync", id: "k1", repository: key }).ok, key);
  }
  // Never a host with capitals, `@` past the first segment, an empty
  // host or port, `_` in the host, two ports, or the folder alone; never
  // a host with an empty, leading or trailing label or one starting or
  // ending with `-`, a port of 0, above 65535 or with a leading zero;
  // never a name directly under that folder, with no group or
  // login before it.
  for (const key of [
    "@Spex.pub/a-spex", "acme/@h/a-spex", "@/a-spex", "@h_/a-spex", "@spex_pub/a-spex", "@h_80_1/a-spex", "@h/@g/a-spex", "@spex.pub-spex", "@spex.pub/", "@spex.pub//a-spex",
    "@spex..pub/acme/a-spex", "@.spex.pub/acme/a-spex", "@spex.pub./acme/a-spex", "@-spex.pub/acme/a-spex", "@spex-.pub/acme/a-spex",
    "@h_0/acme/a-spex", "@h_080/acme/a-spex", "@h_65536/acme/a-spex", "@h_99999/acme/a-spex",
    "@spex.pub/a-spex", "@127.0.0.1_4100/x-spex",
  ]) {
    assert.ok(!REPOSITORY_KEY_PATTERN.test(key), key);
    assert.ok(!parseCommand({ type: "records.sync", id: "k1", repository: key }).ok, key);
  }
});

test("core-service-42: an intent is queued with no place of its own; move and link are gone", () => {
  assert.ok(parseCommand({ type: "intent.queue", id: "q1", projectId: "alice/a-spex", text: "do it" }).ok);
  assert.ok(!parseCommand({ type: "intent.move", id: "q2", intentId: "i", afterIntentId: null }).ok);
  assert.ok(!parseCommand({ type: "intent.link", id: "q3", intentId: "i", afterIntentId: null }).ok);
});

test("media-4: media owners name a repository by key and an intent by its UUID", () => {
  const assetId = `sha256:${"a".repeat(64)}`;
  const read = (owner: unknown) => parseCommand({ type: "media.read", id: "m1", owner, assetId, offset: 0, length: 10 });
  assert.ok(read({ kind: "project", id: "alice/a-spex" }).ok);
  assert.ok(read({ kind: "intent", projectId: "alice/a-spex", intentId: "72000000-0000-4000-8000-000000000001" }).ok);
  assert.ok(read({ kind: "draft", projectId: "alice/a-spex", id: "triage", instance: "72000000-0000-4000-8000-000000000002" }).ok);
  assert.ok(!read({ kind: "draft", projectId: "alice/a-spex", id: "triage" }).ok, "a draft owner names its instance");
  assert.ok(!read({ kind: "project", id: "72000000-0000-4000-8000-000000000001" }).ok);
  assert.ok(!read({ kind: "intent", projectId: "alice/a-spex", intentId: "A" }).ok);
  assert.ok(!read({ kind: "draft", id: "triage" }).ok);
});

test("environments-17: a search names the spex repository whose environment's registry it asks", () => {
  assert.ok(parseCommand({ type: "environment.search", id: "e1", repository: "alice/a-spex", query: "lint" }).ok);
  assert.ok(parseCommand({ type: "environment.search", id: "e2", repository: "@spex.pub/acme/a-spex", query: "" }).ok);
  for (const fields of [{ query: "lint" }, { repository: "alice/a", query: "lint" }, { repository: "alice/a-spex" }, { repository: "alice/a-spex", query: "x".repeat(201) }]) {
    assert.ok(!parseCommand({ type: "environment.search", id: "e3", ...fields }).ok, JSON.stringify(fields));
  }
});

test("projects-9: removal takes an optional confirmation; rebind names a key and no revision", () => {
  assert.ok(parseCommand({ type: "project.remove", id: "p1", projectId: "alice/a-spex", confirm: true }).ok);
  assert.ok(parseCommand({ type: "project.rebind", id: "p2", projectId: "alice/a-spex", path: "/w/a", aliases: ["/old/a"] }).ok);
  assert.ok(!parseCommand({ type: "project.rebind", id: "p3", projectId: "alice/a-spex", path: "/w/a", revision: "HEAD" }).ok);
});
// Playbook drafts (DR-058): the draft channel and the draft.* family.

test("parseCommand accepts subscribe with a draft channel", () => {
  const parsed = parseCommand({
    type: "subscribe",
    id: "d1",
    channel: { kind: "draft", draftId: "triage" },
  });
  assert.ok(parsed.ok);
});

test("parseCommand rejects a draft channel without a draft id", () => {
  const parsed = parseCommand({ type: "subscribe", id: "d2", channel: { kind: "draft" } });
  assert.ok(!parsed.ok);
});

test("parseCommand accepts every draft command", () => {
  const commands = [
    { type: "draft.list", id: "d3" },
    { type: "draft.defaults", id: "d4a", projectId: "alice/a-spex" },
    { type: "draft.create", id: "d4", projectId: "alice/a-spex", draftId: "triage", org: "acme", license: "Apache-2.0" },
    { type: "draft.open", id: "d5", projectId: "alice/a-spex", draftId: "triage", afterSeq: 4 },
    { type: "draft.send", id: "d6", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", text: "Compile it." },
    { type: "draft.abort", id: "d7", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002" },
    { type: "draft.source.write", id: "d8", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", content: "# Triage", baseVersion: "v1" },
    { type: "draft.source.write", id: "d9", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", sourcePath: "/tmp/triage.md" },
    { type: "draft.compile", id: "d10", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002" },
    {
      type: "draft.register",
      id: "d11",
      projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002",
      command: "triage",
      intent: "Triage a new issue",
      bindings: { Triager: "dev.triager", Verifier: "dev.reviewer" },
      newPlayers: { "dev.triager": { adapter: "claude", model: "opus" } },
    },
    { type: "draft.player.set", id: "d12", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", playerId: "dev.reviewer" },
    { type: "draft.player.set", id: "d13", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", playerId: null },
    { type: "draft.delete", id: "d14", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002" },
    { type: "draft.delete", id: "d14b", projectId: "alice/a-spex", draftId: "triage", fileVersion: "ab".repeat(32) },
    { type: "draft.artifacts", id: "d15", projectId: "alice/a-spex", draftId: "triage" },
  ];
  for (const command of commands) {
    const parsed = parseCommand(command);
    assert.ok(parsed.ok, `${command.type}: ${parsed.ok ? "" : parsed.error}`);
    if (parsed.ok) assert.equal(parsed.command.type, command.type);
  }
});

test("parseCommand rejects a draft id outside the Agent Skills name rule", () => {
  for (const draftId of ["Triage", "with space", "", "a_b", "-lead", "trail-", "dou--ble", "x".repeat(65)]) {
    const parsed = parseCommand({ type: "draft.create", id: "d16", projectId: "alice/a-spex", draftId, org: "acme", license: "MIT" });
    assert.ok(!parsed.ok, draftId);
    if (!parsed.ok) assert.match(parsed.error, /draftId/);
  }
});

test("draft.create accepts optional metadata and a supplied license holds one trimmed line", () => {
  for (const license of ["MIT", "Apache-2.0", "MIT OR Apache-2.0", "LicenseRef-Acme"]) assert.ok(PACKAGE_LICENSE_PATTERN.test(license), license);
  for (const license of ["", " MIT", "MIT ", "MIT\nOR Apache-2.0", "MIT\rOR Apache-2.0"]) assert.ok(!PACKAGE_LICENSE_PATTERN.test(license), JSON.stringify(license));
  const command = { type: "draft.create", id: "d20", projectId: "alice/a-spex", draftId: "triage" };
  for (const fields of [{}, { org: "acme" }, { license: "MIT" }, { org: "acme", license: "Apache-2.0" }]) {
    const parsed = parseCommand({ ...command, ...fields });
    assert.ok(parsed.ok, JSON.stringify(fields));
    if (parsed.ok) assert.deepEqual(parsed.command, { ...command, ...fields });
  }
  for (const fields of [{ org: null }, { org: 1 }, { license: null }, { license: 1 }]) {
    assert.ok(!parseCommand({ ...command, ...fields }).ok, JSON.stringify(fields));
  }
});

test("parseCommand rejects an empty draft message", () => {
  const parsed = parseCommand({ type: "draft.send", id: "d17", projectId: "alice/a-spex", draftId: "triage", instance: "72000000-0000-4000-8000-000000000002", text: "" });
  assert.ok(!parsed.ok);
});

test("parseCommand rejects a command on an existing draft that names no instance", () => {
  for (const command of [
    { type: "draft.send", id: "d19", projectId: "alice/a-spex", draftId: "triage", text: "x" },
    { type: "draft.abort", id: "d20", projectId: "alice/a-spex", draftId: "triage" },
    { type: "draft.compile", id: "d21", projectId: "alice/a-spex", draftId: "triage", instance: "not-a-uuid" },
  ]) assert.ok(!parseCommand(command).ok, command.type);
});

test("parseCommand rejects a draft registration missing its fields", () => {
  const parsed = parseCommand({
    type: "draft.register",
    id: "d18",
    projectId: "alice/a-spex", draftId: "triage",
    command: "triage",
    bindings: { Triager: "Not A Player" },
  });
  assert.ok(!parsed.ok);
  if (!parsed.ok) {
    assert.match(parsed.error, /intent/);
    assert.match(parsed.error, /bindings/);
  }
});

test("parseCommand accepts guards.read with a project and a path (spec-view-75)", () => {
  const parsed = parseCommand({
    type: "guards.read",
    id: "g1",
    projectId: "p1",
    path: "guards/lock-9/translations/a.tla",
  });
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.error);
  if (parsed.ok && parsed.command.type === "guards.read") {
    assert.equal(parsed.command.path, "guards/lock-9/translations/a.tla");
  }
  assert.ok(!parseCommand({ type: "guards.read", id: "g2", projectId: "p1" }).ok);
  assert.ok(!parseCommand({ type: "guards.read", id: "g3", projectId: "p1", path: "" }).ok);
});

test("parseCommand accepts skills.get with a project or none, and never a path (core-service-174)", () => {
  assert.ok(parseCommand({ type: "skills.get", id: "k1" }).ok);
  assert.ok(parseCommand({ type: "skills.get", id: "k2", projectId: "p1" }).ok);
  assert.ok(!parseCommand({ type: "skills.get", id: "k3", projectId: "" }).ok);
  assert.ok(!parseCommand({ type: "skills.get", id: "k4", path: "/etc" }).ok);
  // The working folder is the answer's to state, never the request's.
  assert.ok(!parseCommand({ type: "skills.get", id: "k5", projectId: "p1", projectPath: "/etc" }).ok);
});
