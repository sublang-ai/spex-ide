// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A registry's sign-in against the stand-in host (git-host-13): both
// sign-in flows, token keeping, refusals and sign-out, through the
// client the core uses; a credentials file the YAML parser would quote is
// refused by its path alone, in the store and in a core reading it.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  CredentialChanged,
  GitHostClient,
  HostError,
  SignInBusyError,
  credentialsPath,
  fileCredentialStore,
  type HostErrorKind,
  type SignInCause,
  type StoredCredential,
} from "@sublang/spex/git-host";
import { holdingFetch, samePair, settled } from "./testing/holding-fetch.js";
import { browserSignIn } from "./testing/host-sign-in.js";
import { startStandinHost, type StandinHost } from "./testing/standin-host.js";
import { createRecordsHarness, stringsOf } from "./testing/records-harness.js";

const harness = createRecordsHarness();
test.after(() => harness.dispose());

async function setup(options: { skew?: { ms: number } } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "spex-git-host-"));
  const home = join(scratch, "home");
  const host = await startStandinHost();
  const signedOut: HostErrorKind[] = [];
  const skew = options.skew;
  const holds = holdingFetch();
  const client = new GitHostClient({
    url: host.url,
    scope: "registry",
    label: "Spex on test",
    credentials: fileCredentialStore(home, host.url, "registry"),
    fetch: holds.fetch,
    ...(skew ? { now: () => Date.now() + skew.ms } : {}),
    onSignedOut: (kind) => signedOut.push(kind),
  });
  let closed = false;
  return {
    scratch,
    home,
    host,
    client,
    holds,
    signedOut,
    closeHost: async () => {
      if (!closed) await host.close();
      closed = true;
    },
    dispose: async () => {
      if (!closed) await host.close();
      closed = true;
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}

function hostError(kind: HostErrorKind, extra: { cause?: SignInCause; words?: string | RegExp; retryAfter?: string } = {}) {
  return (error: unknown): boolean => {
    assert.ok(error instanceof HostError, `expected a HostError, got ${String(error)}`);
    assert.equal(error.kind, kind, error.message);
    if (extra.cause !== undefined) assert.equal(error.cause, extra.cause);
    if (typeof extra.words === "string") assert.equal(error.words, extra.words);
    else if (extra.words) assert.match(error.words ?? "", extra.words);
    if (extra.retryAfter !== undefined) assert.equal(error.retryAfter, extra.retryAfter);
    return true;
  };
}

function mode(path: string): number {
  return statSync(path).mode & 0o777;
}

async function unreachable(url: string): Promise<boolean> {
  try {
    await fetch(url);
    return false;
  } catch {
    return true;
  }
}

function tokenPolls(host: StandinHost): number[] {
  return host.script.requests.filter((r) => r.method === "POST" && r.path === "/api/v1/auth/token").map((r) => r.at);
}

function refreshGrants(host: StandinHost): number {
  return host.script.tokenGrants.filter((g) => g.grantType === "refresh_token").length;
}

// ---------------------------------------------------------------------------
// git-host-2: the browser flow

test("git-host-2: the browser flow signs in through the loopback and stores the token owner-only", async () => {
  const t = await setup();
  try {
    const flow = await t.client.startBrowserSignIn();
    const url = new URL(flow.url);
    assert.equal(`${url.origin}${url.pathname}`, `${t.host.url}/login/app`);
    assert.equal(url.searchParams.get("client_id"), "spex");
    assert.equal(url.searchParams.get("label"), "Spex on test");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.match(url.searchParams.get("code_challenge") ?? "", /^[A-Za-z0-9_-]{43}$/);
    assert.ok((url.searchParams.get("state") ?? "").length > 0);
    const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
    assert.equal(redirect.protocol, "http:");
    assert.equal(redirect.hostname, "127.0.0.1");
    assert.ok(Number(redirect.port) > 0);
    assert.equal(redirect.toString(), flow.redirectUri);

    const first = await fetch(flow.url, { redirect: "manual" });
    assert.equal(first.status, 302);
    const back = await fetch(first.headers.get("location") ?? "");
    assert.equal(back.status, 200);
    assert.match(await back.text(), /may close this browser window/);
    const account = await flow.done;
    assert.deepEqual(account, { id: "1001", login: "ada", displayName: "Ada Lovelace" });

    const file = credentialsPath(t.home);
    assert.equal(mode(file), 0o600);
    assert.equal(mode(dirname(file)), 0o700);
    const doc = parseYaml(readFileSync(file, "utf8")) as Record<string, unknown>;
    assert.deepEqual(Object.keys(doc).sort(), ["format", "hosts"]);
    assert.equal(doc.format, 1);
    const hosts = doc.hosts as Record<string, Record<string, unknown>>;
    assert.deepEqual(Object.keys(hosts), [`registry:${t.host.url}`]);
    const pair = hosts[`registry:${t.host.url}`]!;
    assert.deepEqual(Object.keys(pair).sort(), ["access", "accessExpiresAt", "refresh"]);
    assert.match(String(pair.access), /^spexa_/);
    assert.match(String(pair.refresh), /^spexr_/);
    assert.equal(await t.client.signedIn(), true);
    assert.equal(await unreachable(flow.redirectUri), true, "the listener closes after its one callback");
    assert.equal(t.client.signingIn(), false);
  } finally {
    await t.dispose();
  }
});

test("git-host-2: a denial, a wrong state and a refused exchange end the sign-in with their causes and store nothing", async () => {
  const t = await setup();
  try {
    t.host.script.browser = "deny";
    const denied = await t.client.startBrowserSignIn();
    const first = await fetch(denied.url, { redirect: "manual" });
    assert.match(first.headers.get("location") ?? "", /error=access_denied/);
    const page = await fetch(first.headers.get("location") ?? "");
    assert.equal(page.status, 400);
    await assert.rejects(denied.done, hostError("reauth", { cause: "denied" }));

    t.host.script.browser = "approve";
    const wrongState = await t.client.startBrowserSignIn();
    const crafted = new URL(wrongState.redirectUri);
    crafted.searchParams.set("code", "anything");
    crafted.searchParams.set("state", "not-the-state");
    assert.equal((await fetch(crafted)).status, 400);
    await assert.rejects(wrongState.done, hostError("reauth", { cause: "state" }));
    assert.equal(await unreachable(wrongState.redirectUri), true);

    const refused = await t.client.startBrowserSignIn();
    const bogus = new URL(refused.redirectUri);
    bogus.searchParams.set("code", "not-a-code-the-host-issued");
    bogus.searchParams.set("state", new URL(refused.url).searchParams.get("state") ?? "");
    assert.equal((await fetch(bogus)).status, 400);
    await assert.rejects(refused.done, hostError("reauth", { cause: "refused", words: "The authorization code is not valid." }));

    assert.equal(existsSync(credentialsPath(t.home)), false);
    assert.equal(await t.client.signedIn(), false);
    assert.equal(t.host.script.liveDevices(), 0);
  } finally {
    await t.dispose();
  }
});

test("git-host-2: a cancel and an expiry end the sign-in and close the listener; a second start is busy", async () => {
  const t = await setup();
  try {
    t.host.script.browser = "hold";
    const running = await t.client.startBrowserSignIn();
    assert.equal((await fetch(running.url, { redirect: "manual" })).status, 200);
    assert.equal(t.host.script.heldSignIns(), 1);
    await assert.rejects(t.client.startBrowserSignIn(), (error: unknown) => error instanceof SignInBusyError && error.code === "busy");
    await assert.rejects(t.client.startDeviceSignIn(), SignInBusyError);
    running.cancel();
    await assert.rejects(running.done, hostError("reauth", { cause: "stopped" }));
    assert.equal(await unreachable(running.redirectUri), true);
    await assert.rejects(t.host.script.approveHeld(), /fetch failed/);

    const expiring = await t.client.startBrowserSignIn({ timeoutMs: 150 });
    await assert.rejects(expiring.done, hostError("reauth", { cause: "expired" }));
    assert.equal(await unreachable(expiring.redirectUri), true);
    assert.equal(existsSync(credentialsPath(t.home)), false);

    // A held approval delivered later completes a running flow.
    const held = await t.client.startBrowserSignIn();
    await fetch(held.url, { redirect: "manual" });
    const delivered = await t.host.script.approveHeld();
    assert.equal(delivered.status, 200);
    assert.equal((await held.done).login, "ada");
  } finally {
    await t.dispose();
  }
});

// ---------------------------------------------------------------------------
// git-host-3: the device flow

test("git-host-3: the device flow links the user code, polls at the interval and completes on approval", async () => {
  const t = await setup();
  try {
    const flow = await t.client.startDeviceSignIn();
    assert.match(flow.userCode, /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
    assert.equal(flow.verificationUri, `${t.host.url}/login/device?user_code=${encodeURIComponent(flow.userCode)}`);
    assert.ok(flow.expiresAt > Date.now() + 590_000);
    assert.deepEqual(t.host.script.pendingDevices(), [flow.userCode]);
    while (tokenPolls(t.host).length < 2) await new Promise((r) => setTimeout(r, 50));
    assert.equal(existsSync(credentialsPath(t.home)), false, "nothing is stored before the token");
    t.host.script.approveDevice(flow.userCode);
    assert.equal((await flow.done).login, "ada");
    const polls = tokenPolls(t.host);
    for (let i = 1; i < polls.length; i += 1) assert.ok(polls[i] - polls[i - 1] >= 950, `poll gap ${polls[i] - polls[i - 1]}`);
    assert.deepEqual(t.host.script.tokenGrants.map((g) => g.error), ["authorization_pending", "authorization_pending", null]);
    assert.equal(mode(credentialsPath(t.home)), 0o600);
    assert.equal(t.client.signingIn(), false);
  } finally {
    await t.dispose();
  }
});

test("git-host-3: a denial, an expiry and a cancel end the device flow with their causes", async () => {
  const t = await setup();
  try {
    const denied = await t.client.startDeviceSignIn();
    t.host.script.denyDevice(denied.userCode);
    await assert.rejects(denied.done, hostError("reauth", { cause: "denied" }));

    t.host.script.deviceExpiresIn = 1;
    const expired = await t.client.startDeviceSignIn();
    await assert.rejects(expired.done, hostError("reauth", { cause: "expired" }));

    t.host.script.deviceExpiresIn = 600;
    const stopped = await t.client.startDeviceSignIn();
    stopped.cancel();
    await assert.rejects(stopped.done, hostError("reauth", { cause: "stopped" }));
    const polls = tokenPolls(t.host).length;
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(tokenPolls(t.host).length, polls, "a cancel stops the polling");
    assert.equal(existsSync(credentialsPath(t.home)), false);
  } finally {
    await t.dispose();
  }
});

test("git-host-3: slow_down backs the polling off by five seconds", async () => {
  const t = await setup();
  try {
    t.host.script.devicePollFloor = 3;
    const flow = await t.client.startDeviceSignIn();
    t.host.script.approveDevice(flow.userCode);
    assert.equal((await flow.done).login, "ada");
    const polls = tokenPolls(t.host);
    assert.equal(polls.length, 2);
    assert.ok(polls[1] - polls[0] >= 5_900, `backed-off gap ${polls[1] - polls[0]}`);
    assert.deepEqual(t.host.script.tokenGrants.map((g) => g.error), ["slow_down", null]);
  } finally {
    await t.dispose();
  }
});

// ---------------------------------------------------------------------------
// Git credential refresh

test("git-host-4: an access secret within a minute of expiring is refreshed once before the call", async () => {
  const skew = { ms: 0 };
  const t = await setup({ skew });
  try {
    await browserSignIn(t.client);
    const store = fileCredentialStore(t.home, t.host.url, "registry");
    const before = await store.read();
    skew.ms = 3_600_000 - 30_000;
    const from = t.host.script.requests.length;
    const [account, me] = await Promise.all([t.client.me(), t.client.me()]);
    assert.equal(account.login, "ada");
    assert.equal(me.login, "ada");
    assert.equal(refreshGrants(t.host), 1, "two concurrent calls refresh once");
    const after = await store.read();
    assert.ok(before && after && after.access !== before.access && after.refresh !== before.refresh);
    const seen = t.host.script.requests.slice(from).map((r) => r.path);
    assert.ok(seen.indexOf("/api/v1/auth/token") < seen.indexOf("/api/v1/whoami"), "the refresh precedes the call");
  } finally {
    await t.dispose();
  }
});

test("git-host-4: a token_expired answer refreshes once and retries; two concurrent calls refresh once", async () => {
  const t = await setup();
  try {
    await browserSignIn(t.client);
    t.host.script.expireAccess();
    const [one, two] = await Promise.all([t.client.me(), t.client.me()]);
    assert.deepEqual([one.login, two.login], ["ada", "ada"]);
    assert.equal(refreshGrants(t.host), 1);
    assert.equal(t.signedOut.length, 0);
    assert.equal(t.host.script.liveDevices(), 1, "no spent refresh token was presented");
  } finally {
    await t.dispose();
  }
});

test("git-host-4: a refused refresh or a revoked device signs the device out", async () => {
  const skew = { ms: 0 };
  const t = await setup({ skew });
  try {
    await browserSignIn(t.client);
    t.host.script.refuseRefresh = true;
    skew.ms = 3_600_000;
    await assert.rejects(t.client.me(), hostError("reauth"));
    assert.deepEqual(t.signedOut, ["reauth"]);
    assert.equal(existsSync(credentialsPath(t.home)), false);
    assert.equal(await t.client.signedIn(), false);
    const from = t.host.script.requests.length;
    await assert.rejects(t.client.me(), hostError("reauth"));
    assert.equal(t.host.script.requests.length, from, "a signed-out home contacts nothing");

    skew.ms = 0;
    t.host.script.refuseRefresh = false;
    await browserSignIn(t.client);
    t.host.script.revokeDevices();
    await assert.rejects(t.client.me(), (error: unknown) => hostError("reauth")(error) && (error as HostError).code === "token_revoked");
    assert.deepEqual(t.signedOut, ["reauth", "reauth"]);
    assert.equal(await t.client.signedIn(), false);
  } finally {
    await t.dispose();
  }
});

// ---------------------------------------------------------------------------
// git-host-10: sign-out

test("git-host-10: sign-out revokes the device and removes the credential, reachable or not", async () => {
  const t = await setup();
  try {
    await browserSignIn(t.client);
    assert.equal(t.host.script.liveDevices(), 1);
    await t.client.signOut();
    assert.equal(t.host.script.liveDevices(), 0);
    const revoke = t.host.script.requests.find((r) => r.path === "/api/v1/auth/revoke");
    assert.ok(revoke?.authorization);
    assert.equal(existsSync(credentialsPath(t.home)), false);
    assert.equal(t.signedOut.length, 0, "an explicit sign-out is no refusal");

    await browserSignIn(t.client);
    await t.closeHost();
    await t.client.signOut();
    assert.equal(existsSync(credentialsPath(t.home)), false);
    assert.equal(await t.client.signedIn(), false);
  } finally {
    await t.dispose();
  }
});

test("git-host-10: another host's credential stays; a file of another format is refused", async () => {
  const t = await setup();
  try {
    const other = fileCredentialStore(t.home, "https://elsewhere.example", "registry");
    assert.equal(other.replace(null, { access: "spexa_other", accessExpiresAt: 1, refresh: "spexr_other" }), true);
    await browserSignIn(t.client);
    await t.client.signOut();
    assert.deepEqual(await other.read(), { access: "spexa_other", accessExpiresAt: 1, refresh: "spexr_other" });
    assert.equal(await t.client.signedIn(), false);
    assert.equal(mode(credentialsPath(t.home)), 0o600);

    writeFileSync(credentialsPath(t.home), "format: 2\nhosts: {}\n");
    await assert.rejects(other.read(), /format 2, which this version of Spex does not read/);
    assert.throws(() => other.replace(null, { access: "a", accessExpiresAt: 1, refresh: "r" }), /format 2/);
    assert.equal(readFileSync(credentialsPath(t.home), "utf8"), "format: 2\nhosts: {}\n");
  } finally {
    await t.dispose();
  }
});

/** Every warning the process emits and every line logged from here on,
 * each still printed. */
function captureOutput(t: TestContext): { warnings: string[]; logged: string[] } {
  const warnings: string[] = [];
  const onWarning = (warning: Error): void => { warnings.push(`${warning.name}: ${warning.message}`); };
  process.on("warning", onWarning);
  t.after(() => { process.off("warning", onWarning); });
  const logged: string[] = [];
  for (const name of ["log", "info", "warn", "error"] as const) {
    const original = console[name].bind(console);
    t.mock.method(console, name, (...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
      original(...args);
    });
  }
  return { warnings, logged };
}

test("storage-19, git-host-11: a credentials file the YAML parser would quote, or whose format is a token, is refused by its path alone: no refusal, warning, log line, diagnostic or reply repeats its content", async (t) => {
  const SECRET = "spexa_quoted-access-7c1d";
  const { warnings, logged } = captureOutput(t);
  const host = await harness.startHost();
  const first = await harness.startHome("quoted-credentials", { project: false });
  await browserSignIn(new GitHostClient({ url: host.url, scope: "registry", label: "Spex on test", credentials: fileCredentialStore(first.dataDir, host.url, "registry") }));
  await first.stop();
  const file = credentialsPath(first.dataDir);
  const key = `registry:${host.url}`;
  // A tagged token as the format, a token as the format, a tagged token
  // in a malformed entry, a directive carrying the token before a second
  // document: the first, third and fourth make the parser warn, quoting
  // the token, and every one is refused.
  const files: [string, RegExp][] = [
    [`format: !secret ${SECRET}\nhosts: {}\n`, /: unsupported format; preserved unchanged$/],
    [`format: ${SECRET}\nhosts: {}\n`, /: unsupported format; preserved unchanged$/],
    [`format: 1\nhosts:\n  "${key}":\n    access: !secret ${SECRET}\n    accessExpiresAt: soon\n    refresh: r\n`, /holds a malformed entry for /],
    [`%SECRET ${SECRET}\n---\nformat: 1\nhosts: {}\n---\n${SECRET}\n`, /is not valid YAML; it is left as it is$/],
  ];
  const replies: unknown[] = [];
  for (const [text, refusal] of files) {
    writeFileSync(file, text, { mode: 0o600 });
    // The store refuses each read and write, naming the file and no
    // secret, and leaves it as it is (storage-19).
    const store = fileCredentialStore(first.dataDir, host.url, "registry");
    const refused = (error: unknown): boolean => {
      const words = `${String(error)} ${JSON.stringify(error)}`;
      assert.ok(words.includes(file), words);
      assert.match((error as Error).message, refusal);
      assert.ok(!words.includes(SECRET), words);
      return true;
    };
    await assert.rejects(store.read(), refused);
    assert.throws(() => store.replace(null, { access: "a", accessExpiresAt: 1, refresh: "r" }), refused);
    assert.equal(readFileSync(file, "utf8"), text, "the file is left as it is");
    // A core reading it repeats none of its content.
    const home = await harness.startHome("quoted-credentials-again", { project: false, dataDir: first.dataDir });
    replies.push(await home.client.command("registry.get", { origin: host.url }), await home.client.command("registry.signout", { origin: host.url }),
      await home.client.command("records.get", {}), await home.client.command("storage.diagnostics", {}));
    replies.push(...home.client.messages);
    await home.stop();
  }
  assert.deepEqual(warnings.filter((warning) => warning.includes(SECRET) || warning.startsWith("YAMLWarning")), [], "the parser warns nowhere");
  assert.deepEqual(logged.filter((line) => line.includes(SECRET)), [], "no log line repeats the file");
  assert.deepEqual(replies.flatMap(stringsOf).filter((text) => text.includes(SECRET)), [], "no reply, diagnostic or message repeats the file");
});

test("storage-19: a credential write replaces or removes only the pair it names, another host's pair kept", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "spex-credentials-"));
  try {
    const mine = fileCredentialStore(scratch, "https://host.example", "registry");
    const other = fileCredentialStore(scratch, "https://elsewhere.example", "registry");
    const a: StoredCredential = { access: "spexa_a", accessExpiresAt: 1, refresh: "spexr_a" };
    const b: StoredCredential = { access: "spexa_b", accessExpiresAt: 2, refresh: "spexr_b" };
    const kept: StoredCredential = { access: "spexa_other", accessExpiresAt: 3, refresh: "spexr_other" };
    assert.equal(other.replace(null, kept), true);
    assert.equal(mine.replace(a, b), false, "none stood in place of the named pair");
    assert.equal(mine.replace(null, a), true);
    assert.equal(mine.replace(null, b), false, "a pair stands where none was named");
    assert.equal(mine.replace({ ...a, accessExpiresAt: 9 }, b), false, "compared in every field");
    assert.ok(samePair(await mine.read(), a));
    assert.equal(mine.replace(a, b), true);
    assert.equal(mine.replace(a, null), false, "a removal of a replaced pair removes nothing");
    assert.ok(samePair(await mine.read(), b));
    assert.equal(mode(credentialsPath(scratch)), 0o600);
    assert.equal(mine.replace(b, null), true);
    assert.equal(await mine.read(), null);
    assert.ok(samePair(await other.read(), kept), "another host's pair stays throughout");
    assert.equal(other.replace(kept, null), true);
    assert.equal(existsSync(credentialsPath(scratch)), false, "the last pair takes the file with it");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("git-host-10, storage-19: a sign-out removes a malformed entry unless a well-formed pair stands by then; another format stays", async () => {
  const t = await setup();
  try {
    const file = credentialsPath(t.home);
    const key = `registry:${t.host.url}`;
    const store = fileCredentialStore(t.home, t.host.url, "registry");
    const other = fileCredentialStore(t.home, "https://elsewhere.example", "registry");
    const kept: StoredCredential = { access: "spexa_other", accessExpiresAt: 3, refresh: "spexr_other" };
    const newer: StoredCredential = { access: "spexa_newer", accessExpiresAt: Date.now() + 3_600_000, refresh: "spexr_newer" };
    const write = (entry: unknown): void => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ format: 1, hosts: { [key]: entry, "registry:https://elsewhere.example": kept } }));
    };
    let removed = 0;
    const onRemoved = () => { removed += 1; };

    // Every other read and write refuses the malformed entry, writing nothing.
    write({ access: 7 });
    const malformed = readFileSync(file, "utf8");
    await assert.rejects(store.read(), /malformed entry/);
    assert.throws(() => store.replace(null, newer), /malformed entry/);
    assert.throws(() => t.client.holdsNone(), /malformed entry/);
    assert.equal(readFileSync(file, "utf8") === malformed, true, "the file is left as it is");

    // A well-formed pair stored after the sign-out's failed read stays.
    const racing = new GitHostClient({
      url: t.host.url,
      scope: "registry",
      label: "Spex on test",
      fetch: t.holds.fetch,
      credentials: {
        read: async () => {
          try {
            return await store.read();
          } catch (error) {
            write(newer);
            throw error;
          }
        },
        replace: (expected, next) => store.replace(expected, next),
        removeMalformed: () => store.removeMalformed!(),
      },
    });
    await assert.rejects(racing.signOut(onRemoved), (error: unknown) => error instanceof CredentialChanged);
    assert.equal(removed, 0, "nothing is marked signed out");
    assert.ok(samePair(await store.read(), newer), "the well-formed pair stays");

    // The malformed entry alone is removed, and the account signed out.
    write({ access: 7 });
    await t.client.signOut(onRemoved);
    assert.equal(removed, 1, "the account is signed out in the removal's turn");
    assert.equal(await store.read(), null);
    assert.ok(samePair(await other.read(), kept), "another host's pair stays");
    assert.equal(mode(file), 0o600);
    assert.equal(t.host.script.requests.some((r) => r.path === "/api/v1/auth/revoke"), false, "nothing is revoked");
    assert.deepEqual(t.signedOut, [], "an explicit sign-out is no refusal");

    // A file of another format is refused and left byte for byte.
    writeFileSync(file, "format: 2\nhosts: {}\n");
    await assert.rejects(t.client.signOut(onRemoved), /format 2/);
    assert.equal(readFileSync(file, "utf8") === "format: 2\nhosts: {}\n", true, "the file is left as it is");
    assert.equal(removed, 1, "nothing more is marked signed out");
  } finally {
    await t.dispose();
  }
});

test("git-host-4: a held refresh, granted or refused, or a held refusal of a pair replaced meanwhile stores, removes and signs out nothing", async () => {
  const skew = { ms: 0 };
  const t = await setup({ skew });
  try {
    const store = fileCredentialStore(t.home, t.host.url, "registry");
    const other = fileCredentialStore(t.home, "https://elsewhere.example", "registry");
    const kept: StoredCredential = { access: "spexa_other", accessExpiresAt: 1, refresh: "spexr_other" };
    assert.equal(other.replace(null, kept), true);
    /** Hold the answer `match` picks, store `next` in place of the pair
     * the call used, release, and find the call refused as changed. */
    const overtaken = async (match: (path: string, status: number) => boolean, next: StoredCredential): Promise<void> => {
      const used = await store.read();
      const gate = t.holds.hold(match);
      const pending = t.client.me();
      pending.catch(() => undefined);
      try {
        await gate.reached;
        assert.equal(store.replace(used, next), true);
      } finally {
        gate.release();
      }
      await assert.rejects(pending, (error: unknown) => error instanceof CredentialChanged);
      assert.ok(samePair(await store.read(), next), "the newer pair stays");
      assert.ok(samePair(await other.read(), kept), "another host's pair stays");
      assert.deepEqual(t.signedOut, [], "nothing is signed out");
    };
    const newer = (n: number): StoredCredential => ({ access: `spexa_newer_${n}`, accessExpiresAt: Date.now() + 7_200_000, refresh: `spexr_newer_${n}` });

    // A refresh the stand-in grants, its answer held.
    await browserSignIn(t.client);
    skew.ms = 3_600_000 - 30_000;
    await overtaken((path) => path === "/api/v1/auth/token", newer(1));
    // A refresh the stand-in refuses, its answer held.
    skew.ms = 0;
    await browserSignIn(t.client);
    t.host.script.refuseRefresh = true;
    skew.ms = 3_600_000 - 30_000;
    await overtaken((path) => path === "/api/v1/auth/token", newer(2));
    // A call refused for a revoked device, its answer held.
    skew.ms = 0;
    t.host.script.refuseRefresh = false;
    await browserSignIn(t.client);
    t.host.script.revokeDevices();
    await overtaken((path, status) => path === "/api/v1/whoami" && status === 401, newer(3));
  } finally {
    await t.dispose();
  }
});

test("git-host-4: a refusal reported from outside the client signs the device out only while the pair that presented it stands", async () => {
  const skew = { ms: 0 };
  const t = await setup({ skew });
  try {
    const store = fileCredentialStore(t.home, t.host.url, "registry");
    const other = fileCredentialStore(t.home, "https://elsewhere.example", "registry");
    const kept: StoredCredential = { access: "spexa_other", accessExpiresAt: 1, refresh: "spexr_other" };
    assert.equal(other.replace(null, kept), true);
    await browserSignIn(t.client);
    const presented = await t.client.accessCredential();
    assert.ok(presented);

    // A refresh meanwhile: the refusal of the pair it replaced removes
    // and signs out nothing, and reads as changed meanwhile.
    skew.ms = 3_600_000 - 30_000;
    await t.client.me();
    skew.ms = 0;
    const refreshed = await store.read();
    assert.ok(refreshed && refreshed.access !== presented.access, "the pair was refreshed");
    assert.equal(await t.client.signOutRefused(presented), false);
    assert.ok(samePair(await store.read(), refreshed), "the refreshed pair stays");
    assert.deepEqual(t.signedOut, [], "nothing is signed out");

    // The stored pair refused: removed and signed out in one step, said
    // once, another host's pair kept.
    assert.equal(await t.client.signOutRefused(refreshed), true);
    assert.equal(await store.read(), null);
    assert.equal(await t.client.signedIn(), false);
    assert.deepEqual(t.signedOut, ["reauth"]);
    assert.ok(samePair(await other.read(), kept), "another host's pair stays");

    // A sign-out meanwhile, then a sign-in meanwhile: the refusal of the
    // pair gone removes and signs out nothing, the new pair staying.
    assert.equal(await t.client.signOutRefused(refreshed), false);
    await browserSignIn(t.client);
    const signedIn = await store.read();
    assert.equal(await t.client.signOutRefused(refreshed), false);
    assert.ok(samePair(await store.read(), signedIn), "the newer sign-in's pair stays");
    assert.deepEqual(t.signedOut, ["reauth"], "said once");
  } finally {
    await t.dispose();
  }
});

test("git-host-2, git-host-3: with the person's read held, a cancel stores nothing, and a pair stored meanwhile stays", async () => {
  const t = await setup();
  try {
    const store = fileCredentialStore(t.home, t.host.url, "registry");
    const other = fileCredentialStore(t.home, "https://elsewhere.example", "registry");
    const kept: StoredCredential = { access: "spexa_other", accessExpiresAt: 1, refresh: "spexr_other" };
    assert.equal(other.replace(null, kept), true);
    const holdMe = () => t.holds.hold((path) => path === "/api/v1/whoami");
    /** Open a browser flow's URL and deliver its callback, unanswered yet. */
    const callback = async (url: string): Promise<{ page: Promise<Response> }> => {
      const first = await fetch(url, { redirect: "manual" });
      const page = fetch(first.headers.get("location") ?? "");
      page.catch(() => undefined);
      return { page };
    };

    // The browser flow, canceled while the person's read is held.
    let gate = holdMe();
    const browser = await t.client.startBrowserSignIn();
    browser.done.catch(() => undefined);
    const { page } = await callback(browser.url);
    try {
      await gate.reached;
      browser.cancel();
    } finally {
      gate.release();
    }
    // The cancel closes the listener, so the page may be cut off.
    await page.then((answer) => answer.text(), () => undefined);
    await assert.rejects(browser.done, hostError("reauth", { cause: "stopped" }));
    await settled();
    assert.equal(await store.read(), null, "the browser flow stored nothing");

    // The device flow, the same.
    gate = holdMe();
    const device = await t.client.startDeviceSignIn();
    device.done.catch(() => undefined);
    t.host.script.approveDevice(device.userCode);
    try {
      await gate.reached;
      device.cancel();
    } finally {
      gate.release();
    }
    await assert.rejects(device.done, hostError("reauth", { cause: "stopped" }));
    await settled();
    assert.equal(await store.read(), null, "the device flow stored nothing");

    // A pair stored meanwhile ends the sign-in stopped, and stays.
    gate = holdMe();
    const overtaken = await t.client.startBrowserSignIn();
    const ended = overtaken.done.then(() => null, (error: unknown) => error);
    const { page: answered } = await callback(overtaken.url);
    const newer: StoredCredential = { access: "spexa_newer", accessExpiresAt: Date.now() + 3_600_000, refresh: "spexr_newer" };
    try {
      await gate.reached;
      assert.equal(store.replace(null, newer), true);
    } finally {
      gate.release();
    }
    await (await answered).text();
    assert.ok(hostError("reauth", { cause: "stopped" })(await ended));
    assert.ok(samePair(await store.read(), newer), "the pair stored meanwhile stays");
    assert.ok(samePair(await other.read(), kept), "another host's pair stays");
  } finally {
    await t.dispose();
  }
});

test("git-host-2, git-host-3: a person read that fails ends either flow failed, nothing stored", async () => {
  const t = await setup();
  try {
    // The stand-in issues the token; its person read is answered 403.
    const client = new GitHostClient({
      url: t.host.url,
      scope: "registry",
      label: "Spex on test",
      credentials: fileCredentialStore(t.home, t.host.url, "registry"),
      fetch: async (input, init) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        if (path !== "/api/v1/whoami") return fetch(input, init);
        return new Response(JSON.stringify({ error: { code: "forbidden", message: "No person." } }), {
          status: 403,
          headers: { "content-type": "application/json" },
        });
      },
    });

    const browser = await client.startBrowserSignIn();
    const first = await fetch(browser.url, { redirect: "manual" });
    await (await fetch(first.headers.get("location") ?? "")).text();
    await assert.rejects(browser.done, hostError("reauth", { cause: "refused" }));
    assert.equal(existsSync(credentialsPath(t.home)), false, "the browser flow stored nothing");

    const device = await client.startDeviceSignIn();
    t.host.script.approveDevice(device.userCode);
    await assert.rejects(device.done, hostError("reauth", { cause: "refused" }));
    assert.equal(existsSync(credentialsPath(t.home)), false, "the device flow stored nothing");
    assert.equal(await client.signedIn(), false);
  } finally {
    await t.dispose();
  }
});

test("git-host-11: no secret enters an error message", async () => {
  const t = await setup();
  try {
    await browserSignIn(t.client);
    const stored = await fileCredentialStore(t.home, t.host.url, "registry").read();
    assert.ok(stored);
    t.host.script.revokeDevices();
    try {
      await t.client.me();
      assert.fail("a revoked device must be refused");
    } catch (error) {
      const text = `${String(error)} ${(error as Error).stack ?? ""} ${JSON.stringify(error)}`;
      assert.ok(!text.includes(stored.access) && !text.includes(stored.refresh));
    }
  } finally {
    await t.dispose();
  }
});

test("git-host-12: the stand-in serves its pages and refuses malformed sign-in requests", async () => {
  const host = await startStandinHost({ displayName: "Test registry" });
  try {
    const describe = await fetch(`${host.url}/api/v1/registry`);
    assert.equal(describe.headers.get("cache-control"), "no-store");
    assert.equal(((await describe.json()) as { display_name: string }).display_name, "Test registry");
    const unauth = await fetch(`${host.url}/api/v1/whoami?scope=registry`);
    assert.equal(unauth.status, 401);
    assert.deepEqual(((await unauth.json()) as { error: { code: string } }).error.code, "unauthenticated");
    const badClient = await fetch(`${host.url}/login/app?client_id=other`, { redirect: "manual" });
    assert.equal(badClient.status, 400);
    const badRedirect = await fetch(`${host.url}/login/app?${new URLSearchParams({ client_id: "spex", scope: "registry", label: "x", redirect_uri: "https://evil.example/cb", code_challenge: "a".repeat(43), code_challenge_method: "S256", state: "s" })}`, { redirect: "manual" });
    assert.equal(badRedirect.status, 400);
    assert.equal(badRedirect.headers.get("location"), null);
    const page = await fetch(`${host.url}/login/device?user_code=BCDF-GHJK`);
    assert.match(await page.text(), /BCDF-GHJK/);
  } finally {
    await host.close();
  }
});
