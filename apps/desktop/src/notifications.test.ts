// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the shell raises from the records of a real core (app-shell-18):
// the real /code playbook on substitute agents asks the Boss a question
// and finishes on the answer.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ASKING, askingScript, fakeAdapterImports, startCoreWithRealPlaybooks } from "@sublang/spex-core/testing";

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

const root = mkdtempSync(join(tmpdir(), "spex-desktop-notifications-"));
test.after(() => rmSync(root, { recursive: true, force: true }));

for (const platform of ["darwin", "linux"] as const) {
  test(`app-shell-18: notifications and badge on ${platform}`, { timeout: 180_000 },
    (t) => exerciseNotifications(t, platform));
}

async function exerciseNotifications(t: TestContext, platform: NodeJS.Platform): Promise<void> {
  const scratch = join(root, platform);
  const projectDir = join(scratch, "acme-web");
  mkdirSync(projectDir, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-C", projectDir, ...args]);
  git("init", "-q");
  for (const [key, value] of [["user.name", "Spex Test"], ["user.email", "spex@example.test"], ["commit.gpgsign", "false"]]) git("config", key!, value!);
  git("commit", "-q", "--allow-empty", "-m", "baseline");
  const configPath = join(scratch, "playbook.config.yaml");
  writeFileSync(configPath, CONFIG);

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
  });
  t.after(() => service.stop());

  const posted: { event: string; title: string; body: string }[] = [];
  const badges: number[] = [];
  let beeps = 0;
  // The count at each run of the shell's ledger handler, on any
  // platform: the stages below wait for a run, then check the badge.
  const counts: number[] = [];
  let countsAtFinish = 0;
  installNotificationHandlers(service, () => speak("en"), {
    platform,
    post({ event, title, body }) {
      posted.push({ event, title, body });
      if (event === "turn_finished") countsAtFinish = counts.length;
    },
    beep() { beeps += 1; },
    setBadge(count) { badges.push(count); },
  });
  const onLedgerChange = service.events.onLedgerChange!;
  service.events.onLedgerChange = () => {
    onLedgerChange();
    counts.push(service.attentionCount());
  };

  type Message = { type: string; id?: string; ok?: boolean; result?: unknown; error?: { message: string }; session?: { id: string; live?: boolean; turnActive?: boolean; turns: number } };
  const messages: Message[] = [];
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  t.after(() => socket.close());
  socket.addEventListener("message", (event) => messages.push(JSON.parse(String(event.data)) as Message));
  const until = async <T>(what: string, check: () => T | undefined | false): Promise<T> => {
    const deadline = Date.now() + 60_000;
    for (;;) {
      const found = check();
      if (found) return found;
      assert.ok(Date.now() < deadline, `timed out waiting for ${what}; posted ${JSON.stringify(posted)}, badges ${badges}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  await until("the socket", () => socket.readyState === WebSocket.OPEN);
  let nextId = 0;
  const command = async <T>(type: string, fields: Record<string, unknown> = {}): Promise<T> => {
    const id = `c${(nextId += 1)}`;
    socket.send(JSON.stringify({ type, id, ...fields }));
    const reply = await until(type, () => messages.find((message) => message.type === "reply" && message.id === id));
    assert.ok(reply.ok, `${type}: ${reply.error?.message ?? "refused"}`);
    return reply.result as T;
  };
  const project = await command<{ id: string }>("project.register", { path: projectDir });
  const session = await command<{ id: string }>("session.create", { projectId: project.id });
  const turn = async (text: string, turns: number): Promise<void> => {
    await command("turn.submit", { sessionId: session.id, text });
    await until(`turn ${turns} to settle`, () => messages.some(({ type, session: state }) =>
      type === "session.state" && state?.id === session.id && state.turns === turns && !state.turnActive && !state.live));
  };

  await turn(ASKING.request, 1);
  assert.deepEqual(posted, [
    { event: "boss_question", title: "A player needs you — acme-web", body: ASKING.question },
  ]);
  assert.equal(beeps, 0);
  await until("the ledger handler to see the question", () => counts.at(-1) === 1);

  posted.length = 0;
  await command("config.edit", { op: { kind: "notifications.set", prefs: { player_finished: "bell", turn_finished: "desktop", turn_aborted: "off" } } });
  await turn(ASKING.answer, 2);
  assert.deepEqual(posted, [
    { event: "turn_finished", title: "Turn finished — acme-web", body: "The Captain finished your turn." },
  ]);
  assert.ok(beeps > 0, "a player finishing under bell sounds and posts nothing");
  // The answer cleared the question; the finished turn waits to be seen.
  await until("a ledger handler run after turn_finished", () =>
    counts.length > countsAtFinish && counts.at(-1) === 1);
  await command("session.viewed", { sessionId: session.id, turnId: 2 });
  await until("the ledger handler to see the turn viewed", () => counts.at(-1) === 0);
  // macOS sets the badge to the count at every run; elsewhere none is set.
  assert.deepEqual(badges, platform === "darwin" ? counts : []);
}
