// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Projects as working folders paired with their records (projects-9,
// projects-10, projects-21, projects-40): removal forgets the pair and
// deletes the clone, asking a second confirmation while the clone holds
// a unit its branch of the records repository does not, as last fetched
// or pushed — every unit of a local-only one — and leaves the working
// folder exactly as it was and that branch unchanged.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { requestsDigest, serializeLock } from "@sublang/spex/environment";
import { WebSocket } from "ws";

import { sessionsRead } from "./testing/session-listing.js";
import { CoreService } from "./service.js";
import { fakeAdapterImports } from "./testing/fake-adapter.js";
import { createScriptedCaptain } from "./testing/scripted-captain.js";
import { scratchDir } from "./testing/scratch.js";
import { createRecordsHarness, projectBranch, repositoryOf } from "./testing/records-harness.js";
import type { Command, CommandResults, ServerMessage } from "./protocol.js";
import { startCoreWithPlaybooks } from "./testing/default-playbooks.js";

const fixture = createRecordsHarness();
test.after(() => fixture.dispose());

const CONFIG = `captain:
  adapter: claude
  model: claude-test
players:
  dev.coder:
    adapter: claude
    model: claude-test
playbooks:
  code:
    roles:
      coder: dev.coder
`;

const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@example.test" };
const git = (cwd: string, ...args: string[]): string => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: gitEnv, stdio: ["ignore", "pipe", "pipe"] }).trim();

class Client {
  private readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  private nextId = 0;
  constructor(port: number) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/?token=test`);
    this.socket.on("message", (data) => { this.messages.push(JSON.parse(String(data)) as ServerMessage); });
  }
  open(): Promise<void> { return new Promise((resolveOpen, reject) => { this.socket.once("open", () => resolveOpen()); this.socket.once("error", reject); }); }
  close(): void { this.socket.close(); }
  async command<T extends Command["type"]>(type: T, fields: Omit<Extract<Command, { type: T }>, "type" | "id">): Promise<{ ok: true; result: CommandResults[T] } | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }> {
    const id = `c${(this.nextId += 1)}`;
    this.socket.send(JSON.stringify({ type, id, ...fields }));
    for (let i = 0; i < 3000; i += 1) {
      const reply = this.messages.find((m) => m.type === "reply" && m.id === id);
      if (reply?.type === "reply") return reply.ok ? { ok: true, result: reply.result as CommandResults[T] } : { ok: false, error: reply.error };
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`${type}: no reply`);
  }
  async ok<T extends Command["type"]>(type: T, fields: Omit<Extract<Command, { type: T }>, "type" | "id">): Promise<CommandResults[T]> {
    const reply = await this.command(type, fields);
    if (!reply.ok) throw new Error(`${type}: ${reply.error.code} ${reply.error.message}`);
    return reply.result;
  }
  async until(check: (message: ServerMessage) => boolean, timeoutMs = 20_000): Promise<void> {
    const start = Date.now();
    while (!this.messages.some(check)) {
      if (Date.now() - start > timeoutMs) throw new Error("timeout");
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

/** Every file of a folder with its bytes and mode, `.git` included —
 * except what Git's own background maintenance creates and removes
 * meanwhile: its `maintenance.lock`, and any file gone by the time it
 * is read. */
function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === "maintenance.lock") continue;
      const full = join(current, entry.name);
      if (entry.isSymbolicLink()) out.set(relative(dir, full), `link:${readlinkSync(full)}`);
      else if (entry.isDirectory()) walk(full);
      else {
        try {
          out.set(relative(dir, full), `${statSync(full).mode}:${readFileSync(full).toString("base64")}`);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
    }
  };
  walk(dir);
  return out;
}

async function boot(dataDir: string, home: string): Promise<{ service: CoreService; client: Client }> {
  const { imports } = fakeAdapterImports({ rules: [{ match: "route:", response: { result: '{"decision":"dispatch"}' } }], fallback: { result: "done" } });
  const captain = createScriptedCaptain(async (turn, context) => {
    await context.callPlayer("dev.coder", turn.prompt);
    await context.emitReply("Finished.");
  });
  const env = { PATH: process.env.PATH ?? "", HOME: home, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const service = await startCoreWithPlaybooks({
    token: "test", dataDir, own: "tester", env, home, adapterImports: imports, adapterRuntime: () => ({ usable: true }),
    captainFactory: async () => captain, watchConfig: false, recordsTransportTimeoutMs: 20_000,
  });
  const client = new Client(service.port());
  await client.open();
  return { service, client };
}

test("projects-17: register a Git root, read its local status, refuse invalid folders, and rebind an unpaired clone", async (t) => {
  const scratch = scratchDir("spex-project-register-");
  const dataDir = join(scratch, "records");
  const accountHome = join(scratch, "user");
  mkdirSync(join(accountHome, ".claude"), { recursive: true });
  const config = join(dataDir, "workspace", "tester", "tester-spex", "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "playbook.config.yaml"), CONFIG);

  const folder = join(scratch, "fixture");
  const upstream = join(scratch, "upstream");
  mkdirSync(folder);
  mkdirSync(upstream);
  git(folder, "init", "-q", "-b", "feature");
  git(folder, "commit", "--allow-empty", "-qm", "Initial");
  git(upstream, "init", "-q", "--bare");
  git(folder, "remote", "add", "origin", upstream);
  git(folder, "push", "-u", "origin", "feature");
  const peer = join(scratch, "peer");
  git(scratch, "clone", "-q", "-b", "feature", upstream, peer);
  git(peer, "commit", "--allow-empty", "-qm", "Peer change");
  git(peer, "push");
  git(folder, "fetch");
  git(folder, "commit", "--allow-empty", "-qm", "Local change");
  // An unreachable upstream proves the status uses only the local tracking ref.
  const offline = join(scratch, "offline");
  git(folder, "remote", "set-url", "origin", offline);
  writeFileSync(join(folder, "draft.md"), "Uncommitted\n");
  const nested = join(folder, "nested");
  mkdirSync(nested);

  const { service, client } = await boot(dataDir, accountHome);
  t.after(async () => { client.close(); await service.stop(); });
  const project = await client.ok("project.register", { path: folder });
  assert.deepEqual([project.name, project.path], ["fixture", folder]);
  const { branch, dirty, ahead, behind } = await client.ok("project.status", { projectId: project.id });
  assert.deepEqual({ branch, dirty, ahead, behind }, { branch: "feature", dirty: true, ahead: 1, behind: 1 });
  assert.equal((await client.ok("project.register", { path: folder })).id, project.id);
  const duplicate = await client.command("project.create", { path: folder });
  assert.ok(!duplicate.ok);
  assert.equal(duplicate.error.code, "conflict");
  assert.equal(duplicate.error.details?.path, folder);
  const top = git(nested, "rev-parse", "--show-toplevel");
  for (const [path, message] of [
    [nested, `“${nested}” is inside a Git work tree. Add its top-level folder instead: “${top}”.`],
    [accountHome, `“${accountHome}” is outside a Git work tree. Use Create to start a repository there.`],
  ] as const) {
    const rejected = await client.command("project.register", { path });
    assert.ok(!rejected.ok);
    assert.equal(rejected.error.code, "invalid_request");
    assert.equal(rejected.error.message, message);
  }
  assert.ok(!existsSync(join(nested, ".git")) && !existsSync(join(accountHome, ".git")));
  const broken = join(scratch, "broken");
  mkdirSync(broken);
  writeFileSync(join(broken, ".git"), "gitdir: missing\n");
  for (const [path, diagnostic] of [
    [broken, /^fatal: (not a git repository|gitfile does not point to a valid repository):/],
    [upstream, /^fatal: this operation must be run in a work tree/],
  ] as const) {
    const rejected = await client.command("project.register", { path });
    assert.ok(!rejected.ok);
    assert.equal(rejected.error.code, "invalid_request");
    assert.equal(rejected.error.message, `Git could not inspect “${path}” as a project folder. Choose the top-level folder of a Git work tree.`);
    assert.match(String(rejected.error.details?.output), diagnostic);
  }
  assert.deepEqual((await client.ok("project.list", {})).map((entry) => entry.id), [project.id]);

  await client.ok("language.set", { language: "zh" });
  const localized = await client.command("project.register", { path: nested });
  assert.ok(!localized.ok);
  assert.equal(localized.error.message, `“${nested}”位于 Git 工作树内。请添加其顶层文件夹“${top}”。`);
  await client.ok("language.set", { language: "en" });

  const homeFile = join(dataDir, "home.yaml");
  const home = parseYaml(readFileSync(homeFile, "utf8")) as { folders: { repository: string }[] };
  home.folders = home.folders.filter((pair) => pair.repository !== project.id);
  writeFileSync(homeFile, stringifyYaml(home));
  const diagnostics = await client.ok("storage.diagnostics", {});
  assert.ok(diagnostics.some(({ repair }) => repair?.kind === "repository" && repair.repository === project.id));
  assert.deepEqual(await client.ok("project.list", {}), []);
  const rebound = await client.ok("project.rebind", { projectId: project.id, path: folder });
  assert.equal(rebound.id, project.id);
});

test("storage-6, environments-11, environments-26: a folder holding a stray spex.lock and no spex.yaml is paired with spex.yaml written at its root requesting nothing, nothing in the clone, the lock left as it was and read as stale", async () => {
  const scratch = scratchDir("spex-project-stray-lock-");
  const dataDir = join(scratch, "home");
  const home = join(scratch, "user");
  mkdirSync(join(home, ".claude"), { recursive: true });
  const config = join(dataDir, "workspace", "tester", "tester-spex", "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "playbook.config.yaml"), CONFIG);
  const folder = join(scratch, "fixture");
  mkdirSync(folder);
  git(folder, "init", "-q");
  writeFileSync(join(folder, "README.md"), "# Fixture\n");
  // A lock left behind by a manifest since removed: valid, resolved from
  // requests that no longer exist, no spex.yaml beside it.
  const stray = serializeLock({ format: 2, requests: requestsDigest("format: 2\npackages: {}\n"), packages: {} });
  writeFileSync(join(folder, "spex.lock"), stray);
  git(folder, "add", "-A");
  git(folder, "-c", "commit.gpgsign=false", "commit", "-q", "-m", "fixture");

  const { service, client } = await boot(dataDir, home);
  const project = await client.ok("project.register", { path: folder });
  assert.ok(existsSync(join(folder, "spex.yaml")), "[storage-6] spex.yaml written at the folder's root, a stray lock notwithstanding");
  // The default playbooks are global: a pairing requests nothing, the
  // file naming the public registry as every new one does and no space
  // (environments-11, environments-38, DR-275).
  const manifest = parseYaml(readFileSync(join(folder, "spex.yaml"), "utf8")) as Record<string, unknown>;
  assert.deepEqual(manifest, { format: 2, registry: "https://spex.sublang.ai", packages: {} }, "[storage-6] spex.yaml requesting nothing");
  assert.ok(!existsSync(join(dataDir, "workspace", "tester", "fixture-spex", "spex.yaml")), "[environments-26] nothing of the environment in the clone");
  // The stray lock is the reader's: left as it is, read as stale against
  // the new requests for the reader to resolve, never rewritten unasked.
  let state = await client.ok("environment.get", { repository: project.id });
  for (let i = 0; i < 2400 && state.busy !== null; i += 1) {
    await new Promise((r) => setTimeout(r, 25));
    state = await client.ok("environment.get", { repository: project.id });
  }
  assert.equal(state.error, null, "the environment settles");
  assert.ok(state.stale !== null && state.stale.length > 0, "[environments-11] the stray lock reads stale against the request written");
  assert.equal(readFileSync(join(folder, "spex.lock"), "utf8"), stray, "[storage-6] the lock stands as it was");
  assert.deepEqual(state.requests, {}, "[environments-11] no default playbook requested in a project");
  client.close();
  await service.stop();
});

test("projects-21: removal deletes the clone behind a second confirm naming its one unit, and the folder stays untouched", async () => {
  const scratch = scratchDir("spex-project-removal-");
  const dataDir = join(scratch, "home");
  const home = join(scratch, "user");
  // The device has claude, so the environment exports to it (environments-8).
  mkdirSync(join(home, ".claude"), { recursive: true });
  const config = join(dataDir, "workspace", "tester", "tester-spex", "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "playbook.config.yaml"), CONFIG);
  const folder = join(scratch, "fixture");
  mkdirSync(folder);
  git(folder, "init", "-q");
  writeFileSync(join(folder, "README.md"), "# Fixture\n");
  git(folder, "add", "-A");
  git(folder, "-c", "commit.gpgsign=false", "commit", "-q", "-m", "fixture");
  // Git's exclude file with a mode of the reader's own, which the
  // exports' writes to it keep.
  chmodSync(join(folder, ".git", "info", "exclude"), 0o640);
  // The folder as it stood before Spex paired it: removal leaves it so,
  // the skills the environment exported there gone with the pair
  // (projects-9, environments-8).
  const before = snapshot(folder);

  let { service, client } = await boot(dataDir, home);
  const project = await client.ok("project.register", { path: folder });
  const clone = join(dataDir, "workspace", "tester", "fixture-spex");
  assert.ok(existsSync(clone));
  // A package the project requests, whose skills its environment exports
  // into the folder (environments-8).
  await client.ok("environment.request", { repository: project.id, name: "sublang/code", request: { kind: "registry", version: "^1.0.0" }, wait: true });
  // One session in the local-only spex repository.
  const session = await client.ok("session.create", { projectId: project.id });
  await client.ok("turn.submit", { sessionId: session.id, text: "Read the fixture" });
  await client.until((m) => m.type === "session.state" && m.session.id === session.id && !m.session.live && m.session.turns > 0);
  assert.ok(existsSync(join(folder, ".claude", "skills", "code", "SKILL.md")), "the environment exported its skills into the folder");

  // The first confirm meets what would be lost, named by count: the
  // session's unit alone, the environment standing in the working
  // folder, not the clone (storage-6, environments-26).
  const refused = await client.command("project.remove", { projectId: project.id });
  assert.ok(!refused.ok);
  assert.equal(refused.error.code, "conflict");
  assert.equal(refused.error.message, "1 record is only on this computer.");
  assert.deepEqual(refused.error.details, { units: 1 });
  assert.ok(existsSync(clone), "nothing is deleted before the second confirm");

  // The environment as the removal finds it — its two files and its
  // installed tree — stays with the folder byte for byte
  // (environments-26).
  const inSpex = ([path]: [string, string]): boolean => path === ".spex" || path.startsWith(`.spex${sep}`) || path === "spex.yaml" || path === "spex.lock" || path === ".gitattributes";
  const spexBefore = new Map([...snapshot(folder)].filter(inSpex));
  assert.ok(spexBefore.size > 1, "the installed tree stands under .spex/");

  // The second confirm removes it, announcing the session's removal.
  await client.ok("project.remove", { projectId: project.id, confirm: true });
  await client.until((m) => m.type === "session.removed" && m.sessionId === session.id);
  assert.ok(!existsSync(clone), "the clone is gone");
  assert.deepEqual(await client.ok("project.list", {}), []);

  client.close();
  await service.stop();
  ({ service, client } = await boot(dataDir, home));
  try {
    assert.deepEqual(await client.ok("project.list", {}), []);
    await client.until(sessionsRead);
    assert.deepEqual(await client.ok("session.list", {}), []);
    const file = parseYaml(readFileSync(join(dataDir, "home.yaml"), "utf8")) as { folders: unknown[] };
    assert.deepEqual(file.folders, [], "no pair for it remains");
    assert.ok(!existsSync(clone));
    // The environment's installed tree stays with the folder, its own
    // (environments-26); every other file and the Git state are as they
    // were.
    assert.equal(readFileSync(join(folder, ".spex", ".gitignore"), "utf8"), "*\n", "the environment's .spex/ stays");
    assert.deepEqual(new Map([...snapshot(folder)].filter(inSpex)), spexBefore, "the installed tree stays as it was");
    const after = new Map([...snapshot(folder)].filter((entry) => !inSpex(entry)));
    assert.deepEqual(after, before, "the working folder's files and Git state are as they were");

    // A project whose records have reached the records repository goes on
    // the first confirm alone.
    const bare = join(scratch, "records.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "spex", bare]);
    const again = await client.ok("project.register", { path: folder });
    const second = await client.ok("session.create", { projectId: again.id });
    await client.ok("turn.submit", { sessionId: second.id, text: "Read it again" });
    await client.until((m) => m.type === "session.state" && m.session.id === second.id && !m.session.live && m.session.turns > 0);
    assert.deepEqual(await client.ok("records.connect", { url: bare }), { status: "connected" });
    const from = client.messages.length;
    await client.ok("records.sync", { repository: again.id, branch: { name: projectBranch(again.id), existing: false } });
    await client.until((m) => client.messages.indexOf(m) >= from && m.type === "records.state" &&
      repositoryOf(m.state, again.id).sync.phase === "done", 30_000);
    await client.ok("project.remove", { projectId: again.id });
    assert.ok(!existsSync(join(dataDir, "workspace", "tester", "fixture-spex")));
    assert.notEqual(git(bare, "rev-parse", projectBranch(again.id)), "", "nothing in the records repository changed");
  } finally {
    client.close();
    await service.stop();
  }
});

test("projects-40, projects-9: a session the project's branch does not hold asks the second confirmation naming that one unit, deleting nothing; once synced, the project is removed on the first confirm alone, nothing in the records repository changed", async (t) => {
  const { bareRepo, gitFolder, addFolder, connect, firstSync, startHome, runTurn } = fixture;
  const home = await startHome("removal-synced", { project: false });
  t.after(() => home.stop());
  const bare = bareRepo();
  await connect(home, bare);
  const { key, clone } = await addFolder(home, gitFolder("atlas"));
  const sessionsThere = (): string[] => git(bare, "ls-tree", "-r", "--name-only", projectBranch(key), "sessions").split("\n").filter((path) => path !== "");
  const reached = await runTurn(home, key, "Note the plan");
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  assert.ok(sessionsThere().some((path) => path.startsWith(`sessions/${reached}`)), "the branch holds the session");

  // A second session's turn, synced nowhere, is the one unit counted.
  const unsent = await runTurn(home, key, "Draft the next step");
  const refused = await home.client.command("project.remove", { projectId: key });
  assert.ok(!refused.ok, "the first confirm is refused");
  assert.equal(refused.error.code, "conflict");
  assert.equal(refused.error.message, "1 record is only on this computer.");
  assert.deepEqual((refused.error as { details?: unknown }).details, { units: 1 });
  assert.ok(existsSync(join(clone, ".git")), "nothing is deleted before the second confirm");

  assert.equal((await home.client.sync(key)).sync.phase, "done");
  assert.ok(sessionsThere().some((path) => path.startsWith(`sessions/${unsent}`)), "the branch holds the second session");
  const there = git(bare, "rev-parse", projectBranch(key));
  assert.equal(await home.client.expectOk("project.remove", { projectId: key }), null);
  assert.ok(!existsSync(clone), "the clone is gone");
  assert.ok(!(await home.client.expectOk("project.list", {})).some((project) => project.id === key), "no project card for it remains");
  assert.equal(git(bare, "rev-parse", projectBranch(key)), there, "the branch stays as it was");
});

test("projects-9, projects-40: a peer's change to a unit this computer left unchanged since their last shared commit — fetched, not merged — counts that unit as reached: a unit changed here asks the second confirmation naming it alone, and without it the removal goes on the first confirm, nothing in the records repository changed", async (t) => {
  const { bareRepo, gitFolder, addFolder, connect, firstSync, startHome, peerClone, peerPush } = fixture;
  const home = await startHome("removal-incoming", { project: false });
  t.after(() => home.stop());
  const bare = bareRepo();
  await connect(home, bare);
  const { key, clone } = await addFolder(home, gitFolder("cedar"));
  writeFileSync(join(clone, "notes.md"), "as this device wrote it\n");
  assert.equal((await firstSync(home, key)).sync.phase, "done");

  // A peer rewrites the unit, and this device fetches that without
  // merging it: the clone holds it as at their last shared commit.
  await peerPush(peerClone(bare, projectBranch(key)), (dir) => { writeFileSync(join(dir, "notes.md"), "as a peer rewrote it\n"); });
  const fetched = repositoryOf(await home.client.refresh(), key);
  assert.deepEqual(fetched.incoming.map((unit) => unit.unit), ["notes.md"]);

  // A unit changed here and sent nowhere asks the second confirmation,
  // naming it alone (projects-9).
  writeFileSync(join(clone, "draft.md"), "changed here, sent nowhere\n");
  const refused = await home.client.command("project.remove", { projectId: key });
  assert.ok(!refused.ok, "the first confirm is refused");
  assert.equal(refused.error.code, "conflict");
  assert.deepEqual((refused.error as { details?: unknown }).details, { units: 1 });
  assert.ok(existsSync(join(clone, ".git")), "nothing is deleted before the second confirm");

  // Without it, the unit only the peer changed is known to stand there,
  // and the removal goes on the first confirm alone.
  rmSync(join(clone, "draft.md"));
  const there = git(bare, "rev-parse", projectBranch(key));
  assert.equal(await home.client.expectOk("project.remove", { projectId: key }), null);
  assert.ok(!existsSync(clone), "the clone is gone");
  assert.equal(git(bare, "rev-parse", projectBranch(key)), there, "the branch stays as it was");
});
