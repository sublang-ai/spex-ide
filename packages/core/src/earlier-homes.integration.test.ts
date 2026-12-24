// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Homes an earlier Spex left beside a service it synced with (storage-2,
// DR-275), opened by a real core: whatever home.yaml's format, clones
// lying under a service's folder or half moved there, and the service's
// remotes, placement files, accounts and authors read past or shown as
// they stand, none of them written, contacted or synced with.

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { clonePath, createRecordsHarness, OWN, OWN_KEY, ownClone, projectBranch, RECORDS_REF, repositoryOf } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { git, gitFolder, addFolder, bareRepo, connect, firstSync, peerClone, startHome, runTurn } = fixture;
test.after(() => fixture.dispose());

const ORIGIN = "https://spex.example";
const FOLDER = "@spex.example";
const ACCOUNT = { id: "1001", login: "ada", displayName: "Ada" };
const PLACEMENT = `format: 1\ninstance: "${ORIGIN}"\nid: "17"\n`;

type HomeFile = { format: number; device: string; folders: { path: string; repository: string }[] };

for (const format of [1, 2, 3] as const) {
  test(`storage-75, space-37: a home of format ${format} an earlier Spex synced with its service opens with every project, session and intent, its remotes and placements left alone, and syncs with the one records repository named now`, async (t) => {
    let home = await startHome(`earlier-${format}`, { project: false });
    t.after(() => home.stop());
    const { dataDir } = home;
    // `under`: its clone lies under the service's folder; `half`: moved
    // there with its pair still naming the former key; `local`: neither.
    const names = ["under", "half", "local"] as const;
    const former = {} as Record<typeof names[number], string>;
    const folders = {} as Record<typeof names[number], string>;
    const sessions = {} as Record<typeof names[number], string>;
    for (const name of names) {
      folders[name] = gitFolder(name);
      former[name] = (await addFolder(home, folders[name])).key;
      sessions[name] = await runTurn(home, former[name], `Work on ${name}`);
    }
    await home.stop();

    // What the earlier Spex left. Before format 2 no clone had moved.
    const moved = (name: typeof names[number]): boolean => format !== 1 && name !== "local";
    const keyOf = (name: typeof names[number]): string => moved(name) ? `${FOLDER}/ada/${name}-spex` : former[name];
    const current = parseYaml(readFileSync(join(dataDir, "home.yaml"), "utf8")) as HomeFile;
    for (const name of names) if (moved(name)) {
      mkdirSync(dirname(clonePath(dataDir, keyOf(name))), { recursive: true });
      renameSync(clonePath(dataDir, former[name]), clonePath(dataDir, keyOf(name)));
    }
    const recorded = current.folders.map((pair) => {
      const name = names.find((entry) => former[entry] === pair.repository)!;
      return { ...pair, repository: name === "under" ? keyOf(name) : name === "half" && moved(name) ? "ada/half-spex" : pair.repository };
    });
    writeFileSync(join(dataDir, "home.yaml"), stringifyYaml(format === 1
      ? { format, device: current.device, host: { url: ORIGIN, clientId: "spex", account: ACCOUNT }, own: OWN, folders: recorded }
      : { format, device: current.device, origin: ORIGIN,
        instances: [{ origin: ORIGIN, clientId: "spex", account: ACCOUNT, displayName: "spex.example", ...(format === 3 ? { gitOrigin: `${ORIGIN}/git` } : {}) }],
        own: OWN, folders: recorded }));
    writeFileSync(join(dataDir, "local", "credentials.yaml"), stringifyYaml({ format: 1, hosts: { [ORIGIN]: { access: "access", accessExpiresAt: Date.now() + 60_000, refresh: "refresh" } } }), { mode: 0o600 });
    const receipt = join(dataDir, "local", "migrations", randomUUID(), "receipt.json");
    mkdirSync(dirname(receipt), { recursive: true, mode: 0o700 });
    writeFileSync(receipt, JSON.stringify({ format: 1, id: randomUUID(), kind: "instances", inputs: [], steps: [], deferred: [{ from: former.local, to: `${FOLDER}/ada/local-spex` }], complete: false }), { mode: 0o600 });
    const intent = { format: 1, id: randomUUID(), text: "Plan the port", author: { login: "ada", displayName: "Ada" }, createdAt: 1 };
    const clones = Object.fromEntries([...names.map((name) => [name, clonePath(dataDir, keyOf(name))]), ["own", ownClone(dataDir)]]) as Record<typeof names[number] | "own", string>;
    mkdirSync(join(clones.under, "intents"), { recursive: true });
    writeFileSync(join(clones.under, "intents", `${intent.id}.json`), JSON.stringify(intent));
    const remote = format === 1 ? "origin" : FOLDER;
    for (const clone of Object.values(clones)) {
      git(clone, "config", `remote.${remote}.url`, `${ORIGIN}/git/ada/x.git`);
      git(clone, "config", `remote.${remote}.fetch`, `+refs/heads/*:refs/remotes/${remote}/*`);
      git(clone, "config", `remote.${remote}.spexId`, "17");
      git(clone, "config", "branch.spex.remote", remote);
      git(clone, "config", "branch.spex.merge", "refs/heads/spex");
      git(clone, "update-ref", `refs/remotes/${remote}/spex`, "HEAD");
      if (format === 1) continue;
      mkdirSync(join(clone, "placements"), { recursive: true });
      writeFileSync(join(clone, "placements", `${FOLDER}.yaml`), PLACEMENT);
    }
    const legacy = (clone: string): string[] => git(clone, "config", "--local", "--list").split("\n").filter((line) => line.startsWith("remote.") && !line.startsWith("remote.records.") || line.startsWith("branch."));
    const configs = Object.fromEntries(Object.entries(clones).map(([name, clone]) => [name, readFileSync(join(clone, ".git", "config"), "utf8")]));
    const remotes = Object.fromEntries(Object.entries(clones).map(([name, clone]) => [name, legacy(clone)]));
    const seen = Object.fromEntries(Object.entries(clones).map(([name, clone]) => [name, git(clone, "rev-parse", `refs/remotes/${remote}/spex`)]));

    // It opens with everything it held, reaching nothing.
    home = await startHome(`earlier-${format}`, { dataDir, project: false, env: { GIT_ALLOW_PROTOCOL: "file" } });
    t.after(() => home.stop());
    assert.deepEqual((await home.client.expectOk("storage.diagnostics", {})).filter((entry) => entry.blocking), []);
    const projects = await home.client.expectOk("project.list", {});
    assert.deepEqual(projects.map((project) => [project.id, project.path]).sort(), names.map((name) => [keyOf(name), folders[name]]).sort());
    const listed = await home.client.expectOk("session.list", {});
    for (const name of names) {
      assert.equal(listed.find((session) => session.id === sessions[name])?.projectId, keyOf(name));
      assert.ok((await home.client.expectOk("history.get", { sessionId: sessions[name] })).records.length > 0);
    }
    const state = await home.client.expectOk("records.get", {});
    assert.equal(state.repository, null, "the service's address names no records repository");
    for (const name of names) assert.deepEqual([repositoryOf(state, keyOf(name)).branch, repositoryOf(state, keyOf(name)).sync.phase], [null, "idle"]);
    const after = parseYaml(readFileSync(join(dataDir, "home.yaml"), "utf8")) as HomeFile;
    assert.deepEqual([after.format, after.device], [format === 1 ? 2 : format, current.device]);
    for (const [name, clone] of Object.entries(clones)) assert.equal(readFileSync(join(clone, ".git", "config"), "utf8"), configs[name], `${name}'s Git configuration stands`);

    // One records repository named, each syncs with its branch there.
    const bare = bareRepo();
    assert.equal((await connect(home, bare)).sync.phase, "done");
    for (const name of names) assert.equal((await firstSync(home, keyOf(name))).sync.phase, "done");
    assert.deepEqual(git(bare, "for-each-ref", "--format=%(refname:short)").split("\n").sort(), [...names.map((name) => projectBranch(keyOf(name))), "spex"].sort());
    for (const [name, clone] of Object.entries(clones)) {
      assert.deepEqual(legacy(clone), remotes[name], `${name}'s earlier remotes stand as they were`);
      assert.equal(git(clone, "rev-parse", `refs/remotes/${remote}/spex`), seen[name], "nor do their refs move");
      assert.equal(git(clone, "rev-parse", RECORDS_REF), git(clone, "rev-parse", "HEAD"));
      if (format !== 1) assert.equal(readFileSync(join(clone, "placements", `${FOLDER}.yaml`), "utf8"), PLACEMENT);
    }
    assert.equal(git(clones.own, "config", "--get", "remote.records.url"), bare);

    // The author an earlier Spex stored still reads; a new intent, which
    // names none, does not take the account's.
    const peer = peerClone(bare, projectBranch(keyOf("under")));
    assert.deepEqual(JSON.parse(readFileSync(join(peer, "intents", `${intent.id}.json`), "utf8")), intent);
    const edited = await home.client.expectOk("intent.edit", { intentId: intent.id, text: "Plan the port first" });
    assert.deepEqual(edited.author, intent.author);
    const queued = await home.client.expectOk("intent.queue", { projectId: keyOf("under"), text: "Written now" });
    assert.equal(queued.author, undefined);
    assert.equal("author" in JSON.parse(readFileSync(join(clones.under, "intents", `${queued.id}.json`), "utf8")), false);

    // Work goes on where each clone lies, and a removal takes it.
    await runTurn(home, keyOf("under"), "Go on", sessions.under);
    await home.client.expectOk("project.remove", { projectId: keyOf("half") });
    assert.equal(existsSync(clones.half), false);
    assert.ok(existsSync(folders.half), "its working folder stays");
    assert.equal(repositoryOf(await home.client.expectOk("records.get", {}), OWN_KEY).sync.phase, "done");
  });
}
