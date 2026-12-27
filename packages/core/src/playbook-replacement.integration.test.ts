// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The seven default playbooks reaching a home from a registry that may
// not answer (environments-101) and taking the place of
// `sublang/playbooks` in an existing one (environments-99,
// environments-102, DR-271), through real cores against a stand-in for
// the public registry.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parse as parseYaml } from "yaml";

import { installedPackages, parseLock, publishRelease, PUBLIC_REGISTRY_ORIGIN } from "@sublang/spex/environment";
import { fileCredentialStore } from "@sublang/spex/git-host";
import { makeRelease, startStandinRegistry, type StandinRegistry } from "@sublang/spex/testing";
import { installedPlaybookModule, installGlobal, publicRegistryAt, publishDefaultPlaybooks, publishRetiredPlaybooks } from "./testing/default-playbooks.js";
import { environmentsSettled } from "./testing/environments-settled.js";
import { fakeAdapterImports } from "./testing/fake-adapter.js";
import { holdingFetch } from "./testing/holding-fetch.js";
import { createRecordsHarness, OWN, OWN_KEY, ownClone } from "./testing/records-harness.js";

const { scratch, git, bareRepo, peerClone, peerPush, startHome, runTurn, connect, ...fixture } = createRecordsHarness();
test.after(() => fixture.dispose());

type Home = Awaited<ReturnType<typeof startHome>>;
type HomeOptions = NonNullable<Parameters<typeof startHome>[1]>;

const SEVEN = ["branch", "code", "decide", "dev", "inspect", "pr", "review"].map((id) => `sublang/${id}`);
const OLD = "sublang/playbooks";
const CARET = { version: "^1.0.0" };
const requestsText = (packages: string): string => `format: 2\nregistry: ${PUBLIC_REGISTRY_ORIGIN}\npackages:\n${packages}`;

/** The registry as the public one stands: the seven, and none of the old
 * package though `install` still finds it. */
async function publicRegistry(t: TestContext): Promise<{ registry: StandinRegistry; install: typeof fetch; now: typeof fetch }> {
  const registry = await startStandinRegistry({ dir: mkdtempSync(join(scratch, "registry-")) });
  t.after(() => registry.close());
  await publishDefaultPlaybooks(registry);
  await publishRetiredPlaybooks(registry);
  const install = publicRegistryAt(registry.url);
  const missing = (path: string): Response => Response.json({ error: { code: "not_found", message: `${path} is not here` } }, { status: 404 });
  const now: typeof fetch = async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    return pathname.includes("/sublang/playbooks") ? missing("sublang/playbooks") : install(input, init);
  };
  return { registry, install, now };
}

async function publish(registry: StandinRegistry, name: string, version: string, dependencies: Record<string, string> = {}): Promise<void> {
  const [org, pkg] = name.split("/") as [string, string];
  await publishRelease(registry.publisher(org), await makeRelease(join(mkdtempSync(join(scratch, "release-")), pkg), {
    format: 3, org, name: pkg, version, description: pkg, license: "Apache-2.0", dependencies, main: [`skills/${pkg}-skill`],
  }, { [`skills/${pkg}-skill/SKILL.md`]: `---\nname: ${pkg}-skill\ndescription: ${pkg}\n---\n\n${pkg} ${version}.\n` }));
}

const INSPECT = join(dirname(installedPlaybookModule("inspect")), "inspect");

/** Publish the real `sublang/inspect`, each file its registry module
 * imports naming the release it belongs to where a run shows it: the
 * machine and the linked runtime in Inspector's prompt, the registry
 * module in the closing summary. */
async function publishInspect(registry: StandinRegistry, version: string, { registryModule = version, intent = "inspect" } = {}): Promise<void> {
  const name = (part: string): string => `playbooks/inspect/inspect.playbook/inspect.${part}`;
  const marked = (part: string, ...edits: [from: string, to: string][]): Record<string, string> => ({
    [name(part)]: edits.reduce((text, [from, to]) => {
      assert.ok(text.includes(from), `${part} holds ${from}`);
      return text.replace(from, () => to);
    }, readFileSync(`${INSPECT}.${part}`, "utf8")),
  });
  await publishRelease(registry.publisher("sublang"), await makeRelease(join(mkdtempSync(join(scratch, "release-")), "inspect"), {
    format: 3, org: "sublang", name: "inspect", version, description: "inspect", license: "Apache-2.0", main: ["playbooks/inspect"],
  }, {
    "playbooks/inspect/package.json": `${JSON.stringify({ private: true, type: "module" })}\n`,
    "playbooks/inspect/inspect.md": `# inspect\n\nRelease ${version}.\n`,
    ...marked("registry.js", ["'Saved you'", `'registry ${registryModule} saved you'`], ["intent: 'inspect", `intent: '${intent}`]),
    ...marked("playbook.js", ["composePlayerContinuation(input, body, resuming)", `composePlayerContinuation(input, body + "\\nruntime ${version}", resuming)`]),
    ...marked("fsm.js", ["prompt: INSPECT_1_PROMPT", `prompt: INSPECT_1_PROMPT + "\\nmachine ${version}"`]),
  }));
}

/** The Git repository of the reader's own `sublang/<id>`. */
async function repositoryOf(id: string): Promise<string> {
  const folder = mkdtempSync(join(scratch, "custom-"));
  await makeRelease(folder, { format: 3, org: "sublang", name: id, version: "1.0.0", description: "Mine", license: "Apache-2.0", main: ["skills/mine"] }, { "skills/mine/SKILL.md": "---\nname: mine\ndescription: Mine\n---\n\nMine.\n" });
  git(folder, "init", "-q");
  git(folder, "add", ".");
  git(folder, "commit", "-qm", "Mine");
  return folder;
}

/** A home as the app that shipped the old package left it, not yet
 * opened by this one. */
async function oldHome(install: typeof fetch, packages: string): Promise<string> {
  const dataDir = mkdtempSync(join(scratch, "old-"));
  await installGlobal(dataDir, OWN, requestsText(packages), install);
  return dataDir;
}

const files = (dataDir: string): [string, string] => [readFileSync(join(ownClone(dataDir), "spex.yaml"), "utf8"), readFileSync(join(ownClone(dataDir), "spex.lock"), "utf8")];
const requestsOf = (dataDir: string): Record<string, unknown> => (parseYaml(files(dataDir)[0]) as { packages: Record<string, unknown> }).packages;
const lockOf = (dataDir: string) => parseLock(files(dataDir)[1]);
const installed = (dataDir: string): string[] => [...installedPackages(ownClone(dataDir), lockOf(dataDir))].sort();
const start = (t: TestContext, dataDir: string, registryFetch: typeof fetch, options: HomeOptions = {}): Promise<Home> =>
  startHome("moved", { playbooks: "fresh", dataDir, project: false, ...options, extra: { registryFetch, ...options.extra } }).then((home) => { t.after(() => home.stop()); return home; });
const stateOf = (home: Home, repository = OWN_KEY) => home.client.expectOk("environment.get", { repository });
/** Each playbook that runs, with the player each role has. */
const playbooksOf = async (home: Home): Promise<unknown[]> => (await home.client.expectOk("environment.playbooks", {})).own
  .map((row) => [row.id, row.runs, Object.fromEntries(Object.entries(row.bindings).map(([role, binding]) => [role, binding.playerId]))]).sort();
const unreachable: typeof fetch = async () => { throw new TypeError("refused"); };

/** Answers no request for a path matching `path` until `count` of them
 * wait. */
function together(inner: typeof fetch, path: RegExp, count: number): typeof fetch {
  let arrived = 0;
  let open!: () => void;
  const all = new Promise<void>((resolve) => { open = resolve; });
  return async (input, init) => {
    if (path.test(new URL(String(input)).pathname)) {
      if ((arrived += 1) === count) open();
      await all;
    }
    return inner(input, init);
  };
}

const REPLACED = Object.fromEntries(SEVEN.map((name) => [name, CARET]));
/** The repeated attempt's interval, shortened. */
const REPEAT = 100;
const KEEPS = /keeps running until Spex next starts or you choose Update\.$/;

const TRIES = "spex.sublang.ai could not be reached — Spex keeps trying";

/** Await a state of an environment, read again until it holds. */
async function until(home: Home, repository: string, holds: (state: Awaited<ReturnType<typeof stateOf>>) => boolean): Promise<Awaited<ReturnType<typeof stateOf>>> {
  for (const end = Date.now() + 60_000; ;) {
    const state = await stateOf(home, repository);
    if (state.busy === null && holds(state)) return state;
    assert.ok(Date.now() < end, JSON.stringify(state));
    await sleep(20);
  }
}

test("environments-23, environments-101, environments-60, environments-14, core-service-2, playbook-library-2: a new home whose registry cannot be reached opens, says so and installs the seven once it answers, with neither a restart nor a command", { timeout: 180_000 }, async (t) => {
  const { now } = await publicRegistry(t);
  const holding = holdingFetch(now);
  let mode: "refused" | "cut off" | "answers" = "refused";
  let asked = 0;
  const registryFetch: typeof fetch = async (input, init) => {
    asked += 1;
    if (mode === "refused") return unreachable(input, init);
    // A connection lost while the packages arrive.
    if (mode === "cut off" && new URL(String(input)).pathname.endsWith("/sublang/dev/1.0.0/download")) {
      return new Response(new ReadableStream({ start: (body) => { body.enqueue(new Uint8Array(10)); body.error(new TypeError("terminated")); } }));
    }
    return holding.fetch(input, init);
  };
  // The config a new home gets binds the playbooks' roles.
  const home = await start(t, mkdtempSync(join(scratch, "fresh-")), registryFetch, { starter: true, project: true, extra: { registryRepeatMs: REPEAT } });
  await environmentsSettled(home.service);
  const missing = await stateOf(home);
  assert.deepEqual([Object.keys(missing.requests).sort(), missing.packages, missing.unresolved], [SEVEN, [], { error: TRIES }]);
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  const listed = await home.client.expectOk("environment.playbooks", { projectId: project.id });
  assert.deepEqual([listed.own, listed.invalid, listed.refused], [[], undefined, undefined], "no entry reads as invalid");
  const entries = await home.client.expectOk("config.get", {});
  assert.ok(entries.status === "valid" && entries.summary.standsAside.some(({ playbook }) => playbook === "code"), "though the config holds them");
  await home.client.expectError("session.create", { projectId: project.id }, "invalid_config", /^(The global packages are not installed: spex\.sublang\.ai could not be reached — Spex keeps trying|Spex is still installing the global packages)$/);
  const before = asked;
  await sleep(5 * REPEAT);
  assert.ok(asked > before, "it keeps trying");

  // The lock now stands, and the files it names are still to come.
  mode = "cut off";
  const locked = await until(home, OWN_KEY, (state) => state.error !== null);
  assert.deepEqual([locked.error, locked.unresolved, locked.packages.length], [TRIES, undefined, 7]);
  const { invalid } = await home.client.expectOk("environment.playbooks", { projectId: project.id });
  assert.equal(invalid, undefined);
  // While an attempt waits for an answer, no other joins it.
  const held = holding.hold((path) => path.endsWith("/download"));
  mode = "answers";
  await held.reached;
  await home.client.expectError("session.create", { projectId: project.id }, "invalid_config", /^Spex is still installing the global packages$/);
  const during = asked;
  await sleep(5 * REPEAT);
  assert.equal(asked, during);
  held.release();
  const whole = await until(home, OWN_KEY, (state) => state.packages.every((pkg) => pkg.installed));
  assert.deepEqual([whole.error, whole.unresolved, whole.stale], [null, undefined, null]);
  await environmentsSettled(home.service);
  await runTurn(home, project.id, "Hello");
  const after = asked;
  await sleep(5 * REPEAT);
  assert.equal(asked, after, "nothing is left to try");
});

test("environments-23: a registry error names Update on Playbooks but not in a session refusal", async (t) => {
  const home = await start(t, mkdtempSync(join(scratch, "gateway-")), async () => new Response("Bad Gateway", { status: 502 }), { starter: true, project: true });
  await environmentsSettled(home.service);
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  assert.match((await stateOf(home)).unresolved?.error ?? "", /invalid error response \(502\) — choose Update$/);
  await home.client.expectError("session.create", { projectId: project.id }, "invalid_config",
    /^The global packages are not installed: .*invalid error response \(502\)$/);
});

test("environments-101: an expired sign-in the registry cannot renew while out of reach is no other failure, and the attempt is repeated", { timeout: 60_000 }, async (t) => {
  const dataDir = mkdtempSync(join(scratch, "fresh-"));
  mkdirSync(join(dataDir, "local"), { mode: 0o700 });
  assert.ok(fileCredentialStore(dataDir, PUBLIC_REGISTRY_ORIGIN).replace(null, { access: "expired", accessExpiresAt: 0, refresh: "unused" }));
  let asked = 0;
  let answer = unreachable;
  const home = await start(t, dataDir, (input, init) => {
    asked += 1;
    return answer(input, init);
  }, { extra: { registryRepeatMs: REPEAT } });
  await environmentsSettled(home.service);
  assert.deepEqual((await stateOf(home)).unresolved, { error: TRIES });

  // Files unreadable for a while do not end it.
  const requests = join(ownClone(dataDir), "spex.yaml");
  const text = readFileSync(requests, "utf8");
  writeFileSync(requests, "packages: [");
  await environmentsSettled(home.service);
  await sleep(3 * REPEAT);
  const away = asked;
  await sleep(3 * REPEAT);
  assert.equal(asked, away);
  writeFileSync(requests, text);
  for (const end = Date.now() + 30_000; asked === away; await sleep(20)) assert.ok(Date.now() < end, "it keeps asking");

  // A registry that answers the renewal with an error was reached.
  const assertStopped = async () => {
    await environmentsSettled(home.service);
    const before = asked;
    await sleep(5 * REPEAT);
    assert.equal(asked, before);
  };
  answer = async () => Response.json({ error: { code: "provider_unavailable", message: "down" } }, { status: 503 });
  const failed = await until(home, OWN_KEY, (state) => state.unresolved?.error !== TRIES);
  assert.ok(failed.unresolved?.error);
  await assertStopped();

  // A gateway response without a message also leaves the next Update
  // to the reader, even with no lock.
  answer = async () => new Response(null, { status: 502 });
  await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request", /could not be reached.*choose Update$/);
  await assertStopped();
});

test("core-service-2, environments-14: a session no playbook runs for is refused with the conflict that keeps the global packages from installing", { timeout: 60_000 }, async (t) => {
  const { registry, now } = await publicRegistry(t);
  await publish(registry, "acme/kit", "1.0.0");
  const home = await start(t, mkdtempSync(join(scratch, "fresh-")), now, { project: true });
  await environmentsSettled(home.service);
  const root = ownClone(home.dataDir);
  rmSync(join(root, "spex.lock"));
  writeFileSync(join(root, "spex.yaml"), "format: 2\npackages:\n  acme/kit:\n    version: ^9.0.0\n");
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request");
  await home.client.expectError("session.create", { projectId: project.id }, "invalid_config", /^The global packages are not installed: No version fits every package: acme\/kit/);
});

test("environments-23, environments-60, environments-101, environments-14: a new home opens while its registry holds an answer, and a package the registry lacks waits for Update", { timeout: 180_000 }, async (t) => {
  const { now } = await publicRegistry(t);
  const holding = holdingFetch(now);
  const held = holding.hold((path) => path.endsWith("/sublang/pr"));
  let lacking = true;
  let asked = 0;
  const home = await start(t, mkdtempSync(join(scratch, "fresh-")), async (input, init) => {
    asked += 1;
    const answer = await holding.fetch(input, init);
    return lacking && new URL(String(input)).pathname.endsWith("/sublang/pr") ? Response.json({ error: { code: "not_found", message: "no such package" } }, { status: 404 }) : answer;
  }, { extra: { registryRepeatMs: REPEAT } });
  await held.reached;
  const waiting = await stateOf(home);
  assert.deepEqual([Object.keys(waiting.requests).sort(), waiting.packages, waiting.busy], [SEVEN, [], "resolving"]);
  held.release();
  await environmentsSettled(home.service);
  assert.match((await stateOf(home)).unresolved?.error ?? "", /^sublang\/pr is private or not at spex\.sublang\.ai/);
  // The read above resolves once more on its own (environments-26).
  await environmentsSettled(home.service);
  const before = asked;
  await sleep(5 * REPEAT);
  assert.equal(asked, before);
  lacking = false;
  await home.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
  assert.deepEqual(installed(home.dataDir), SEVEN);
});

test("environments-23, environments-14, environments-102: an installation says what replaces sublang/playbooks, or a withdrawn release, and Update follows where it directs there", { timeout: 240_000 }, async (t) => {
  const { registry, install, now } = await publicRegistry(t);
  await publish(registry, "acme/kit", "1.0.0", { [OLD]: "^1.0.0" });
  await publish(registry, "acme/tool", "1.0.0");
  const from = async (packages: string): Promise<[string, string]> => files(await oldHome(install, packages));
  const old = await from(`  ${OLD}:\n    version: ^1.0.0\n`);
  const needs = await from("  acme/kit:\n    version: ^1.0.0\n");
  const tool = await from("  acme/tool:\n    version: ^1.0.0\n");
  const home = await start(t, await oldHome(install, "  sublang/code:\n    version: ^1.0.0\n"), now, { project: true });
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  await environmentsSettled(home.service);
  const inProject = (name: string): string => join(home.projectDir, name);
  const place = async ([yaml, lock]: [string, string | null]): Promise<void> => {
    writeFileSync(inProject("spex.yaml"), yaml);
    if (lock === null) rmSync(inProject("spex.lock"), { force: true });
    else writeFileSync(inProject("spex.lock"), lock);
  };

  // A project is told to drop the request, or what requires the package.
  await place([old[0], null]);
  const remove = "sublang/playbooks is not at spex.sublang.ai — remove it from spex.yaml";
  assert.equal(await home.client.expectError("environment.resolve", { repository: project.id, wait: true }, "invalid_request"), remove);
  assert.deepEqual((await stateOf(home, project.id)).unresolved, { error: remove });
  assert.deepEqual([readFileSync(inProject("spex.yaml"), "utf8"), existsSync(inProject("spex.lock"))], [old[0], false]);
  for (const { pair, says } of [
    { pair: old, says: "sublang/playbooks 1.0.0 is not at spex.sublang.ai — remove it from spex.yaml" },
    { pair: needs, says: "sublang/playbooks 1.0.0, required by acme/kit, is not at spex.sublang.ai — remove or change acme/kit" },
  ]) {
    await place(pair);
    assert.equal(await home.client.expectError("environment.install", { repository: project.id, wait: true }, "invalid_request"), says);
    const state = await stateOf(home, project.id);
    assert.deepEqual([state.error, state.refused], [says, undefined]);
    assert.deepEqual([readFileSync(inProject("spex.yaml"), "utf8"), readFileSync(inProject("spex.lock"), "utf8")], pair);
  }

  // The global environment's old request arrives by a sync.
  const bare = bareRepo();
  await connect(home, bare);
  assert.equal((await home.client.sync(OWN_KEY)).sync.phase, "done");
  await peerPush(peerClone(bare), (dir) => { writeFileSync(join(dir, "spex.yaml"), old[0]); writeFileSync(join(dir, "spex.lock"), old[1]); });
  assert.equal((await home.client.sync(OWN_KEY)).sync.phase, "done");
  const arrived = await until(home, OWN_KEY, (state) => state.error !== null);
  assert.deepEqual([arrived.error, arrived.refused, arrived.unresolved], ["sublang/playbooks 1.0.0 is not at spex.sublang.ai — Update installs the packages that replace it", undefined, undefined]);
  await home.client.expectError("session.create", { projectId: project.id }, "invalid_config",
    /^The global packages are not installed: sublang\/playbooks 1\.0\.0 is not at spex\.sublang\.ai$/);
  assert.deepEqual(files(home.dataDir), old);
  await home.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
  assert.deepEqual([requestsOf(home.dataDir), installed(home.dataDir)], [REPLACED, SEVEN]);

  // A release withdrawn since it was locked, in either environment.
  registry.script.suppress("acme/tool", "1.0.0");
  await publish(registry, "acme/tool", "1.0.1");
  await place(tool);
  const root = ownClone(home.dataDir);
  writeFileSync(join(root, "spex.yaml"), tool[0]);
  writeFileSync(join(root, "spex.lock"), tool[1]);
  for (const repository of [project.id, OWN_KEY]) {
    const says = "acme/tool is withdrawn at spex.sublang.ai — Update picks another version";
    assert.equal(await home.client.expectError("environment.install", { repository, wait: true }, "invalid_request"), says);
    const state = await stateOf(home, repository);
    assert.deepEqual([state.error, state.refused], [says, undefined]);
    if (repository === OWN_KEY) {
      await home.client.expectError("session.create", { projectId: project.id }, "invalid_config",
        /^The global packages are not installed: acme\/tool is withdrawn at spex\.sublang\.ai$/);
    }
    await home.client.expectOk("environment.resolve", { repository, wait: true });
    const after = await stateOf(home, repository);
    assert.deepEqual([after.error, after.packages.map((pkg) => [pkg.version, pkg.installed])], [null, [["1.0.1", true]]]);
  }
});

test("environments-23, environments-102, environments-14, core-service-77, core-service-92: a home whose registry cannot be reached at start keeps sublang/playbooks and the conversation begun on it until Update, which puts the seven in place although another package fails", { timeout: 180_000 }, async (t) => {
  const { registry, install, now } = await publicRegistry(t);
  await publish(registry, "acme/kit", "1.0.0");
  await publish(registry, "hidden/notes", "1.0.0");
  const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n  acme/kit:\n    version: ^1.0.0\n  hidden/notes:\n    version: ^1.0.0\n`);
  await publish(registry, "acme/kit", "1.1.0");
  registry.script.setPrivate("hidden", []);
  const before = files(dataDir);
  const locked = lockOf(dataDir);

  let answers = false;
  const home = await start(t, dataDir, (input, init) => answers ? now(input, init) : unreachable(input, init), { project: true, extra: { registryRepeatMs: REPEAT } });
  await environmentsSettled(home.service);
  assert.deepEqual(files(dataDir), before, "neither file changed");
  const kept = await stateOf(home);
  assert.match(kept.unresolved?.error ?? "", /could not be reached/);
  assert.match(kept.unresolved?.error ?? "", KEEPS);
  assert.equal(kept.stale, null);
  const running = await playbooksOf(home);
  assert.equal(running.length, 7, JSON.stringify(running));
  // An installation from the standing lock is another kind of success.
  await home.client.expectOk("environment.install", { repository: OWN_KEY, wait: true });
  assert.match((await stateOf(home)).unresolved?.error ?? "", KEEPS);

  // The registry answers again: nothing but the reader's act moves it.
  answers = true;
  await sleep(5 * REPEAT);
  assert.deepEqual(files(dataDir), before, "nor does the repeated attempt's interval");
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  const session = await runTurn(home, project.id, "First message");
  const bare = bareRepo();
  await connect(home, bare);
  assert.equal((await home.client.sync(OWN_KEY)).sync.phase, "done");
  await peerPush(peerClone(bare), (dir) => appendFileSync(join(dir, "config", "playbook.config.yaml"), "# from another device\n"));
  assert.equal((await home.client.sync(OWN_KEY)).sync.phase, "done");
  await environmentsSettled(home.service);
  assert.deepEqual(files(dataDir), before, "a sync replaces nothing");
  await runTurn(home, project.id, "Second message", session);

  await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request", /hidden\/notes/);
  const kit = { "acme/kit": CARET, "hidden/notes": CARET };
  assert.deepEqual(requestsOf(dataDir), { ...REPLACED, ...kit });
  for (const name of Object.keys(kit)) assert.deepEqual(lockOf(dataDir).packages[name], locked.packages[name], `${name} stays as locked`);
  assert.deepEqual(installed(dataDir), [...SEVEN, ...Object.keys(kit)].sort());
  const moved = await stateOf(home);
  assert.equal(moved.stale, null);
  assert.match(moved.unresolved?.error ?? "", /hidden\/notes/, "the rest of the update failed");
  assert.doesNotMatch(moved.unresolved?.error ?? "", KEEPS);
  assert.deepEqual(await playbooksOf(home), running, "every role has the player it had");

  // The conversation's module left with the package it came from.
  const refusal = await home.client.expectError("turn.submit", { sessionId: session, text: "Third message" }, "invalid_config", /^The playbooks this conversation started with were replaced: .*\/code.*\. Start a new conversation; this one stays readable\.$/);
  assert.doesNotMatch(refusal, /change them back|from changed/);
  const listed = (await home.client.expectOk("session.list", {})).find((entry) => entry.id === session)!;
  assert.deepEqual([listed.live, listed.turns, listed.continuable ?? false], [false, 2, false]);
  assert.ok((await home.client.expectOk("history.get", { sessionId: session })).records.length > 0, "it stays readable");
  await runTurn(home, project.id, "A new conversation");
});

test("environments-23, environments-102, environments-99: the next start puts the seven in place of sublang/playbooks before it admits a client, every other package, setting and binding unchanged", { timeout: 180_000 }, async (t) => {
  const { registry, install, now } = await publicRegistry(t);
  await publish(registry, "acme/kit", "1.0.0", { "sublang/inspect": "^1.0.0" });
  await publish(registry, "hidden/notes", "1.0.0");
  const mine = await repositoryOf("decide");
  const kit = `  acme/kit:\n    version: ^1.0.0 # mine\n  hidden/notes:\n    version: ^1.0.0\n  sublang/decide:\n    git: ${mine}\n    rev: HEAD\n`;
  const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n    alias:\n      playbooks/code: my-code\n      playbooks/inspect: my-inspect\n${kit}`);
  await publish(registry, "acme/kit", "1.1.0");
  await publish(registry, "sublang/inspect", "1.1.0");
  // What the lock holds needs neither a release still offered nor its Git.
  registry.script.yank("sublang/inspect", "1.0.0");
  rmSync(mine, { recursive: true });
  registry.script.setPrivate("hidden", []);
  const before = lockOf(dataDir);
  mkdirSync(join(ownClone(dataDir), "config"), { recursive: true });
  const configPath = join(ownClone(dataDir), "config", "playbook.config.yaml");
  writeFileSync(configPath, "captain:\n  adapter: claude\n  model: claude-test\nplayers:\n  mine:\n    adapter: claude\n    model: claude-test\nplaybooks:\n  code:\n    roles:\n      coder: mine\n");
  const config = readFileSync(configPath);

  // Asked for one after another, neither the packages nor their files
  // would ever be answered.
  const home = await start(t, dataDir, together(together(now, /\/packages\/sublang\/[a-z]+$/, 6), /\/packages\/sublang\/[a-z]+\/1\.0\.0\/download$/, 5));
  // Read at once: a start returns when it admits clients.
  assert.deepEqual(requestsOf(dataDir), { ...REPLACED, "sublang/code": { ...CARET, alias: { "playbooks/code": "my-code" } }, "sublang/inspect": { ...CARET, alias: { "playbooks/inspect": "my-inspect" } }, "acme/kit": CARET, "hidden/notes": CARET, "sublang/decide": { git: mine, rev: "HEAD" } });
  assert.deepEqual(installed(dataDir), [...SEVEN, "acme/kit", "hidden/notes"].sort());
  const [text] = files(dataDir);
  assert.ok(text.startsWith(requestsText("")) && text.includes(kit), "the other settings stand as written");
  const after = lockOf(dataDir);
  for (const name of ["acme/kit", "hidden/notes", "sublang/inspect"]) assert.deepEqual(after.packages[name], before.packages[name], `${name} stays as locked`);
  assert.deepEqual(after.packages["sublang/decide"], { ...before.packages["sublang/decide"], requiredBy: ["sublang/dev"] });
  assert.deepEqual(readFileSync(configPath), config);
  assert.equal(existsSync(join(ownClone(dataDir), ".spex", "packages", "sublang", "playbooks")), false);

  await environmentsSettled(home.service);
  const state = await stateOf(home);
  assert.deepEqual([state.stale, state.error, state.unresolved, state.conflicts], [null, null, undefined, null]);
  assert.deepEqual(state.packages.find((pkg) => pkg.name === "sublang/code")?.exports, [{ name: "my-code", artifact: "code" }]);
  const code = (await home.client.expectOk("environment.playbooks", {})).own.find((row) => row.id === "code");
  assert.deepEqual([code?.runs, code?.bindings.coder?.playerId], [true, "mine"], JSON.stringify(code));
});

test("environments-23, environments-102, environments-14: a start whose registry lacks one of the seven or holds its answer admits clients within the limit and changes neither file, then or once the answer comes", { timeout: 180_000 }, async (t) => {
  const { install, now } = await publicRegistry(t);
  const lacking: typeof fetch = async (input, init) => new URL(String(input)).pathname.endsWith("/sublang/pr")
    ? Response.json({ error: { code: "not_found", message: "no such package" } }, { status: 404 }) : now(input, init);
  const holding = holdingFetch(now);
  for (const { name, registryFetch, hold, says } of [
    { name: "a release missing", registryFetch: lacking, hold: undefined, says: /sublang\/pr/ },
    { name: "a resolution held", registryFetch: holding.fetch, hold: /\/packages\/sublang\/dev$/, says: /did not answer in time/ },
    { name: "a download held", registryFetch: holding.fetch, hold: /\/sublang\/dev\/1\.0\.0\/download$/, says: /did not answer in time/ },
  ]) {
    const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
    const before = files(dataDir);
    const held = hold && holding.hold((path) => hold.test(path));
    const began = Date.now();
    const home = await start(t, dataDir, registryFetch, { extra: { replacementWaitMs: 2_000 } });
    assert.ok(Date.now() - began < 10_000, `${name}: the start waited ${Date.now() - began} ms`);
    await held?.reached;
    assert.deepEqual(files(dataDir), before, name);
    held?.release();
    await environmentsSettled(home.service);
    assert.deepEqual(files(dataDir), before, `${name}, once answered`);
    const state = await stateOf(home);
    assert.match(state.unresolved?.error ?? "", says, name);
    assert.match(state.unresolved?.error ?? "", KEEPS, name);
    assert.deepEqual([state.error, state.busy, (await playbooksOf(home)).length], [null, null, 7], name);
    if (!hold) {
      await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request", KEEPS);
      assert.deepEqual(files(dataDir), before, `${name}: nor does an Update`);
    }
    await home.stop();
  }
});

test("environments-23, environments-102, core-service-147: a failed replacement names Update once on Playbooks and leaves it out of a session refusal", { timeout: 180_000 }, async (t) => {
  const { install } = await publicRegistry(t);
  for (const { registryFetch, cause } of [
    { registryFetch: unreachable, cause: /spex\.sublang\.ai could not be reached — check the connection/ },
    { registryFetch: async () => new Response("Bad Gateway", { status: 502 }), cause: /invalid error response \(502\)/ },
  ]) {
    const old = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
    const checkNotice = (notice: string) => {
      assert.match(notice, cause);
      assert.equal(notice.match(/\bUpdate\b/g)?.length, 1, notice);
      assert.doesNotMatch(notice, /\bRetry\b/);
    };
    for (const installedHere of [false, true]) {
      // Records from another computer bring neither the old files nor a cache.
      const dataDir = installedHere ? old : mkdtempSync(join(scratch, "synced-"));
      if (!installedHere) {
        mkdirSync(ownClone(dataDir), { recursive: true });
        for (const file of ["spex.yaml", "spex.lock"]) cpSync(join(ownClone(old), file), join(ownClone(dataDir), file));
      }
      const home = await start(t, dataDir, registryFetch, { project: !installedHere });
      await environmentsSettled(home.service);
      const notice = (await stateOf(home)).unresolved?.error ?? "";
      checkNotice(notice);
      if (installedHere) {
        assert.match(notice, KEEPS);
        checkNotice(await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request", KEEPS));
      } else {
        assert.match(notice, /choose Update$/);
        assert.doesNotMatch(notice, /keeps running/);
        const project = await home.client.expectOk("project.register", { path: home.projectDir });
        const refusal = await home.client.expectError("session.create", { projectId: project.id }, "invalid_config", cause);
        assert.match(refusal, /^The global packages are not installed: /);
        assert.doesNotMatch(refusal, /\b(Retry|Update)\b/);
      }
      await home.stop();
    }
  }
});

test("environments-23, environments-102, environments-99, environments-14: a kept package that requires sublang/playbooks or conflicts with one of the seven keeps a start from replacing it and is named, and Update changes that package where a release fits and else names it to remove", { timeout: 240_000 }, async (t) => {
  for (const { name, needs, says } of [
    { name: "acme/needs", needs: { [OLD]: "^1.0.0" }, says: /sublang\/playbooks, required by acme\/needs, is not at .+ remove or change acme\/needs/ },
    { name: "acme/pins", needs: { "sublang/code": "2.0.0" }, says: /acme\/pins/ },
  ]) {
    const { registry, install, now } = await publicRegistry(t);
    if (name === "acme/pins") await publish(registry, "sublang/code", "2.0.0");
    await publish(registry, name, "1.0.0", needs);
    const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n  ${name}:\n    version: ^1.0.0\n`);
    const before = files(dataDir);
    const home = await start(t, dataDir, now);
    await environmentsSettled(home.service);
    assert.deepEqual(files(dataDir), before, `${name}: a start changes neither file`);
    const refused = await stateOf(home);
    assert.ok(refused.unresolved?.error.includes(`do not fit beside ${name}.`), JSON.stringify(refused.unresolved));
    assert.equal((await playbooksOf(home)).length, 7);

    // No release fits.
    await home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "invalid_request", says);
    assert.deepEqual(files(dataDir), before, `${name}: nor does an Update that fails`);
    const failed = await stateOf(home);
    assert.ok(JSON.stringify([failed.unresolved, failed.conflicts]).includes(name), JSON.stringify(failed.unresolved));
    assert.ok(!failed.unresolved?.refused?.includes(OLD));

    if (name === "acme/needs") {
      // Its removal lets the seven in.
      await home.client.expectOk("environment.remove", { repository: OWN_KEY, name, wait: true });
      assert.deepEqual(requestsOf(dataDir), REPLACED);
    } else {
      // A newer release that fits does too.
      await publish(registry, name, "1.1.0", { "sublang/code": "^1.0.0" });
      await home.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
      assert.deepEqual(requestsOf(dataDir), { ...REPLACED, [name]: CARET });
      assert.ok(files(dataDir)[1].includes("1.1.0"));
    }
    const state = await stateOf(home);
    assert.deepEqual([state.unresolved, state.conflicts, state.error, state.stale], [undefined, null, null, null]);
    assert.deepEqual(installed(dataDir), Object.keys(requestsOf(dataDir)).sort());
    await home.stop();
  }
});

test("environments-23, environments-99: without a current lock the next resolution writes the seven with their lock, and one that fails writes neither file", { timeout: 180_000 }, async (t) => {
  const { registry, install, now } = await publicRegistry(t);
  await publish(registry, "acme/kit", "1.0.0");
  const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n    alias:\n      playbooks/inspect: old-inspect\n  sublang/inspect:\n    version: 1.0.0\n`);
  // No lock: the start resolves, and what it writes comes together.
  const [yaml] = files(dataDir);
  rmSync(join(ownClone(dataDir), "spex.lock"));
  let answers = false;
  const registryFetch: typeof fetch = (input, init) => answers ? now(input, init) : unreachable(input, init);
  let home = await start(t, dataDir, registryFetch);
  await environmentsSettled(home.service);
  assert.equal(readFileSync(join(ownClone(dataDir), "spex.yaml"), "utf8"), yaml);
  assert.equal(existsSync(join(ownClone(dataDir), "spex.lock")), false);
  assert.match((await stateOf(home)).unresolved?.error ?? "", /could not be reached/);
  await home.stop();
  answers = true;
  home = await start(t, dataDir, registryFetch);
  await environmentsSettled(home.service);
  assert.deepEqual(requestsOf(dataDir), { ...REPLACED, "sublang/inspect": { version: "1.0.0" } }, "a request already held stays as written");
  assert.deepEqual(installed(dataDir), SEVEN);
  await home.stop();

  // Stale: the resolution an Add begins.
  const stale = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
  answers = false;
  home = await start(t, stale, registryFetch);
  await environmentsSettled(home.service);
  await home.client.expectError("environment.request", { repository: OWN_KEY, name: "acme/kit", request: { kind: "registry", version: "^1.0.0" }, wait: true }, "invalid_request", /could not be reached/);
  assert.deepEqual(requestsOf(stale), { [OLD]: CARET, "acme/kit": CARET }, "only the request asked for");
  answers = true;
  await home.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
  assert.deepEqual(requestsOf(stale), { ...REPLACED, "acme/kit": CARET });
  assert.deepEqual(installed(stale), ["acme/kit", ...SEVEN].sort());
});

test("environments-23, environments-99, environments-102: an edit made during a replacement stays, and a request for sublang/playbooks by path or Git, or a project's, stays as written", { timeout: 180_000 }, async (t) => {
  const { install, now } = await publicRegistry(t);
  const dataDir = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
  const installedHome = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
  const holding = holdingFetch(now);
  let answers = false;
  const home = await start(t, dataDir, (input, init) => answers ? holding.fetch(input, init) : unreachable(input, init), { project: true });
  await environmentsSettled(home.service);
  answers = true;
  const held = holding.hold((path) => path.endsWith("/sublang/dev"));
  const update = home.client.expectError("environment.resolve", { repository: OWN_KEY, wait: true }, "conflict");
  await held.reached;
  appendFileSync(join(ownClone(dataDir), "spex.yaml"), "# an edit\n");
  const edited = files(dataDir);
  held.release();
  await update;
  await environmentsSettled(home.service);
  assert.deepEqual(files(dataDir), edited);

  // One made during a start's wait leaves nothing to report but itself.
  const waiting = await oldHome(install, `  ${OLD}:\n    version: ^1.0.0\n`);
  const slow = holding.hold((path) => path.endsWith("/sublang/dev"));
  const starting = start(t, waiting, holding.fetch, { extra: { replacementWaitMs: 2_000 } });
  await slow.reached;
  appendFileSync(join(ownClone(waiting), "spex.yaml"), "# an edit\n");
  const [text, lock] = files(waiting);
  const late = await starting;
  slow.release();
  await environmentsSettled(late.service);
  assert.deepEqual(files(waiting), [text, lock]);
  const state = await stateOf(late);
  assert.equal(state.unresolved, undefined);
  assert.ok(state.stale);
  await late.stop();

  // A project's request is the project's own file, with a lock or none.
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  await environmentsSettled(home.service);
  const theirs = requestsText(`  ${OLD}:\n    version: ^1.0.0\n`);
  writeFileSync(join(home.projectDir, "spex.yaml"), theirs);
  await home.client.expectError("environment.resolve", { repository: project.id, wait: true }, "invalid_request", /sublang\/playbooks/);
  assert.equal(readFileSync(join(home.projectDir, "spex.yaml"), "utf8"), theirs);
  for (const file of ["spex.yaml", "spex.lock"]) writeFileSync(join(home.projectDir, file), readFileSync(join(ownClone(installedHome), file)));
  await home.client.expectError("environment.resolve", { repository: project.id, wait: true }, "invalid_request", /sublang\/playbooks/);
  for (const file of ["spex.yaml", "spex.lock"]) assert.deepEqual(readFileSync(join(home.projectDir, file)), readFileSync(join(ownClone(installedHome), file)), file);
  await home.stop();

  for (const source of ["path", "git"] as const) {
    const custom = mkdtempSync(join(scratch, "custom-home-"));
    const root = ownClone(custom);
    const folder = await repositoryOf("playbooks");
    mkdirSync(join(root, "mine"), { recursive: true });
    if (source === "path") cpSync(folder, join(root, "mine", "playbooks"), { recursive: true, filter: (from) => !from.includes(".git") });
    const text = requestsText(`  ${OLD}:\n${source === "path" ? "    path: mine/playbooks\n" : `    git: ${folder}\n    rev: HEAD\n`}`);
    writeFileSync(join(root, "spex.yaml"), text);
    let own = await start(t, custom, now);
    await environmentsSettled(own.service);
    assert.deepEqual([files(custom)[0], (await stateOf(own)).packages.map((pkg) => [pkg.name, pkg.installed])], [text, [[OLD, true]]], source);
    const locked = files(custom);
    await own.stop();
    own = await start(t, custom, now);
    await own.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
    assert.deepEqual(files(custom), locked, source);
    await own.stop();
  }
});

test("environments-23, core-service-77, environments-60, environments-9, core-service-92: an update runs whole without a restart in a new, a reopened and a never-used session, and a turn already running ends on the release it began with", { timeout: 180_000 }, async (t) => {
  const { registry, now } = await publicRegistry(t);
  await publishInspect(registry, "1.1.0");
  const { imports, stats } = fakeAdapterImports({
    rules: [
      { match: "Pick exactly one declared", response: { result: '{"guard":"completed","status":"complete"}' } },
      { match: "\nruntime ", response: { result: "Seen." } },
    ],
    fallback: { result: "Done." },
  });
  // Inspector's call waits while a step holds it.
  let hold: { reached(): void; released: Promise<void> } | undefined;
  const claude = imports.claude!;
  const held = { ...imports, claude: async () => {
    const Adapter = await claude();
    return class extends Adapter {
      async *run(...args: Parameters<InstanceType<typeof Adapter>["run"]>) {
        if (hold && args[0].includes("\nruntime ")) { hold.reached(); await hold.released; }
        yield* super.run(...args);
      }
    };
  } };
  const home = await start(t, mkdtempSync(join(scratch, "update-")), now, { project: true, extra: { captainFactory: undefined, adapterImports: held } });
  await environmentsSettled(home.service);
  assert.deepEqual(installed(home.dataDir), SEVEN);
  const project = await home.client.expectOk("project.register", { path: home.projectDir });
  /** Run the playbook in a session; `ran` names the release each file
   * of the run belonged to, as the agents' prompts carry them. */
  const inspect = async (session?: string): Promise<{ session: string; ran: Record<string, string[]> }> => {
    const from = stats.runs.length;
    const id = await runTurn(home, project.id, "/inspect the page", session);
    const prompts = stats.runs.slice(from).map((call) => call.prompt).join("\n");
    return { session: id, ran: Object.fromEntries(["machine", "runtime", "registry"].map((part) =>
      [part, [...new Set([...prompts.matchAll(new RegExp(`${part} (\\d+\\.\\d+\\.\\d+)`, "g"))].map((match) => match[1]!))]])) };
  };
  const all = (version: string) => ({ machine: [version], runtime: [version], registry: [version] });
  const update = async (version: string, release?: Parameters<typeof publishInspect>[2]): Promise<void> => {
    await publishInspect(registry, version, release);
    await home.client.expectOk("environment.resolve", { repository: OWN_KEY, wait: true });
    await environmentsSettled(home.service);
    assert.equal((await stateOf(home)).packages.find((pkg) => pkg.name === "sublang/inspect")?.version, version);
  };

  const first = await inspect();
  assert.deepEqual(first.ran, all("1.1.0"));

  let release!: () => void;
  const reached = new Promise<void>((resolve) => { hold = { reached: resolve, released: new Promise((open) => { release = open; }) }; });
  t.after(() => release());
  const running = inspect();
  await reached;
  await update("1.2.0");
  release();
  hold = undefined;
  assert.deepEqual((await running).ran, all("1.1.0"), "the turn already running");
  assert.deepEqual((await inspect()).ran, all("1.2.0"), "a new session");
  assert.deepEqual((await inspect(first.session)).ran, all("1.2.0"), "a reopened session");

  // The usual fix leaves the registry module's bytes as they were.
  const unused = await home.client.expectOk("session.create", { projectId: project.id });
  await update("1.3.0", { registryModule: "1.2.0" });
  assert.deepEqual((await inspect(unused.id)).ran, { ...all("1.3.0"), registry: ["1.2.0"] }, "a session created before the update and first used after it");

  await update("1.4.0", { intent: "study" });
  assert.deepEqual((await inspect()).ran, all("1.4.0"), "a new session on a changed definition");
});
