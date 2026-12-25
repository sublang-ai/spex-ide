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
import { Shutdown, SHUTDOWN_BOUND_MS, SIGNAL_STATUS } from "./shutdown.js";

const { SIGINT, SIGTERM } = SIGNAL_STATUS;
const QUIT = undefined;

/** A real core starting on a scratch home and the shutdown over it. */
function startingApp(t: TestContext) {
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
  t.after(async () => {
    await (await starting).stop().catch(() => {});
    rmSync(scratch, { recursive: true, force: true });
  });
  const ends: Array<{ status: number | "quit"; leaseHeld: boolean }> = [];
  let stops = 0;
  let started = false;
  void starting.then(() => { started = true; });
  let ended!: () => void;
  const end = new Promise<void>((resolve) => { ended = resolve; });
  const record = (status: number | "quit"): void => {
    ends.push({ status, leaseHeld: existsSync(join(home, ".lease")) });
    ended();
  };
  const shutdown = new Shutdown({
    stop: async () => {
      stops += 1;
      await (await starting).stop();
    },
    quit: () => record("quit"),
    exit: record,
  });
  return {
    shutdown, starting, end, ends,
    stops: () => stops,
    started: () => started,
    retired: () => readdirSync(join(home, ".lease.retired")).length,
  };
}

test("app-shell-49: a signal while the core starts waits for the start, then stops it", { timeout: 60_000 }, async (t) => {
  const app = startingApp(t);
  assert.equal(app.started(), false);
  app.shutdown.begin(SIGINT);
  assert.equal(app.shutdown.begun, true);
  assert.deepEqual(app.ends, []);
  await app.end;
  assert.equal(app.started(), true);
  assert.deepEqual(app.ends, [{ status: 130, leaseHeld: false }]);
  assert.equal(app.retired(), 1);
});

for (const [name, asks, status] of [
  ["a repeated SIGINT", [SIGINT, SIGINT, SIGINT], 130],
  ["a quit, then SIGINT", [QUIT, SIGINT], 130],
  ["SIGINT, then a quit", [SIGINT, QUIT], 130],
  ["SIGINT, then SIGTERM", [SIGINT, SIGTERM], 130],
  ["SIGTERM, then SIGINT", [SIGTERM, SIGINT], 143],
  ["a quit alone", [QUIT], "quit"],
  ["a repeated quit", [QUIT, QUIT], "quit"],
] as const) {
  test(`app-shell-49: ${name} stops the core once and ends the app once`, { timeout: 60_000 }, async (t) => {
    const app = startingApp(t);
    await app.starting;
    for (const ask of asks) {
      app.shutdown.begin(ask);
      assert.deepEqual(app.ends, [], "ended before the core stopped");
    }
    assert.equal(app.shutdown.over, false);
    await app.end;
    assert.equal(app.shutdown.over, true);
    assert.deepEqual(app.ends, [{ status, leaseHeld: false }]);
    assert.equal(app.stops(), 1);
    assert.equal(app.retired(), 1);
  });
}

/** A shutdown over a stop of the test's own. */
function over(stop: () => Promise<void>, boundMs: number) {
  const ends: Array<number | "quit"> = [];
  const shutdown = new Shutdown({
    stop, boundMs, quit: () => ends.push("quit"), exit: (status) => ends.push(status),
  });
  return { shutdown, ends };
}

test("app-shell-49: a stop that never returns is cut at the bound, with the first signal's status", async () => {
  const { shutdown, ends } = over(() => new Promise(() => {}), 100);
  const began = Date.now();
  shutdown.begin();
  shutdown.begin(SIGTERM);
  shutdown.begin(SIGINT);
  await sleep(40);
  assert.deepEqual(ends, []);
  while (ends.length === 0) await sleep(5);
  assert.ok(Date.now() - began >= 95, "cut before the bound");
  assert.deepEqual(ends, [143]);
});

test("a stop that fails still ends the app, once", async () => {
  const failed = over(() => Promise.reject(new Error("stop failed")), 20);
  failed.shutdown.begin(SIGINT);
  await sleep(60);
  assert.deepEqual(failed.ends, [130]);
});

test("a signal after a quit the window refused ends the app at once", async () => {
  // An unsaved spec draft refuses the window's closing after the core
  // has stopped (spec-view-49); the process is then still there.
  const { shutdown, ends } = over(() => Promise.resolve(), 1_000);
  shutdown.begin();
  await sleep(5);
  assert.deepEqual(ends, ["quit"]);
  shutdown.begin(SIGINT);
  assert.deepEqual(ends, ["quit", 130]);
});

test("app-shell-27: the source runner waits longer than the app's bound", async () => {
  // Outside this package's sources, so named at run time.
  const runner = new URL("../../../scripts/desktop-runner.mjs", import.meta.url).href;
  const { ESCALATION_MS } = await import(runner) as { ESCALATION_MS: number };
  assert.ok(ESCALATION_MS > SHUTDOWN_BOUND_MS, `${ESCALATION_MS} is not above ${SHUTDOWN_BOUND_MS}`);
});
