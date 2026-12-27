// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Independent accounts at two registries (DR-168), through real cores.
// Explicit registry choices route package operations, exact installs
// retain locked origins, and a refusal at one registry changes no other
// registry's grant or package source.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, parseDocument } from "yaml";

import {
  PUBLIC_REGISTRY_ORIGIN,
  gitSource,
  parseLock,
  parseRequests,
  publishRelease,
  RegistryClient,
  RegistryError,
  requestsDigest,
  resolve,
  serializeLock,
  type Lock,
  type RegistrySourceLock,
  type Resolution,
} from "@sublang/spex/environment";
import type { EnvironmentState } from "./protocol.js";
import { credentialsPath, fileCredentialStore, GitHostClient, type StoredCredential } from "@sublang/spex/git-host";
import { publicRegistryAt, publishDefaultPlaybooks } from "./testing/default-playbooks.js";
import { environmentsSettled } from "./testing/environments-settled.js";
import { holdingFetch } from "./testing/holding-fetch.js";
import { createRecordsHarness, environmentRoot, OWN_KEY, ownClone } from "./testing/records-harness.js";
import type { StandinHost } from "./testing/standin-host.js";
import { makeRelease, startStandinRegistry, type StandinRegistry, type StandinRegistryRequest } from "@sublang/spex/testing";

const fixture = createRecordsHarness();
const { scratch, gitFolder, sleep, startHost } = fixture;
test.after(() => fixture.dispose());

type Home = Awaited<ReturnType<typeof fixture.startHome>>;

/** The package each home and project starts with: every stand-in
 * registry here serves it alike, the public one's included. */
const STARTER = "sublang/branch";
const STARTER_REQUESTS = `format: 2\npackages:\n  ${STARTER}:\n    version: ^1.0.0\n`;

/** A core on a home whose global environment requests one package with
 * no registry setting and no lock, or on `dataDir` as it stands, once
 * its start has installed what the home requests. */
async function startHome(name: string, options: Parameters<typeof fixture.startHome>[1] = {}): Promise<Home> {
  const dataDir = options.dataDir ?? mkdtempSync(join(scratch, `${name}-`));
  if (!options.dataDir) {
    mkdirSync(ownClone(dataDir), { recursive: true });
    writeFileSync(join(ownClone(dataDir), "spex.yaml"), STARTER_REQUESTS);
  }
  const home = await fixture.startHome(name, { ...options, dataDir, playbooks: "fresh" });
  await environmentsSettled(home.service);
  return home;
}

/** Add a project requesting that package with no registry setting, its
 * lock recording `origin`. */
async function addFolder(home: Home, path: string, origin: string) {
  const added = await fixture.addFolder(home, path);
  const root = environmentRoot(home.dataDir, added.key);
  const lock = await lockAt(new RegistryClient({ url: origin }), STARTER_REQUESTS);
  writeFileSync(join(root, "spex.yaml"), STARTER_REQUESTS);
  writeFileSync(join(root, "spex.lock"), serializeLock(lock));
  return added;
}
async function registrySignIn(home: Home, host: StandinHost): Promise<void> {
  host.script.deviceInterval = 0;
  const from = home.client.messages.length;
  const start = await home.client.expectOk("registry.signin.start", { origin: host.url });
  if (start.flow === "browser") await (await fetch(start.url)).text();
  else host.script.approveDevice(start.userCode);
  await home.client.waitFor((message) => home.client.messages.indexOf(message) >= from && message.type === "registry.state" && message.state.origin === host.url && message.state.account !== null && message.state.signIn.phase === "idle");
}

/** Exercise resolution against the chosen registry with existing pins. */
async function selectRegistry(home: Home, key: string, origin: string): Promise<void> {
  await home.client.expectOk("environment.registry.set", { repository: key, origin });
  await home.client.expectOk("environment.resolve", { repository: key });
  const state = await environmentOf(home, key, (candidate) => candidate.error !== null ||
    (candidate.stale === null && candidate.packages.every((pkg) => pkg.installed)));
  assert.equal(state.error, null);
}

/** The stand-ins' default person. */
const LOGIN = "ada";
const GRACE = { id: "1003", login: "grace", displayName: "Grace Hopper" };

/** A release folder holding one skill named after its spec package,
 * under the scratch folder or at `dir`: one folder packs to one
 * archive, so every registry it is published to holds it at one
 * checksum. */
async function release(name: string, version = "1.0.0", dir?: string): Promise<string> {
  const [org, pkg] = name.split("/") as [string, string];
  const skill = `${pkg}-skill`;
  return makeRelease(dir ?? join(scratch, "releases", org, pkg, version), {
    format: 3, org, name: pkg, version, description: `The ${name} spec package`, license: "Apache-2.0",
    main: [`skills/${skill}`],
  }, { [`skills/${skill}/SKILL.md`]: `---\nname: ${skill}\ndescription: The ${pkg} skill\n---\n\nUse ${pkg}.\n` });
}

/** Publish a release folder to a stand-in registry directly. */
async function publishTo(registry: StandinRegistry, folder: string): Promise<string> {
  const manifest = parseYaml(readFileSync(join(folder, "meta.yaml"), "utf8")) as { org: string };
  return (await publishRelease(registry.publisher(manifest.org), folder)).checksum;
}

/** An environment as `environment.get` reads it once no operation runs
 * there and `check` holds. */
async function environmentOf(home: Home, key: string, check: (state: EnvironmentState) => boolean, timeoutMs = 60_000): Promise<EnvironmentState> {
  const start = Date.now();
  for (;;) {
    const state = await home.client.expectOk("environment.get", { repository: key });
    if (state.busy === null && check(state)) return state;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for the environment of ${key}: ${JSON.stringify(state)}`);
    await sleep(25);
  }
}

/** Whether a spec package is installed as the lock locks it, and where
 * its lock records it from. */
const installedFrom = (state: EnvironmentState, name: string, registry: string): boolean =>
  state.packages.some((pkg) => pkg.name === name && pkg.installed && pkg.source.detail === registry);

/** An environment's `spex.lock` as written at its root
 * (environments-26). */
function lockOf(home: Home, key: string): Lock {
  return parseLock(readFileSync(join(environmentRoot(home.dataDir, key), "spex.lock"), "utf8"));
}

/** The registry a lock records for a spec package (environments-3). */
function registryOf(lock: Lock, name: string): string {
  const source = lock.packages[name]?.source as RegistrySourceLock | undefined;
  assert.ok(source && "registry" in source, `${name} is locked from a registry`);
  return source.registry;
}

/** What a registry received for one spec package after a mark: each
 * request's path with the instance that relayed it, the account that
 * host accepted the bearer as, and whether one was presented
 * (environments-18). */
function receivedFor(registry: StandinRegistry, from: number, name: string): [string, string | null, string | null, boolean][] {
  return registry.script.received.slice(from)
    .filter((request: StandinRegistryRequest) => request.path.includes(`/${name}/`) || request.path.endsWith(`/${name}`))
    .map((request) => [request.path, request.instance, request.account, request.bearer]);
}

/** Resolve requests outside the core: the lock another home would
 * hold. */
async function lockAt(registry: RegistryClient, text: string): Promise<Lock> {
  const result = await resolve({ requests: parseRequests(text), requestsText: text, registry, pathRoot: null, git: gitSource(join(scratch, "resolve-cache")) });
  assert.ok(result.ok, JSON.stringify(result));
  return result.lock;
}

/** One package's resolution as another home locked it. */
const resolvedAt = async (registry: RegistryClient, name: string, version: string): Promise<Resolution> =>
  (await lockAt(registry, `format: 2\npackages:\n  ${name}:\n    version: ${version}\n`)).packages[name]!;

/** Add a registry request to a clone's environment by hand, with its
 * resolution as another home locked it: `spex.yaml` and `spex.lock`
 * written together, so the lock stands current (environments-3). */
function lockByHand(home: Home, key: string, name: string, version: string, resolution: Resolution): void {
  const clone = environmentRoot(home.dataDir, key);
  const doc = parseDocument(readFileSync(join(clone, "spex.yaml"), "utf8"));
  doc.setIn(["packages", name], doc.createNode({ version }));
  const text = doc.toString({ lineWidth: 0 });
  const lock = parseLock(readFileSync(join(clone, "spex.lock"), "utf8"));
  writeFileSync(join(clone, "spex.yaml"), text);
  writeFileSync(join(clone, "spex.lock"), serializeLock({ ...lock, requests: requestsDigest(text), packages: { ...lock.packages, [name]: resolution } }));
}

/** An environment's `spex.yaml` as it reads (environments-2). */
function requestsOf(home: Home, key: string): ReturnType<typeof parseRequests> {
  return parseRequests(readFileSync(join(environmentRoot(home.dataDir, key), "spex.yaml"), "utf8"));
}

/** A home signed in to two registries, the global environment and the
 * project `one` using the first and the project `two` the second. */
async function twoRegistries(t: TestContext, name: string, registryFetch?: typeof fetch) {
  const R1 = await startStandinRegistry({ dir: join(scratch, `${name}-registry-first`) });
  const R2 = await startStandinRegistry({ dir: join(scratch, `${name}-registry-second`) });
  t.after(() => Promise.all([R1.close(), R2.close()]));
  await publishDefaultPlaybooks(R1);
  await publishDefaultPlaybooks(R2);
  const first = await startHost({ registry: R1 });
  const second = await startHost({ registry: R2, displayName: "Second stand-in" });
  const home = await startHome(name, { project: false, ...(registryFetch ? { extra: { registryFetch: publicRegistryAt(R1.url, registryFetch) } } : {}) });
  t.after(() => home.stop());
  assert.deepEqual((await home.client.expectOk("environment.get", { repository: OWN_KEY })).registry,
    { origin: PUBLIC_REGISTRY_ORIGIN }, "a manifest naming no registry uses the public one");
  await registrySignIn(home, first);
  await registrySignIn(home, second);
  await selectRegistry(home, OWN_KEY, first.url);

  const { key: south } = await addFolder(home, gitFolder("south"), first.url);
  await selectRegistry(home, south, second.url);
  assert.equal(registryOf(lockOf(home, south), STARTER), first.url, "choosing a registry keeps the locked source");
  assert.equal(requestsOf(home, south).registry, second.url);
  const { key: local } = await addFolder(home, gitFolder("local"), first.url);
  await selectRegistry(home, local, first.url);
  await environmentOf(home, local, (state) => installedFrom(state, STARTER, first.url));
  return { R1, R2, first, second, home, south, local };
}

test("environments-38, environments-5, environments-12, environments-3, environments-7: explicit registries resolve independently, exact locked sources are preserved and installs neither scan other registries nor borrow their grants", { timeout: 300_000 }, async (t) => {
  const { R1, R2, first, second, home, south, local } = await twoRegistries(t, "instances");
  const third = await startHost({ registry: R1, displayName: "Third stand-in", person: GRACE });

  // Releases: `team/kit` at both registries alike, private at the second
  // to its tokens; `vault/secrets` private at the first's registry to
  // the first's and the third's tokens; `acme/open` public at the
  // first's alone.
  const kit = await release("team/kit");
  const kitChecksum = await publishTo(R2, kit);
  assert.equal(await publishTo(R1, kit), kitChecksum, "one folder, one checksum at both registries");
  R2.script.setPrivate("team", [second.url]);
  await publishTo(R1, await release("vault/secrets"));
  R1.script.setPrivate("vault", [first.url, third.url]);
  await publishTo(R1, await release("acme/open"));

  // The second's project resolves at the second's registry with the
  // second's token — the private release reads there — its lock
  // recording the second's origin, and installs from it; the first's
  // registry is asked nothing (environments-5, environments-12,
  // environments-3, environments-7).
  let one = R1.script.received.length;
  let two = R2.script.received.length;
  await home.client.expectOk("environment.request", { repository: south, name: "team/kit", request: { kind: "registry", version: "^1.0.0" } });
  let state = await environmentOf(home, south, (candidate) => installedFrom(candidate, "team/kit", second.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.equal(registryOf(lockOf(home, south), "team/kit"), second.url);
  assert.deepEqual(receivedFor(R2, two, "team/kit"), [
    ["/api/v1/packages/team/kit", second.url, LOGIN, true],
    ["/api/v1/packages/team/kit/1.0.0", second.url, LOGIN, true],
    // The release's manifest, for what it provides (environments-6).
    ["/team/kit/1.0.0/meta.yaml", second.url, LOGIN, true],
    ["/api/v1/packages/team/kit/1.0.0", second.url, LOGIN, true],
    ["/api/v1/packages/team/kit/1.0.0/download", second.url, LOGIN, true],
  ]);
  assert.deepEqual(receivedFor(R1, one, "team/kit"), []);

  // The other project resolves at the first's, with the first's token, its lock recording the first's
  // origin (environments-5, environments-12).
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectOk("environment.request", { repository: local, name: "vault/secrets", request: { kind: "registry", version: "^1.0.0" } });
  state = await environmentOf(home, local, (candidate) => installedFrom(candidate, "vault/secrets", first.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.equal(registryOf(lockOf(home, local), "vault/secrets"), first.url);
  assert.deepEqual(receivedFor(R1, one, "vault/secrets")[0], ["/api/v1/packages/vault/secrets", first.url, LOGIN, true]);
  assert.ok(receivedFor(R1, one, "vault/secrets").every(([, instance, account, bearer]) => instance === first.url && account === LOGIN && bearer));
  assert.deepEqual(receivedFor(R2, two, "vault/secrets"), []);

  // A lock recording the first's origin for the release the second's
  // registry holds at that version and checksum, resolved again in the
  // second's project, keeps the first's origin — the second's registry
  // asked, the first's not (environments-5).
  const southLock = lockOf(home, south);
  const kitLocked = southLock.packages["team/kit"]!;
  writeFileSync(join(environmentRoot(home.dataDir, south), "spex.lock"), serializeLock({
    ...southLock, packages: { ...southLock.packages, "team/kit": { ...kitLocked, source: { ...(kitLocked.source as RegistrySourceLock), registry: first.url } } },
  }));
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectOk("environment.resolve", { repository: south });
  state = await environmentOf(home, south, (candidate) => installedFrom(candidate, "team/kit", first.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.deepEqual(registryOf(lockOf(home, south), "team/kit"), first.url);
  assert.equal((lockOf(home, south).packages["team/kit"]!.source as RegistrySourceLock).checksum, kitChecksum);
  assert.deepEqual(receivedFor(R2, two, "team/kit").map(([path, instance]) => [path, instance]), [
    ["/api/v1/packages/team/kit", second.url],
    ["/api/v1/packages/team/kit/1.0.0", second.url],
    ["/team/kit/1.0.0/meta.yaml", second.url],
  ]);
  assert.deepEqual(receivedFor(R1, one, "team/kit"), []);

  // A public release the second's project locks at the first's origin,
  // which the second's registry lacks, installs from the first's: the
  // pinned first registry alone asked with its registry grant (environments-7, environments-12).
  lockByHand(home, south, "acme/open", "1.0.0", await resolvedAt(new RegistryClient({ url: first.url }), "acme/open", "1.0.0"));
  assert.equal(registryOf(lockOf(home, south), "acme/open"), first.url);
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectOk("environment.install", { repository: south });
  state = await environmentOf(home, south, (candidate) => installedFrom(candidate, "acme/open", first.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.deepEqual(receivedFor(R2, two, "acme/open"), [], "an exact install does not scan the selected registry");
  assert.deepEqual(receivedFor(R1, one, "acme/open"), [
    ["/api/v1/packages/acme/open/1.0.0", first.url, LOGIN, true],
    ["/api/v1/packages/acme/open/1.0.0/download", first.url, LOGIN, true],
  ]);
  assert.equal(registryOf(lockOf(home, south), "acme/open"), first.url, "an install changes no lock");

  // A `registry` the library cannot read is refused naming it
  // (environments-2), the files kept as they stand.
  const localYaml = join(environmentRoot(home.dataDir, local), "spex.yaml");
  const localText = readFileSync(localYaml, "utf8");
  writeFileSync(localYaml, localText.replace(`registry: ${first.url}\n`, "registry: http://example.com\n"));
  await home.client.expectOk("environment.resolve", { repository: local });
  state = await environmentOf(home, local, (candidate) => candidate.error !== null);
  // The library's own words name the field; the core says what to do.
  const unreadable = /^spex\.yaml cannot be read: registry: http on a host that is not loopback — check the registry address — fix the file$/;
  assert.match(state.error ?? "", unreadable, "[core-service-145]");
  // A search and a publish are then refused with that reason, never sent
  // to a registry (environments-2, environments-10, environments-17).
  const asked = R1.script.requests.length;
  await home.client.expectError("environment.search", { repository: local, query: "search" }, "invalid_request", unreadable);
  await home.client.expectError("environment.publish", { repository: local, name: "acme/none", dryRun: true }, "invalid_request", unreadable);
  assert.equal(R1.script.requests.length, asked, "no registry is asked");
  assert.equal(state.registry, undefined, "a refused spex.yaml names no registry");
  writeFileSync(localYaml, localText);
  const repaired = await home.client.expectOk("environment.get", { repository: local });
  assert.equal(repaired.error, null);
  assert.equal(repaired.registry?.origin, first.url);

  // A second home whose project holds the lock the first home's project
  // wrote: a private release at the first's origin.
  const other = await startHome("third", { project: false });
  t.after(() => other.stop());
  const { key: copy } = await addFolder(other, gitFolder("copy"), third.url);
  await environmentOf(other, copy, (candidate) => installedFrom(candidate, STARTER, third.url));
  for (const file of ["spex.yaml", "spex.lock"]) {
    writeFileSync(join(environmentRoot(other.dataDir, copy), file), readFileSync(join(environmentRoot(home.dataDir, local), file)));
  }
  assert.equal(registryOf(lockOf(other, copy), "vault/secrets"), first.url);
  await assert.rejects(new RegistryClient({ url: first.url }).version("vault/secrets", "1.0.0"), (error: unknown) => error instanceof RegistryError && error.kind === "not_found",
    "the first's registry refuses the private release without a token");

  // With no grant at the pinned registry, that registry alone is asked,
  // anonymously.
  one = R1.script.received.length;
  await other.client.expectOk("environment.install", { repository: copy });
  state = await environmentOf(other, copy, (candidate) => candidate.error !== null);
  assert.match(state.error ?? "", /vault\/secrets/);
  assert.equal(state.packages.find((pkg) => pkg.name === "vault/secrets")?.installed, false);
  assert.deepEqual(receivedFor(R1, one, "vault/secrets"), [
    ["/api/v1/packages/vault/secrets/1.0.0", first.url, null, false],
  ], "only the pinned registry is asked, anonymously");

  // A grant at the unrelated third origin cannot replace
  // the pinned source's own account.
  await registrySignIn(other, third);
  one = R1.script.received.length;
  await other.client.expectOk("environment.install", { repository: copy });
  state = await environmentOf(other, copy, (candidate) => candidate.error !== null);
  assert.deepEqual(receivedFor(R1, one, "vault/secrets"), [
    ["/api/v1/packages/vault/secrets/1.0.0", first.url, null, false],
  ]);

  // Its own registry grant permits installation without changing the
  // lock's source or the third registry's distinct account.
  await registrySignIn(other, first);
  one = R1.script.received.length;
  await other.client.expectOk("environment.install", { repository: copy });
  state = await environmentOf(other, copy, (candidate) => installedFrom(candidate, "vault/secrets", first.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.deepEqual(receivedFor(R1, one, "vault/secrets"), [
    ["/api/v1/packages/vault/secrets/1.0.0", first.url, LOGIN, true],
    ["/api/v1/packages/vault/secrets/1.0.0/download", first.url, LOGIN, true],
  ]);
  assert.equal(registryOf(lockOf(other, copy), "vault/secrets"), first.url);
  assert.equal((await other.client.expectOk("registry.get", { origin: third.url })).account?.login, GRACE.login);
});

test("environments-38, environments-12, git-host-4: registry revocation and a stale refusal isolate the current registry pair while the other registry stays signed in", { timeout: 300_000 }, async (t) => {
  const holds = holdingFetch();
  const { R1, R2, first, second, home, south, local } = await twoRegistries(t, "refused", holds.fetch);
  await publishTo(R1, await release("acme/open"));
  await publishTo(R2, await release("team/kit"));
  R2.script.setPrivate("team", [second.url]);
  const pairs = (): Record<string, StoredCredential> => (parseYaml(readFileSync(credentialsPath(home.dataDir), "utf8")) as { hosts: Record<string, StoredCredential> }).hosts;
  const signedIn = async (): Promise<(string | null)[]> =>
    Promise.all([first, second].map(async (host) => (await home.client.expectOk("registry.get", { origin: host.url })).account?.login ?? null));

  // The first's project locks a public release at the first's registry,
  // asked with the first's token.
  await home.client.expectOk("environment.request", { repository: local, name: "acme/open", request: { kind: "registry", version: "^1.0.0" } });
  let state = await environmentOf(home, local, (candidate) => installedFrom(candidate, "acme/open", first.url) || candidate.error !== null);
  assert.equal(state.error, null);

  // The first's registry now refuses the first's tokens. A refusal held
  // while a refresh replaces the pair that presented it answers that
  // pair alone: nothing is removed or signed out, the refreshed pair
  // stays, and the resolution fails as changed meanwhile (git-host-4).
  R1.script.refuseTokens(first.url);
  const presented = pairs()[`registry:${first.url}`]!;
  let one = R1.script.received.length;
  const gate = holds.hold((path, status) => path === "/api/v1/packages/acme/open" && status === 401);
  await home.client.expectOk("environment.resolve", { repository: local });
  try {
    await gate.reached;
    first.script.expireAccess();
    const outside = new GitHostClient({ url: first.url, label: "Spex on test", credentials: fileCredentialStore(home.dataDir, first.url) });
    assert.equal((await outside.me()).login, LOGIN);
  } finally {
    gate.release();
  }
  const refreshed = pairs()[`registry:${first.url}`];
  assert.ok(refreshed && refreshed.access !== presented.access, "a refresh replaced the pair meanwhile");
  state = await environmentOf(home, local, (candidate) => candidate.unresolved !== undefined);
  assert.match(state.unresolved?.error ?? "", /changed meanwhile/);
  assert.deepEqual(receivedFor(R1, one, "acme/open"), [["/api/v1/packages/acme/open", first.url, LOGIN, true]]);
  assert.deepEqual(await signedIn(), [LOGIN, LOGIN]);
  assert.equal(pairs()[`registry:${first.url}`]?.access, refreshed.access, "the refreshed registry pair stays");

  // Refusing the current registry pair signs out only that registry.
  // The second registry retains its independent grant.
  one = R1.script.received.length;
  await home.client.expectOk("environment.resolve", { repository: local });
  state = await environmentOf(home, local, (candidate) => candidate.unresolved !== undefined && !/changed meanwhile/.test(candidate.unresolved.error));
  assert.match(state.unresolved?.error ?? "", /Sign-in to .+ expired/);
  assert.deepEqual(receivedFor(R1, one, "acme/open"), [["/api/v1/packages/acme/open", first.url, LOGIN, true]]);
  assert.deepEqual(await signedIn(), [null, LOGIN]);
  assert.equal(pairs()[`registry:${first.url}`], undefined);
  assert.ok(pairs()[`registry:${second.url}`]);

  // The second's project resolves and installs at the second's registry
  // with the second's token, the private release reading there.
  let two = R2.script.received.length;
  await home.client.expectOk("environment.request", { repository: south, name: "team/kit", request: { kind: "registry", version: "^1.0.0" } });
  state = await environmentOf(home, south, (candidate) => installedFrom(candidate, "team/kit", second.url) || candidate.error !== null);
  assert.equal(state.error, null);
  two = R2.script.received.length - two;
  assert.ok(two > 0);
  assert.ok(R2.script.received.slice(-two).every((request) => request.instance === second.url && request.account === LOGIN && request.bearer), "every request the second's");
  one = R1.script.received.length;
  await home.client.expectOk("environment.install", { repository: south });
  state = await environmentOf(home, south, (candidate) => installedFrom(candidate, "team/kit", second.url) || candidate.error !== null);
  assert.equal(state.error, null);
  assert.equal(R1.script.received.length, one, "the first's registry is asked nothing");

  // Signed out there, the first's project's resolution asks the
  // first's registry with no token, and the public release resolves
  // (environments-12).
  one = R1.script.received.length;
  await home.client.expectOk("environment.resolve", { repository: local });
  state = await environmentOf(home, local, (candidate) => candidate.error === null);
  const asked = receivedFor(R1, one, "acme/open");
  assert.ok(asked.length > 0 && asked.every(([, instance, account, bearer]) => instance === first.url && account === null && !bearer), JSON.stringify(asked));
  assert.deepEqual(await signedIn(), [null, LOGIN]);
});

test("environments-38, environments-17, environments-12: searches use explicit registry grants and a refused credential leaves the other registry signed in", { timeout: 300_000 }, async (t) => {
  const { R1, R2, first, second, home, south, local } = await twoRegistries(t, "search");
  await publishTo(R1, await release("acme/search-first"));
  await publishTo(R2, await release("team/search-second"));
  const names = (packages: { name: string }[]): string[] => packages.map((entry) => entry.name).sort();
  // What a registry received for the searches after a mark: the search
  // and each listed spec package's versions, with the instance that
  // relayed each, its account and whether a bearer came (environments-18).
  const searched = (registry: StandinRegistry, from: number): [string, string | null, string | null, boolean][] =>
    registry.script.received.slice(from)
      .filter((request) => request.path === "/api/v1/search" || request.path.includes("/search-"))
      .map((request) => [request.path, request.instance, request.account, request.bearer]);

  // The second's project searches the second's registry, asked through
  // the second with its token; the first's registry is asked nothing
  // (environments-17, environments-12).
  let one = R1.script.received.length;
  let two = R2.script.received.length;
  let found = await home.client.expectOk("environment.search", { repository: south, query: "search" });
  assert.deepEqual(found.packages, [{ name: "team/search-second", description: "The team/search-second spec package", versions: ["1.0.0"] }]);
  assert.deepEqual(searched(R2, two), [
    ["/api/v1/search", second.url, LOGIN, true],
    ["/api/v1/packages/team/search-second", second.url, LOGIN, true],
  ]);
  assert.deepEqual(searched(R1, one), []);

  // The first's project and the global environment search the first's
  // registry with the first's token (environments-17, environments-12).
  for (const key of [local, OWN_KEY]) {
    one = R1.script.received.length;
    two = R2.script.received.length;
    found = await home.client.expectOk("environment.search", { repository: key, query: "search" });
    assert.deepEqual(names(found.packages), ["acme/search-first"], key);
    assert.deepEqual(searched(R1, one), [
      ["/api/v1/search", first.url, LOGIN, true],
      ["/api/v1/packages/acme/search-first", first.url, LOGIN, true],
    ], key);
    assert.deepEqual(searched(R2, two), [], key);
  }

  // A key naming no clone on this device is refused, no registry asked
  // (environments-17).
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectError("environment.search", { repository: "tester/none-spex", query: "search" }, "not_found");
  assert.deepEqual([searched(R1, one), searched(R2, two)], [[], []]);

  // The second's registry refusing the second's token refuses the
  // search and signs that registry alone out
  // (environments-17, environments-12).
  R2.script.refuseTokens(second.url);
  two = R2.script.received.length;
  await home.client.expectError("environment.search", { repository: south, query: "search" }, "invalid_request");
  assert.ok(await fileCredentialStore(home.dataDir, first.url).read());
  assert.equal(await fileCredentialStore(home.dataDir, second.url).read(), null);
  assert.deepEqual(searched(R2, two), [["/api/v1/search", second.url, LOGIN, true]]);

  // Signed out there, the second's project still searches the second's
  // registry, with no token (environments-17,
  // environments-12).
  one = R1.script.received.length;
  two = R2.script.received.length;
  found = await home.client.expectOk("environment.search", { repository: south, query: "search" });
  assert.deepEqual(names(found.packages), ["team/search-second"]);
  assert.deepEqual(searched(R2, two), [
    ["/api/v1/search", second.url, null, false],
    ["/api/v1/packages/team/search-second", second.url, null, false],
  ]);
  assert.deepEqual(searched(R1, one), []);
});

test("environments-38, environments-10, environments-17, environments-5: publishing uses explicit registry accounts, and an explicit registry change keeps the locked sources", { timeout: 300_000 }, async (t) => {
  const { R1, R2, first, second, home, south, local } = await twoRegistries(t, "publish");
  R1.script.setOrgs(first.url, [{ name: "acme", path: "acme", role: "Owner" }]);
  R2.script.setOrgs(second.url, [{ name: "acme", path: "acme", role: "Owner" }]);
  // Each upload a registry received after a mark: its path, the instance
  // that relayed it, that instance's account and whether a bearer came
  // (environments-18).
  const uploads = (registry: StandinRegistry, from: number): [string, string | null, string | null, boolean][] =>
    registry.script.received.slice(from).filter((request) => request.method === "PUT").map((request) => [request.path, request.instance, request.account, request.bearer]);
  // Whether a registry holds a release, asked of it directly.
  const holds = async (registry: StandinRegistry, name: string): Promise<boolean> => (await fetch(`${registry.url}/api/v1/packages/${name}/1.0.0`)).ok;
  // A spec package under development in an environment's path root, as
  // an authoring session keeps it, at spex-packages/<org>/<pkg>/
  // (environments-10): its name, by which it publishes.
  const underDevelopment = async (key: string, name: string): Promise<string> => {
    const root = (await home.client.expectOk("environment.get", { repository: key })).pathRoot;
    assert.ok(root, `${key} has a path root on this device`);
    await release(name, "1.0.0", join(root, "spex-packages", ...name.split("/")));
    return name;
  };
  // Publish it by name and wait for the publish to end: the
  // environment's state.
  const publish = async (key: string, name: string): Promise<EnvironmentState> => {
    assert.deepEqual(await home.client.expectOk("environment.publish", { repository: key, name }), { accepted: true });
    return environmentOf(home, key, (state) => state.published?.name === name || state.publishError !== undefined);
  };

  // A publish from the second's project goes to the second's registry,
  // through the second as its account, and reads its page there; the
  // first's registry receives nothing
  // (environments-10, environments-17).
  let one = R1.script.received.length;
  let two = R2.script.received.length;
  let state = await publish(south, await underDevelopment(south, "acme/south-pub"));
  assert.equal(state.error, null);
  assert.deepEqual(state.published, { name: "acme/south-pub", version: "1.0.0", url: `${second.url}/acme/south-pub` });
  assert.deepEqual(uploads(R2, two), [["/api/v1/packages/acme/south-pub/1.0.0", second.url, LOGIN, true]]);
  assert.deepEqual(uploads(R1, one), []);
  assert.deepEqual([await holds(R2, "acme/south-pub"), await holds(R1, "acme/south-pub")], [true, false]);

  // A publish from the first's project goes to the first's registry, as
  // the first's account (environments-10).
  one = R1.script.received.length;
  two = R2.script.received.length;
  state = await publish(local, await underDevelopment(local, "acme/local-pub"));
  assert.equal(state.error, null);
  assert.deepEqual(state.published, { name: "acme/local-pub", version: "1.0.0", url: `${first.url}/acme/local-pub` });
  assert.deepEqual(uploads(R1, one), [["/api/v1/packages/acme/local-pub/1.0.0", first.url, LOGIN, true]]);
  assert.deepEqual(uploads(R2, two), []);
  assert.deepEqual([await holds(R1, "acme/local-pub"), await holds(R2, "acme/local-pub")], [true, false]);

  // Signed out of the second registry alone, a publish from its project is
  // refused as not signed in there, naming the second; nothing reaches
  // either registry (environments-10, environments-17).
  await home.client.expectOk("registry.signout", { origin: second.url });
  const later = await underDevelopment(south, "acme/south-later");
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectError("environment.publish", { repository: south, name: later }, "invalid_request", new RegExp(`^Sign in to ${new URL(second.url).host.replaceAll(".", "\\.")} to publish$`));
  assert.deepEqual([R1.script.received.length, R2.script.received.length], [one, two], "no registry is asked");
  assert.deepEqual([await holds(R2, "acme/south-later"), await holds(R1, "acme/south-later")], [false, false]);

  await registrySignIn(home, second);
  await home.client.expectOk("environment.registry.set", { repository: OWN_KEY, origin: second.url });

  // After the explicit registry choice, the global environment
  // resolves a spec package newly requested at the second's registry, with the second's token — the
  // release private there to it — its lock recording the second's
  // origin; the package it started with keeps the origin its lock
  // records, as it resolves to the same version and checksum (environments-5). The
  // first's registry is asked nothing.
  await publishTo(R2, await release("team/own-kit"));
  R2.script.setPrivate("team", [second.url]);
  one = R1.script.received.length;
  two = R2.script.received.length;
  await home.client.expectOk("environment.request", { repository: OWN_KEY, name: "team/own-kit", request: { kind: "registry", version: "^1.0.0" } });
  state = await environmentOf(home, OWN_KEY, (candidate) => installedFrom(candidate, "team/own-kit", second.url) || candidate.error !== null);
  assert.equal(state.error, null);
  const ownLock = lockOf(home, OWN_KEY);
  assert.equal(registryOf(ownLock, "team/own-kit"), second.url);
  assert.equal(registryOf(ownLock, STARTER), PUBLIC_REGISTRY_ORIGIN, "the package already locked keeps its source");
  const asked = receivedFor(R2, two, "team/own-kit");
  assert.deepEqual(asked[0], ["/api/v1/packages/team/own-kit", second.url, LOGIN, true]);
  assert.ok(asked.every(([, instance, account, bearer]) => instance === second.url && account === LOGIN && bearer), JSON.stringify(asked));
  assert.equal(R1.script.received.length, one, "the first's registry is asked nothing");

  // A publish from the global environment lands at the second's registry, as the
  // second's account; the first's registry is asked nothing
  // (environments-10).
  one = R1.script.received.length;
  two = R2.script.received.length;
  state = await publish(OWN_KEY, await underDevelopment(OWN_KEY, "acme/own-pub"));
  assert.equal(state.error, null);
  assert.deepEqual(state.published, { name: "acme/own-pub", version: "1.0.0", url: `${second.url}/acme/own-pub` });
  assert.deepEqual(uploads(R2, two), [["/api/v1/packages/acme/own-pub/1.0.0", second.url, LOGIN, true]]);
  assert.equal(R1.script.received.length, one, "the first's registry is asked nothing");
  assert.deepEqual([await holds(R2, "acme/own-pub"), await holds(R1, "acme/own-pub")], [true, false]);
});

test("environments-34, environments-27: each project's orgs are asked of its own registry once, with that registry's token", { timeout: 300_000 }, async (t) => {
  const { R1, R2, first, second, home, south, local } = await twoRegistries(t, "orgs");
  // Each registry lists an org for the bearers its own instance accepts
  // (environments-18), so an
  // org replied is the one its registry read (playbook-library-103).
  R1.script.setOrgs(first.url, [{ name: "first-org", path: LOGIN, role: "owner" }]);
  R2.script.setOrgs(second.url, [{ name: "second-org", path: LOGIN, role: "owner" }]);
  // Each orgs request a registry received after a mark: its method, the
  // instance that relayed it, that instance's account and whether a
  // bearer came (environments-18).
  const orgsAsked = (registry: StandinRegistry, from: number): [string, string | null, string | null, boolean][] =>
    registry.script.received.slice(from).filter((request) => request.path === "/api/v1/account/orgs").map((request) => [request.method, request.instance, request.account, request.bearer]);

  // The second's project asks the second's registry, through the second
  // with its token, read as the second's account (environments-27).
  let one = R1.script.received.length;
  let two = R2.script.received.length;
  assert.equal((await home.client.expectOk("draft.defaults", { projectId: south })).org, "second-org");
  assert.deepEqual(orgsAsked(R2, two), [["GET", second.url, LOGIN, true]]);
  assert.deepEqual(orgsAsked(R1, one), []);

  // The first's project asks the first's registry with the first's token
  // (environments-27).
  one = R1.script.received.length;
  two = R2.script.received.length;
  assert.equal((await home.client.expectOk("draft.defaults", { projectId: local })).org, "first-org");
  assert.deepEqual(orgsAsked(R1, one), [["GET", first.url, LOGIN, true]]);
  assert.deepEqual(orgsAsked(R2, two), []);
});
