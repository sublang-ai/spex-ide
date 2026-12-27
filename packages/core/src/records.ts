// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader's records repository (DR-275): the one Git repository every
// spex repository on this computer syncs with, each on a branch of its
// own. Its URL stands once, as the global records clone's remote
// `records`; a project clone names only its branch. The computer's own
// Git access reaches it, and nothing here stores a credential.

import { existsSync, readdirSync, renameSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import type { StorageDiagnostic } from "./app-storage.js";
import { projectNameOf } from "./home.js";
import { i18n } from "./i18n.js";
import type { RecordsChoice, RecordsConnectReason, RecordsConnectResult, RecordsEntry, RecordsReadResult, RecordsState } from "./protocol.js";
import { classifyTransportFailure, displayRemote, failureSummary, gitCommand, publicAddress, readsAnonymously, RecordsGit, repositoryIdentity, validateRemoteUrl, type GitFailure } from "./records-git.js";
import { discardStages, ProjectOpening } from "./records-open.js";
import { recordsIn } from "./records-units.js";
import { codeInRecords, connectFirst, heldElsewhere, PROJECT_BRANCHES, RepositorySync, type RecordsHost, type RecordsOwner } from "./records-sync.js";
import { CoreError } from "./session.js";
import { prepareStorageGitFiles, SPEX_BRANCH } from "./storage-git.js";

export type { RecordsHost, RecordsStepEvent } from "./records-sync.js";

/** The global clone's remote holding the records repository's URL. */
const REMOTE = "records";

/** How long after a turn's end the quiet sync runs: a conversation's
 * next turn often follows at once. */
const QUIET_MS = 30_000;

type Check = NonNullable<RecordsState["repository"]>["check"];

/** What the header counts (space-1): unanswered repairs and notices,
 * with blocking damage always counted. Resolved findings are already
 * gone because the core stops reporting them. */
function countIssues(diagnostics: StorageDiagnostic[]): number {
  return diagnostics.filter((entry) => entry.blocking || entry.repair?.declined === undefined).length;
}

/** What begins the preference recording a dismissed repair (space-54):
 * a stored name, kept so earlier dismissals stand. */
const REPAIR_PREF = "space:repair:";

/** A records repository's URL the core accepts (space-5): one of the
 * forms it names, refused before any Git runs. */
function requireRecordsUrl(url: string): void {
  const checked = validateRemoteUrl(url, true);
  if (!checked.ok) throw new CoreError("invalid_request", checked.reason);
}

/** A transport's failure as one refusal, its details carrying the terminal
 * command that shows the cause (core-service-111). */
function transportRefusal(failure: GitFailure): CoreError {
  return new CoreError("invalid_request", failure.message, failure.command === undefined ? undefined : { command: failure.command });
}

/** The addresses a working folder's Git remotes name. */
function remotesOf(folder: string, env: NodeJS.ProcessEnv): string[] {
  if (!existsSync(folder)) return [];
  const run = new RecordsGit(folder, env).runSync(["config", "--local", "--get-regexp", "^remote\\..*\\.url$"]);
  return run.stdout.toString("utf8").split(/\r?\n/).map((line) => line.slice(line.indexOf(" ") + 1)).filter(Boolean);
}

export class RecordsManager implements RecordsOwner {
  private readonly machines = new Map<string, RepositorySync>();
  /** Reads made as a stranger, in flight. */
  private readonly strangers = new Set<AbortController>();
  /** Runs Git for the questions no one clone answers. */
  private readonly probe: RecordsGit;
  private publishing?: Promise<void>;
  private republish = false;
  /** The records repository's branches with their tips as last listed;
   * undefined before any listing. */
  private branches?: ReadonlyMap<string, string>;
  private check: Check = { phase: "idle" };
  private checkedAt: number | null = null;
  private refreshing?: Promise<void>;
  /** Projects being opened, or stopped on the way, by branch. */
  private readonly openings = new Map<string, ProjectOpening>();
  private syncingAll?: Promise<void>;
  private cancelSyncWait?: () => void;
  /** The quiet sync's running round, whether another follows it, and the
   * clones whose last turn ended too recently, each with its timer. */
  private quieting?: Promise<void>;
  private quietAgain = false;
  /** A listed clone stays here until its session exclusions are known.
   * Waiting owns no Git operation and leaves later rounds free to run. */
  private readonly quietQueue = new Map<string, string>();
  private readonly settling = new Map<string, NodeJS.Timeout>();
  /** Raised by whatever ends the rounds in progress. */
  private round = 0;
  /** Set once the core stops: nothing is read or announced after. */
  private stopping = false;

  constructor(private readonly host: RecordsHost) {
    this.probe = new RecordsGit(host.home, host.env, host.transportTimeoutMs !== undefined ? { transportTimeoutMs: host.transportTimeoutMs } : {});
  }

  /** The machine of one spex repository, made on first use. */
  private machine(key: string): RepositorySync {
    const repository = this.host.store.repository(key);
    if (!repository) {
      throw new CoreError("not_found", i18n._({
        id: "{name} is not on this computer — Refresh, then Retry",
        values: { name: projectNameOf(key) },
        comment: "Refusal: the command names the project's records that this computer does not hold; {name} names them; Refresh is the Records surface's control",
      }));
    }
    let machine = this.machines.get(key);
    if (!machine || machine.dir !== repository.dir) {
      machine = new RepositorySync(this.host, this, repository);
      this.machines.set(key, machine);
    }
    return machine;
  }

  /** Every spex repository here, the global records first. */
  private all(): RepositorySync[] {
    const machines = this.host.store.listRepositories().map(({ key }) => this.machine(key));
    return [...machines.filter((machine) => machine.own), ...machines.filter((machine) => !machine.own)];
  }

  private global(): RepositorySync { return this.machine(this.host.store.home.own()); }

  // -- the records repository ------------------------------------------------

  url(): string | null {
    return this.global().configured(`remote.${REMOTE}.url`);
  }

  syncedBy(branch: string, except: string): string | undefined {
    const other = this.all().find((machine) => machine.key !== except && !machine.own && machine.branch() === branch);
    const opening = this.openings.get(branch);
    return other ? projectNameOf(other.key) : opening?.running() ? opening.name : undefined;
  }

  branchSeen(branch: string, tip: string | null): void {
    const branches = new Map(this.branches);
    if (tip === null) branches.delete(branch); else branches.set(branch, tip);
    if (this.branches) this.branches = branches;
  }

  /** The branches a records repository holds, each with its tip. */
  private async list(url: string, quiet = false): Promise<{ branches: Map<string, string> } | { failure: GitFailure }> {
    const run = await this.probe.run(["ls-remote", "--heads", url], { transport: true, quiet });
    if (run.code !== 0) return { failure: classifyTransportFailure(run, url, gitCommand(["ls-remote", url])) };
    const branches = new Map<string, string>();
    for (const line of run.stdout.toString("utf8").split(/\r?\n/)) {
      const [tip, ref] = line.split("\t");
      if (tip && ref?.startsWith("refs/heads/")) branches.set(ref.slice("refs/heads/".length), tip);
    }
    return { branches };
  }

  /** Name the reader's records repository (space-5): its address checked
   * and the repository read, one holding a project's code or open to
   * strangers refused, a confirmation asked where its branches are not
   * Spex's or projects would be uploaded there, then every clone with a
   * branch synced at once, the global records first. A different address
   * first takes what every clone held of the former one, so nothing of it
   * is compared with the new one; both steps repeat safely. */
  async connect(url: string, confirmed: boolean): Promise<RecordsConnectResult> {
    requireRecordsUrl(url);
    this.refuseCodeRepository(url);
    const [read, open] = await this.readAsBoth(url);
    if ("failure" in read) throw transportRefusal(read.failure);
    if (open) {
      throw new CoreError("invalid_request", i18n._({
        id: "Anyone can read this repository — make it private, then Connect",
        comment: "Refusal of a records repository that is public: conversations would be open to all; Connect is the button that repeats the act",
      }));
    }
    const branches = [...read.branches.keys()];
    const changes = this.url() !== url;
    const projects = changes ? this.all().filter((machine) => !machine.own && machine.branch() !== null).length : 0;
    const reasons: RecordsConnectReason[] = [
      ...(branches.length > 0 && !branches.includes(SPEX_BRANCH) ? [{ kind: "other_content" as const, branches }] : []),
      ...(projects > 0 ? [{ kind: "uploads" as const, projects }] : []),
    ];
    if (reasons.length > 0 && !confirmed) return { status: "confirm", reasons };
    if (changes) {
      await this.quiesce();
      for (const machine of this.all()) machine.forgetRemote();
      this.setUrl(url);
    }
    this.learnt(read.branches);
    this.syncAll();
    return { status: "connected" };
  }

  /** Whether `url` is where a project's code is, however each address
   * spells it: what its records name, its folder, or a remote of that. */
  private isCodeOf(url: string, folder: string | undefined, named?: string | null): boolean {
    const asked = repositoryIdentity(url);
    return [named, folder, ...(folder ? remotesOf(folder, this.host.env) : [])]
      .some((address) => address && repositoryIdentity(address) === asked);
  }

  holdsCodeOf(key: string): boolean {
    const url = this.url();
    return url !== null && this.isCodeOf(url, this.host.store.home.folderOf(key)?.path, this.machine(key).project()?.remote);
  }

  /** Refuse to take a folder into a project while the connected records
   * repository is where its code is (space-144). */
  refuseCodeFolder(folder: string, name: string): void {
    const url = this.url();
    if (url !== null && this.isCodeOf(url, folder)) throw new CoreError("invalid_request", codeInRecords(name));
  }

  /** Records and a project's code never share a repository. */
  private refuseCodeRepository(url: string): void {
    for (const machine of this.all().filter((entry) => !entry.own)) {
      const key = machine.key;
      if (!this.isCodeOf(url, this.host.store.home.folderOf(key)?.path, machine.project()?.remote)) continue;
      throw new CoreError("invalid_request", i18n._({
        id: "This repository holds the code of {name} — create one for your records alone",
        values: { name: projectNameOf(key) },
        comment: "Refusal of a records repository that is a project's code repository; {name} is the project",
      }));
    }
  }

  /** Read a repository with this computer's access, and at the same time
   * as a stranger would; a stranger's failed read is never told. */
  private async readAsBoth(url: string): Promise<[Awaited<ReturnType<RecordsManager["list"]>>, boolean]> {
    const address = (this.host.publicAddress ?? publicAddress)(url);
    const stranger = new AbortController();
    this.strangers.add(stranger);
    try {
      return await Promise.all([
        this.list(url).then((read) => { if ("failure" in read) stranger.abort(); return read; }),
        address === null ? false : readsAnonymously(address, this.host.env, stranger.signal),
      ]);
    } finally { this.strangers.delete(stranger); }
  }

  private setUrl(url: string): void {
    const run = this.global().git.runSync(["config", "--local", `remote.${REMOTE}.url`, url]);
    if (run.code !== 0) throw new CoreError("internal", failureSummary(run.stderr));
  }

  /** Forget the records repository on this computer: its address alone,
   * nothing at the host or here deleted. */
  async disconnect(): Promise<RecordsState> {
    await this.quiesce();
    if (this.url() !== null) {
      const run = this.global().git.runSync(["config", "--local", "--remove-section", `remote.${REMOTE}`]);
      if (run.code !== 0) throw new CoreError("internal", failureSummary(run.stderr));
    }
    this.branches = undefined;
    this.check = { phase: "idle" };
    this.checkedAt = null;
    return this.announced();
  }

  /** Wait until no clone syncs or opens and no listing is read:
   * transports in flight are stopped. The turn this returns in runs before
   * another begins. */
  private async quiesce(): Promise<void> {
    const busy = (): boolean => [this.refreshing, this.syncingAll, this.quieting].some(Boolean)
      || [...this.machines.values(), ...this.openings.values()].some((work) => work.running());
    do {
      this.round += 1;
      this.quietAgain = false;
      this.quietQueue.clear();
      this.cancelSyncWait?.();
      this.probe.cancel();
      for (const opening of this.openings.values()) opening.cancel();
      await Promise.all([
        this.refreshing, this.syncingAll, this.quieting,
        ...[...this.openings.values()].map((opening) => opening.done),
        ...[...this.machines.values()].map((machine) => machine.stop()),
      ]);
    } while (busy());
    this.openings.clear();
  }

  private learnt(branches: ReadonlyMap<string, string>): void {
    this.branches = branches;
    this.check = { phase: "idle" };
    this.checkedAt = Date.now();
  }

  /** Read what the records repository holds now (space-8): one listing,
   * then a fetch of each branch here that moved. One asked while another
   * runs joins it. */
  refresh(): { accepted: true } {
    const url = this.url();
    if (url === null) throw new CoreError("invalid_request", connectFirst());
    for (const [branch, opening] of this.openings) if (!opening.running()) this.openings.delete(branch);
    this.refreshing ??= this.readRemote(url)
      .catch((error: unknown) => { console.error(`spex: refresh failed: ${error instanceof Error ? error.message : String(error)}`); })
      .finally(() => { this.refreshing = undefined; });
    return { accepted: true };
  }

  private async readRemote(url: string): Promise<void> {
    this.check = { phase: "running" };
    await this.publish();
    const read = await this.list(url);
    let failure = "failure" in read ? read.failure : undefined;
    if ("branches" in read) {
      this.learnt(read.branches);
      for (const machine of this.all()) {
        const branch = machine.branch();
        if (branch === null) continue;
        try { await machine.noteTip(url, read.branches.get(branch) ?? null); }
        catch (error) {
          failure ??= error instanceof Error && "failure" in error ? error.failure as GitFailure : undefined;
          if (!failure) throw error;
        }
      }
    }
    if (failure) {
      this.check = { phase: "failed", message: failure.message, ...(failure.command !== undefined ? { command: failure.command } : {}) };
    }
    if (this.stopping) return;
    this.host.broadcast(await this.state());
  }

  /** Projects the records repository holds and no clone here syncs with,
   * one whose opening stopped among them. */
  private elsewhere(): RecordsState["elsewhere"] {
    if (!this.branches) return [];
    const opening = [...this.openings.values()].filter((entry) => entry.running()).map((entry) => entry.branch);
    const here = new Set([...this.all().map((machine) => machine.branch()), ...opening]);
    return [...this.branches.keys()]
      .filter((branch) => branch.startsWith(PROJECT_BRANCHES) && !here.has(branch))
      .map((branch) => ({ branch, name: branch.slice(PROJECT_BRANCHES.length) }));
  }

  // -- the state (space-30) --------------------------------------------------

  /** The store's, session and migration diagnostics, marked with this
   * device's explicit answers (space-54, core-service-148). */
  storageDiagnostics(): StorageDiagnostic[] {
    return this.markDiagnostics(this.host.diagnostics());
  }

  /** The records state and the diagnostics command share the same
   * capability and acknowledgement, while retaining all of each caller's
   * findings. */
  markDiagnostics(diagnostics: StorageDiagnostic[]): StorageDiagnostic[] {
    const mark = (reported: StorageDiagnostic): StorageDiagnostic => {
      // These fields are derived now, never inherited from an earlier
      // read that waited while another command or source file changed.
      const entry = { ...reported };
      if (!entry.repair) return entry;
      entry.repair = { ...entry.repair };
      delete entry.repair.declined;
      const stored = this.host.store.getPref<{ declined?: unknown }>(REPAIR_PREF + entry.repair.key);
      const declined = stored && typeof stored.declined === "number" ? stored.declined : undefined;
      return declined === undefined ? entry : { ...entry, repair: { ...entry.repair, declined } };
    };
    return diagnostics.map(mark);
  }

  private diagnostics(): StorageDiagnostic[] {
    const reported = [
      ...this.storageDiagnostics(),
      ...[...this.machines.values()].flatMap((machine) => machine.diagnostics()),
    ];
    this.pruneAnswers(reported);
    return reported;
  }

  /** An answer naming no repair the core still reports is discarded
   * (space-54) — but never on a fold that cannot be trusted to be
   * complete: blocking damage would drop a record the next honest fold
   * still wants. The fold is read from the files at its instant. */
  private pruneAnswers(reported: StorageDiagnostic[]): void {
    if (reported.some((entry) => entry.blocking)) return;
    const standing = new Set(reported.map((entry) => entry.repair?.key).filter(Boolean) as string[]);
    for (const key of this.host.store.prefKeys(REPAIR_PREF)) {
      if (!standing.has(key.slice(REPAIR_PREF.length))) this.host.store.deletePref(key);
    }
  }

  /** Only the reader's own act settles a repair (space-54): dismissal
   * leaves its folder choice available and is a device-local preference,
   * which never syncs. Rendering never writes here. */
  async decline(repair: string, declined: boolean): Promise<RecordsState> {
    const known = this.diagnostics().some((entry) => entry.repair?.key === repair);
    if (!known) {
      throw new CoreError("invalid_request", i18n._({
        id: "no repair named {repair} stands",
        values: { repair },
        comment: "Refusal: the answer names a repair the core does not report; {repair} is its key",
      }));
    }
    if (declined) this.host.store.setPref(REPAIR_PREF + repair, { declined: Date.now() });
    else this.host.store.deletePref(REPAIR_PREF + repair);
    return this.state();
  }

  /** The records state, every repository recomputed. */
  async state(): Promise<RecordsState> {
    return this.assemble(true);
  }

  private async announced(): Promise<RecordsState> {
    const state = await this.state();
    this.host.broadcast(state);
    return state;
  }

  private async assemble(recompute: boolean): Promise<RecordsState> {
    const store = this.host.store;
    const git = await this.probe.version();
    const url = this.url();
    const repositories: RecordsState["repositories"] = [];
    // Every row is read from its clone at this instant (space-61); one
    // removed while this read waited has none.
    for (const machine of this.all()) {
      const row = await machine.state(recompute, git);
      if (store.repository(machine.key)) repositories.push(row);
    }
    // One opened while the rows were read has its own now.
    if (store.listRepositories().some(({ key }) => !repositories.some((row) => row.key === key))) return this.assemble(recompute);
    for (const [branch, opening] of this.openings) {
      // A project here syncs with the branch since: its opening is over.
      if (!opening.running() && this.syncedBy(branch, "") !== undefined) this.openings.delete(branch);
      else repositories.push(opening.row());
    }
    for (const key of [...this.machines.keys()]) if (!store.repository(key)) this.machines.delete(key);
    const checkedDiagnostics = await this.host.checkRepairs(this.diagnostics());
    // A later dismissal, Show again or source-file change must not be
    // overwritten when an older asynchronous read finishes last.
    const diagnostics = this.markDiagnostics(checkedDiagnostics);
    // Connected or disconnected meanwhile, the rows are not all of one
    // records repository.
    if (this.url() !== url) return this.assemble(recompute);
    return {
      home: resolve(this.host.home),
      git,
      repository: url === null ? null : { url: displayRemote(url), check: this.check, checkedAt: this.checkedAt },
      repositories,
      elsewhere: url === null ? [] : this.elsewhere(),
      diagnostics,
      // One number, so the header and the list cannot drift (space-1):
      // what the reader has not answered, and everything unfolded.
      issues: countIssues(diagnostics),
    };
  }

  /** Broadcast the state after one machine moved, every clone read at
   * this instant; transitions in a burst coalesce into one. */
  async publish(): Promise<void> {
    if (this.stopping) return;
    if (this.publishing) { this.republish = true; return this.publishing; }
    this.publishing = (async () => {
      try {
        do {
          this.republish = false;
          this.host.broadcast(await this.assemble(false));
        } while (this.republish);
      } finally { this.publishing = undefined; }
    })();
    return this.publishing;
  }

  // -- one spex repository ---------------------------------------------------

  async sync(key: string, input: Parameters<RepositorySync["sync"]>[0]): Promise<{ accepted: true }> {
    if (this.host.store.unread.hasProject(key)) {
      const round = this.round;
      await this.host.store.unread.waitForProject(key);
      if (round !== this.round) throw new CoreError("invalid_request", i18n._({
        id: "The records of {name} changed meanwhile — Retry",
        values: { name: projectNameOf(key) },
        comment: "Refusal: the project's records changed between Spex's read and its write; {name} is the project",
      }));
    }
    return this.machine(key).sync(input);
  }

  /** Sync the global records, then every project with a branch, one after
   * another; one that stops or asks leaves the rest to go on. One asked
   * while another runs joins it. */
  syncAll(): { accepted: true } {
    if (this.url() === null) throw new CoreError("invalid_request", connectFirst());
    this.syncingAll ??= this.syncEach()
      .catch((error: unknown) => { console.error(`spex: sync failed: ${error instanceof Error ? error.message : String(error)}`); })
      .finally(() => { this.syncingAll = undefined; });
    return { accepted: true };
  }

  private async syncEach(): Promise<void> {
    const round = this.round;
    // One the reader first syncs meanwhile runs by that act alone.
    const syncing = this.all().filter((machine) => machine.branch() !== null);
    await this.publish();
    for (const machine of syncing) {
      if (this.stopping || round !== this.round) return;
      if (machine.branch() === null) continue;
      try {
        if (this.host.store.unread.hasProject(machine.key)) {
          // Changing repository or stopping must not wait for a session.
          const cancelled = new Promise<void>((resolve) => { this.cancelSyncWait = resolve; });
          try { await Promise.race([this.host.store.unread.waitForProject(machine.key), cancelled]); }
          finally { this.cancelSyncWait = undefined; }
          if (this.stopping || round !== this.round) return;
          if (!this.host.store.repository(machine.key) || machine.branch() === null) continue;
        }
        await machine.sync({});
        await machine.finished();
        // No other clone reaches what the global records did not, and an
        // empty repository's first branch is theirs to make.
        if (machine.own && machine.unreached()) return;
      } catch (error) {
        if (!(error instanceof CoreError)) throw error;
        machine.refused(error);
        await this.publish();
      }
    }
  }

  // -- the quiet sync (DR-275) -----------------------------------------------

  /** Only the complete clone can say which session files must stay here. */
  sessionsReady(key: string): void {
    if (this.stopping) return;
    const repository = this.host.store.repository(key);
    if (repository) {
      try { prepareStorageGitFiles(repository.dir, this.host.store.untrackedSessionPaths(key)); }
      catch (error) { console.error(`spex: sync rules of ${key} not refreshed: ${String(error)}`); }
    }
    if (this.quietQueue.has(key)) this.runQuietly();
  }

  /** Begin a round: once as the core starts, and after turns and saves. Nothing
   * waits for it; one asked while another runs follows it, once. */
  syncQuietly(): void {
    if (this.stopping || this.host.quietMs === null) return;
    this.quietAgain = true;
    this.runQuietly();
  }

  private readyClone(): string | undefined {
    for (const key of this.quietQueue.keys()) if (!this.host.store.unread.hasProject(key)) return key;
    return undefined;
  }

  private runQuietly(): void {
    if (this.quieting) return;
    this.quieting = (async () => {
      const round = this.round;
      const list = this.quietAgain;
      this.quietAgain = false;
      const url = this.url();
      if (url === null) {
        this.quietQueue.clear();
        return;
      }
      if (list) await this.quietRound(url, round);
      for (let key = this.readyClone(); key !== undefined; key = this.readyClone()) {
        const listed = this.quietQueue.get(key);
        this.quietQueue.delete(key);
        if (listed !== url || !this.host.store.repository(key) || this.settling.has(key)) continue;
        const machine = this.machine(key);
        const branch = machine.branch();
        if (branch === null) continue;
        const eligible = () => round === this.round && !this.settling.has(machine.key);
        try { await machine.syncQuietly(url, this.branches?.get(branch) ?? null, eligible); }
        catch (error) { console.error(`spex: quiet sync of ${key} failed: ${error instanceof Error ? error.message : String(error)}`); }
      }
      await this.publish();
    })()
      .catch((error: unknown) => {
        this.quietQueue.clear();
        console.error(`spex: quiet sync failed: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        this.quieting = undefined;
        if (!this.stopping && (this.quietAgain || this.readyClone() !== undefined)) this.runQuietly();
      });
  }

  /** A turn in the clone ended, or the reader saved its config: a round
   * follows once neither has happened for a while. */
  syncLater(key: string): void {
    if (this.stopping || this.host.quietMs === null) return;
    clearTimeout(this.settling.get(key));
    this.settling.set(key, setTimeout(() => {
      this.settling.delete(key);
      this.syncQuietly();
    }, this.host.quietMs ?? QUIET_MS).unref());
  }

  /** One listing, queuing the clones with a branch for this round.
   * A failure shows on its row, or on the records repository's own line
   * where the listing failed, and waits for the next round. */
  private async quietRound(url: string, round: number): Promise<void> {
    const read = await this.list(url, true);
    if (this.stopping || round !== this.round) return;
    if ("failure" in read) this.check = { phase: "failed", message: read.failure.message, ...(read.failure.command !== undefined ? { command: read.failure.command } : {}) };
    else {
      this.learnt(read.branches);
      for (const machine of this.all()) if (machine.branch() !== null) this.quietQueue.set(machine.key, url);
    }
  }

  // -- opening a project held elsewhere (DR-275) -----------------------------

  /** Open a project the records repository holds: its records come under
   * `workspace/`, then its code in `folder` where one is named. Asked
   * again after a stop or a crash, it goes on with what is missing. */
  async open(branch: string, folder?: string): Promise<{ accepted: true }> {
    const url = this.url();
    if (url === null) throw new CoreError("invalid_request", connectFirst());
    await this.global().requireBranch(branch);
    if (folder !== undefined) await this.requireFolder(folder, branch);
    if (this.openings.get(branch)?.running()) return { accepted: true };
    const standing = this.all().find((machine) => machine.branch() === branch);
    if (standing) {
      if (folder === undefined || this.host.store.home.folderOf(standing.key)) {
        throw new CoreError("invalid_request", i18n._({
          id: "{name} is on this computer already",
          values: { name: projectNameOf(standing.key) },
          comment: "Refusal: opening a project of the records repository whose records are here; {name} is the project",
        }));
      }
      await standing.openCode(folder);
      return { accepted: true };
    }
    const taken = (key: string): boolean => [...this.openings.values()].some((other) => other.branch !== branch && other.key === key);
    const freeKey = (): string => this.host.store.freeKey(branch.slice(PROJECT_BRANCHES.length), taken);
    const opening = new ProjectOpening(this.host, branch, freeKey(), () => this.publish());
    this.openings.set(branch, opening);
    opening.done = this.bring(opening, url, freeKey, folder)
      .catch((error: unknown) => { console.error(`spex: opening ${branch} failed: ${error instanceof Error ? error.message : String(error)}`); });
    return { accepted: true };
  }

  private async bring(opening: ProjectOpening, url: string, freeKey: () => string, folder: string | undefined): Promise<void> {
    await this.publish();
    const store = this.host.store;
    // The place is chosen as the clone moves there: one taken meanwhile
    // keeps what it holds.
    const received = await opening.run(url, (dir) => {
      this.refuseRecordsHere(dir, opening.branch);
      opening.key = freeKey();
      renameSync(dir, store.home.clonePath(opening.key));
      store.adoptRepositories();
      this.openings.delete(opening.branch);
    });
    if (received !== undefined) {
      const machine = this.machine(opening.key);
      machine.opened(received);
      this.host.repositoriesChanged();
      await this.host.rescanSessions(opening.key);
      this.host.ledgerChanged([opening.key]);
      if (folder !== undefined && !this.stopping) await machine.openCode(folder);
    }
    await this.publish();
  }

  holderOf(records: ReadonlySet<string>, except: string): ReturnType<RecordsOwner["holderOf"]> {
    const machine = this.all().find(({ key, own, dir }) => !own && key !== except && [...recordsIn(dir)].some((record) => records.has(record)));
    return machine && { name: projectNameOf(machine.key), branch: machine.branch() };
  }

  /** A branch whose records a project here holds is not opened beside
   * that project (space-63). */
  private refuseRecordsHere(dir: string, branch: string): void {
    const holder = this.holderOf(recordsIn(dir), "");
    if (holder) throw heldElsewhere(holder, branch);
  }

  /** A folder the project's code may take: its Git folder, or a place
   * where nothing stands. */
  private async requireFolder(folder: string, branch: string): Promise<void> {
    const paired = this.host.store.home.keyForFolder(folder);
    const synced = paired === undefined ? undefined : this.all().find((machine) => machine.key === paired)?.branch();
    if (paired !== undefined && synced === null) {
      throw new CoreError("invalid_request", i18n._({
        id: "“{path}” is the folder of {name} already — if these are its records, choose Sync… on it, then One already there",
        values: { path: folder, name: projectNameOf(paired) },
        comment: "Refusal: the folder chosen for an opened project belongs to a project here that syncs with no branch; {path} is the folder, {name} that project; Sync… is its control, One already there the choice of a branch the repository holds",
      }));
    }
    if (paired !== undefined && synced !== branch) {
      throw new CoreError("invalid_request", i18n._({
        id: "“{path}” is the folder of {name} already",
        values: { path: folder, name: projectNameOf(paired) },
        comment: "Refusal: the folder chosen for an opened project belongs to another project; {path} is the folder, {name} that project",
      }));
    }
    this.refuseCodeFolder(folder, basename(folder));
    if (!existsSync(folder) || await this.host.isWorkTreeRoot(folder)) return;
    if (statSync(folder).isDirectory() && readdirSync(folder).length === 0) return;
    throw new CoreError("invalid_request", i18n._({
      id: "“{path}” holds other files — choose the project's Git folder or an empty one",
      values: { path: folder },
      comment: "Refusal: the folder chosen for an opened project's code is neither its Git folder nor empty; {path} is the folder",
    }));
  }

  /** Stop syncing a project here (DR-275): its branch forgotten, both
   * copies kept. */
  async stopSyncing(key: string): Promise<RecordsState> {
    const machine = this.machine(key);
    if (machine.own) {
      throw new CoreError("invalid_request", i18n._({
        id: "The global records sync while a records repository is connected — Disconnect to stop",
        comment: "Refusal: stopping the sync of the global records alone; Disconnect is the Records surface's control",
      }));
    }
    while (machine.running()) await machine.stop();
    machine.forgetBranch();
    return this.announced();
  }

  cancel(key: string): boolean {
    const opening = [...this.openings.values()].find((entry) => entry.key === key);
    return opening ? opening.cancel() : this.machine(key).cancel();
  }

  async diff(key: string, unit: string, path: string, side: RecordsChoice): Promise<{ patch: string; truncated: boolean }> {
    await this.host.store.unread.waitForProject(key);
    return this.machine(key).diff(unit, path, side);
  }

  private async waitForPath(key: string, path = ""): Promise<void> {
    const parts = path.split(/[\\/]+/).filter((part) => part && part !== ".");
    if (parts[0] !== "sessions") return;
    if (parts.length === 1) return this.host.store.unread.waitForProject(key);
    const id = /^([0-9a-f-]{36})\./.exec(parts[1]!)?.[1];
    if (id) await this.host.store.unread.waitForSession(id);
  }

  async tree(key: string, path?: string): Promise<{ path: string; entries: RecordsEntry[] }> {
    await this.waitForPath(key, path);
    return this.machine(key).explorer.tree(path);
  }

  async read(key: string, path: string): Promise<RecordsReadResult> {
    await this.waitForPath(key, path);
    return this.machine(key).explorer.read(path);
  }

  /** What removing a project would lose (projects-9), with whether the
   * records counted still stand as counted. */
  async pendingUnits(key: string): Promise<{ units: number; stands: () => boolean }> {
    await this.host.store.unread.waitForProject(key);
    if (!this.host.store.repository(key)) return { units: 0, stands: () => true };
    return this.machine(key).pendingUnits();
  }

  /** An interrupted apply in any clone is repaired from its marker before
   * the core reopens it (space-31), and what an interrupted opening left
   * is removed. */
  async repairAtStartup(): Promise<void> {
    discardStages(dirname(this.global().dir));
    for (const { key } of this.host.store.listRepositories()) await this.machine(key).repairAtStartup();
  }

  /** Cancel every transport and wait for the operations (shutdown). */
  async stop(): Promise<void> {
    this.stopping = true;
    for (const timer of this.settling.values()) clearTimeout(timer);
    for (const stranger of this.strangers) stranger.abort();
    await this.quiesce();
    try { await this.publishing; } catch { /* reported where it ran */ }
  }
}
