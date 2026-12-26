// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The desktop's shutdown and quit handlers over a real core (app-shell-49,
// app-shell-50). Electron events are supplied in their documented order.

import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { CoreService } from "@sublang/spex-core";

import { desktopCoreOptions } from "./core-options.js";
import { speak } from "./i18n.js";
import { Shutdown, SHUTDOWN_BOUND_MS, type StopSignal } from "./shutdown.js";

function latch() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  return { wait, release };
}

/** A real core starting on a scratch home and the shutdown over it. */
function startingApp(t: TestContext, { boundMs, holdStart = false }: {
  boundMs?: number;
  holdStart?: boolean;
} = {}) {
  const paused = latch();
  const resume = latch();
  if (holdStart) {
    // Boot reloads the config after opening the store and before listening.
    const reload = CoreService.prototype.reloadConfig;
    t.mock.method(CoreService.prototype, "reloadConfig", async function (this: CoreService) {
      paused.release();
      await resume.wait;
      await reload.call(this);
    }, { times: 1 });
  }
  const scratch = mkdtempSync(join(tmpdir(), "spex-desktop-shutdown-"));
  const home = join(scratch, "home");
  const starting = CoreService.start({
    ...desktopCoreOptions({
      dataDir: home,
      userData: join(scratch, "userdata"),
      systemLanguages: ["en-US"],
      execPath: process.execPath,
      moduleUrl: import.meta.url,
    }),
    // Git configured only here.
    env: {
      PATH: process.env.PATH ?? "",
      HOME: join(scratch, "user"),
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
    },
    home: join(scratch, "user"),
    watchConfig: false,
    agentSignIn: async () => ({ state: "signed-out" }),
    adapterRuntime: () => ({ usable: true }),
  });
  const state = { started: false, stops: 0 };
  let stopping: Promise<void> | undefined;
  const watched = starting.then((service) => {
    state.started = true;
    const stop = service.stop.bind(service);
    service.stop = () => {
      state.stops += 1;
      stopping = stop();
      return stopping;
    };
    return service;
  });
  const leaseHeld = (): boolean => existsSync(join(home, ".lease"));
  const ends: Array<{ status: number; leaseHeld: boolean }> = [];
  const ended = latch();
  const shutdown = new Shutdown((status) => {
    ends.push({ status, leaseHeld: leaseHeld() });
    ended.release();
  }, boundMs);
  shutdown.core = watched;
  t.after(async () => {
    resume.release();
    try {
      const service = await watched;
      await (stopping ?? service.stop());
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
  return {
    shutdown, started: watched, state, end: ended.wait, ends, leaseHeld,
    resume: resume.release,
    async waitForPause() {
      await Promise.race([paused.wait, watched]);
      assert.equal(state.started, false, "startup missed the pause");
      assert.ok(leaseHeld());
    },
    async waitForStop() {
      await watched;
      assert.ok(stopping);
      await stopping;
      // Let the shutdown's continuation run before checking for a second exit.
      await new Promise<void>((resolve) => setImmediate(resolve));
    },
    retired: () => readdirSync(join(home, ".lease.retired")).length,
  };
}

/** Ask as the app does: a signal by its name, a quit past cancelling by
 * beginning the shutdown. */
const ask = (shutdown: Shutdown, what: StopSignal | "quit"): void =>
  what === "quit" ? shutdown.begin() : shutdown.signal(what);

test("app-shell-49: a signal while the core starts waits for the start, then stops it", { timeout: 60_000 }, async (t) => {
  const app = startingApp(t, { holdStart: true });
  await app.waitForPause();
  app.shutdown.signal("SIGINT");
  assert.equal(app.shutdown.begun, true);
  assert.deepEqual(app.ends, []);
  app.resume();
  await app.end;
  assert.deepEqual(app.state, { started: true, stops: 1 });
  assert.deepEqual(app.ends, [{ status: 130, leaseHeld: false }]);
  assert.equal(app.retired(), 1);
});

for (const [name, asks, status] of [
  ["a repeated SIGINT", ["SIGINT", "SIGINT", "SIGINT"], 130],
  ["a quit, then SIGINT", ["quit", "SIGINT"], 130],
  ["SIGINT, then a quit", ["SIGINT", "quit"], 130],
  ["SIGINT, then SIGTERM", ["SIGINT", "SIGTERM"], 130],
  ["SIGTERM, then SIGINT", ["SIGTERM", "SIGINT"], 143],
  ["a quit alone", ["quit"], 0],
  ["a repeated quit", ["quit", "quit"], 0],
] as const) {
  test(`app-shell-49: ${name} stops the core once and ends the app once`, { timeout: 60_000 }, async (t) => {
    const app = startingApp(t);
    await app.started;
    for (const what of asks) {
      ask(app.shutdown, what);
      assert.deepEqual(app.ends, [], "ended before the core stopped");
    }
    await app.end;
    assert.deepEqual(app.ends, [{ status, leaseHeld: false }]);
    assert.equal(app.state.stops, 1);
    assert.equal(app.retired(), 1);
  });
}

test("app-shell-49: the timer requests exit while startup is paused", { timeout: 60_000 }, async (t) => {
  const app = startingApp(t, { holdStart: true, boundMs: 50 });
  await app.waitForPause();
  app.shutdown.signal("SIGTERM");
  app.shutdown.signal("SIGINT");
  await app.end;
  assert.deepEqual(app.ends, [{ status: 143, leaseHeld: true }]);
  app.resume();
  await app.waitForStop();
  assert.equal(app.retired(), 1);
  assert.equal(app.state.stops, 1);
  assert.equal(app.ends.length, 1);
});

// Electron 44: Quit attempts to close the window, bypassing
// window-all-closed. Only a direct close emits window-all-closed.
for (const path of ["Quit", "last window"] as const) {
  test(`app-shell-50: Keep running preserves the window and core on ${path}`, { timeout: 60_000 }, async (t) => {
    const app = startingApp(t);
    const service = await app.started;
    t.mock.method(service, "activeTurnProjects", () => ["Atlas", "星河"]);
    const window = new EventEmitter();
    const electron = Object.assign(new EventEmitter(), {
      quit() {
        const before = new Event("before-quit", { cancelable: true });
        electron.emit("before-quit", before);
        if (before.defaultPrevented || (open && !close())) return;
        const will = new Event("will-quit", { cancelable: true });
        electron.emit("will-quit", will);
        assert.ok(will.defaultPrevented, "Electron would exit before shutdown");
      },
    });
    const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=${service.token()}`);
    t.after(() => socket.close());
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error("could not connect to core"));
    });

    let open = true;
    let closes = 0;
    let pageVeto = false;
    let unloads = 0;
    function close() {
      closes++;
      const event = new Event("close", { cancelable: true });
      window.emit("close", event);
      if (event.defaultPrevented) return false;
      unloads++;
      if (pageVeto) return false;
      open = false;
      window.emit("closed");
      return true;
    }
    function attempt() {
      if (path === "Quit") electron.quit();
      else if (close()) electron.emit("window-all-closed");
    }

    let questions = 0;
    let confirmed = false;
    app.shutdown.handleQuit(electron);
    let language: "en" | "zh" = "en";
    app.shutdown.guardWindow(window, service, () => speak(language), (options) => {
      questions++;
      const english = language === "en";
      assert.equal(options.message, english ? "Quit while work is running?" : "仍有工作在进行，要退出吗？");
      assert.equal(options.detail, english
        ? "Quitting stops work in these projects. Send a message later to continue each conversation.\n\nAtlas\n星河"
        : "退出会中止以下项目中正在进行的工作。之后可发送消息继续各个对话。\n\nAtlas\n星河");
      assert.deepEqual(options.buttons, english ? ["Keep running", "Quit anyway"] : ["继续运行", "仍要退出"]);
      return confirmed ? 1 : 0;
    });

    for (const quitAnyway of [false, true]) {
      language = quitAnyway ? "zh" : "en";
      confirmed = quitAnyway;
      // First, only Keep running can save the window. Next, the page
      // refuses to discard a draft after Quit anyway.
      pageVeto = quitAnyway;
      attempt();
      assert.equal(closes, confirmed ? 2 : 1);
      assert.equal(questions, closes);
      assert.equal(unloads, confirmed ? 1 : 0);
      assert.ok(open && app.leaseHeld());
      assert.equal(app.shutdown.begun, false);
      assert.equal(app.state.stops, 0);
      // The original connection still serves requests after either veto.
      const reply = await new Promise<{ ok: boolean }>((resolve, reject) => {
        const id = String(closes);
        socket.onmessage = ({ data }) => {
          const message = JSON.parse(String(data));
          if (message.type === "reply" && message.id === id) resolve(message);
        };
        socket.onclose = () => reject(new Error("core disconnected on cancellation"));
        socket.send(JSON.stringify({ type: "ledger.get", id }));
      });
      assert.ok(reply.ok);
    }
    socket.close();
    pageVeto = false;
    attempt();
    assert.equal(questions, 3);
    assert.equal(open, false);
    await app.end;
    assert.deepEqual(app.ends, [{ status: 0, leaseHeld: false }]);
    assert.equal(app.state.stops, 1);
    assert.equal(app.retired(), 1);
  });
}

/** A shutdown over a stop of the test's own. */
function over(stop: () => Promise<void>, boundMs: number) {
  const ends: number[] = [];
  const shutdown = new Shutdown((status) => ends.push(status), boundMs);
  shutdown.core = Promise.resolve({ stop });
  return { shutdown, ends };
}

test("a signal skips the active-turn question even if a window close follows", async () => {
  const { shutdown, ends } = over(() => Promise.resolve(), 1_000);
  const window = new EventEmitter();
  shutdown.guardWindow(window, { activeTurnProjects: () => ["Atlas"] }, () => speak("en"), () => assert.fail("prompted"));
  shutdown.signal("SIGTERM");
  window.emit("close", new Event("close", { cancelable: true }));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(ends, [143]);
});

test("a stop that never returns is cut at the bound", { timeout: 10_000 }, async () => {
  const { shutdown, ends } = over(() => new Promise(() => {}), 100);
  const began = performance.now();
  shutdown.begin();
  shutdown.signal("SIGTERM");
  while (ends.length === 0 && performance.now() - began < 5_000) await sleep(5);
  const took = performance.now() - began;
  assert.deepEqual(ends, [143]);
  assert.ok(took >= 95, `cut after ${took} ms, before the bound`);
  assert.ok(took < 5_000, `cut after ${took} ms, long past the bound`);
});

test("a stop or a start that fails still ends the app, once", { timeout: 10_000 }, async () => {
  const stop = over(() => Promise.reject(new Error("stop failed")), 20);
  stop.shutdown.signal("SIGINT");
  const start = over(() => Promise.resolve(), 20);
  start.shutdown.core = Promise.reject(new Error("start failed"));
  start.shutdown.signal("SIGINT");
  await sleep(60);
  assert.deepEqual([stop.ends, start.ends], [[130], [130]]);
});

test("a signal takes precedence over the status the app ends itself with", { timeout: 10_000 }, async () => {
  // An acceptance render's result, 0 or 1, is what remains without one.
  for (const [status, signal, expected] of [
    [0, "SIGINT", 130], [1, "SIGTERM", 143], [0, undefined, 0], [1, undefined, 1],
  ] as const) {
    const { shutdown, ends } = over(() => sleep(10), 1_000);
    shutdown.begin(status);
    if (signal) shutdown.signal(signal);
    await sleep(40);
    assert.deepEqual(ends, [expected]);
  }
});

test("the source runner declares a longer wait than the app", async () => {
  // Outside this package's sources, so named at run time.
  const runner = new URL("../../../scripts/desktop-runner.mjs", import.meta.url).href;
  const { ESCALATION_MS } = await import(runner) as { ESCALATION_MS: number };
  assert.ok(ESCALATION_MS > SHUTDOWN_BOUND_MS, `${ESCALATION_MS} is not above ${SHUTDOWN_BOUND_MS}`);
});
