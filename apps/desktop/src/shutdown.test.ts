// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The desktop's one shutdown over a real core (app-shell-39,
// app-shell-49): whatever asks the app to end, and however often, the
// core stops once, its home's lease is retired and the app ends once,
// with the first signal's status.

import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { CoreService } from "@sublang/spex-core";

import { desktopCoreOptions } from "./core-options.js";
import { Shutdown, SHUTDOWN_BOUND_MS, type StopSignal } from "./shutdown.js";

/** A real core starting on a scratch home and the shutdown over it. */
function startingApp(t: TestContext, boundMs?: number) {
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
    adapterRuntime: () => ({ usable: true }),
  });
  const state = { started: false, stops: 0 };
  const watched = starting.then((service) => {
    state.started = true;
    const stop = service.stop.bind(service);
    service.stop = () => { state.stops += 1; return stop(); };
    return service;
  });
  const leaseHeld = (): boolean => existsSync(join(home, ".lease"));
  const ends: Array<{ status: number; leaseHeld: boolean }> = [];
  let ended!: () => void;
  const end = new Promise<void>((resolve) => { ended = resolve; });
  const shutdown = new Shutdown((status) => {
    ends.push({ status, leaseHeld: leaseHeld() });
    ended();
  }, boundMs);
  shutdown.core = watched;
  t.after(async () => {
    await (await watched).stop().catch(() => {});
    rmSync(scratch, { recursive: true, force: true });
  });
  return {
    shutdown, started: watched, state, end, ends, leaseHeld,
    retired: () => readdirSync(join(home, ".lease.retired")).length,
  };
}

/** Ask as the app does: a signal by its name, a quit past cancelling by
 * beginning the shutdown. */
const ask = (shutdown: Shutdown, what: StopSignal | "quit"): void =>
  what === "quit" ? shutdown.begin() : shutdown.signal(what);

test("app-shell-49: a signal while the core starts waits for the start, then stops it", { timeout: 60_000 }, async (t) => {
  const app = startingApp(t);
  // The lease is taken part-way through the start.
  while (!app.leaseHeld()) await sleep(1);
  assert.equal(app.state.started, false);
  app.shutdown.signal("SIGINT");
  assert.equal(app.shutdown.begun, true);
  assert.deepEqual(app.ends, []);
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

test("app-shell-49: a start and stop that outlast the bound are cut at it", { timeout: 60_000 }, async (t) => {
  const app = startingApp(t, 1);
  while (!app.leaseHeld()) await sleep(1);
  app.shutdown.signal("SIGTERM");
  app.shutdown.signal("SIGINT");
  await app.end;
  assert.deepEqual(app.ends, [{ status: 143, leaseHeld: true }]);
  // The stop returning later ends nothing twice.
  while (app.leaseHeld()) await sleep(5);
  await sleep(20);
  assert.equal(app.ends.length, 1);
});

/** A shutdown over a stop of the test's own. */
function over(stop: () => Promise<void>, boundMs: number) {
  const ends: number[] = [];
  const shutdown = new Shutdown((status) => ends.push(status), boundMs);
  shutdown.core = Promise.resolve({ stop });
  return { shutdown, ends };
}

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

test("app-shell-50: the source runner waits longer than the app's bound", async () => {
  // Outside this package's sources, so named at run time.
  const runner = new URL("../../../scripts/desktop-runner.mjs", import.meta.url).href;
  const { ESCALATION_MS } = await import(runner) as { ESCALATION_MS: number };
  assert.ok(ESCALATION_MS > SHUTDOWN_BOUND_MS, `${ESCALATION_MS} is not above ${SHUTDOWN_BOUND_MS}`);
});
