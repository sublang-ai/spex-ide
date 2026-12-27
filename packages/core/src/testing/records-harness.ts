// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Real cores on scratch homes, their records syncing with local bare
// repositories. Each file owns its scratch and cores.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { WebSocket } from "ws";
import { parse as parseYaml } from "yaml";
import { CoreService, type CoreServiceOptions } from "../service.js";
import type { RecordsStepEvent } from "../records.js";
import { SPEX_BRANCH } from "../storage-git.js";
import { sessionsRead } from "./session-listing.js";
import { fakeAdapterImports } from "./fake-adapter.js";
import { createScriptedCaptain } from "./scripted-captain.js";
import { seedHistorySession } from "./demo.js";
import { startStandinHost, type StandinHost, type StandinPerson } from "./standin-host.js";
import type { StandinRegistry } from "@sublang/spex/testing";
import { removeTree } from "@sublang/spex/files";
import type { LineSpawner } from "../compile.js";
import type { Command, CommandResults, RecordsState, RecordsStateMessage, RepositoryState, ServerMessage } from "../protocol.js";
import { startCoreWithPlaybooks, startFreshCore, type DefaultPlaybooks } from "./default-playbooks.js";

/** The records repository's branch as a clone last saw it. */
export { RECORDS_REF } from "../records-git.js";

/** Pin the real root before copying the files it binds. The held turn
 * may still append; lines past the root's bound are a readable tail, so
 * newer segments cannot invalidate this prefix (DR-254). */
export function copySessionSnapshot(source: string, destination: string, id: string): void {
  assert.ok(existsSync(join(source, `${id}.json`)), "the running session has a root");
  const root = readFileSync(join(source, `${id}.json`));
  const privateDirectory = (path: string) => {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    chmodSync(path, 0o700);
  };
  const privateFile = (path: string, bytes: Buffer) => {
    writeFileSync(path, bytes, { mode: 0o600 });
    chmodSync(path, 0o600);
  };
  const copyDirectory = (relative: string) => {
    privateDirectory(join(destination, relative));
    for (const entry of readdirSync(join(source, relative), { withFileTypes: true })) {
      // A write's temporary file is not persisted evidence.
      if (/^\.[0-9a-f-]{36}\.tmp$/.test(entry.name)) continue;
      const child = join(relative, entry.name);
      if (entry.isDirectory()) copyDirectory(child);
      else {
        assert.ok(entry.isFile(), "the synthetic session family contains only regular files");
        privateFile(join(destination, child), readFileSync(join(source, child)));
      }
    }
  };
  privateDirectory(destination);
  for (const name of [`${id}.replay`, `${id}.blobs`, `${id}.assets`]) {
    if (existsSync(join(source, name))) copyDirectory(name);
  }
  privateFile(join(destination, `${id}.json`), root);
}

/** The global records folder of each scratch home: a name no device user collides with. */
export const OWN = "tester";
export const OWN_KEY = `${OWN}/${OWN}-spex`;

/** The branch a project's records take in the records repository, as its
 * key names it. */
export const projectBranch = (key: string): string => `project/${key.slice(key.lastIndexOf("/") + 1, -"-spex".length).toLowerCase()}`;

/** One repository's row in the records state. */
export function repositoryOf(state: RecordsState, key: string): RepositoryState {
  const found = state.repositories.find((repository) => repository.key === key);
  if (found) return found;
  throw new Error(`no repository ${key} in ${JSON.stringify(state.repositories.map((repository) => repository.key))}`);
}

const describe = (state: RecordsState): string =>
  JSON.stringify(state.repositories.map((repository) => `${repository.key}:${JSON.stringify(repository.sync)}`));

export class Client {
  private readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  private nextId = 0;
  constructor(port: number) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/?token=test`);
    this.socket.on("message", (data) => { this.messages.push(JSON.parse(String(data)) as ServerMessage); });
  }
  async open(): Promise<void> {
    await new Promise<void>((resolveOpen, reject) => {
      if (this.socket.readyState === WebSocket.OPEN) { resolveOpen(); return; }
      this.socket.once("open", resolveOpen);
      this.socket.once("error", reject);
    });
    await this.waitFor((m) => m.type === "hello");
  }
  close(): void { this.socket.close(); }
  sendRaw(text: string): void { this.socket.send(text); }
  async command<T extends Command["type"]>(type: T, fields: Omit<Extract<Command, { type: T }>, "type" | "id">): Promise<{ ok: true; result: CommandResults[T] } | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }> {
    const id = `c${(this.nextId += 1)}`;
    this.socket.send(JSON.stringify({ type, id, ...fields }));
    const reply = await this.waitFor((m) => m.type === "reply" && m.id === id, 30_000);
    if (reply.type !== "reply") throw new Error("unreachable");
    return reply.ok ? { ok: true, result: reply.result as CommandResults[T] } : { ok: false, error: reply.error };
  }
  async expectOk<T extends Command["type"]>(type: T, fields: Omit<Extract<Command, { type: T }>, "type" | "id">): Promise<CommandResults[T]> {
    const reply = await this.command(type, fields);
    if (!reply.ok) throw new Error(`${type} failed: ${reply.error.code} ${reply.error.message}`);
    // The state-shaped replies carry the RecordsState shape (space-30).
    if (type === "records.get" || type === "records.disconnect" || type === "records.stop") assertRecordsState(reply.result as RecordsState);
    return reply.result;
  }
  async expectError<T extends Command["type"]>(type: T, fields: Omit<Extract<Command, { type: T }>, "type" | "id">, code: string, pattern?: RegExp): Promise<string> {
    const reply = await this.command(type, fields);
    assert.ok(!reply.ok, `${type} must fail ${code}`);
    assert.equal(reply.error.code, code, `${type}: ${reply.error.message}`);
    if (pattern) assert.match(reply.error.message, pattern);
    return reply.error.message;
  }
  async waitFor(check: (message: ServerMessage) => boolean, timeoutMs = 60_000): Promise<ServerMessage> {
    const start = Date.now();
    for (;;) {
      const found = this.messages.find(check);
      if (found) return found;
      if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting; got ${JSON.stringify(this.messages.slice(-12).map((m) => m.type === "records.state" ? `records.state:${describe(m.state)}` : m.type))}`);
      await sleep(10);
    }
  }
  /** The first records.state message at or after `from` matching `check`. */
  async waitRecords(from: number, check: (state: RecordsState) => boolean, timeoutMs = 60_000): Promise<RecordsState> {
    const start = Date.now();
    for (;;) {
      for (let i = from; i < this.messages.length; i += 1) {
        const message = this.messages[i];
        if (message.type !== "records.state") continue;
        assertRecordsState(message.state);
        if (check(message.state)) return message.state;
      }
      if (Date.now() - start > timeoutMs) {
        const seen = this.messages.slice(from).filter((m): m is RecordsStateMessage => m.type === "records.state").map((m) => describe(m.state));
        throw new Error(`timeout waiting for records state; saw ${seen.join(" | ")}`);
      }
      await sleep(10);
    }
  }
  /** The first state at or after `from` where one repository matches. */
  async waitRepository(from: number, key: string, check: (repository: RepositoryState) => boolean, timeoutMs = 60_000): Promise<RepositoryState> {
    const state = await this.waitRecords(from, (candidate) => {
      try { return check(repositoryOf(candidate, key)); } catch { return false; }
    }, timeoutMs);
    return repositoryOf(state, key);
  }
  /** Sync one repository — the command replies accepted at once
   * (space-29) — and wait until that repository's machine leaves running. Broadcasts coalesce, and one assembled before the command
   * took effect can arrive after it still reading the previous phase: a
   * reading that is not running settles the command only after one of
   * its own running readings, or where a read made after the reply
   * agrees the machine no longer runs. The completion watchdog covers
   * every local and transport step, unlike the per-transport test limit;
   * it shares the other records observations' bounded 60-second budget. */
  async sync(repository: string, input: Omit<Extract<Command, { type: "records.sync" }>, "type" | "id" | "repository"> = {}, timeoutMs = 60_000): Promise<RepositoryState> {
    const from = this.messages.length;
    // The core runs in this process: its steps' `since` reads this clock.
    const sent = Date.now();
    assert.deepEqual(await this.expectOk("records.sync", { repository, ...input }), { accepted: true });
    const start = Date.now();
    let ran = false;
    for (let next = from; ;) {
      for (; next < this.messages.length; next += 1) {
        const message = this.messages[next];
        if (message.type !== "records.state") continue;
        assertRecordsState(message.state);
        let row: RepositoryState;
        try { row = repositoryOf(message.state, repository); } catch { continue; }
        const { sync } = row;
        if (sync.phase === "running") { ran ||= sync.since >= sent; continue; }
        if (ran) return row;
        const fresh = await this.repository(repository);
        if (fresh.sync.phase !== "running") return fresh;
      }
      if (Date.now() - start > timeoutMs) {
        const seen = this.messages.slice(from).filter((m): m is RecordsStateMessage => m.type === "records.state").map((m) => describe(m.state));
        throw new Error(`timeout waiting for ${repository} to settle; saw ${seen.join(" | ")}`);
      }
      await sleep(10);
    }
  }
  /** Refresh, and wait for the reading's end: idle or failed. */
  async refresh(timeoutMs = 60_000): Promise<RecordsState> {
    const from = this.mark();
    const asked = Date.now();
    assert.deepEqual(await this.expectOk("records.refresh", {}), { accepted: true });
    return this.waitRecords(from, (state) => state.repository !== null && (state.repository.check.phase === "failed" || (state.repository.check.phase === "idle" && (state.repository.checkedAt ?? 0) >= asked)), timeoutMs);
  }

  /** One repository's state, read afresh. */
  async repository(key: string): Promise<RepositoryState> {
    return repositoryOf(await this.expectOk("records.get", {}), key);
  }
  mark(): number { return this.messages.length; }
}

function sleep(ms: number): Promise<void> { return new Promise((resolveSleep) => setTimeout(resolveSleep, ms)); }

/** The records state's fields (space-30). */
const STATE_KEYS = ["diagnostics", "elsewhere", "git", "home", "issues", "repositories", "repository"];

/** A row's fields (space-30). */
const ROW_KEYS = ["ahead", "behind", "branch", "checkedAt", "code", "conflicts", "folder", "incoming", "key", "lastSync", "local", "mergePending", "name", "own", "suggestedBranch", "sync", "tooLarge"];

/** Each phase's fields (space-30): those it always carries, and those
 * it may. */
const PHASE_KEYS: Record<RepositoryState["sync"]["phase"], { required: string[]; optional: string[] }> = {
  idle: { required: ["phase"], optional: [] },
  running: { required: ["cancelable", "op", "phase", "quiet", "since", "step"], optional: [] },
  choices: { required: ["phase"], optional: [] },
  unrelated: { required: ["phase"], optional: [] },
  removed: { required: ["phase"], optional: [] },
  deletions: { required: ["phase"], optional: [] },
  stopped: { required: ["cause", "guidance", "message", "op", "phase", "retry", "step"], optional: ["command"] },
  done: { required: ["at", "phase", "pushed", "received", "sent"], optional: [] },
};

/** A phase carries its own fields alone (space-30). */
function assertPhase(sync: RepositoryState["sync"]): void {
  const keys = PHASE_KEYS[sync.phase];
  assert.ok(keys, `phase ${JSON.stringify(sync)}`);
  const fields = Object.keys(sync);
  assert.ok(keys.required.every((field) => fields.includes(field)) && fields.every((field) => keys.required.includes(field) || keys.optional.includes(field)), `phase fields ${JSON.stringify(sync)}`);
}

const CHANGES = new Set(["new", "updated", "deleted"]);

/** Every string a value holds, at any depth. */
export function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(stringsOf);
  return [];
}

/** Every reply and broadcast carries the RecordsState shape (space-30). */
export function assertRecordsState(state: RecordsState): void {
  assert.deepEqual(Object.keys(state).sort(), STATE_KEYS);
  assert.ok(typeof state.home === "string" && Array.isArray(state.diagnostics));
  if (state.repository === null) assert.deepEqual(state.elsewhere, [], "nothing is read where no records repository is connected");
  else {
    assert.deepEqual(Object.keys(state.repository).sort(), ["check", "checkedAt", "url"]);
    assert.doesNotMatch(state.repository.url, /^https?:\/\/[^/]*@/, "the address carries no user");
  }
  const keys = state.repositories.map((row) => row.key);
  assert.equal(new Set(keys).size, keys.length, `every row stands once: ${JSON.stringify(keys)}`);
  assert.deepEqual(state.repositories.map((row) => row.own), state.repositories.map((_, index) => index === 0), "the global records alone come first");
  const branches = state.repositories.map((row) => row.branch).filter((branch) => branch !== null);
  assert.equal(new Set(branches).size, branches.length, "no branch has two rows");
  for (const row of state.repositories) {
    assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
    assertPhase(row.sync);
    assert.equal(typeof row.mergePending, "boolean");
    if (row.branch !== null) assert.equal(row.suggestedBranch, null, `${row.key}: a branch is offered only before a first sync`);
    if (row.own) assert.ok(row.branch === (state.repository === null ? null : SPEX_BRANCH), `the global records sync with ${row.branch}`);
    if (row.lastSync !== null) assert.deepEqual(Object.keys(row.lastSync).sort(), ["at", "received", "sent"]);
    for (const unit of [...row.local, ...row.incoming, ...row.conflicts.map((c) => c.unit)]) {
      assert.ok(typeof unit.unit === "string" && typeof unit.label === "string" && CHANGES.has(unit.change) && Array.isArray(unit.paths) && typeof unit.diff === "boolean", JSON.stringify(unit));
    }
    for (const conflict of row.conflicts) {
      assert.ok(CHANGES.has(conflict.mine.change) && CHANGES.has(conflict.remote.change), JSON.stringify(conflict));
    }
  }
}

interface Home {
  service: CoreService;
  client: Client;
  dataDir: string;
  projectDir: string;
  configPath: string;
  hooks: { beforeStep?: (event: RecordsStepEvent) => void | Promise<void> };
  stop(): Promise<void>;
}

/** The global records clone in a scratch home: under the name its
 * `home.yaml` records, once it has one. */
export function ownClone(dataDir: string): string {
  let own = OWN;
  try { own = /^own: (\S+)$/m.exec(readFileSync(join(dataDir, "home.yaml"), "utf8"))?.[1] ?? OWN; } catch { own = OWN; }
  return join(dataDir, "workspace", own, `${own}-spex`);
}

/** A project's clone in a scratch home. */
export function clonePath(dataDir: string, key: string): string {
  return join(dataDir, "workspace", ...key.split("/"));
}

/** Where a spex repository's environment stands in a scratch home
 * (environments-26): the global records clone, else the working folder
 * `home.yaml` pairs with the key, which holds a project's `spex.yaml`
 * and `spex.lock`. */
export function environmentRoot(dataDir: string, key: string): string {
  const clone = clonePath(dataDir, key);
  if (clone === ownClone(dataDir)) return clone;
  const home = parseYaml(readFileSync(join(dataDir, "home.yaml"), "utf8")) as { folders?: { path: string; repository: string }[] };
  const folder = home.folders?.find((entry) => entry.repository === key)?.path;
  assert.ok(folder, `${key} has a working folder`);
  return folder;
}

/** A scratch home's preferences file, as written. */
export const prefsOf = (dataDir: string): Record<string, unknown> =>
  (JSON.parse(readFileSync(join(dataDir, "local", "prefs.json"), "utf8")) as { prefs: Record<string, unknown> }).prefs;

export function createRecordsHarness() {
  const scratch = mkdtempSync(join(tmpdir(), "spex-records-"));
  const userHome = join(scratch, "home");
  mkdirSync(userHome, { recursive: true });

  const config = (model: string): string => `captain:
  adapter: claude
  model: ${model}
players:
  dev.coder:
    adapter: claude
    model: ${model}
playbooks:
  code:
    roles:
      coder: dev.coder
`;

  /** The test's own Git: isolated config and a fixed identity. */
  const peerEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Peer", GIT_AUTHOR_EMAIL: "peer@example.test", GIT_COMMITTER_NAME: "Peer", GIT_COMMITTER_EMAIL: "peer@example.test", LC_ALL: "C" };
  const git = (cwd: string, ...args: string[]): string => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: peerEnv, stdio: ["ignore", "pipe", "pipe"] }).trim();

  /** The core's environment: PATH, a scratch HOME, and Git configured only
   * through it — no identity by default, so the fallback engages (space-32). */
  function coreEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
    return {
      PATH: process.env.PATH ?? "",
      HOME: userHome,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "user.useConfigOnly",
      GIT_CONFIG_VALUE_0: "true",
      ...extra,
    };
  }

  function bareRepo(): string {
    const dir = mkdtempSync(join(scratch, "bare-"));
    git(dir, "init", "-q", "--bare", "-b", "spex");
    return dir;
  }

  /** The core environment of a home standing in for another device: Git
   * configured with that device's own identity. Every scratch home runs
   * on this host, so under the fallback identity (space-32) two homes
   * starting one project's spex repository within one clock second write
   * the same root commit, and their histories are one — never the
   * unrelated pair a join meets (space-13). */
  function otherDevice(name: string): Record<string, string> {
    const file = join(scratch, `${name}.gitconfig`);
    writeFileSync(file, `[user]\n\tname = ${name}\n\temail = ${name}@example.test\n`);
    return { GIT_CONFIG_GLOBAL: file };
  }

  /** A Git working folder named `name`. */
  function gitFolder(name: string): string {
    const dir = join(mkdtempSync(join(scratch, `${name}-`)), name);
    mkdirSync(dir);
    git(dir, "init", "-q");
    return dir;
  }

  /** A Git working folder bearing another folder's name, so the second
   * home's spex repository takes the same key and `project.json`. */
  function sameNameFolder(original: string, side: string): string {
    const dir = join(mkdtempSync(join(scratch, `${side}-`)), basename(original));
    mkdirSync(dir);
    git(dir, "init", "-q");
    return dir;
  }

  /** Add a working folder: it pairs with a local spex repository under the personal records
   * folder (storage-6); returns its key and its clone. */
  async function addFolder(home: Home, path: string): Promise<{ key: string; clone: string }> {
    const project = await home.client.expectOk("project.register", { path });
    return { key: project.id, clone: clonePath(home.dataDir, project.id) };
  }

  function sleepingSsh(): { script: string; pidFile: string } {
    const script = join(scratch, `sleep-ssh-${randomUUID().slice(0, 8)}.sh`);
    const pidFile = `${script}.pid`;
    writeFileSync(script, `#!/bin/sh\necho $$ > "${pidFile}"\nexec sleep 300\n`);
    chmodSync(script, 0o755);
    return { script, pidFile };
  }

  /** A `git` on the core's PATH that holds the first command whose
   * arguments hold `args` after `hold()` — one clone's `rev-parse
   * --git-dir`, the read the records state makes of it —
   * until `release()`, then runs the real Git: a command caught in flight.
   * With `after`, the real Git runs first and its answer is held, so the
   * core awaits a command that already read the clone. Later matching
   * commands run at once. With `skipFirst`, the first match after
   * `hold()` runs normally and the second is held. */
  function holdingGit(args: string, options: { after?: boolean; skipFirst?: boolean; log?: string } = {}): { path: string; hold(): void; held(): Promise<string>; release(): void } {
    const dir = mkdtempSync(join(scratch, "holding-git-"));
    const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
    const hold = join(dir, "hold");
    const claimed = join(dir, "claimed");
    const held = join(dir, "held");
    const skipped = join(dir, "skipped");
    const out = join(dir, "out");
    const err = join(dir, "err");
    // The held marker records the umask the command was spawned under.
    const wait = `umask > "${held}.tmp"; mv "${held}.tmp" "${held}"; while [ -e "${claimed}" ]; do sleep 0.05; done`;
    writeFileSync(join(dir, "git"), [
      "#!/bin/sh",
      // With `log`, every Git command's arguments, one line each.
      ...(options.log ? [`printf '%s\\n' "$*" >> "${options.log}"`] : []),
      'case " $* " in',
      `  *" ${args} "*)`,
      ...(options.skipFirst ? [`    if [ -e "${hold}" ] && mkdir "${skipped}" 2>/dev/null; then exec "${real}" "$@"; fi`] : []),
      options.after
        ? `    if mv "${hold}" "${claimed}" 2>/dev/null; then "${real}" "$@" > "${out}" 2> "${err}"; status=$?; ${wait}; cat "${out}"; cat "${err}" >&2; exit $status; fi ;;`
        : `    if mv "${hold}" "${claimed}" 2>/dev/null; then ${wait}; fi ;;`,
      "esac",
      `exec "${real}" "$@"`,
      "",
    ].join("\n"));
    chmodSync(join(dir, "git"), 0o755);
    return {
      path: `${dir}:${process.env.PATH ?? ""}`,
      hold: () => {
        if (options.skipFirst) rmSync(skipped, { recursive: true, force: true });
        writeFileSync(hold, "");
      },
      held: async () => {
        for (let i = 0; i < 400 && !existsSync(held); i += 1) await sleep(25);
        assert.ok(existsSync(held), "the command reached Git");
        return readFileSync(held, "utf8").trim();
      },
      release: () => { rmSync(hold, { force: true }); rmSync(claimed, { force: true }); },
    };
  }

  /** The pid the sleeping GIT_SSH_COMMAND wrote once Git spawned it. */
  async function sleeperPid(pidFile: string): Promise<number> {
    for (let i = 0; i < 400; i += 1) {
      if (existsSync(pidFile)) {
        const pid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10);
        if (pid > 0) return pid;
      }
      await sleep(25);
    }
    throw new Error(`the sleeping transport never started (${pidFile})`);
  }

  /** Connect a home to the bare repository `url` and wait for the global
   * records' first sync to end. */
  async function connect(home: Home, url: string): Promise<RepositoryState> {
    const own = OWN_KEY;
    const from = home.client.mark();
    assert.deepEqual(await home.client.expectOk("records.connect", { url, confirmed: true }), { status: "connected" });
    return home.client.waitRepository(from, own, (row) => row.branch !== null && row.sync.phase !== "running" && row.sync.phase !== "idle");
  }

  /** Name a records repository in the global clone's Git config, as the
   * core keeps it, for an address no connect could read. */
  function pointAt(home: Pick<Home, "dataDir">, url: string): void {
    git(ownClone(home.dataDir), "config", "remote.records.url", url);
  }

  /** A project's first sync, as the reader names its branch. */
  function firstSync(home: Home, repository: string, options: { branch?: string; existing?: boolean } = {}): Promise<RepositoryState> {
    return home.client.sync(repository, { branch: { name: options.branch ?? projectBranch(repository), existing: options.existing === true } });
  }

  /** Join a clone to a remote whose history it does not share — the
   * clone of a home with its own identity (`otherDevice`): the first
   * sync ends unrelated, the join asks for any conflict, "mine" answers
   * each. */
  async function joinRemote(home: Home, repository: string, branch?: string): Promise<RepositoryState> {
    const first = repository === OWN_KEY
      ? await home.client.sync(repository)
      : await firstSync(home, repository, { ...(branch !== undefined ? { branch } : {}), existing: true });
    assert.equal(first.sync.phase, "unrelated", JSON.stringify(first.sync));
    let joined = await home.client.sync(repository, { join: true });
    if (joined.sync.phase === "choices") {
      joined = await home.client.sync(repository, { join: true, choices: Object.fromEntries(joined.conflicts.map((c) => [c.unit.unit, "mine" as const])) });
    }
    assert.equal(joined.sync.phase, "done", JSON.stringify(joined.sync));
    return joined;
  }

  /** Compile spawner whose slc run hangs until its signal aborts. */
  function hangingCompileSpawner(): LineSpawner {
    return (_command, args, _cwd, onLine, signal) => {
      if (args[0] === "--version") { onLine("v26.0.0"); return Promise.resolve(0); }
      onLine("slc: working");
      return new Promise((_resolveRun, reject) => {
        const abort = (): void => reject(new Error("The operation was aborted"));
        if (signal?.aborted) { abort(); return; }
        signal?.addEventListener("abort", abort, { once: true });
      });
    };
  }

  const COMPILE_INPUT = {
    playbookId: "demo",
    sourceText: "# Demo\n\nA one-player demo workflow.\n",
    roles: ["helper"],
    command: "demo",
    intent: "demo workflow for tests",
    bindings: { helper: "dev.helper" },
    newPlayers: { "dev.helper": { adapter: "claude" as const } },
  };

  const hosts: StandinHost[] = [];

  /** A stand-in for a registry's sign-in service (git-host-12) at its own
   * loopback origin; `person` signs in there in place of `ada`, and
   * `registry` names a stand-in registry it relays to. */
  async function startHost(options: { displayName?: string; person?: StandinPerson; registry?: StandinRegistry } = {}): Promise<StandinHost> {
    const { registry, ...rest } = options;
    const host = await startStandinHost({ ...rest, ...(registry ? { registry: registry.url } : {}) });
    hosts.push(host);
    return host;
  }

  /** A real core on a scratch home whose configuration lies in the global
   * records repository. The home holds the default
   * playbooks installed, `playbooks` naming their form; `fresh`, which a
   * `starter` implies, leaves the environment to the core, which installs
   * it once it admits clients. Set `progressive` to observe startup before
   * the initial session listing is complete. */
  async function startHome(name: string, options: { model?: string; starter?: boolean; playbooks?: DefaultPlaybooks | "fresh"; env?: Record<string, string>; dataDir?: string; project?: boolean; progressive?: boolean; extra?: Partial<CoreServiceOptions> } = {}): Promise<Home> {
    const dataDir = options.dataDir ?? mkdtempSync(join(scratch, `${name}-`));
    const configPath = join(ownClone(dataDir), "config", "playbook.config.yaml");
    if (!options.starter && !existsSync(configPath)) { mkdirSync(join(ownClone(dataDir), "config"), { recursive: true }); writeFileSync(configPath, config(options.model ?? "claude-test")); }
    const projectDir = join(scratch, `${name}-project-${randomUUID().slice(0, 8)}`);
    if (options.project !== false) { mkdirSync(projectDir); git(projectDir, "init", "-q"); }
    const { imports } = fakeAdapterImports({
      rules: [
        { match: "route:", response: { result: '{"decision":"dispatch"}' } },
        { match: "slow:", response: { deltas: ["working"], result: "slow done", delayMs: 1_500 } },
      ],
      fallback: { deltas: ["hello ", "world"], result: "hello world" },
    });
    const captain = createScriptedCaptain(async (turn, context, session) => {
      await session.emitStatus(`◇ turn ${turn.id}`);
      await context.callCaptain(`route: ${turn.prompt}`, { visibility: "hidden" });
      await context.callPlayer("dev.coder", `${turn.prompt}`);
      await context.emitReply("Finished the scripted turn.");
    });
    const hooks: Home["hooks"] = {};
    const form = options.playbooks ?? (options.starter ? "fresh" : "fixture");
    const service = await (form === "fresh" ? startFreshCore : (settings: Parameters<typeof startCoreWithPlaybooks>[0]) => startCoreWithPlaybooks(settings, form))({
      token: "test",
      dataDir,
      own: OWN,
      adapterImports: imports,
      adapterRuntime: () => ({ usable: true }),
      captainFactory: async () => captain,
      env: coreEnv(options.env),
      home: userHome,
      watchConfig: false,
      // Real Git operations here run against local bare repositories, so
      // they must never race the transport watchdog: a loaded CI runner
      // pushed to a local path in more than half a second and the sync
      // stopped as "timeout", exactly as specified. Tests that assert the
      // watchdog itself shorten this through `extra`.
      recordsTransportTimeoutMs: 20_000,
      // A suite that wants the quiet sync asks for it.
      recordsQuietMs: null,
      recordsBeforeStep: (event) => hooks.beforeStep?.(event),
      // English whatever the machine's own language, so the core's words
      // read the same on every system (DR-078).
      systemLanguages: ["en"],
      ...(options.extra ?? {}),
    });
    const client = new Client(service.port());
    await client.open();
    if (!options.progressive) await client.waitFor(sessionsRead);
    let stopped = false;
    return {
      service, client, dataDir, projectDir, configPath, hooks,
      async stop() {
        if (stopped) return;
        stopped = true;
        client.close();
        await service.stop();
      },
    };
  }

  /** Run one scripted turn in a session and wait for the runtime's release. */
  async function runTurn(home: Home, projectId: string, text: string, sessionId?: string): Promise<string> {
    const id = sessionId ?? (await home.client.expectOk("session.create", { projectId })).id;
    const before = (await home.client.expectOk("session.list", {})).find((s) => s.id === id)?.turns ?? 0;
    await home.client.expectOk("turn.submit", { sessionId: id, text });
    await home.client.waitFor((m) => m.type === "session.state" && m.session.id === id && !m.session.live && (m.session.turns ?? 0) > before, 20_000);
    return id;
  }

  /** Every file of a directory except Git data and lease coordination, as path → bytes. */
  function snapshot(dir: string): Map<string, Buffer> {
    const out = new Map<string, Buffer>();
    const walk = (current: string): void => {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        if (entry.name === ".git" || /^\.lock|^\.lease|\.lock(?:\.|$)/.test(entry.name)) continue;
        const full = join(current, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) out.set(relative(dir, full), readFileSync(full));
      }
    };
    walk(dir);
    return out;
  }

  /** A peer working copy of one branch of the bare repository, committing
   * as plain Git. */
  function peerClone(bare: string, branch: string = SPEX_BRANCH): string {
    const dir = mkdtempSync(join(scratch, "peer-"));
    git(dir, "clone", "-q", "--branch", branch, bare, ".");
    return dir;
  }
  async function peerPush(dir: string, mutate: (dir: string) => void | Promise<void>): Promise<string> {
    const branch = git(dir, "branch", "--show-current");
    git(dir, "fetch", "-q", "origin");
    git(dir, "reset", "-q", "--hard", `origin/${branch}`);
    await mutate(dir);
    git(dir, "add", "-A", "--", ".");
    git(dir, "-c", "commit.gpgsign=false", "commit", "-q", "-m", "peer change");
    git(dir, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
    return git(dir, "rev-parse", "HEAD");
  }

  const turnRecords = (prompt: string, turnId: number, at = Date.now()): Record<string, unknown>[] => [
    { type: "turn_started", turnId, turn: { id: turnId, prompt }, timestamp: at },
    { type: "turn_finished", turnId, timestamp: at + 1 },
  ];

  /** A session another host wrote into a clone, as the playbook CLI
   * writes one (core-service-60): written through Playbook's own session
   * store apart from the clone, then its replay and its manifest copied
   * in, the manifest last, so no lease of it stands in the clone while the
   * core reads it. Its id. */
  async function writeForeignSession(clone: string, cwd: string, prompt: string): Promise<string> {
    const apart = mkdtempSync(join(scratch, "foreign-session-"));
    const id = await seedHistorySession(apart, cwd, turnRecords(prompt, 1));
    // A writer's folders are private, as Playbook makes them; a copy
    // keeps each file's mode but makes its folder under the umask.
    mkdirSync(join(clone, "sessions", `${id}.replay`), { recursive: true, mode: 0o700 });
    for (const name of readdirSync(join(apart, `${id}.replay`))) copyFileSync(join(apart, `${id}.replay`, name), join(clone, "sessions", `${id}.replay`, name));
    copyFileSync(join(apart, `${id}.json`), join(clone, "sessions", `${id}.json`));
    return id;
  }

  /** Whether the core announces the session `id` within 20 seconds. */
  const announced = (home: Home, id: string): Promise<boolean> =>
    home.client.waitFor((message) => message.type === "session.state" && message.session.id === id, 20_000).then(() => true, () => false);

  return {
    scratch, config, git, bareRepo, otherDevice, gitFolder, sameNameFolder, addFolder, sleepingSsh, holdingGit, sleep, sleeperPid, connect, pointAt, firstSync, joinRemote, hangingCompileSpawner, COMPILE_INPUT, startHome, startHost, runTurn, snapshot, peerClone, peerPush, turnRecords, writeForeignSession, announced,
    dispose: async () => {
      await Promise.all(hosts.map((host) => host.close()));
      // Its clones and bare repositories hold Git's read-only objects.
      removeTree(scratch);
    },
  };
}
