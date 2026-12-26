// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { Command, CommandResults, CoreServiceOptions, ReplyMessage, ServerMessage } from "@sublang/spex-core";
import {
  ASKING, askingScript, createScriptedCaptain, failingScript, fakeAdapterImports, interruptDemoSession, startCoreWithRealPlaybooks,
} from "@sublang/spex-core/testing";

import { desktopCoreOptions } from "./core-options.js";
import { speak } from "./i18n.js";
import { installNotificationHandlers } from "./notifications.js";

const CONFIG = `
captain:
  adapter: claude
  model: claude-test
players:
  dev.coder:
    adapter: claude
    model: claude-test
playbooks:
  code:
    roles:
      coder: dev.coder
  review:
    roles:
      coder: dev.coder
      reviewer: dev.coder
notifications:
  player_finished: off
  turn_finished: off
  turn_aborted: off
`;

// Stop the core before removing its home, including on assertion failure.
const scratchRoot = mkdtempSync(join(tmpdir(), "spex-desktop-notifications-"));
test.after(() => rmSync(scratchRoot, { recursive: true, force: true }));

function fixture(name = "acme-web") {
  const scratch = mkdtempSync(join(scratchRoot, "case-"));
  const projectDir = join(scratch, name);
  mkdirSync(projectDir);
  const git = (...args: string[]) => execFileSync("git", ["-C", projectDir, ...args]);
  git("init", "-q");
  for (const [key, value] of [["user.name", "Spex Test"], ["user.email", "spex@example.test"], ["commit.gpgsign", "false"]]) git("config", key!, value!);
  git("commit", "-q", "--allow-empty", "-m", "baseline");
  const configPath = join(scratch, "playbook.config.yaml");
  writeFileSync(configPath, CONFIG);

  return { scratch, projectDir, configPath };
}

async function start(
  t: TestContext,
  { scratch, configPath }: ReturnType<typeof fixture>,
  platform: NodeJS.Platform,
  options: Pick<CoreServiceOptions, "captainFactory" | "adapterImports" | "watchConfig"> = {},
) {
  const service = await startCoreWithRealPlaybooks({
    ...desktopCoreOptions({
      dataDir: join(scratch, "home"),
      userData: join(scratch, "userdata"),
      systemLanguages: ["en-US"],
      execPath: process.execPath,
      moduleUrl: import.meta.url,
    }),
    dataDir: join(scratch, "home"),
    token: "test",
    configPath,
    env: {},
    home: join(scratch, "user"),
    own: "tester",
    watchConfig: false,
    adapterImports: fakeAdapterImports(askingScript()).imports,
    adapterRuntime: () => ({ usable: true }),
    agentSignIn: async () => ({ state: "signed-out" }),
    ...options,
  });
  const posted: { title: string; body: string }[] = [];
  const badges: number[] = [];
  let beeps = 0;
  installNotificationHandlers(service, () => speak("en"), {
    platform,
    setBadgeCount: (count) => badges.push(count),
    beep: () => { beeps += 1; },
    Notification: class {
      static isSupported() { return true; }
      constructor(private options: { title: string; body: string }) {}
      on() {}
      show() { posted.push(this.options); }
    },
    focusWindow() {},
  });

  const messages: ServerMessage[] = [];
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    socket.close();
    await service.stop();
  };
  t.after(stop);
  socket.addEventListener("message", (event) => messages.push(JSON.parse(String(event.data))));
  const poll = setTimeout; // Keep polling the socket while the ledger debounce is paused.
  const until = async <T>(what: string, check: () => T | undefined | false): Promise<T> => {
    const deadline = Date.now() + 60_000;
    for (;;) {
      const found = check();
      if (found) return found;
      assert.ok(Date.now() < deadline, `timed out waiting for ${what}; posted ${JSON.stringify(posted)}, badges ${badges}`);
      await new Promise((resolve) => poll(resolve, 20));
    }
  };
  await until("the socket", () => socket.readyState === WebSocket.OPEN);
  let nextId = 0;
  const command = async <T extends Command["type"]>(
    type: T,
    fields: Omit<Extract<Command, { type: T }>, "type" | "id">,
  ): Promise<CommandResults[T]> => {
    const id = `c${(nextId += 1)}`;
    socket.send(JSON.stringify({ type, id, ...fields }));
    const reply = await until(type, () => messages.find((message): message is ReplyMessage =>
      message.type === "reply" && message.id === id));
    if (!reply.ok) assert.fail(`${type}: ${reply.error.message}`);
    return reply.result as CommandResults[T];
  };
  const create = async (path: string) => {
    const project = await command("project.register", { path });
    const session = await command("session.create", { projectId: project.id });
    await command("subscribe", { channel: { kind: "session", sessionId: session.id } });
    return { sessionId: session.id, projectId: project.id };
  };
  const settled = (sessionId: string, turns: number) =>
    until(`turn ${turns} to settle`, () => messages.some((message) =>
      message.type === "session.state" && message.session.id === sessionId &&
      message.session.turns === turns && !message.session.turnActive && !message.session.live));
  return { service, messages, posted, badges, get beeps() { return beeps; }, stop, command, create, settled, until };
}

test("app-shell-18: the Captain's relay posts once, a restart restores the badge silently and the answer follows preferences", { timeout: 180_000 }, async (t) => {
  const home = fixture();
  const first = await start(t, home, "darwin");
  assert.deepEqual(first.badges, [0]);
  // The intent remains Working until settlement, so the relay is
  // already in the entry on its first appearance.
  const { sessionId, projectId } = await first.create(home.projectDir);
  const intent = await first.command("intent.queue", { projectId, text: ASKING.request });
  await first.command("turn.submit", { sessionId, text: ASKING.request, intentId: intent.id });
  await first.settled(sessionId, 1);
  await first.until("the question", () => first.badges.at(-1) === 1);
  first.service.events.onLedgerChange?.();
  assert.equal(first.service.ledger().attention[0]?.questionExcerpt, ASKING.relay);
  assert.deepEqual(first.posted, [{ title: "A player needs you — acme-web", body: ASKING.relay }]);
  assert.equal(first.beeps, 0);
  await first.stop();

  const next = await start(t, home, "darwin");
  assert.deepEqual(next.badges, [1]);
  next.service.events.onLedgerChange?.();
  assert.deepEqual(next.posted, []);
  await next.command("config.edit", { op: { kind: "notifications.set", prefs: {
    player_finished: "bell", turn_finished: "desktop", turn_aborted: "off",
  } } });
  next.badges.length = 0;
  await next.command("turn.submit", { sessionId, text: ASKING.answer });
  await next.settled(sessionId, 2);
  await next.until("the finished intent", () =>
    next.badges.at(-1) === 1 && next.service.ledger().attention[0]?.kind === "finish");
  assert.deepEqual(next.posted, [{ title: "Turn finished — acme-web", body: "The Captain finished your turn." }]);
  assert.ok(next.beeps > 0);
  await next.command("intent.close", { intentId: intent.id, as: "done" });
  await next.until("the badge to clear", () => next.badges.at(-1) === 0);
});

test("app-shell-18: a question that leaves attention during clarification posts again on return", async (t) => {
  const home = fixture();
  let finish!: () => void;
  const hold = new Promise<void>((resolve) => { finish = resolve; });
  const app = await start(t, home, "darwin", {
    captainFactory: async () => createScriptedCaptain(async (turn, _context, session) => {
      if (turn.prompt === "Plan it") {
        await session.emitTelemetry({
          topic: "playbook.fsm.state",
          payload: { from: "planAnalysis", to: "awaitBossReply" },
        });
      } else {
        await hold;
      }
    }),
  });
  const { sessionId, projectId } = await app.create(home.projectDir);
  const intent = await app.command("intent.queue", { projectId, text: "Plan it" });
  await app.command("turn.submit", { sessionId, text: "Plan it", intentId: intent.id });
  await app.settled(sessionId, 1);
  await app.until("the question", () => app.badges.at(-1) === 1);
  assert.equal(app.posted.length, 1);
  try {
    await app.command("turn.submit", { sessionId, text: "What do you mean by target?" });
    await app.until("the question to leave attention", () => app.badges.at(-1) === 0);
  } finally {
    finish();
  }
  await app.settled(sessionId, 2);
  await app.until("the question to return", () => app.badges.at(-1) === 1);
  assert.deepEqual(app.posted.map(({ title }) => title), Array(2).fill("A player needs you — acme-web"));
});

test("app-shell-18: a real failure posts once with no badge outside macOS", async (t) => {
  const home = fixture();
  const app = await start(t, home, "linux", { adapterImports: fakeAdapterImports(failingScript()).imports });
  const { sessionId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: "Add a line to work.txt" });
  await app.settled(sessionId, 1);
  await app.until("the failure", () => app.posted.length > 0);
  app.service.events.onLedgerChange?.();
  const cause = app.service.ledger().attention[0]?.cause;
  assert.equal(cause?.code, "player-failed", JSON.stringify(cause));
  assert.deepEqual(app.posted, [{ title: "A session failed — acme-web", body: "A failure needs your attention." }]);
  assert.equal(app.beeps, 0);
  assert.deepEqual(app.badges, []);
});

test("app-shell-18: a Captain sign-in failure before dispatch names no playbook", async (t) => {
  const home = fixture();
  const app = await start(t, home, "linux", {
    captainFactory: async () => createScriptedCaptain(async (turn, context) => {
      await context.callCaptain(turn.prompt, { visibility: "hidden" });
    }),
    adapterImports: fakeAdapterImports({
      fallback: { result: "adapter sign-in expired", status: "error" },
    }).imports,
  });
  const { sessionId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: "fail the first attempt" });
  await app.settled(sessionId, 1);
  await app.until("the failure", () => app.posted.length > 0);
  const entry = app.service.ledger().attention[0]!;
  assert.equal(entry.kind, "failure");
  assert.equal(entry.runId, undefined);
  assert.equal(entry.playbookId, undefined);
  assert.ok(app.messages.some((m) => m.type === "record" && m.record.type === "runtime_error" &&
    String(m.record.message).includes("adapter sign-in expired")));
  assert.deepEqual(app.posted, [{ title: "A session failed — acme-web", body: "A failure needs your attention." }]);
});

const INVALID = CONFIG.replace("player_finished: off", "player_finished: desktp");

// Wait out any queued publication, then fence its socket messages with a
// reply on the same stream. A local badge update can precede delivery.
async function drainLedger(app: Awaited<ReturnType<typeof start>>) {
  await app.until("ledger publication", () => !app.service["ledgerTimer"]);
  await app.command("ledger.get", {});
}

function changesSinceInvalid(messages: ServerMessage[]) {
  const from = messages.findIndex((m) => m.type === "config.state" && m.state.status === "invalid");
  assert.ok(from >= 0);
  return messages.slice(from).filter((m) => m.type === "intents.changed").map((m) => m.projectIds);
}

async function askQuestion(app: Awaited<ReturnType<typeof start>>, path: string) {
  const { sessionId, projectId } = await app.create(path);
  await app.command("turn.submit", { sessionId, text: ASKING.request });
  await app.settled(sessionId, 1);
  await drainLedger(app);
  const [question] = app.service.ledger().attention;
  assert.equal(question?.kind, "question");
  assert.equal(question.sessionId, sessionId);
  return { sessionId, projectId, question };
}

test("app-shell-18: reloads announce only a changed conversation and repost its returning question", async (t) => {
  const home = fixture();
  const app = await start(t, home, "darwin");
  await app.create(fixture("other").projectDir); // A live session remains current.
  const { projectId, question } = await askQuestion(app, home.projectDir);
  assert.equal(question.intentId, undefined);
  assert.equal(app.badges.at(-1), 1);
  assert.equal(app.posted.length, 1);

  writeFileSync(home.configPath, INVALID);
  await app.service.reloadConfig();
  await drainLedger(app);
  assert.deepEqual(app.service.ledger().attention, []);
  assert.equal(app.badges.at(-1), 0);
  assert.equal(app.posted.length, 1);
  assert.deepEqual(changesSinceInvalid(app.messages), [[projectId]]);

  writeFileSync(home.configPath, CONFIG);
  await app.service.reloadConfig();
  await drainLedger(app);
  assert.deepEqual(app.service.ledger().attention, [question]);
  assert.equal(app.badges.at(-1), 1);
  assert.deepEqual(app.posted.slice(1), [{ title: "A player needs you — acme-web", body: ASKING.relay }]);
  assert.deepEqual(changesSinceInvalid(app.messages), [[projectId], [projectId]]);

  const badgeUpdates = app.badges.length;
  await app.service.reloadConfig();
  await drainLedger(app);
  assert.equal(app.badges.length, badgeUpdates);
  assert.deepEqual(changesSinceInvalid(app.messages), [[projectId], [projectId]]);
});

test("core-service-77: pairing alone announces an uncertain conversation's standing question", async (t) => {
  const home = fixture();
  const first = await start(t, home, "darwin");
  const { sessionId, projectId } = await askQuestion(first, home.projectDir);
  const store = first.service["store"];
  const { sessionsDir } = store.repository(projectId)!;
  const pairs = store.home;
  await first.stop();
  await interruptDemoSession(sessionsDir, sessionId, ASKING.answer);
  pairs.unpairAndSave(projectId);

  const app = await start(t, home, "darwin");
  await drainLedger(app);
  assert.deepEqual(app.service.ledger().attention, []);
  assert.deepEqual(app.badges, [0]);
  assert.deepEqual(app.posted, []);

  await app.command("project.rebind", { projectId, path: home.projectDir });
  await drainLedger(app);
  assert.deepEqual(app.messages.filter((m) => m.type === "intents.changed").map((m) => m.projectIds), [[projectId]]);
  assert.equal(app.service.ledger().attention[0]?.sessionId, sessionId);
  assert.deepEqual(app.badges, [0, 1]);
  assert.deepEqual(app.posted, [{ title: "A player needs you — acme-web", body: ASKING.relay }]);
});

test("core-service-77: a reading replaces the current conversation at the same badge count", async (t) => {
  const home = fixture();
  const first = await start(t, home, "darwin");
  const older = await askQuestion(first, home.projectDir);
  const { sessionId, projectId } = await askQuestion(first, home.projectDir);
  const { sessionsDir } = first.service["store"].repository(projectId)!;
  await first.stop();
  // Only the older conversation stays eligible through its recovery boundary.
  await interruptDemoSession(sessionsDir, older.sessionId, ASKING.answer);

  const app = await start(t, home, "darwin");
  await drainLedger(app);
  assert.equal(app.service.ledger().attention[0]?.sessionId, sessionId);
  writeFileSync(home.configPath, INVALID);
  await app.service.reloadConfig();
  await drainLedger(app);
  assert.equal(app.service.ledger().attention[0]?.sessionId, older.sessionId);
  assert.deepEqual(changesSinceInvalid(app.messages), [[projectId]]);
  assert.deepEqual(app.badges, [1, 1]);
});

test("app-shell-18: repair alone posts the first question raised and settled under invalid config", async (t) => {
  const home = fixture();
  let ask!: () => void;
  const hold = new Promise<void>((resolve) => { ask = resolve; });
  const app = await start(t, home, "darwin", {
    // The fixture runs before the real shell dispatches the asking script.
    captainFactory: async () => createScriptedCaptain(async () => hold),
  });
  const { sessionId, projectId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: ASKING.request });
  try {
    writeFileSync(home.configPath, INVALID);
    await app.service.reloadConfig();
    await drainLedger(app);
    // Hold the debounce until settlement, however long the turn takes.
    t.mock.timers.enable({ apis: ["setTimeout"] });
  } finally {
    ask();
  }
  await app.settled(sessionId, 1);
  t.mock.timers.runAll();
  t.mock.timers.reset();
  await drainLedger(app);
  assert.deepEqual(app.service.ledger().attention, []);
  assert.equal(app.badges.at(-1), 0);
  assert.deepEqual(app.posted, []);

  const beforeRepair = changesSinceInvalid(app.messages);
  writeFileSync(home.configPath, CONFIG);
  await app.service.reloadConfig();
  await drainLedger(app);
  const [question] = app.service.ledger().attention;
  assert.equal(question?.kind, "question");
  assert.equal(question.sessionId, sessionId);
  assert.equal(question.intentId, undefined);
  assert.equal(app.badges.at(-1), 1);
  assert.deepEqual(app.posted, [{ title: "A player needs you — acme-web", body: ASKING.relay }]);
  assert.deepEqual(changesSinceInvalid(app.messages), [...beforeRepair, [projectId]]);
});

for (const fallback of [false, true]) {
  test(`core-service-77: a listing held across settlement preserves ${fallback ? "the older question" : "empty attention"}`, async (t) => {
    const home = fixture();
    let olderId: string | undefined;
    if (fallback) {
      const first = await start(t, home, "darwin");
      const older = await askQuestion(first, home.projectDir);
      olderId = older.sessionId;
      const { sessionsDir } = first.service["store"].repository(older.projectId)!;
      await first.stop();
      await interruptDemoSession(sessionsDir, olderId, ASKING.answer);
    }

    let finish!: () => void;
    const turn = new Promise<void>((resolve) => { finish = resolve; });
    const app = await start(t, home, "darwin", {
      captainFactory: async () => createScriptedCaptain(async () => turn),
    });
    const { sessionId, projectId } = await app.create(home.projectDir);
    const other = await app.create(fixture("other").projectDir);
    const store = app.service["store"];
    if (olderId) assert.equal(store.describeSession(olderId)?.recovery?.state, "uncertain");
    const { configPath } = store.repository(projectId)!;
    let listing: Promise<CommandResults["session.list"]> | undefined;
    let resume!: () => void;
    const hold = new Promise<void>((resolve) => { resume = resolve; });
    try {
      await app.command("turn.submit", { sessionId, text: fallback ? "Finish this turn" : ASKING.request });
      mkdirSync(dirname(configPath), { recursive: true });
      writeFileSync(configPath, "captain: [");
      await app.service.reloadConfig();
      await drainLedger(app);

      // Listings visit sessions in creation order. Hold the other live
      // session's read after the running turn has been read without a refusal.
      const sessions = app.service["sessions"];
      const read = sessions.readRetainedAdapters.bind(sessions);
      let held = false;
      t.mock.method(sessions, "readRetainedAdapters", async (session: { id: string }, ...args: unknown[]) => {
        await read(session, ...args);
        if (session.id === other.sessionId) {
          held = true;
          await hold;
        }
      });
      listing = app.command("session.list", {});
      await app.until("the listing to reach the other project", () => held);
      finish();
      await app.settled(sessionId, 1);
      await drainLedger(app);
      const settled = store.describeSession(sessionId)!;
      assert.equal(settled.parked?.reason, fallback ? undefined : "question");
      assert.ok(settled.continuationReason?.includes(configPath), settled.continuationReason);
      const attention = app.service.ledger().attention;
      assert.deepEqual(attention.map(({ sessionId, kind }) => [sessionId, kind]), olderId ? [[olderId, "question"]] : []);
      assert.equal(app.badges.at(-1), olderId ? 1 : 0);
      const before = app.messages.length;
      const badges = app.badges.length;
      const posted = app.posted.length;

      resume();
      const listed = (await listing).find(({ id }) => id === sessionId)!;
      await drainLedger(app);
      assert.equal(listed.continuationReason, settled.continuationReason);
      assert.ok(!listed.continuable);
      assert.deepEqual(app.service.ledger().attention, attention);
      assert.deepEqual(app.messages.slice(before).filter((m) => m.type === "intents.changed"), []);
      assert.equal(app.badges.length, badges);
      assert.equal(app.posted.length, posted);
    } finally {
      finish();
      resume();
      await listing;
    }
  });
}

test("core-service-77: settlement observes the project after a pending reload", async (t) => {
  const home = fixture();
  const app = await start(t, home, "darwin");
  const { sessionId, projectId } = await app.create(home.projectDir);
  const { configPath } = app.service["store"].repository(projectId)!;
  mkdirSync(dirname(configPath), { recursive: true });

  // Queue the reload in the same stack that enters settlement, so
  // settledConfig drains it before its debounce timer can fire.
  const sessions = app.service["sessions"];
  const publish = sessions.onSessionState;
  t.mock.method(sessions, "onSessionState", (session: CommandResults["session.list"][number]) => {
    if (!session.live && !session.turnActive) {
      const settle = app.service["settledConfig"].bind(app.service);
      t.mock.method(app.service as unknown as { settledConfig(): Promise<void> }, "settledConfig", async () => {
        await settle();
        // The reload has committed and checked its inputs. Settlement
        // has yet to observe the session.
        writeFileSync(configPath, "captain: [");
      }, { times: 1 });
      app.service["scheduleReload"]();
    }
    return publish(session);
  });

  await app.command("turn.submit", { sessionId, text: ASKING.request });
  await app.settled(sessionId, 1);
  // The reload broadcasts while the manager still reserves the turn.
  const from = app.messages.map((m) => m.type).lastIndexOf("config.state");
  assert.ok(from >= 0);
  const [reload, settlement] = app.messages.slice(from).flatMap((m) => m.type === "session.state" &&
    m.session.id === sessionId && m.session.turns === 1 && !m.session.live ? [m.session] : []);
  assert.ok(reload.turnActive);
  assert.ok(!settlement.turnActive);
  assert.ok(reload.continuable);
  assert.ok(settlement.continuationReason?.includes(configPath), settlement.continuationReason ?? "missing refusal");
  assert.ok(!settlement.continuable);
  const listed = (await app.command("session.list", {})).find(({ id }) => id === sessionId)!;
  assert.equal(listed.continuationReason, settlement.continuationReason);
  assert.ok(!listed.continuable);
});

test("core-service-77: a listing held on A observes B after another listing completes", async (t) => {
  const home = fixture();
  const app = await start(t, home, "darwin");
  const a = await app.create(home.projectDir);
  const b = await askQuestion(app, fixture("other").projectDir);
  const store = app.service["store"];
  const { configPath } = store.repository(b.projectId)!;
  mkdirSync(dirname(configPath), { recursive: true });

  const sessions = app.service["sessions"];
  const read = sessions.readRetainedAdapters.bind(sessions);
  let held = false;
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => { resume = resolve; });
  t.mock.method(sessions, "readRetainedAdapters", async (session: { id: string }, ...args: unknown[]) => {
    await read(session, ...args);
    if (!held && session.id === a.sessionId) {
      held = true;
      await hold;
    }
  });
  const first = app.command("session.list", {});
  try {
    await app.until("the first listing to reach A", () => held);
    const second = await app.command("session.list", {});
    assert.ok(second.find(({ id }) => id === b.sessionId)?.continuable);
    writeFileSync(configPath, "captain: [");
  } finally {
    resume();
  }
  const listed = (await first).find(({ id }) => id === b.sessionId)!;
  assert.ok(listed.continuationReason?.includes(configPath), listed.continuationReason ?? "missing refusal");
  assert.ok(!listed.continuable);
  assert.equal(store.describeSession(b.sessionId)?.continuationReason, listed.continuationReason);
});

test("app-shell-18: only the last overlapping repair restores and announces the question", async (t) => {
  const home = fixture();
  const app = await start(t, home, "darwin");
  const { sessionId, projectId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: ASKING.request });
  await app.settled(sessionId, 1);
  await drainLedger(app);
  writeFileSync(home.configPath, INVALID);
  await app.service.reloadConfig();
  await drainLedger(app);
  assert.equal(app.badges.at(-1), 0);

  // Start the second reload during the first check, but keep it from
  // publishing until the superseded reload has returned.
  const sessions = app.service["sessions"];
  const check = sessions.checkContinuation.bind(sessions);
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => { resume = resolve; });
  let last: Promise<void> | undefined;
  t.mock.method(sessions, "checkContinuation", async (...args: unknown[]) => {
    await check(...args);
    if (!last) last = app.service.reloadConfig();
    else await hold;
  });
  writeFileSync(home.configPath, CONFIG);
  try {
    await app.service.reloadConfig();
    assert.ok(last);
    await drainLedger(app);
    assert.deepEqual(app.service.ledger().attention, []);
    assert.deepEqual(changesSinceInvalid(app.messages), [[projectId]]);
  } finally {
    resume();
  }
  await last;
  await drainLedger(app);
  assert.deepEqual(changesSinceInvalid(app.messages), [[projectId], [projectId]]);
  assert.equal(app.badges.at(-1), 1);
  assert.equal(app.posted.length, 2);
});

test("app-shell-18: an invalid watcher reload keeps a running turn silent until a valid replacement", async (t) => {
  const home = fixture();
  let started = false;
  let finish!: () => void;
  const hold = new Promise<void>((resolve) => { finish = resolve; });
  const app = await start(t, home, "linux", {
    watchConfig: true,
    captainFactory: async () => createScriptedCaptain(async () => {
      started = true;
      await hold;
    }),
  });
  const { sessionId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: "Wait for the edit" });
  try {
    await app.until("the Captain", () => started);
    writeFileSync(home.configPath, CONFIG.replace("player_finished: off", "player_finished: desktp"));
    await app.until("the watcher rejection", () => app.messages.some((m) =>
      m.type === "config.state" && m.state.status === "invalid" &&
      m.state.errors.some((error) => error.includes("notifications.player_finished"))));
  } finally {
    finish();
  }
  await app.settled(sessionId, 1);
  assert.ok(app.messages.some((m) => m.type === "record" && m.record.type === "turn_finished"));
  assert.deepEqual(app.posted, []);
  assert.equal(app.beeps, 0);

  // Omitting the preference in a valid replacement restores the desktop default.
  const from = app.messages.length;
  writeFileSync(home.configPath, CONFIG.replace("  turn_finished: off", ""));
  await app.until("the valid replacement", () => app.messages.slice(from).some((m) =>
    m.type === "config.state" && m.state.status === "valid" && m.state.summary.notifications?.turn_finished === undefined));
  await app.command("turn.submit", { sessionId, text: "Finish again" });
  await app.settled(sessionId, 2);
  assert.deepEqual(app.posted, [{ title: "Turn finished — acme-web", body: "The Captain finished your turn." }]);
});

test("app-shell-18: parallel questions under clarifying use generic wording without a relay", async (t) => {
  const home = fixture();
  let relay!: () => void;
  const hold = new Promise<void>((resolve) => { relay = resolve; });
  const reply = "Which branch and target should we use?";
  const app = await start(t, home, "win32", {
    adapterImports: fakeAdapterImports({
      rules: [], fallback: { result: JSON.stringify({ action: "respond", text: reply }) },
    }).imports,
    captainFactory: async () => createScriptedCaptain(async (_turn, _context, session) => {
      await session.emitTelemetry({
        topic: "playbook.fsm.state",
        payload: { from: "analysing", to: "clarifying", pendingBossQuestions: [
          { question: "Which target?" }, { question: "Which branch?" },
        ] },
      });
      await hold;
    }),
  });
  const { sessionId } = await app.create(home.projectDir);
  await app.command("turn.submit", { sessionId, text: "Analyse it" });
  try {
    await app.until("the question", () => app.posted.length > 0);
  } finally {
    relay();
  }
  await app.settled(sessionId, 1);
  app.service.events.onLedgerChange?.();
  assert.equal(app.service.ledger().attention[0]?.questionExcerpt, reply);
  assert.deepEqual(app.posted, [{ title: "A player needs you — acme-web", body: "A playbook is waiting for your reply." }]);
  assert.deepEqual(app.badges, []);
});

for (const sink of ["off", "desktop"]) {
  test(`app-shell-18: the recorded Boss abort follows the badge and its own preference (${sink})`, async (t) => {
    const home = fixture();
    const records = JSON.parse(readFileSync(new URL(
      "../../../packages/ui/src/fixtures/records/develop-abort.json", import.meta.url,
    ), "utf8")) as { record: { type: string; topic: string; payload: unknown; message: string } }[];
    let ready = false;
    const app = await start(t, home, "darwin", {
      captainFactory: async () => createScriptedCaptain(async (_turn, context, session) => {
        ready = true;
        await new Promise<void>((resolve) => context.signal.addEventListener("abort", () => resolve(), { once: true }));
        // Replay the run and Captain transitions. The real runtime writes
        // the matching runtime_error and turn_aborted from the rejection.
        for (const { record } of records) {
          if (record.type === "captain_telemetry") await session.emitTelemetry({ topic: record.topic, payload: record.payload });
          if (record.type === "runtime_error") throw new Error(record.message);
        }
      }),
    });
    const { sessionId } = await app.create(home.projectDir);
    await app.command("config.edit", { op: { kind: "notifications.set", prefs: {
      player_finished: "off", turn_finished: "off", turn_aborted: sink,
    } } });
    await app.command("turn.submit", { sessionId, text: "Develop" });
    await app.until("the Captain", () => ready);
    await app.command("turn.abort", { sessionId });
    await app.settled(sessionId, 1);
    app.service.events.onLedgerChange?.();
    const types = app.messages.flatMap((m) => m.type === "record" ? [m.record.type] : []);
    assert.ok(types.includes("runtime_error") && types.includes("turn_aborted"));
    assert.equal(app.badges.at(-1), 0);
    // Between runtime_error and turn_aborted the ledger can briefly
    // publish a failure. Only that reading can also raise a failure alert.
    const expected = [];
    if (app.badges.includes(1)) {
      expected.push({ title: "A session failed — acme-web", body: "A failure needs your attention." });
    }
    if (sink === "desktop") {
      expected.push({ title: "Turn aborted — acme-web", body: "aborted by the Boss" });
    }
    assert.deepEqual(app.posted, expected);
    assert.equal(app.beeps, 0);
  });
}
