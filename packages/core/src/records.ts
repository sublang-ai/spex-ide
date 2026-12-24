// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader's records repository (DR-273): the one Git repository every
// spex repository on this computer syncs with, each on a branch of its
// own. Its URL stands once, as the global records clone's remote
// `records`; a project clone names only its branch. The computer's own
// Git access reaches it, and nothing here stores a credential.

import { resolve } from "node:path";

import type { StorageDiagnostic } from "./app-storage.js";
import { projectNameOf } from "./home.js";
import { i18n } from "./i18n.js";
import type { RecordsChoice, RecordsConnectReason, RecordsConnectResult, RecordsEntry, RecordsReadResult, RecordsState } from "./protocol.js";
import { classifyTransportFailure, displayRemote, failureSummary, gitCommand, RecordsGit, remoteHost, validateRemoteUrl, type GitFailure } from "./records-git.js";
import { connectFirst, PROJECT_BRANCHES, RepositorySync, type RecordsHost, type RecordsOwner } from "./records-sync.js";
import { CoreError } from "./session.js";
import { SPEX_BRANCH } from "./storage-git.js";

export type { RecordsHost, RecordsStepEvent } from "./records-sync.js";

/** The global clone's remote holding the records repository's URL. */
const REMOTE = "records";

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

/** A records repository's URL the core accepts (space-5): any form Git
 * reaches with the computer's own access, but plain HTTP. */
function requireRecordsUrl(url: string): void {
  const checked = validateRemoteUrl(url);
  if (!checked.ok) throw new CoreError("invalid_request", checked.reason);
  if (/^http:\/\//i.test(url)) {
    throw new CoreError("invalid_request", i18n._({
      id: "http:// sends your records unprotected — use the https:// or SSH address",
      comment: "Refusal of a records repository's address that begins with http://",
    }));
  }
}

/** A transport's failure as one refusal, naming the terminal command that
 * shows its cause. */
function transportRefusal(failure: GitFailure): CoreError {
  return new CoreError("invalid_request", failure.command === undefined ? failure.message : i18n._({
    id: "{message}. To see why, run in a terminal: {command}",
    values: { message: failure.message, command: failure.command },
    comment: "Refusal where the records repository could not be read; {message} is a short phrase such as 'Could not reach example.com', {command} a Git command to type as it stands",
  }));
}

export class RecordsManager implements RecordsOwner {
  private readonly machines = new Map<string, RepositorySync>();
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
    return other && projectNameOf(other.key);
  }

  branchSeen(branch: string, tip: string | null): void {
    const branches = new Map(this.branches);
    if (tip === null) branches.delete(branch); else branches.set(branch, tip);
    if (this.branches) this.branches = branches;
  }

  /** The branches a records repository holds, each with its tip. */
  private async list(url: string): Promise<{ branches: Map<string, string> } | { failure: GitFailure }> {
    const run = await this.probe.run(["ls-remote", "--heads", url], { transport: true });
    if (run.code !== 0) return { failure: classifyTransportFailure(run, url, gitCommand(["ls-remote", url])) };
    const branches = new Map<string, string>();
    for (const line of run.stdout.toString("utf8").split(/\r?\n/)) {
      const [tip, ref] = line.split("\t");
      if (tip && ref?.startsWith("refs/heads/")) branches.set(ref.slice("refs/heads/".length), tip);
    }
    return { branches };
  }

  /** Name the reader's records repository (space-5): its address checked
   * and the repository read, a confirmation asked where its branches are
   * not Spex's or projects would be uploaded there, then the global
   * records synced at once. A different address first takes what every
   * clone held of the former one, so nothing of it is compared with the
   * new one; both steps repeat safely. */
  async connect(url: string, confirmed: boolean): Promise<RecordsConnectResult> {
    requireRecordsUrl(url);
    const read = await this.list(url);
    if ("failure" in read) throw transportRefusal(read.failure);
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
    await this.publish();
    await this.global().sync({});
    return { status: "connected" };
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

  /** Wait until no clone syncs and no refresh reads: transports in flight
   * are stopped. The turn this returns in runs before another begins. */
  private async quiesce(): Promise<void> {
    while (this.refreshing || [...this.machines.values()].some((machine) => machine.running())) {
      this.probe.cancel();
      await Promise.all([this.refreshing, ...[...this.machines.values()].map((machine) => machine.stop())]);
    }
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

  /** Projects the records repository holds and no clone here syncs with. */
  private elsewhere(): RecordsState["elsewhere"] {
    if (!this.branches) return [];
    const here = new Set(this.all().map((machine) => machine.branch()));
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
      repository: url === null ? null : { url: displayRemote(url), host: remoteHost(url), check: this.check, checkedAt: this.checkedAt },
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

  sync(key: string, input: Parameters<RepositorySync["sync"]>[0]): Promise<{ accepted: true }> {
    return this.machine(key).sync(input);
  }

  /** Stop syncing a project here (DR-273): its branch forgotten, both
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

  cancel(key: string): boolean { return this.machine(key).cancel(); }

  diff(key: string, unit: string, path: string, side: RecordsChoice): Promise<{ patch: string; truncated: boolean }> {
    return this.machine(key).diff(unit, path, side);
  }

  tree(key: string, path?: string): Promise<{ path: string; entries: RecordsEntry[] }> {
    return this.machine(key).explorer.tree(path);
  }

  read(key: string, path: string): Promise<RecordsReadResult> {
    return this.machine(key).explorer.read(path);
  }

  /** What removing a project would lose (projects-9), with whether the
   * records counted still stand as counted. */
  pendingUnits(key: string): Promise<{ units: number; stands: () => boolean }> {
    if (!this.host.store.repository(key)) return Promise.resolve({ units: 0, stands: () => true });
    return this.machine(key).pendingUnits();
  }

  /** An interrupted apply in any clone is repaired from its marker before
   * the core reopens it (space-31). */
  async repairAtStartup(): Promise<void> {
    for (const { key } of this.host.store.listRepositories()) await this.machine(key).repairAtStartup();
  }

  /** Cancel every transport and wait for the operations (shutdown). */
  async stop(): Promise<void> {
    this.stopping = true;
    this.probe.cancel();
    await Promise.all([this.refreshing, ...[...this.machines.values()].map((machine) => machine.stop())]);
    try { await this.publishing; } catch { /* reported where it ran */ }
  }
}
