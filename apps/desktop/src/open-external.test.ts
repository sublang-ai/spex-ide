// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The open-URL bridge (app-shell-20, app-shell-37, DR-188): the main
// process opens a URL in the system browser only at the origin of a
// running registry sign-in — `https`, or `http` on this device's
// loopback as a stand-in registry is — with no credential in it; and the browser sign-in URLs a real core started by the
// shell's own option builder composes are the ones it opens
// (app-shell-38).

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CoreService, type RegistryState } from "@sublang/spex-core";
import { startStandinHost } from "@sublang/spex-core/testing";

import { desktopCoreOptions } from "./core-options.js";
import { openSignInUrl, resolveSignInUrl } from "./open-external.js";

/** Every scratch directory a test here makes, removed once the file's
 * tests end. */
const scratchDirs: string[] = [];
test.after(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

function scratchDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  scratchDirs.push(dir);
  return dir;
}

test("app-shell-37: a URL at any origin the core names opens, normalized", () => {
  const origins = ["https://spex.pub", "https://internal.spex.example", "http://127.0.0.1:4321"];
  const signIn = "https://spex.pub/login/app?client_id=spex&state=s&redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback";
  assert.equal(resolveSignInUrl(origins, signIn), signIn);
  assert.equal(resolveSignInUrl(origins, "https://SPEX.pub/login/device"), "https://spex.pub/login/device");
  // The second origin as well as the first.
  assert.equal(resolveSignInUrl(origins, " https://internal.spex.example/login/app "), "https://internal.spex.example/login/app");
  // A stand-in registry on this device's loopback, as the journeys run one.
  assert.equal(resolveSignInUrl(origins, "http://127.0.0.1:4321/login/app?x=1"), "http://127.0.0.1:4321/login/app?x=1");
  assert.equal(resolveSignInUrl(["http://localhost:4321"], "http://localhost:4321/login/app"), "http://localhost:4321/login/app");
});

test("app-shell-37, app-shell-20: anything else is refused", () => {
  const origins = ["https://spex.pub", "http://127.0.0.1:4321"];
  for (const requested of [
    "https://evil.example/login/app",
    "https://spex.pub.evil.example/login/app",
    // The first's host at another port is another origin.
    "https://spex.pub:8443/login/app",
    "http://127.0.0.1:4322/login/app",
    "http://spex.pub/login/app",
    // A credential is never handed on (DR-064).
    "https://user:secret@spex.pub/login/app",
    "https://user@spex.pub/login/app",
    "http://ada:secret@127.0.0.1:4321/login/app",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "spex.pub/login/app",
    "",
    42,
    null,
    undefined,
  ]) {
    assert.equal(resolveSignInUrl(origins, requested), null, String(requested));
  }
  // An empty list opens nothing.
  assert.equal(resolveSignInUrl([], "https://spex.pub/login/app"), null);
  // A plain-HTTP origin off the loopback, or one that is no URL, names
  // nothing to open.
  assert.equal(resolveSignInUrl(["http://spex.example"], "http://spex.example/login/app"), null);
  assert.equal(resolveSignInUrl(["not a url"], "https://spex.pub/login/app"), null);
});

test("app-shell-37: the open channel hands only an allowed URL to the browser, and a refusal or the OS's failure answers false", async () => {
  const opened: string[] = [];
  const open = async (url: string): Promise<void> => { opened.push(url); };
  assert.equal(await openSignInUrl(["https://spex.pub"], "https://SPEX.pub/login/app", open), true);
  assert.deepEqual(opened, ["https://spex.pub/login/app"]);
  assert.equal(await openSignInUrl(["https://spex.pub"], "https://evil.example/login/app", open), false);
  assert.equal(await openSignInUrl([], "https://spex.pub/login/app", open), false);
  assert.deepEqual(opened, ["https://spex.pub/login/app"], "a refused URL reaches no browser");
  assert.equal(await openSignInUrl(["https://spex.pub"], "https://spex.pub/login/app", async () => { throw new Error("no browser"); }), false);
});

test("app-shell-20: the main process serves the open channel behind the sign-in origin rule, and the preload exposes it", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(source, /ipcMain\.handle\("spex:open-external"/);
  assert.match(source, /openSignInUrl\(service\?\.externalSignInOrigins\(\) \?\? \[\], requested, \(url\) => shell\.openExternal\(url\)\)/);
  assert.doesNotMatch(source, /hostUrl\(\)/);
  const preload = readFileSync(new URL("../preload.cjs", import.meta.url), "utf8");
  assert.match(preload, /openExternal: \(url\) => ipcRenderer\.invoke\("spex:open-external", url\)/);
});

test("app-shell-38: the desktop's real core opens active registry sign-in pages, and nothing else", { timeout: 120_000 }, async (t) => {
  const first = await startStandinHost();
  t.after(() => first.close());
  const second = await startStandinHost();
  t.after(() => second.close());
  const scratch = scratchDir("spex-desktop-core-");
  const options = desktopCoreOptions({
    dataDir: join(scratch, "home"),
    userData: join(scratch, "userdata"),
    systemLanguages: ["en-US"],
    execPath: process.execPath,
    moduleUrl: import.meta.url,
  });
  // app-shell-15: the core starts with the browser flow.
  assert.equal(options.signIn, "browser");
  const service = await CoreService.start({
    ...options,
    token: "test",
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
  t.after(() => service.stop());

  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  t.after(() => socket.close());
  type Reply = { ok: boolean; result?: unknown; error?: { message: string } };
  const replies = new Map<string, (reply: Reply) => void>();
  const registryStates = new Map<string, RegistryState>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as { type: string; id?: string; state?: RegistryState } & Reply;
    if (message.type === "reply" && message.id) replies.get(message.id)?.(message);
    if (message.type === "registry.state" && message.state) registryStates.set(message.state.origin, message.state);
  });
  await new Promise<void>((resolveOpen, rejectOpen) => {
    socket.addEventListener("open", () => resolveOpen(), { once: true });
    socket.addEventListener("error", () => rejectOpen(new Error("the socket did not open")), { once: true });
  });
  let nextId = 0;
  const command = async (type: string, fields: Record<string, unknown> = {}): Promise<unknown> => {
    const id = `c${(nextId += 1)}`;
    const reply = await new Promise<Reply>((resolveReply) => {
      replies.set(id, resolveReply);
      socket.send(JSON.stringify({ type, id, ...fields }));
    });
    assert.ok(reply.ok, `${type}: ${reply.error?.message ?? "refused"}`);
    return reply.result;
  };

  // The channel exactly as main.ts serves it, the browser a spy.
  const opened: string[] = [];
  const channel = (requested: unknown) =>
    openSignInUrl(service.externalSignInOrigins(), requested, async (url) => { opened.push(url); });

  // Merely reading a registry does not authorize its origin, and a
  // sign-in leaves the home file alone.
  const homeBeforeRegistry = readFileSync(join(scratch, "home", "home.yaml"), "utf8");
  await command("registry.get", { origin: first.url });
  assert.equal(await channel(`${first.url}/login/app`), false);
  type BrowserFlow = { flow: string; url: string };
  const registryFirst = (await command("registry.signin.start", { origin: first.url })) as BrowserFlow;
  const registrySecond = (await command("registry.signin.start", { origin: second.url })) as BrowserFlow;
  for (const flow of [registryFirst, registrySecond]) {
    assert.equal(flow.flow, "browser");
    const url = new URL(flow.url);
    assert.equal(url.pathname, "/login/app");
    assert.equal(url.searchParams.get("scope"), "registry");
    assert.ok(url.searchParams.get("state"));
    assert.ok(url.searchParams.get("code_challenge"));
    assert.ok(url.searchParams.get("redirect_uri"));
    assert.equal(await channel(flow.url), true, "an active registry sign-in opens");
  }
  assert.deepEqual(opened, [registryFirst.url, registrySecond.url], "the full authorization URLs reach the browser unchanged");
  assert.deepEqual(service.externalSignInOrigins(), [first.url, second.url]);
  await command("registry.signin.cancel", { origin: first.url });
  assert.equal(await channel(registryFirst.url), false);
  assert.equal(await channel(registrySecond.url), true, "cancelling one flow leaves the other permitted");

  const waitForRegistry = async (origin: string, predicate: (state: RegistryState) => boolean): Promise<RegistryState> => {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const state = registryStates.get(origin);
      if (state && predicate(state)) return state;
      assert.ok(Date.now() < deadline, `registry state never settled: ${JSON.stringify(state)}`);
      await new Promise((resolveWait) => setTimeout(resolveWait, 20));
    }
  };
  await (await fetch(registrySecond.url)).text();
  await waitForRegistry(second.url, (state) => state.signIn.phase === "idle" && state.account !== null);
  assert.equal(await channel(registrySecond.url), false, "a saved registry account grants no browser-opening permission");

  first.script.browser = "deny";
  const denied = (await command("registry.signin.start", { origin: first.url })) as BrowserFlow;
  assert.equal(await channel(denied.url), true);
  await (await fetch(denied.url)).text();
  await waitForRegistry(first.url, (state) => state.signIn.phase === "idle" && state.error !== null);
  assert.equal(await channel(denied.url), false, "a failed flow no longer permits its origin");
  first.script.browser = "approve";
  assert.equal(readFileSync(join(scratch, "home", "home.yaml"), "utf8"), homeBeforeRegistry);
  assert.deepEqual(service.externalSignInOrigins(), []);
  opened.length = 0;

  // While one runs, a page at another port of its host and a URL
  // carrying a credential open nothing.
  const running = (await command("registry.signin.start", { origin: first.url })) as BrowserFlow;
  const elsewhere = new URL(running.url);
  elsewhere.port = new URL(second.url).port;
  assert.equal(await channel(elsewhere.href), false);
  const credential = new URL(running.url);
  credential.username = "ada";
  credential.password = "secret";
  assert.equal(await channel(credential.href), false);
  assert.deepEqual(opened, []);
  assert.equal(await channel(running.url), true);
  await command("registry.signin.cancel", { origin: first.url });
  assert.equal(await channel(running.url), false);
  assert.deepEqual(opened, [running.url]);
});
