// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { mergeEnv, parseEnvOutput } from "./shell-env.js";
import { speak } from "./i18n.js";
import { newInterruptions, notificationFor } from "./notifications.js";
import type { AttentionEntry, RecordEnvelope } from "@sublang/spex-core";

function envelope(record: Record<string, unknown>, hidden = false): RecordEnvelope {
  return {
    sessionId: "s1",
    seq: 1,
    hidden,
    record: record as unknown as RecordEnvelope["record"],
  };
}

/** The mapping in English; i18n.test.ts covers the reader's language. */
function notify(
  received: RecordEnvelope,
  prefs: Record<string, string>,
  project?: string,
): ReturnType<typeof notificationFor> {
  return notificationFor(received, prefs, speak("en"), () => project);
}

test("parseEnvOutput reads keys after the marker and multi-line values", () => {
  const parsed = parseEnvOutput(
    "zsh: noise before\n__SPEX_ENV_START__\nANTHROPIC_API_KEY=sk-test\nMULTI=line one\nline two\nPATH=/usr/bin\n",
  );
  assert.equal(parsed.ANTHROPIC_API_KEY, "sk-test");
  assert.equal(parsed.MULTI, "line one\nline two");
  assert.equal(parsed.PATH, "/usr/bin");
  assert.equal(parsed["zsh: noise before"], undefined);
});

test("mergeEnv never clobbers existing values", () => {
  const target: NodeJS.ProcessEnv = { PATH: "/original" };
  mergeEnv(target, { PATH: "/captured", NEW_KEY: "v" });
  assert.equal(target.PATH, "/original");
  assert.equal(target.NEW_KEY, "v");
});

test("notificationFor honors sink preferences and hidden records", () => {
  assert.equal(
    notify(envelope({ type: "turn_finished", turnId: 1 }), {
      turn_finished: "off",
    }),
    null,
  );
  // Unset, an aborted turn is silent and a finished one notifies.
  assert.equal(notify(envelope({ type: "turn_aborted", turnId: 1 }), {}), null);
  const shown = notify(envelope({ type: "turn_finished", turnId: 1 }), {});
  assert.equal(shown?.event, "turn_finished");
  assert.equal(shown?.sink, "desktop");
  const belled = notify(envelope({ type: "turn_finished", turnId: 1 }), {
    turn_finished: "bell",
  });
  assert.equal(belled?.sink, "bell");
  assert.equal(
    notify(envelope({ type: "turn_finished", turnId: 1 }, true), {}),
    null,
  );
});

test("notificationFor maps player_finished behind its off-by-default pref", () => {
  const record = {
    type: "player_finished",
    playerId: "coder",
    result: { status: "succeeded" },
  };
  assert.equal(notify(envelope(record), {}), null);
  const shown = notify(envelope(record), {
    player_finished: "desktop",
  });
  assert.equal(shown?.event, "player_finished");
  assert.equal(shown?.sink, "desktop");
  assert.equal(shown?.title, "Player finished");
  assert.equal(shown?.body, "coder succeeded");
  const belled = notify(envelope(record), { player_finished: "bell" });
  assert.equal(belled?.sink, "bell");
});

const failure: AttentionEntry = {
  band: "interrupted", kind: "failure", projectId: "p", sessionId: "s",
  title: "Work", since: 1100,
};
const question: AttentionEntry = { ...failure, kind: "question" };

test("the startup reading is silent", () => {
  assert.deepEqual(newInterruptions(undefined, [question, failure]), []);
});

test("enriching standing interruptions stays silent", () => {
  assert.deepEqual(newInterruptions([question, failure], [
    { ...failure, runId: "r", turnId: 1, parked: true, since: 1000 },
    { ...question, questionExcerpt: "Relay", title: "Renamed" },
  ]), []);
});

test("a second failure while one stands stays silent", () => {
  const second = { ...failure, runId: "other", since: 1200 };
  assert.deepEqual(newInterruptions([failure], [second, failure]), []);
  assert.deepEqual(newInterruptions([failure], [second]), []);
});

test("one session posts its first question and first failure independently", () => {
  const finished: AttentionEntry = { ...failure, band: "finished", kind: "review" };
  const relay = { ...question, questionExcerpt: "Later relay" };
  assert.deepEqual(newInterruptions([], [finished, question, relay, failure]), [question, failure]);
  assert.deepEqual(newInterruptions([question], [question, failure]), [failure]);
});

test("sessions and projects are independent", () => {
  const other = { ...question, sessionId: "other" };
  assert.deepEqual(newInterruptions([], [question, other]), [question, other]);
  const anotherProject = { ...question, projectId: "another" };
  assert.deepEqual(newInterruptions([question], [anotherProject]), [anotherProject]);
});

test("an interruption that leaves and returns posts again", () => {
  assert.deepEqual(newInterruptions([failure], []), []);
  assert.deepEqual(newInterruptions([], [failure]), [failure]);
});

test("record notifications name the project, or the event alone without one (app-shell-3)", () => {
  const all = { turn_finished: "desktop", turn_aborted: "desktop", player_finished: "desktop" };
  for (const [record, event] of [
    [{ type: "turn_finished" }, "Turn finished"],
    [{ type: "turn_aborted" }, "Turn aborted"],
    [{ type: "player_finished" }, "Player finished"],
  ] as const) {
    assert.equal(notify(envelope(record), all, "acme {web}")?.title, `${event} — acme {web}`);
    assert.equal(notify(envelope(record), all)?.title, event);
  }
});

test("main process installs external-navigation guards", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(source, /setWindowOpenHandler/);
  assert.match(source, /will-navigate/);
});
