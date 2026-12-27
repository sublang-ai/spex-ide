// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// app-shell-16: run against the packaged executable after building the
// workspaces. The real packaged worker must still be reading after navigation.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { _electron as electron, expect } from "@playwright/test";
import { createRecordsHarness } from "../packages/core/dist/testing/records-harness.js";
import { seedHistorySession } from "../packages/core/dist/testing/demo.js";

const executablePath = resolve(process.argv[2]);
const h = createRecordsHarness();
const profile = join(h.scratch, "profile");
const dataDir = join(profile, "spex-home");
const handshake = join(h.scratch, "handshake.json");
const prompt = "Remember the desktop conversation";
const ids = [];
let app;
try {
  mkdirSync(dataDir, { recursive: true });
  const home = await h.startHome("packaged", { dataDir, project: false });
  const folder = h.gitFolder("b-reading");
  let ready, pending, saved;
  try {
    ready = await h.addFolder(home, h.gitFolder("a-ready"));
    pending = await h.addFolder(home, folder);
    await home.client.expectOk("language.set", { language: "en" });
    saved = await h.runTurn(home, ready.key, prompt);
  } finally {
    await home.stop();
  }
  // Leave the worker and the app unmodified. Use real history to keep
  // the second project busy while the first conversation opens.
  const count = 180, turns = 1300;
  const origin = Date.now() - count * turns * 100;
  for (let i = 0; i < count; i++) {
    const records = Array.from({ length: turns }, (_, j) =>
      h.turnRecords(`Desktop history ${i + 1} turn ${j + 1}`, j + 1, origin + (i * turns + j) * 100)).flat();
    ids.push(await seedHistorySession(join(pending.clone, "sessions"), folder, records));
  }

  const start = Date.now();
  app = await electron.launch({
    executablePath, cwd: h.scratch,
    env: {
      HOME: join(h.scratch, "home"), TMPDIR: h.scratch, SHELL: "/bin/sh", PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", LANG: "en_US.UTF-8",
      SPEX_SMOKE_USERDATA: profile, SPEX_SMOKE_HANDSHAKE: handshake, SPEX_HOME: dataDir,
    },
  });
  // Keep the fixture's provider fake in the packaged main process too.
  const fixture = join(h.scratch, "fake.mjs");
  writeFileSync(fixture, "export const ClaudeCodeAdapter = globalThis.testProvider;");
  await app.evaluate(async ({ app }, url) => {
    if (!app.isPackaged || process.platform !== "darwin" || process.arch !== "arm64" || process.env.SPEX_ACCEPTANCE) {
      throw new Error("Expected the packaged macOS arm64 app in smoke mode");
    }
    const { registerHooks, createRequire } = process.getBuiltinModule("node:module");
    const require = createRequire(app.getAppPath() + "/package.json");
    const { fakeAdapterImports } = require("./node_modules/@sublang/spex-core/dist/testing/fake-adapter.js");
    globalThis.testProvider = await fakeAdapterImports({ fallback: { result: "Desktop fake reply" } }).imports.claude();
    const provider = "@sublang/cligent/adapters/claude-code";
    registerHooks({ resolve: (id, context, next) => id === provider ? { url, shortCircuit: true } : next(id, context) });
    if (require(provider).ClaudeCodeAdapter !== globalThis.testProvider) throw new Error("Expected the fake adapter");
  }, pathToFileURL(fixture).href);
  const page = await app.firstWindow();
  const project = key => page.getByTestId("sidebar-project-" + key);
  const session = id => page.getByTestId("sidebar-session-" + id);
  const expand = async key => {
    if (await project(key).getAttribute("aria-expanded") !== "true") await page.getByTestId("sidebar-disclose-" + key).click();
  };
  await project(pending.key).waitFor();
  assert.equal(app.windows().length, 1);
  assert.equal(new URL(JSON.parse(readFileSync(handshake, "utf8")).wsUrl).hostname, "127.0.0.1");
  const windowMs = Date.now() - start;
  const workers = await app.evaluate(async () => {
    const inspector = new (process.getBuiltinModule("node:inspector").Session)();
    const urls = [];
    inspector.connect();
    try {
      inspector.on("NodeWorker.attachedToWorker", ({ params }) => urls.push(params.workerInfo.url));
      await new Promise((done, fail) => inspector.post("NodeWorker.enable", { waitForDebuggerOnStart: false },
        error => error ? fail(error) : done()));
      return urls;
    } finally { inspector.disconnect(); }
  });
  assert.equal(workers.filter(url => url.includes("/app.asar/") && url.endsWith("/session-reader.js")).length, 1);
  await expand(pending.key);
  const reading = page.getByRole("tree", { name: "Projects and sessions" }).getByText("Reading sessions…");
  await expect(reading).toBeVisible();
  for (const { key } of [pending, ready]) {
    await project(key).click();
    await expect(project(key)).toHaveAttribute("aria-selected", "true");
  }
  await expand(ready.key);
  await session(saved).click();
  await expect(page.getByTestId("captain-pane")).toContainText(prompt);
  assert.ok(await reading.isVisible(), "The scan finished before navigation");
  const navigationMs = Date.now() - start;
  await expect(reading).toHaveCount(0, { timeout: 180_000 });
  const finishedMs = Date.now() - start;
  await expand(pending.key);
  await page.getByTestId("sidebar-more-" + pending.key).click();
  await page.waitForFunction(ids => ids.every(id => document.querySelector('[data-testid="sidebar-session-' + id + '"]')), ids);
  await expect(session(ids.at(-1))).toContainText(`Desktop history ${count} turn 1`);
  await expect(session(saved)).toHaveAttribute("aria-selected", "true");
  console.log({ windowMs, navigationMs, finishedMs, conversations: ids.length + 1, workers });
} finally {
  try { await app?.close(); } finally { await h.dispose(); }
}
