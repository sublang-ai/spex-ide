// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { fileCredentialStore, GitHostClient } from "@sublang/spex/git-host";
import { gitSource, PUBLIC_REGISTRY_ORIGIN, publishRelease, parseLock, parseRequests, RegistryClient, requestsDigest, resolve, serializeLock } from "@sublang/spex/environment";
import { makeRelease, startStandinRegistry } from "@sublang/spex/testing";
import { publicRegistryAt, publishDefaultPlaybooks } from "./testing/default-playbooks.js";
import { holdingFetch } from "./testing/holding-fetch.js";
import { createRecordsHarness, OWN_KEY, ownClone, environmentRoot, clonePath } from "./testing/records-harness.js";

const harness = createRecordsHarness();
test.after(() => harness.dispose());
/** The Space an earlier Spex wrote in a `spex.yaml`: the library reads none. */
const spaceIn = (text: string): unknown => (parseYaml(text) as { space?: unknown }).space;
async function registrySignIn(home: Awaited<ReturnType<typeof harness.startHome>>, origin: string, host: Awaited<ReturnType<typeof harness.startHost>>) {
  const from = home.client.messages.length;
  const start = await home.client.expectOk("registry.signin.start", { origin });
  if (start.flow === "browser") await (await fetch(start.url)).text();
  else host.script.approveDevice(start.userCode);
  await home.client.waitFor((message) => home.client.messages.indexOf(message) >= from && message.type === "registry.state" && message.state.origin === origin && message.state.account !== null && message.state.signIn.phase === "idle");
}

test("core-service-144: registry status distinguishes a failed read from a failed sign-in", async (t) => {
  const { url: origin } = await harness.startHost({ displayName: "Registry" });
  let offline = true;
  const registryFetch: typeof fetch = async (input, init) => {
    if (offline) throw new Error("offline");
    return fetch(input, init);
  };
  const home = await harness.startHome("registry-retry", { project: false, extra: { registryFetch } });
  t.after(() => home.stop());
  const { client } = home;
  const failed = await client.expectOk("registry.get", { origin });
  assert.equal(failed.errorSource, "read");
  assert.match(failed.error ?? "", /could not be reached — check the connection$/);
  await client.expectError("registry.signin.start", { origin }, "invalid_request", /Sign in again/);
  assert.ok(client.messages.some((message) => message.type === "registry.state" &&
    message.state.origin === origin && message.state.errorSource === "signIn"));
  offline = false;
  const recovered = await client.expectOk("registry.get", { origin });
  assert.equal(recovered.error, null);
  assert.equal(recovered.errorSource, undefined);
});

test("environments-66: explicit registry namespaces survive the suggestion timeout and distinguish failure, empty answers and retry", { timeout: 90_000 }, async (t) => {
  const dir = join(harness.scratch, "registry-namespaces");mkdirSync(dir);
  const registry = await startStandinRegistry({ dir });t.after(() => registry.close());
  const host = await harness.startHost({ registry });host.script.deviceInterval = 0;
  let unavailable = false;
  const registryFetch: typeof fetch = (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    return unavailable && url.pathname === "/api/v1/account/orgs"
      ? Promise.resolve(Response.json({ error: "unavailable" }, { status: 503 })) : fetch(input, init);
  };
  const home = await harness.startHome("registry-namespaces", { project: false, extra: { registryFetch } });t.after(() => home.stop());
  const repository = "tester/tester-spex";
  await home.client.expectOk("environment.registry.set", { repository, origin: host.url });
  const unsigned = await home.client.command("registry.orgs", { repository });
  assert.equal(unsigned.ok, false);if (!unsigned.ok) assert.match(unsigned.error.message, new RegExp(`^Sign in to ${new URL(host.url).host.replaceAll(".", "\\.")} to see your orgs$`));
  await registrySignIn(home, host.url, host);
  const orgs = [{ name: "alpha", path: "alpha", role: "Owner" }, { name: "zeta", path: "zeta", role: "Owner" }];
  registry.script.setOrgs(host.url, orgs);
  // A real response beyond the two-second background-suggestion budget
  // still supplies the explicit selector, reproducing live latency.
  registry.script.delayOrgs(3_000);
  assert.deepEqual((await home.client.expectOk("registry.orgs", { repository })).orgs, orgs);
  registry.script.delayOrgs(0);
  unavailable = true;
  const refused = await home.client.command("registry.orgs", { repository });
  assert.equal(refused.ok, false);if (!refused.ok) assert.match(refused.error.message, /^Your orgs at .+ could not be read — check the connection$/);
  unavailable = false;
  registry.script.setOrgs(host.url, []);
  assert.deepEqual((await home.client.expectOk("registry.orgs", { repository })).orgs, []);
  registry.script.setOrgs(host.url, orgs);
  assert.deepEqual((await home.client.expectOk("registry.orgs", { repository })).orgs, orgs);
});

test("core-service-144/storage-52: a registry's grant is shared with the CLI across login, refresh, logout and restart, and touches neither home.yaml nor the records", { timeout: 120_000 }, async (t) => {
  const host = await harness.startHost({ displayName: "Shared registry" });
  const home = await harness.startHome("registry-account", { project: false, extra: { signIn: "browser" } });
  t.after(() => home.stop());
  const before = readFileSync(join(home.dataDir, "home.yaml"), "utf8");
  const records = await home.client.expectOk("records.get", {});
  await registrySignIn(home, host.url, host);
  assert.equal(readFileSync(join(home.dataDir, "home.yaml"), "utf8"), before, "registry sign-in writes nothing to home.yaml");
  assert.deepEqual(await home.client.expectOk("records.get", {}), records);
  const store = fileCredentialStore(home.dataDir, host.url);
  const pair = await store.read();
  assert.ok(pair);
  assert.ok(!readFileSync(join(home.dataDir, "local/registry-accounts.json"), "utf8").includes(pair.access));
  // A CLI-like client sees and refreshes the same slot.
  const cli = new GitHostClient({ url: host.url, label: "CLI", credentials: store });
  assert.ok(await store.replace(pair, { ...pair, accessExpiresAt: 0 }));
  assert.equal((await cli.me()).login, "ada");
  assert.ok((await store.read())?.refresh !== pair.refresh);
  await home.client.expectOk("registry.signout", { origin: host.url });
  assert.equal(await store.read(), null);
  // A credential created outside the IDE must appear without requiring
  // the IDE's metadata file.
  const flow = await cli.startBrowserSignIn(); await (await fetch(flow.url)).text(); await flow.done;
  assert.equal((await home.client.expectOk("registry.get", { origin: host.url })).account?.login, "ada");
  const refusedPair = await store.read();
  host.script.refuseRefresh = true;
  assert.ok(store.replace(refusedPair, { ...refusedPair!, accessExpiresAt: 0 }));
  assert.equal((await home.client.expectOk("registry.get", { origin: host.url })).account, null);
  assert.equal(await store.read(), null);
  host.script.refuseRefresh = false;
  const again = await cli.startBrowserSignIn(); await (await fetch(again.url)).text(); await again.done;
  await home.stop();
  const restarted = await harness.startHome("registry-account-restarted", { project: false, dataDir: home.dataDir });t.after(() => restarted.stop());
  assert.equal((await restarted.client.expectOk("registry.get", { origin: host.url })).account?.login, "ada");
});

test("core-service-144: a core installs canonical public packages signed out and needs a registry grant for private packages", { timeout: 120_000 }, async (t) => {
  const registryDir = join(harness.scratch, "independent-registry");mkdirSync(registryDir);
  const registry = await startStandinRegistry({ dir: registryDir });t.after(() => registry.close());
  const publicHost = await harness.startHost({ registry, displayName: "Public registry" }); publicHost.script.deviceInterval = 0;
  for (const org of ["public", "private"]) {
    const folder = join(harness.scratch, `${org}-release`);
    await makeRelease(folder, { format: 3, org, name: "guide", version: "1.0.0", description: "A guide", license: "MIT", main: [`skills/${org}-guide`] }, { [`skills/${org}-guide/SKILL.md`]: `---\nname: ${org}-guide\ndescription: A guide\n---\nUse it.\n` });
    await publishRelease(registry.publisher(org), folder);
  }
  // The global environment requests the default playbooks too.
  await publishDefaultPlaybooks(registry);
  let forbid = false;
  registry.script.setPrivate("private", [publicHost.url]);
  registry.script.setOrgs(publicHost.url, [{ name: "private", path: "private", role: "Owner" }, { name: "other", path: "other", role: "Owner" }]);
  const registryFetch = publicRegistryAt(publicHost.url, (input, init) => {
    if (forbid && new URL(input instanceof Request ? input.url : input).pathname.includes("/private/")) {
      return Promise.resolve(Response.json({ error: { code: "forbidden", message: "Private package" } }, { status: 403 }));
    }
    return fetch(input, init);
  });
  const home = await harness.startHome("registry-independent", { project: false, extra: { registryFetch } });
  t.after(() => home.stop());
  const own = OWN_KEY;
  const env = await home.client.expectOk("environment.get", { repository: own });
  assert.deepEqual(env.registry, { origin: PUBLIC_REGISTRY_ORIGIN });
  const state = await home.client.expectOk("registry.get", { repository: own });assert.equal(state.account, null);
  const publicInstall = await home.client.expectOk("environment.request", { repository: own, name: "public/guide", request: { kind: "registry", version: "^1.0.0" }, wait: true });assert.ok(publicInstall);
  const denied = await home.client.command("environment.request", { repository: own, name: "private/guide", request: { kind: "registry", version: "^1.0.0" }, wait: true });assert.equal(denied.ok, false);
  // [core-service-145] the registry by its descriptor's display name, with what to do.
  assert.equal((await home.client.expectOk("environment.get", { repository: own })).unresolved?.error, "private/guide is private or not at Public registry — Sign in to Public registry");
  assert.equal(await fileCredentialStore(home.dataDir, PUBLIC_REGISTRY_ORIGIN).read(), null);
  await registrySignIn(home, PUBLIC_REGISTRY_ORIGIN, publicHost);
  forbid = true;
  assert.equal((await home.client.command("environment.resolve", { repository: own, wait: true })).ok, false);
  assert.equal((await home.client.expectOk("environment.get", { repository: own })).unresolved?.error, "private/guide is not shared with you at Public registry — ask its owner");
  forbid = false;
  const allowed = await home.client.expectOk("environment.resolve", { repository: own, wait: true });assert.ok(allowed);
  const installed = await home.client.expectOk("environment.get", { repository: own });assert.ok(installed.packages.find((p) => p.name === "private/guide")?.installed);
  assert.deepEqual((await home.client.expectOk("registry.orgs", { repository: own })).orgs.map((org) => org.name), ["other", "private"]);
});


test("core-service-144: explicit registry selection preserves comments, language, a space an earlier Spex wrote and a stale lock at the same origin", async (t) => {
  const home = await harness.startHome("registry-document", { project: false });t.after(() => home.stop());
  const own = "tester/tester-spex";
  const folder = ownClone(home.dataDir);
  const file = join(folder, "spex.yaml");
  const lock = readFileSync(join(folder, "spex.lock"));
  const text = `# Registry routing is a separate choice.
format: 2 # Keep this format comment.
space: https://team.example
language: en
packages: {} # Preserve the package map comment.
`;
  writeFileSync(file, text);
  const state = await home.client.expectOk("environment.registry.set", { repository: own, origin: "https://team.example" });
  assert.deepEqual(state.registry, { origin: "https://team.example" });
  const after = readFileSync(file, "utf8");
  for (const kept of ["# Registry routing is a separate choice.", "format: 2 # Keep this format comment.", "space: https://team.example", "language: en", "packages: {} # Preserve the package map comment."]) assert.ok(after.includes(kept), kept);
  assert.deepEqual(readFileSync(join(folder, "spex.lock")), lock);
  rmSync(file);
  await home.client.expectOk("environment.registry.set", { repository: own, origin: "https://packages.example" });
  const created = readFileSync(file, "utf8");assert.match(created, /^format: 2$/m);assert.match(created, /^packages: {}$/m);assert.match(created, /^registry: https:\/\/packages.example$/m);
  assert.deepEqual(readFileSync(join(folder, "spex.lock")), lock);
});

test("core-service-144: registry selection keeps installed global playbooks runnable without resolving", { timeout: 90_000 }, async (t) => {
  const home = await harness.startHome("registry-global-current", { project: false });t.after(() => home.stop());
  const own = "tester/tester-spex";
  const folder = ownClone(home.dataDir);
  const project = await harness.addFolder(home, harness.gitFolder("registry-global-current"));
  const requested = readFileSync(join(folder, "spex.yaml"), "utf8");
  const lockedText = readFileSync(join(folder, "spex.lock"), "utf8");
  const locked = parseLock(lockedText);
  assert.equal(locked.requests, requestsDigest(requested));
  assert.ok(locked.packages["sublang/code"]);
  const before = await home.client.expectOk("environment.playbooks", { projectId: project.key });
  assert.ok(before.own.some((entry) => entry.id === "code" && entry.present && entry.runs));

  const state = await home.client.expectOk("environment.registry.set", { repository: own, origin: "https://packages.example" });
  assert.equal(state.stale, null);
  assert.equal(state.error, null);
  const saved = readFileSync(join(folder, "spex.yaml"), "utf8");
  assert.deepEqual(parseRequests(saved), { ...parseRequests(requested), registry: "https://packages.example" });
  const nextText = readFileSync(join(folder, "spex.lock"), "utf8");
  assert.equal(nextText, lockedText.replace(locked.requests, requestsDigest(saved)));
  const after = await home.client.expectOk("environment.playbooks", { projectId: project.key });
  assert.deepEqual(after.own, before.own);
  assert.ok((await home.client.expectOk("session.create", { projectId: project.key })).id);
});

test("core-service-144: registry selection refuses unsupported requests and locks without changing either file", async (t) => {
  const home = await harness.startHome("registry-unsupported", { project: false });t.after(() => home.stop());
  const folder = ownClone(home.dataDir);
  const file = join(folder, "spex.yaml");
  const lockFile = join(folder, "spex.lock");
  const requested = readFileSync(file, "utf8");
  const locked = readFileSync(lockFile, "utf8");
  for (const [requests, lock] of [
    ["format: 1\npackages: {}\n", locked],
    ["format: 2\npackages:\n  sublang/playbooks:\n    version: '*'\n    select: [code]\n", locked],
    [requested, "format: 1\npackages: {}\n"],
    [requested, "format: 99\n"],
    [requested, "format: [\n"],
  ] as const) {
    writeFileSync(file, requests);
    writeFileSync(lockFile, lock);
    await home.client.expectError("environment.registry.set", { repository: "tester/tester-spex", origin: "https://packages.example" }, "invalid_request");
    assert.equal(readFileSync(file, "utf8"), requests);
    assert.equal(readFileSync(lockFile, "utf8"), lock);
  }
});

test("core-service-144/environments-26: project registry selection edits its working root alone and refuses a project with no root", { timeout: 90_000 }, async (t) => {
  const home = await harness.startHome("registry-project-root", { project: false });t.after(() => home.stop());
  const folder = harness.gitFolder("registry-project-root");
  const project = await harness.addFolder(home, folder);
  const root = environmentRoot(home.dataDir, project.key);
  assert.equal(root, folder);
  const lockedText = readFileSync(join(root, "spex.lock"), "utf8");
  const locked = parseLock(lockedText);
  const requested = readFileSync(join(root, "spex.yaml"), "utf8");
  assert.equal(locked.requests, requestsDigest(requested));
  const chosen = "https://packages.example";
  const state = await home.client.expectOk("environment.registry.set", { repository: project.key, origin: chosen });
  assert.deepEqual(state.registry, { origin: chosen });
  assert.equal(state.pathRoot, folder);
  const saved = readFileSync(join(root, "spex.yaml"), "utf8");
  const requests = parseRequests(saved);
  assert.equal(requests.registry, chosen);
  assert.equal(spaceIn(saved), spaceIn(requested));
  const nextText = readFileSync(join(root, "spex.lock"), "utf8");
  assert.equal(nextText, lockedText.replace(locked.requests, requestsDigest(saved)));
  assert.equal(state.stale, null);
  for (const file of ["spex.yaml", "spex.lock"]) assert.equal(existsSync(join(project.clone, file)), false, `${file} is absent from the records clone`);

  // The empty pair an earlier app wrote, the choice being the first to come to it.
  for (const file of ["spex.yaml", "spex.lock"]) writeFileSync(join(root, file), readFileSync(join(root, file), "utf8").replace(/^format: 2$/m, "format: 1"));
  const other = "https://other-packages.example";
  const moved = await home.client.expectOk("environment.registry.set", { repository: project.key, origin: other });
  assert.deepEqual(moved.registry, { origin: other });
  assert.equal(moved.error, null);
  const upgraded = readFileSync(join(root, "spex.yaml"), "utf8");
  assert.equal(upgraded, saved.replace(chosen, other), "[environments-107] in format 2, naming the choice");
  assert.equal(parseLock(readFileSync(join(root, "spex.lock"), "utf8")).requests, requestsDigest(upgraded));

  // A clone with no working folder on this computer has no environment.
  await home.stop();
  const key = "tester/unpaired-registry-spex";
  cpSync(project.clone, clonePath(home.dataDir, key), { recursive: true });
  const reopened = await harness.startHome("registry-project-root", { project: false, dataDir: home.dataDir });t.after(() => reopened.stop());
  assert.equal((await reopened.client.repository(key)).folder, null);
  const refused = await reopened.client.command("environment.registry.set", { repository: key, origin: chosen });
  assert.equal(refused.ok, false);if (!refused.ok) assert.equal(refused.error.code, "not_found");
  for (const file of ["spex.yaml", "spex.lock"]) assert.equal(existsSync(join(clonePath(home.dataDir, key), file)), false, `refused selection creates no ${file} in the bare clone`);
});


test("core-service-144: cancellation during a registry device start leaves no grant and does not cancel the next sign-in", { timeout: 60_000 }, async (t) => {
  const host = await harness.startHost({ displayName: "Registry" });host.script.deviceInterval = 0;
  const held = holdingFetch();
  const home = await harness.startHome("registry-cancel-start", { project: false, extra: { registryFetch: held.fetch } });t.after(() => home.stop());
  const gate = held.hold((path) => path === "/api/v1/auth/device");t.after(() => gate.release());
  const starting = home.client.command("registry.signin.start", { origin: host.url });
  await gate.reached;
  assert.deepEqual(await home.client.expectOk("registry.signin.cancel", { origin: host.url }), { stopped: true });
  gate.release();
  const ended = await starting;
  assert.equal(ended.ok, false);if (ended.ok) throw new Error("Cancelled start unexpectedly succeeded");assert.equal(ended.error.code, "aborted");
  assert.equal(await fileCredentialStore(home.dataDir, host.url).read(), null);
  await registrySignIn(home, host.url, host);
  assert.equal((await home.client.expectOk("registry.get", { origin: host.url })).account?.login, "ada");
});


test("environments-2: a space an earlier Spex wrote in spex.yaml is ignored, never rewritten, and makes no lock stale", { timeout: 90_000 }, async (t) => {
  const home = await harness.startHome("legacy-space", { project: false });t.after(() => home.stop());
  const project = await harness.addFolder(home, harness.gitFolder("legacy-space"));
  const root = environmentRoot(home.dataDir, project.key);
  assert.equal(spaceIn(readFileSync(join(root, "spex.yaml"), "utf8")), undefined, "a new project names no space");
  const text = readFileSync(join(root, "spex.yaml"), "utf8").replace("format: 2\n", "format: 2\nspace: https://gone.example\n");
  const lock = parseLock(readFileSync(join(root, "spex.lock"), "utf8"));
  const lockText = readFileSync(join(root, "spex.lock"), "utf8").replace(lock.requests, requestsDigest(text));
  writeFileSync(join(root, "spex.yaml"), text);writeFileSync(join(root, "spex.lock"), lockText);
  const files = () => ["spex.yaml", "spex.lock"].map((file) => readFileSync(join(root, file), "utf8"));
  const state = await home.client.expectOk("environment.get", { repository: project.key });
  assert.deepEqual([state.stale, state.error], [null, null]);
  await home.client.expectOk("records.connect", { url: harness.bareRepo(), confirmed: true });
  assert.equal((await harness.firstSync(home, project.key)).sync.phase, "done");
  await home.stop();
  const again = await harness.startHome("legacy-space", { project: false, dataDir: home.dataDir });t.after(() => again.stop());
  assert.deepEqual([(await again.client.expectOk("environment.get", { repository: project.key })).stale, ...files()], [null, text, lockText], "neither a sync nor a restart touches the pair");
  await again.client.expectOk("environment.registry.set", { repository: project.key, origin: "https://packages.example" });
  const [requests, locked] = files();
  assert.match(requests!, /^space: https:\/\/gone\.example$/m, "a registry choice keeps the line as it stands");
  assert.equal(parseLock(locked!).requests, requestsDigest(requests!));
});

async function registryWithPackage(name: string) {
  const dir = join(harness.scratch, `${name}-registry`);
  mkdirSync(dir);
  const registry = await startStandinRegistry({ dir });
  const release = join(harness.scratch, `${name}-release`);
  await makeRelease(release, {
    format: 3, org: name, name: "guide", version: "1.0.0", description: "A guide", license: "MIT",
    main: ["skills/guide"],
  }, { "skills/guide/SKILL.md": "---\nname: guide\ndescription: A guide\n---\nRead it.\n" });
  await publishRelease(registry.publisher(name), release);
  return registry;
}

test("environments-38, environments-40, environments-27: missing registry configuration uses public packages and registry namespaces only", { timeout: 90_000 }, async (t) => {
  const registry = await registryWithPackage("public");
  t.after(() => registry.close());
  const publicHost = await harness.startHost({ registry, displayName: "Public packages" });
  publicHost.script.deviceInterval = 0;
  const packageOrigins: string[] = [];
  const registryFetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    packageOrigins.push(url.origin);
    const response = await publicRegistryAt(publicHost.url)(input, init);
    if (url.origin === PUBLIC_REGISTRY_ORIGIN && url.pathname === "/api/v1/account/orgs" && response.ok) {
      const data = await response.json() as { orgs: unknown[] };
      return Response.json({ ...data, orgs: [...data.orgs].reverse() });
    }
    return response;
  };
  const home = await harness.startHome("strict-public-default", { project: false, extra: { registryFetch } });
  t.after(() => home.stop());
  const key = OWN_KEY;
  const root = ownClone(home.dataDir);
  const text = `# An older environment retains its line.\nformat: 2\nspace: https://team.example\npackages:\n  public/guide:\n    version: ^1.0.0\n`;
  writeFileSync(join(root, "spex.yaml"), text);
  const state = await home.client.expectOk("environment.get", { repository: key });
  assert.deepEqual(state.registry, { origin: PUBLIC_REGISTRY_ORIGIN });
  assert.equal((await home.client.expectOk("draft.defaults", { projectId: key })).org, "", "a signed-out registry supplies no package namespace");
  const signedOut = await home.client.expectOk("registry.get", { repository: key });
  assert.equal(signedOut.origin, PUBLIC_REGISTRY_ORIGIN);
  assert.equal(signedOut.account, null);
  await home.client.expectOk("environment.resolve", { repository: key, wait: true });
  assert.ok((await home.client.expectOk("environment.get", { repository: key })).packages.find((entry) => entry.name === "public/guide")?.installed);
  assert.equal(readFileSync(join(root, "spex.yaml"), "utf8"), text, "using the public default rewrites no legacy manifest");
  assert.ok(packageOrigins.every((origin) => origin === PUBLIC_REGISTRY_ORIGIN), "package requests go to the public registry alone");

  registry.script.setOrgs(publicHost.url, [
    { name: "registry-owner", path: "unrelated-to-workshop", role: "Owner" },
    { name: "zeta-owner", path: "other-registry-org", role: "Owner" },
  ]);
  const homeBefore = readFileSync(join(home.dataDir, "home.yaml"), "utf8");
  await registrySignIn(home, PUBLIC_REGISTRY_ORIGIN, publicHost);
  assert.equal((await home.client.expectOk("draft.defaults", { projectId: key })).org, "registry-owner");
  assert.deepEqual((await home.client.expectOk("registry.orgs", { repository: key })).orgs.map((org) => org.name), ["registry-owner", "zeta-owner"], "a custom service's response order does not alter suggestions");
  await home.client.expectOk("registry.signout", { origin: PUBLIC_REGISTRY_ORIGIN });
  assert.equal((await home.client.expectOk("draft.defaults", { projectId: key })).org, "");
  assert.equal(readFileSync(join(home.dataDir, "home.yaml"), "utf8"), homeBefore);
});

test("environments-38, environments-40: an old pinned package source needs its own registry grant while the selected registry stays unchanged", { timeout: 120_000 }, async (t) => {
  const registry = await registryWithPackage("locked");
  t.after(() => registry.close());
  const host = await harness.startHost({ registry, displayName: "Legacy source" });
  host.script.deviceInterval = 0;
  registry.script.setPrivate("locked", [host.url]);
  const maker = await harness.startHome("locked-source-maker", { project: false });
  t.after(() => maker.stop());
  await registrySignIn(maker, host.url, host);
  const pair = await fileCredentialStore(maker.dataDir, host.url).read();
  assert.ok(pair);
  const text = `format: 2\nspace: ${host.url}\npackages:\n  locked/guide:\n    version: ^1.0.0\n`;
  const resolved = await resolve({ requests: parseRequests(text), requestsText: text,
    registry: new RegistryClient({ url: host.url, token: async () => pair.access }), pathRoot: ownClone(maker.dataDir), git: gitSource(join(harness.scratch, "registry-git")) });
  assert.ok(resolved.ok);
  const lockedText = serializeLock(resolved.lock);

  const origins: string[] = [];
  const registryFetch: typeof fetch = (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    origins.push(url.origin);
    return fetch(input, init);
  };
  const home = await harness.startHome("locked-source-reader", { project: false, extra: { registryFetch } });
  t.after(() => home.stop());
  const key = OWN_KEY;
  const root = ownClone(home.dataDir);
  writeFileSync(join(root, "spex.yaml"), text);
  writeFileSync(join(root, "spex.lock"), lockedText);
  const reply = await home.client.command("environment.install", { repository: key, wait: true });
  assert.equal(reply.ok, false, "the pinned private package needs its own registry grant");
  if (!reply.ok) assert.ok(reply.error.message.includes(new URL(host.url).host), reply.error.message);
  assert.ok(origins.length > 0 && origins.every((origin) => origin === host.url), "installation asks only the pinned registry");
  assert.equal(await fileCredentialStore(home.dataDir, host.url).read(), null);
  assert.equal(readFileSync(join(root, "spex.lock"), "utf8"), lockedText);

  await registrySignIn(home, host.url, host);
  await home.client.expectOk("environment.install", { repository: key, wait: true });
  assert.ok((await home.client.expectOk("environment.get", { repository: key })).packages.find((entry) => entry.name === "locked/guide")?.installed);
  assert.equal(readFileSync(join(root, "spex.lock"), "utf8"), lockedText, "registry sign-in installs the exact lock without rehoming its source");
  assert.equal(readFileSync(join(root, "spex.yaml"), "utf8"), text);
  assert.deepEqual((await home.client.expectOk("environment.get", { repository: key })).registry, { origin: PUBLIC_REGISTRY_ORIGIN });
});
