// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// One spex repository's sync with its branch of the reader's records
// repository (DR-275): one operation per clone (space-31) — Save, Check,
// Compare, Apply, Refresh, Push (space-12) — over a three-way plan of
// whole units (space-33), whose validated apply never runs `git merge`
// (space-19). Each write is checked at its own instant, where a retained
// session lease or an authoring turn of this core can refuse it.
//
// What a clone holds of the records repository is one ref,
// `refs/remotes/records/spex`: the branch as last fetched or pushed. Its
// remotes, upstream and tracked files say nothing of it.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, type Dirent } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { parseLock, requestsDigest } from "@sublang/spex/environment";
import { discardTree, portable, readJsonFile, StorageFormatError, writeApplicationFile } from "@sublang/spex/files";
import { parseProjectFile, type StorageDiagnostic } from "./app-storage.js";
import { canonicalCodeRemote } from "./code-remote.js";
import { projectNameOf } from "./home.js";
import { i18n } from "./i18n.js";
import type { RecordsChoice, RecordsOp, RecordsPhase, RecordsState, RecordsUnit, RepositoryState, SyncStep } from "./protocol.js";
import { RecordsExplorer } from "./records-explorer.js";
import { classifyTransportFailure, displayRemote, failureSummary, gitCommand, RECORDS_REF, RecordsGit, remoteHost, repositoryIdentity, validateRemoteUrl, type GitFailure, type GitRunOptions } from "./records-git.js";
import { PlanReader, type Lists, type PlanRevisions } from "./records-plan.js";
import { authoringTitle, capText, intentFileTitle, isAuthoringFile, recordsAmong, recordsIn, recordsUnitKind, unitsHeldByNone } from "./records-units.js";
import { CoreError } from "./session.js";
import {
  APPLY_MARKER,
  applyStorageSelection,
  assertStorageRefreshSafe,
  StorageDestinationRefused,
  EMPTY_TREE,
  planStorageUnits,
  prepareStorageGitFiles,
  readStorageTree,
  resolveStorageChoices,
  SPEX_BRANCH,
  specPackageFolders,
  storageUnitName,
  StorageWriteRefused,
  validateStorageSnapshot,
  storageTreeUsesLfs,
  validateStorageTree,
  type ApplyStorageOptions,
  type StorageChoice,
  type StorageMergeUnit,
  type StorageTree,
  type StorageTrees,
} from "./storage-git.js";
import { prefsFileOf, type SpexRepository, type Store } from "./store.js";

/** The Git config key naming a project clone's branch there; a clone
 * without it is on this computer only. */
export const BRANCH_KEY = "spex.recordsBranch";
/** What a project's branch name begins with. */
export const PROJECT_BRANCHES = "project/";

const DIFF_CAP_BYTES = 256 * 1024;
/** The largest file a sync commits, in bytes: Git hosts refuse or warn
 * of larger ones, and one in the history stops every later push. */
const FILE_LIMIT_BYTES = 50_000_000;

/** A step about to run (RecordsHost.beforeStep). */
export interface RecordsStepEvent { op: RecordsOp; step: SyncStep; repository: string; at?: "commit" | "publish" }

/** What the core lends the records engine: the home, its indexes, the
 * admission facts only the service knows, and the hooks a refresh needs
 * to re-index the running core (space-20). */
export interface RecordsHost {
  home: string;
  env: NodeJS.ProcessEnv;
  store: Store;
  /** The home's compiled-playbook library, for config validation. */
  libraryDir: string;
  /** Migration, storage and session diagnostics (core-service-86). */
  diagnostics: () => StorageDiagnostic[];
  /** What the core found about the folders each repair names, and the
   * one it proposes (space-53): checked, never searched for. */
  checkRepairs: (diagnostics: StorageDiagnostic[]) => Promise<StorageDiagnostic[]>;
  broadcast: (state: RecordsState) => void;
  reloadConfig: () => Promise<void>;
  /** One full rescan of a clone's sessions: history-replaced,
   * session.state, session.removed and intents.changed as a foreign-host
   * rescan announces them (core-service-60, core-service-87). */
  rescanSessions: (repository: string) => Promise<void>;
  ledgerChanged: (projectIds: string[]) => void;
  /** Whether a turn writes to a clone's records now: one of its sessions
   * or authoring sessions is held here or by another program. */
  turnRunning: (repository: string) => boolean;
  /** Whether a folder is the top folder of a Git work tree. */
  isWorkTreeRoot: (folder: string) => Promise<boolean>;
  /** A clone came: the core indexes, watches and installs for it. */
  repositoriesChanged: () => void;
  /** A clone's project was paired with its folder: its environment
   * installs and exports there. */
  environmentPaired: (repository: string) => void;
  /** How long after a turn's end or a save the quiet sync runs; 30 s by default,
   * null for no quiet sync at all. A test seam. */
  quietMs?: number | null;
  /** Test seam: the address strangers would read a repository at. */
  publicAddress?: (url: string) => string | null;
  /** Test seam (space-32): the transport limit; 120 s by default. */
  transportTimeoutMs?: number;
  /** Test seam: awaited before each step runs, and inside Save between
   * its validation and its commit (`at: "commit"`) or an opening between
   * its validation and its clone's place (`at: "publish"`), so a suite can
   * act between them deterministically. */
  beforeStep?: (event: RecordsStepEvent) => void | Promise<void>;
  /** Throws where an Apply or a repair may not replace authoring session
   * `id` of clone `key` now — its turn runs in this core (space-19):
   * called synchronously at that unit's write, after its version check
   * and before its first file is replaced. */
  assertAuthoringWritable?: (key: string, id: string) => void;
}

/** What a clone's engine asks of the repositories around it. */
export interface RecordsOwner {
  /** The records repository's URL as set now; null while none is. */
  url(): string | null;
  storageDiagnostics(): StorageDiagnostic[];
  /** The other project here that syncs with `branch`, by its name. */
  syncedBy(branch: string, except: string): string | undefined;
  /** The other project here that holds one of `records`. */
  holderOf(records: ReadonlySet<string>, except: string): { name: string; branch: string | null } | undefined;
  /** Whether the records repository is where this project's code is. */
  holdsCodeOf(project: string): boolean;
  /** A clone just saw or put the branch at `tip`, or saw it held no more. */
  branchSeen(branch: string, tip: string | null): void;
  publish(): Promise<void>;
}

/** The branch a project's name gives (DR-275): letters and digits of any
 * script, their combining marks kept, every other run one hyphen; null
 * where the name holds none. */
function branchFor(name: string): string | null {
  const slug = name.normalize("NFC").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return slug === "" ? null : `${PROJECT_BRANCHES}${slug}`;
}

/** The refusal every act meets while a clone is no repository: its
 * folder holds no Git repository of its own, or a removal meanwhile
 * took it (space-61). */
const initializeFirst = (): string => i18n._({
  id: "These records are not a Git repository — Refresh, then Retry",
  comment: "Refusal: the folder holding the project's records holds no Git repository of its own, or it was removed meanwhile; Refresh is the Records surface's control",
});

/** The refusal of a project whose code the connected records repository
 * holds (space-144). */
export const codeInRecords = (name: string): string => i18n._({
  id: "Your records repository holds the code of {name} — connect another one for your records alone",
  values: { name },
  comment: "Refusal of a project whose code is in the repository connected for records; {name} is the project",
});

/** The refusal of a branch another project here syncs with. */
const branchTaken = (name: string, branch: string): string => i18n._({
  id: "{name} syncs with {branch} already — choose another branch",
  values: { name, branch },
  comment: "Refusal: the branch named for a project's first sync is another project's on this computer; {name} is that other project, {branch} the Git branch",
});

/** Records stand in one project on this computer (space-169): why a
 * branch holding records of the project `holder` is neither opened nor
 * synced with another project. `shared` where that other project synced
 * with the branch before those records were in it. */
export function heldElsewhere(holder: { name: string; branch: string | null }, branch: string, shared = false): RecordsStopped {
  const { name, branch: other } = holder;
  return new RecordsStopped("check", {
    cause: "validation",
    message: i18n._({
      id: "{name} holds these records on this computer already",
      values: { name },
      comment: "Opening a project of the records repository, or syncing another project with its branch, stopped: a project here holds the same conversations or intents; {name} is that project",
    }),
    guidance: shared
      ? i18n._({
          id: "Another computer combined the two projects. Choose Stop syncing on this one to keep them apart here, or remove {name} from this computer, then Retry",
          values: { name },
          comment: "Guidance under a sync that would bring records another project here holds; Stop syncing is the row's control; {name} is that other project",
        })
      : other === null
        ? i18n._({
            id: "Choose Sync… on {name}, then One already there and {branch}",
            values: { name, branch },
            comment: "Guidance where the project a branch holds is on this computer already; Sync… is that project's control, One already there the choice of a branch the repository holds; {branch} is the Git branch",
          })
        : i18n._({
            id: "{name} syncs with {other}. Choose Stop syncing on it, then Sync…, One already there and {branch}",
            values: { name, other, branch },
            comment: "Guidance where the project a branch holds is on this computer already and syncs with another branch; Stop syncing and Sync… are that project's controls, One already there the choice of a branch the repository holds; {other} and {branch} are Git branches",
          }),
    retry: shared,
  });
}

export const retryGuidance = (): string => i18n._({
  id: "Retry; if it fails again, run the step in a terminal for detail.",
  comment: "Guidance under a step that stopped for a reason the app does not classify",
});

/** Why a sync asked while no records repository is connected is refused. */
export const connectFirst = (): string => i18n._({
  id: "Connect a records repository first",
  comment: "Refusal: a sync was asked while the reader has named no Git repository for the records",
});

function realPath(path: string): string {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}

/** A unit's write refused for a session's lease or an
 * authoring session's running turn, naming the session (space-15). */
function inUseStop(step: SyncStep, unit: string, store: Store): RecordsStopped {
  const [kind, id] = unit.split("/") as [string, string];
  const title = kind === "sessions" ? store.describeSession(id)?.title : undefined;
  return new RecordsStopped(step, {
    cause: "lease",
    message: title
      ? i18n._({
          id: "“{title}” is in use",
          values: { title },
          comment: "A stopped sync's message: a session is held elsewhere, named by its title",
        })
      : i18n._({
          id: "Session {id} is in use",
          values: { id: kind === "sessions" ? id.slice(0, 8) : id },
          comment: "A stopped sync's message: a session is held elsewhere, named by the head of its identifier",
        }),
    guidance: i18n._({
      id: "Wait for the session to finish, then Retry.",
      comment: "Guidance under a sync a held session stopped",
    }),
    retry: true,
  });
}

/** The diagnostic a pending Git merge stands as (space-11). */
const mergePendingReason = (): string => i18n._({
  id: "a Git merge is pending; finish or abort it in a terminal before syncing",
  comment: "A diagnostic's reason, read after the file it names",
});

/** Why an interrupted sync's repair failed (space-31); {cause} is the
 * failure's own text, relayed. */
const repairFailureReason = (cause: string): string => i18n._({
  id: "an interrupted sync could not be repaired: {cause}",
  values: { cause },
  comment: "A diagnostic's reason, read after the file it names; {cause} is the failure's own text, relayed",
});

/** A system call's own failure — a clone gone meanwhile, a full disk —
 * as Node reports it: an ordinary error Retry may clear, never a file
 * the reader must fix (space-15). */
const systemFailure = (error: unknown): boolean =>
  !(error instanceof StorageFormatError) && typeof (error as NodeJS.ErrnoException | null)?.syscall === "string";

/** The refusal an act naming a unit no plan holds meets. */
const unknownUnit = (unit: string): string => i18n._({
  id: "{name} is not among the changes — Sync again",
  comment: "Refusal: the act names a change the current comparison does not hold; {name} is the change's file or folder; Sync is the row's control",
  values: { name: unit },
});

const branchRefspec = (branch: string): string => `+refs/heads/${branch}:${RECORDS_REF}`;

/** Fetch a branch of the records repository into a clone's one ref of
 * it, with the large files it names. `named` gives the repository its
 * remote's name for one command, and `shown` is the terminal command a
 * failure names. */
export async function fetchBranch(git: RecordsGit, dir: string, url: string, branch: string, named: string[], shown: string[]): Promise<void> {
  // Kept as a pack however few its objects: Git unpacks a small one
  // without a word until it ends, which would read as silence.
  const fetched = await git.run(["-c", "fetch.unpackLimit=1", "fetch", "--progress", "--no-tags", "--no-write-fetch-head", url, branchRefspec(branch)], { transport: true });
  if (fetched.code !== 0) throw new RecordsStopped("check", classifyTransportFailure(fetched, url, gitCommand(shown)));
  if (!storageTreeUsesLfs(dir, RECORDS_REF)) return;
  const lfs = await git.run([
    ...named, "-c", "lfs.fetchrecentalways=false",
    "lfs", "fetch", "--include=", "--exclude=", "records", RECORDS_REF,
  ], { transport: true });
  if (lfs.code !== 0) throw new RecordsStopped("check", classifyTransportFailure(lfs, url));
}

/** The arguments giving the records repository its remote's name for one
 * command: Git LFS finds its server by it. */
export const namedRemote = (url: string): string[] => ["-c", `remote.records.url=${url}`];

/** What a count of a clone's unsent records reads, as it stands on
 * disk: each portable record file, and the Git configuration and refs
 * naming its branch and what it holds — each file's path, size and
 * modification time (storage-1). */
function countInputsStamp(dir: string): string {
  const entries: string[] = [];
  const stamp = (path: string, file: string): void => {
    try { const info = statSync(file); entries.push(`${path}\0${info.size}\0${info.mtimeMs}`); } catch { /* absent */ }
  };
  const walk = (current: string, rel: string, take: (path: string) => boolean): void => {
    let names: Dirent[];
    try { names = readdirSync(current, { withFileTypes: true }); } catch { return; }
    for (const entry of names) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      if (path === ".git") continue;
      if (entry.isDirectory()) walk(join(current, entry.name), path, take);
      else if (take(path)) stamp(path, join(current, entry.name));
    }
  };
  walk(dir, "", portable);
  for (const file of ["config", "HEAD", "packed-refs"]) stamp(`.git/${file}`, join(dir, ".git", file));
  walk(join(dir, ".git", "refs"), ".git/refs", () => true);
  return entries.sort().join("\n");
}

/** An Apply that met a changed unit twice (space-19). */
const changedTwice = (): RecordsStopped => new RecordsStopped("apply", {
  cause: "writer",
  message: i18n._({
    id: "Records changed twice while syncing",
    comment: "A stopped sync's message: the project's records were written to twice under the sync",
  }),
  guidance: i18n._({
    id: "Another Spex is writing these files — wait, then Retry",
    comment: "Guidance under a sync another writer — another Spex, or the command line — keeps restarting",
  }),
  retry: true,
});

/** A push rejected twice: the branch moved again after the re-check. */
const rejectedTwice = (host: string): RecordsStopped => new RecordsStopped("push", {
  cause: "rejected",
  message: i18n._({
    id: "{host} changed again",
    values: { host },
    comment: "A stopped sync's message: the records moved again at the remote while this computer was sending; {host} is the remote's host name, or a local remote as written",
  }),
  guidance: i18n._({
    id: "Your merge is saved on this computer — Retry to send it",
    comment: "Guidance under a send the records repository refused twice because its records moved meanwhile",
  }),
  retry: true,
});

type RepositoryInfo =
  | { git: { ok: false; guidance: string }; root: false }
  | { git: { ok: true; version: string }; root: false }
  | {
      git: { ok: true; version: string };
      root: true;
      head: string | null;
      /** The Git branch checked out in the clone. */
      checkedOut: string | null;
      /** The records branch it syncs with; null for a project on this
       * computer only. */
      branch: string | null;
      /** That branch as last fetched or pushed. */
      remote: string | null;
      mergePending: boolean;
    };
type RootRepository = Extract<RepositoryInfo, { root: true }>;

/** A step ended in the stopped state of space-15. */
export class RecordsStopped extends Error {
  constructor(readonly step: SyncStep, readonly failure: GitFailure) {
    super(failure.message);
    this.name = "RecordsStopped";
  }
}

/** Ends a quiet sync that gave way: to the reader, to a turn, or to the
 * core's stop. */
class QuietYield extends Error {}

/** A unit left out of the commit because a file in it is too large. */
type HeldUnit = RepositoryState["tooLarge"][number];

/** The last plan's revisions and units; `oursTree` is the tree object
 * mine was read from — the working tree's temporary-index tree outside
 * a sync, HEAD inside one — so a diff covers a new file too. */
interface LastPlan extends PlanRevisions { oursTree: string; units: StorageMergeUnit[] }
interface Counts { sent: number; received: number }
/** What an admitted sync runs with (space-12). */
interface SyncInput {
  choices: Record<string, StorageChoice>;
  pushAgain: boolean;
  /** A project's first sync: the branch it names. */
  first?: { name: string; existing: boolean };
  /** A quiet sync: the branch's tip as just listed. */
  quiet?: { tip: string | null };
}
/** A selection to apply (space-19). */
interface Pending { head: string; remote: string; base: string; units: StorageMergeUnit[]; resolved: Map<string, StorageChoice>; counts: Counts }
interface Applied { headBefore: string; headAfter: string }
interface ApplyMarker { v: 1; ours: string; theirs: string; base: string; choices: Record<string, StorageChoice>; at: number }
type CompareResult =
  | { outcome: "unrelated" }
  | { outcome: "choices" }
  | { outcome: "deletions" }
  | { outcome: "nothing"; counts: Counts }
  | { outcome: "apply"; pending: Pending };

/** One spex repository's sync machine (space-31): one operation on this
 * clone at a time — a second Sync joins it — any number of clones at
 * once; it refuses nothing beneath the clone (space-21). */
export class RepositorySync {
  readonly git: RecordsGit;
  readonly explorer: RecordsExplorer;
  private readonly reader: PlanReader;
  /** The running operation's progress, else the last one's outcome. */
  private progress: RecordsPhase = { phase: "idle" };
  /** Logical changes, including a phase restored after a refused act;
   * ordinary reads never invalidate one another merely by starting. */
  private boundary = 0;
  private listsRevision = 0;
  /** The working tree's lists recomputation running, and the one the
   * reads asking meanwhile share, starting once it ends (space-31). */
  private listing?: Promise<boolean>;
  private nextListing?: Promise<boolean>;
  /** The commits the current lists were computed from (space-33). */
  private listed?: { repo: RootRepository; revision: number };
  private lists: Lists = { local: [], incoming: [], conflicts: [] };
  /** Units the working tree changed that no commit takes. */
  private tooLarge: HeldUnit[] = [];
  private plan?: LastPlan;
  /** When this core last learnt what the records repository holds of the
   * branch, and whether it held none then (space-8). */
  private checkedAt: number | null = null;
  private absent = false;
  /** The reader asked to combine two histories: every sync and list
   * compares them as one until a sync completes (space-13). */
  private combining = false;
  /** The operation running on this clone, which act it is, whether the
   * core began it, and whether it was asked to give way. */
  private current?: Promise<void>;
  private op: RecordsOp = "sync";
  private quiet = false;
  private yielding = false;
  /** A fetch outside any operation, which the next one waits for. */
  private fetching?: Promise<void>;
  /** How the running operation ended, shown once its lists are read. */
  private ended?: RecordsPhase;
  private applied?: Applied;
  /** The text of the failure that stopped an interrupted sync's repair;
   * its diagnostic is phrased where it is read (core-service-111). */
  private repairFailure?: string;
  private refreshProblem?: StorageDiagnostic;
  private mergePending = false;

  constructor(private readonly host: RecordsHost, private readonly owner: RecordsOwner, readonly repository: SpexRepository) {
    this.git = new RecordsGit(repository.dir, host.env, {
      ...(host.transportTimeoutMs !== undefined ? { transportTimeoutMs: host.transportTimeoutMs } : {}),
      onTransport: () => this.offerStop(),
      quiet: () => this.quiet,
    });
    this.reader = new PlanReader(repository.dir, this.git);
    this.explorer = new RecordsExplorer(repository.key, repository.dir, this.git, host.store, async () => (await this.readRepository()).root);
  }

  get key(): string { return this.repository.key; }
  get dir(): string { return this.repository.dir; }
  /** Whether this is the global records' clone, whose branch is `spex`. */
  get own(): boolean { return this.key === this.host.store.home.own(); }

  get phase(): RecordsPhase { return this.progress; }
  set phase(next: RecordsPhase) { this.progress = next; this.boundary += 1; }

  private reading() {
    return { generation: this.boundary, operation: this.current };
  }
  private stillReading(read: ReturnType<RepositorySync["reading"]>): boolean {
    return read.generation === this.boundary && read.operation === this.current;
  }
  private takeEnded(): RecordsPhase | undefined {
    const ended = this.ended;
    this.ended = undefined;
    return ended;
  }

  /** The Check step's Git child runs (space-16): it offers Stop from now. */
  private offerStop(): void {
    if (this.phase.phase !== "running" || this.phase.cancelable) return;
    if (!["check", "push", "code"].includes(this.phase.step)) return;
    this.phase = { ...this.phase, cancelable: true };
    void this.broadcast(false).catch((error: unknown) => {
      console.error(`spex: records state failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  /** Whether an operation runs on this clone. */
  running(): boolean { return this.current !== undefined; }
  /** Whether the last sync stopped at the records repository itself. */
  unreached(): boolean { return this.phase.phase === "stopped" && (this.phase.step === "check" || this.phase.step === "push"); }
  /** Settles as the operation running now ends. */
  async finished(): Promise<void> { await this.current; }

  // -- what the clone holds of the records repository -------------------------

  /** The branch this clone syncs with, read from its own Git config; null
   * for a project on this computer only. */
  branch(): string | null {
    return this.own ? SPEX_BRANCH : this.configured(BRANCH_KEY);
  }

  /** One value of the clone's own Git config; null where it holds none,
   * is no repository, or Git does not run. */
  configured(key: string): string | null {
    if (!this.isRepository()) return null;
    try {
      const read = this.git.runSync(["config", "--local", "--get", key]);
      return read.code === 0 ? read.stdout.toString("utf8").trim() || null : null;
    } catch { return null; }
  }

  private isRepository(): boolean { return existsSync(join(this.dir, ".git")); }

  /** Forget what the records repository held of the branch, so the next
   * sync starts from what it holds then. The caller runs no operation on
   * this clone; both writes share one core turn with its check. */
  forgetRemote(): void {
    if (this.isRepository()) this.gitStep(["update-ref", "-d", RECORDS_REF]);
    this.host.store.deletePref(this.lastSyncKey());
    this.checkedAt = null;
    this.absent = false;
    this.combining = false;
    this.lists = { local: [], incoming: [], conflicts: [] };
    this.plan = undefined;
    this.listsRevision += 1;
    this.phase = { phase: "idle" };
  }

  /** Stop syncing this project here: the ref first, so a branch named
   * later never meets what this one held. */
  forgetBranch(): void {
    this.forgetRemote();
    const unset = this.git.runSync(["config", "--local", "--unset-all", BRANCH_KEY]);
    // 5: the key was not set.
    if (unset.code !== 0 && unset.code !== 5) throw new CoreError("internal", failureSummary(unset.stderr));
  }

  private gitStep(args: string[]): void {
    const run = this.git.runSync(args);
    if (run.code !== 0) throw new CoreError("internal", failureSummary(run.stderr) || gitCommand(args));
  }

  private lastSyncKey(): string { return `records:${this.key}:last`; }

  private lastSync(): RepositoryState["lastSync"] {
    const value = this.host.store.getPref<{ at?: unknown; sent?: unknown; received?: unknown }>(this.lastSyncKey());
    return value && typeof value.at === "number" && typeof value.sent === "number" && typeof value.received === "number"
      ? { at: value.at, sent: value.sent, received: value.received }
      : null;
  }

  /** What one listing of the records repository says of this branch: its
   * tip there, or null where it holds none. A branch this clone synced
   * with and the repository no longer holds reads as removed; one that
   * moved is fetched, so its row lists what would arrive. An operation
   * running here learns the same itself. */
  async noteTip(url: string, tip: string | null): Promise<void> {
    if (this.current || this.fetching) return;
    const branch = this.branch();
    if (branch === null) return;
    const held = this.git.runSync(["rev-parse", "-q", "--verify", RECORDS_REF]);
    const tracked = held.code === 0 ? held.stdout.toString("utf8").trim() : null;
    if (tip !== null && tip !== tracked) {
      const fetching = this.fetch(url, branch).finally(() => { this.fetching = undefined; });
      this.fetching = fetching.catch(() => undefined);
      await fetching;
      if (this.current) return;
    }
    this.learnt(tip === null);
    if (tip === null && tracked !== null) this.phase = { phase: "removed" };
    else if (this.phase.phase === "removed") this.phase = { phase: "idle" };
  }

  /** Record what the records repository was just seen to hold. */
  private learnt(absent: boolean): void {
    this.checkedAt = Date.now();
    this.absent = absent;
    this.boundary += 1;
  }

  /** This clone's own diagnostics: a pending merge, a refresh's finding,
   * an interrupted sync that could not be repaired. */
  diagnostics(): StorageDiagnostic[] {
    const rel = relative(this.host.home, this.dir);
    return [
      ...(this.mergePending ? [{ file: `${rel}/.git/MERGE_HEAD`, reason: mergePendingReason(), blocking: false }] : []),
      ...(this.refreshProblem ? [this.refreshProblem] : []),
      ...(this.repairFailure !== undefined ? [{ file: `${rel}/${APPLY_MARKER}`, reason: repairFailureReason(this.repairFailure), blocking: true }] : []),
    ];
  }

  private async commitOf(ref: string): Promise<string | null> {
    const run = await this.git.run(["rev-parse", "-q", "--verify", `${ref}^{commit}`]);
    return run.code === 0 ? run.stdout.toString("utf8").trim() : null;
  }

  private async readRepository(gitVersion?: RepositoryInfo["git"]): Promise<RepositoryInfo> {
    for (;;) {
      const read = this.reading();
      const version = gitVersion ?? await this.git.version();
      const info = version.ok ? await this.readClone(version) : { git: version, root: false as const };
      if (!this.stillReading(read)) continue;
      if (info.root && this.mergePending !== info.mergePending) {
        this.mergePending = info.mergePending;
        this.boundary += 1;
      }
      return info;
    }
  }

  private async readClone(version: { ok: true; version: string }): Promise<RepositoryInfo> {
    const none = { git: version, root: false as const };
    if (!this.isRepository()) return none;
    // A clone removed while this read runs — a test's teardown, a Remove —
    // reads as no clone rather than throwing past the reader (space-61).
    const top = await this.git.run(["rev-parse", "--show-toplevel", "--absolute-git-dir"]);
    const [root, gitDir] = top.stdout.toString("utf8").split(/\r?\n/);
    if (top.code !== 0 || !root || !gitDir || realPath(root) !== realPath(this.dir)) return none;
    const [checkedOut, head, remote] = await Promise.all([
      this.git.run(["symbolic-ref", "-q", "--short", "HEAD"]),
      this.commitOf("HEAD"),
      this.commitOf(RECORDS_REF),
    ]);
    const mergePending = (existsSync(join(gitDir, "MERGE_HEAD")) && await this.git.succeeds(["rev-parse", "-q", "--verify", "MERGE_HEAD"]))
      || existsSync(join(gitDir, "rebase-merge")) || existsSync(join(gitDir, "rebase-apply"));
    return {
      git: version,
      root: true,
      checkedOut: checkedOut.code === 0 ? checkedOut.stdout.toString("utf8").trim() : null,
      head,
      branch: this.branch(),
      remote,
      mergePending,
    };
  }

  // -- the row (space-30) ----------------------------------------------------

  /** The repository's state, read from the clone at this instant,
   * recomputing the lists from the working tree when asked (space-33:
   * mine is the working tree outside a sync). An operation's own lists —
   * a sync's plan, the picker's conflicts — stand while it runs or waits
   * for choices. */
  async state(recompute: boolean, gitVersion?: RepositoryInfo["git"]): Promise<RepositoryState> {
    for (;;) {
      const read = this.reading();
      let revision = this.listsRevision;
      let repo = await this.readRepository(gitVersion);
      if (!this.stillReading(read) || revision !== this.listsRevision) continue;
      if (recompute && this.listable(read, repo)) {
        if (!(await this.recomputeLists(repo, read, revision))) continue;
        // The row reads the commits its lists were computed from, whichever
        // read computed them (space-33).
        const listed = this.listed;
        if (!listed || !this.stillReading(read) || listed.revision !== this.listsRevision) continue;
        repo = listed.repo;
        revision = listed.revision;
      }
      // Without a records repository nothing syncs, whatever branch the
      // clone would sync with again.
      const branch = repo.root && this.owner.url() !== null ? repo.branch : null;
      const counts = repo.root && branch !== null ? await this.against(repo, this.checkedAt !== null && this.absent) : { ahead: null, behind: null };
      // A transition or another list commit can precede this
      // continuation. Validate before freezing the row, not after it.
      if (!this.stillReading(read) || this.listsRevision !== revision) continue;
      const { checkedAt, lists } = this;
      const folder = this.host.store.home.folderOf(this.key)?.path ?? null;
      // An opening that stopped short of the code ends as a folder pairs.
      if (folder !== null && this.phase.phase === "stopped" && this.phase.op === "open") this.phase = { phase: "idle" };
      const lastSync = this.lastSync();
      const project = this.project();
      const name = project?.name ?? projectNameOf(this.key);
      const code = project?.remote ? displayRemote(canonicalCodeRemote(project.remote)) : null;
      return {
        key: this.key,
        name,
        own: this.own,
        code,
        folder,
        branch,
        suggestedBranch: this.own || branch !== null ? null : (repo.root ? repo.branch : null) ?? this.freeBranch(name),
        mergePending: repo.root ? repo.mergePending : false,
        ...counts,
        checkedAt,
        ...lists,
        tooLarge: this.tooLarge,
        lastSync: branch === null ? null : lastSync,
        sync: this.phase,
      };
    }
  }

  /** The branch a project's name gives, numbered where another project
   * here syncs with it. */
  private freeBranch(name: string): string | null {
    const slug = branchFor(name);
    if (slug === null) return null;
    let branch = slug;
    for (let n = 2; this.owner.syncedBy(branch, this.key) !== undefined; n += 1) branch = `${slug}-${n}`;
    return branch;
  }

  /** The project's own file; undefined for the global records. */
  project(): { name: string; remote: string | null } | undefined {
    const file = this.repository.projectFile;
    try { return existsSync(file) ? parseProjectFile(readJsonFile(file), file) : undefined; } catch { return undefined; }
  }

  /** The clone's commits against the branch as last fetched (space-61). */
  private async against(repo: RootRepository, absent: boolean): Promise<{ ahead: number | null; behind: number | null }> {
    if (repo.head === null) return { ahead: null, behind: null };
    if (absent) {
      const count = await this.git.run(["rev-list", "--count", repo.head]);
      return { ahead: count.code === 0 ? Number.parseInt(count.stdout.toString("utf8").trim(), 10) : null, behind: 0 };
    }
    if (repo.remote === null) return { ahead: null, behind: null };
    if (repo.head === repo.remote) return { ahead: 0, behind: 0 };
    const counts = await this.git.run(["rev-list", "--left-right", "--count", `${repo.head}...${repo.remote}`]);
    const [ahead, behind] = counts.stdout.toString("utf8").trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
    return counts.code === 0 && Number.isFinite(ahead) && Number.isFinite(behind) ? { ahead, behind } : { ahead: null, behind: null };
  }

  /** The working tree's lists against the branch as last fetched, or
   * against `HEAD` where this clone holds none of it (space-7, space-8,
   * space-33); a failure keeps the last ones. With `keepChoices`, a sync
   * that ended in choices keeps its plan and lists, which its picker and
   * its choices' validation read (space-9, space-18). */
  private async refreshLists(repo: RootRepository, read: ReturnType<RepositorySync["reading"]>, revision: number, keepChoices = false): Promise<number | null> {
    if (repo.head === null || !this.stillReading(read) || revision !== this.listsRevision) return null;
    try {
      if (keepChoices) return this.listedAt(repo, revision);
      const { tree, held } = await this.workingTree();
      const computed = await this.computeWorkingLists(repo.head, tree, repo.remote);
      // No awaited work follows this check: plan and lists publish
      // together. A later completed idle read wins without ordinary
      // polling cancelling any read merely by starting.
      if (!this.stillReading(read) || revision !== this.listsRevision) return null;
      this.plan = computed.plan;
      this.lists = computed.lists;
      this.tooLarge = held;
      this.listsRevision += 1;
      return this.listedAt(repo, this.listsRevision);
    } catch (error) {
      console.error(`spex: records listing failed: ${error instanceof Error ? error.message : String(error)}`);
      return this.stillReading(read) && revision === this.listsRevision ? this.listedAt(repo, revision) : null;
    }
  }

  /** The lists at `revision` stand computed from `repo`'s commits. */
  private listedAt(repo: RootRepository, revision: number): number {
    this.listed = { repo, revision };
    return revision;
  }

  /** Whether a read may recompute the lists: diff's lazy plan read cannot
   * replace a running operation's plan or a retained choice. */
  private listable(read: ReturnType<RepositorySync["reading"]>, repo: RepositoryInfo): repo is RootRepository {
    // A working-tree listing stages files in a temporary index. Even this
    // index needs the clone's exclusions before Git sees its sessions.
    return !read.operation && this.phase.phase !== "choices" && repo.root && repo.head !== null
      && !this.host.store.unread.hasProject(this.key);
  }

  /** Recompute the working tree's lists for a read, one recomputation at
   * a time (space-31): with none running, from the read's own commits;
   * a read asking while one runs shares the next, which reads the clone
   * again once that one ends, so overlapping reads cost two at most and
   * each reads the working tree as of its asking or later. False where
   * the read must read again. */
  private recomputeLists(repo: RootRepository, read: ReturnType<RepositorySync["reading"]>, revision: number): Promise<boolean> {
    if (this.listing) {
      const next = (): Promise<boolean> => {
        this.nextListing = undefined;
        return this.startListing(() => this.relist());
      };
      return this.nextListing ??= this.listing.then(next, next);
    }
    return this.startListing(async () => (await this.refreshLists(repo, read, revision)) !== null);
  }

  private startListing(run: () => Promise<boolean>): Promise<boolean> {
    const running = run().finally(() => {
      if (this.listing === running) this.listing = undefined;
    });
    this.listing = running;
    return running;
  }

  /** The shared recomputation: the clone read again, and again where a
   * transition or another list commit overtook it. */
  private async relist(): Promise<boolean> {
    for (;;) {
      const read = this.reading();
      const revision = this.listsRevision;
      const repo = await this.readRepository();
      if (!this.stillReading(read) || revision !== this.listsRevision) continue;
      if (!this.listable(read, repo)) return false;
      if ((await this.refreshLists(repo, read, revision)) !== null) return true;
    }
  }

  /** An operation's own final/Refresh listing shares the guarded commit
   * path, while ordinary state reads keep its plan in place. */
  private async refreshCurrentLists(keepChoices = false): Promise<void> {
    for (;;) {
      const read = this.reading();
      const revision = this.listsRevision;
      const repo = await this.readRepository();
      if (!this.stillReading(read)) continue;
      if (!repo.root || repo.head === null || this.host.store.unread.hasProject(this.key)
        || (await this.refreshLists(repo, read, revision, keepChoices)) !== null) return;
    }
  }

  /** Announce this clone's step; with `lists`, its lists recomputed from
   * the working tree first (space-29). */
  private async broadcast(lists: boolean): Promise<void> {
    if (lists) await this.refreshCurrentLists();
    await this.owner.publish();
  }

  /** What a removal of this clone would lose (projects-9): the record
   * units of its working tree that the records repository does not hold
   * identically, as last fetched or pushed or at the last commit both
   * shared, so a unit unchanged here since then counts as held whatever a
   * peer did to it there; every unit where the clone holds nothing of it,
   * and every earlier-format session kept out of Git.
   * Counted without touching the clone's own lists. `stands` says whether
   * what the count read still stands as it was before (projects-10). */
  async pendingUnits(): Promise<{ units: number; stands: () => boolean }> {
    const inputs = (): string => `${countInputsStamp(this.dir)}\n${this.absent}`;
    const before = inputs();
    const stands = (): boolean => inputs() === before;
    return { units: await this.countPending(), stands };
  }

  private async countPending(): Promise<number> {
    const repo = await this.readRepository();
    if (!repo.root || repo.head === null) return 0;
    const held: StorageTree[] = [];
    if (repo.remote !== null && !this.absent) {
      held.push(readStorageTree(this.dir, repo.remote));
      const base = await this.git.run(["merge-base", repo.head, repo.remote]);
      if (base.code === 0) held.push(readStorageTree(this.dir, base.stdout.toString("utf8").trim()));
    }
    const mine = await this.workingTree();
    const tree = readStorageTree(this.dir, mine.tree);
    // A session in an earlier storage format that left Git has its only
    // copy here (DR-254).
    const earlier = this.host.store.earlierSessionPaths(this.key).filter((path) => !tree.has(path)).map((path) => storageUnitName(path));
    return new Set([...unitsHeldByNone([tree], held), ...mine.held.map(({ unit }) => unit), ...earlier]).size;
  }

  // -- the plan (space-33) ---------------------------------------------------

  /** The working tree as a tree object, through a temporary index, with
   * the units held back from it. */
  private async workingTree(): Promise<{ tree: string; held: HeldUnit[] }> {
    const index = join(tmpdir(), `spex-records-index-${randomUUID()}`);
    const options = { env: { GIT_INDEX_FILE: index } };
    try {
      const held = await this.stage(options);
      return { tree: await this.git.ok(["write-tree"], options), held };
    } finally { rmSync(index, { force: true }); }
  }

  /** Stage the working tree, each unit in which a file grew past the
   * limit staged as `HEAD` has it: whole or not at all, and one synced
   * before never reading as deleted. */
  private async stage(options: GitRunOptions = {}): Promise<HeldUnit[]> {
    const { held, large, paths } = await this.changes();
    const literal = (magic: string, files: string[]): string[] => files.map((file) => `:(${magic})${file}`);
    const listed = (specs: string[]): GitRunOptions => ({ ...options, input: specs.join("\0") });
    // Git never reads the large files themselves: they may be larger than
    // the disk has room for twice.
    await this.git.ok(["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"], listed([".", ...literal("exclude,literal", large)]));
    if (paths.length > 0) await this.git.ok(["reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul"], listed(literal("literal", paths)));
    return held;
  }

  /** What the working tree changed since `HEAD`: the units to hold back,
   * the largest first, their large files and every path of theirs, and
   * whether anything else changed. */
  private async changes(): Promise<{ held: HeldUnit[]; large: string[]; paths: string[]; others: boolean }> {
    const status = await this.git.run(["--no-optional-locks", "status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"]);
    if (status.code !== 0) throw new Error(failureSummary(status.stderr));
    const changed = status.stdout.toString("utf8").split("\0").filter(Boolean).map((line) => line.slice(3));
    const sizes = new Map<string, number>();
    for (const file of changed) {
      const size = statSync(join(this.dir, file), { throwIfNoEntry: false })?.size ?? 0;
      if (size > FILE_LIMIT_BYTES) sizes.set(file, size);
    }
    if (sizes.size > 0) {
      // Git LFS commits a pointer in such a file's place.
      const filters = (await this.git.ok(["check-attr", "-z", "--stdin", "filter"], { input: [...sizes.keys()].join("\0") })).split("\0");
      for (let at = 0; at + 2 < filters.length; at += 3) if (filters[at + 2] === "lfs") sizes.delete(filters[at]!);
    }
    if (sizes.size === 0) return { held: [], large: [], paths: [], others: changed.length > 0 };
    const files = new Set([...readStorageTree(this.dir, "HEAD").keys(), ...changed]);
    const packages = specPackageFolders(files);
    const held = new Map<string, HeldUnit>();
    for (const [file, size] of sizes) {
      const unit = storageUnitName(file, packages);
      if (size > (held.get(unit)?.size ?? 0)) held.set(unit, { unit, label: this.unitLabel(unit), size });
    }
    const within = (file: string): boolean => held.has(storageUnitName(file, packages));
    return { held: [...held.values()].sort((a, b) => b.size - a.size), large: [...sizes.keys()], paths: [...files].filter(within), others: !changed.every(within) };
  }

  /** What a unit is called, read from the working tree. */
  private unitLabel(unit: string): string {
    const id = unit.slice(unit.indexOf("/") + 1);
    const file = (): Buffer | undefined => { try { return readFileSync(join(this.dir, `${unit}.json`)); } catch { return undefined; } };
    switch (recordsUnitKind(unit)) {
      case "session": return this.host.store.describeSession(id)?.title ?? id.slice(0, 8);
      case "intent": return intentFileTitle(file()) ?? id.slice(0, 8);
      case "authoring": return authoringTitle(file()) ?? id;
      default: return unit;
    }
  }

  /** The units whose changes are told: a session in an earlier storage
   * format leaves Git with its files kept here, which is no change of the
   * reader's (space-33, DR-254). */
  private reported(units: StorageMergeUnit[]): StorageMergeUnit[] {
    return units.filter(({ name, changed }) => changed.theirs || recordsUnitKind(name) !== "session"
      || !this.host.store.isEarlierSession(this.key, name.slice("sessions/".length)));
  }

  /** The plan of the working tree `mine` against the branch as last
   * fetched, `remote`; against nothing where the records repository was
   * last seen without it; against `HEAD` where nothing is known of it, or
   * where the two share no history and are not being combined (space-33). */
  private async computeWorkingLists(head: string, mine: string, remote: string | null): Promise<{ plan: LastPlan; lists: Lists }> {
    let theirs = head;
    let base = head;
    if (this.absent) { theirs = EMPTY_TREE; base = EMPTY_TREE; }
    else if (remote !== null) {
      const merged = await this.git.run(["merge-base", head, remote]);
      if (merged.code === 0) { theirs = remote; base = merged.stdout.toString("utf8").trim(); }
      else if (this.combining) { theirs = remote; base = EMPTY_TREE; }
    }
    const trees: StorageTrees = { ours: readStorageTree(this.dir, mine), theirs: readStorageTree(this.dir, theirs), base: readStorageTree(this.dir, base) };
    const units = planStorageUnits(trees);
    const lists = await this.reader.describe(this.reported(units), trees, { ours: null, theirs, base });
    return { plan: { ours: null, oursTree: mine, theirs, base, units }, lists };
  }

  // -- operations (space-31) -------------------------------------------------

  /** A clone a sync can work on: Git runs, `spex` is checked out with a
   * commit, and no merge from a terminal is pending (space-11). */
  private async requireReady(): Promise<RootRepository> {
    const repo = await this.readRepository();
    if (!repo.git.ok) throw new CoreError("invalid_request", repo.git.guidance);
    if (!repo.root) throw new CoreError("invalid_request", initializeFirst());
    if (repo.checkedOut !== SPEX_BRANCH) {
      throw new CoreError("invalid_request", repo.checkedOut
        ? i18n._({
            id: "On {branch}; check out spex in a terminal",
            values: { branch: repo.checkedOut },
            comment: "Refusal: the project's records sit on another Git branch; spex is the branch's own name",
          })
        : i18n._({
            id: "Not on a branch; check out spex in a terminal",
            comment: "Refusal: the project's records name no Git branch; spex is the branch's own name",
          }));
    }
    if (repo.mergePending) {
      throw new CoreError("invalid_request", i18n._({
        id: "Finish or abort the merge in your terminal",
        comment: "Refusal: a Git merge is pending in the project's records",
      }));
    }
    if (repo.head === null) {
      throw new CoreError("invalid_request", i18n._({
        id: "These records hold no commit yet — Refresh, then Retry",
        comment: "Refusal: the Git repository holding the project's records has no commit to sync; Refresh is the Records surface's control",
      }));
    }
    return repo;
  }

  /** Run the clone's one operation (space-31), after a fetch running
   * outside it. */
  private runOperation(op: RecordsOp, body: () => Promise<void>, quiet = false): void {
    const before = this.phase;
    this.boundary += 1;
    this.op = op;
    this.quiet = quiet;
    this.yielding = false;
    this.current = (async () => {
      await this.fetching;
      this.ended = undefined;
      try { await body(); }
      catch (error) {
        // A quiet sync that gave way leaves the row as it found it: what
        // it saved or fetched stands, and the next one goes on from there.
        // A turn that began meanwhile explains any failure it met.
        this.ended = quiet && (this.yielding || error instanceof QuietYield || this.host.turnRunning(this.key)) ? before : undefined;
        if (this.ended) return;
        const step = this.phase.phase === "running" ? this.phase.step : "save";
        const failure: GitFailure = error instanceof RecordsStopped
          ? error.failure
          : { cause: "git", message: failureSummary(error instanceof Error ? error.message : String(error)), guidance: retryGuidance(), retry: true };
        this.phase = { phase: "stopped", op, step: error instanceof RecordsStopped ? error.step : step, ...failure };
      } finally {
        // An ending is shown with the lists it leaves: a row read between
        // never pairs the new phase with the former lists (space-29).
        const ended = this.takeEnded();
        try {
          // Ended in choices, the sync's plan stands; any other ending
          // reads the working tree (space-9).
          if (ended) await this.refreshCurrentLists(ended.phase === "choices");
        } catch (error) { console.error(`spex: records listing failed: ${error instanceof Error ? error.message : String(error)}`); }
        if (ended) this.phase = ended;
        this.current = undefined;
        this.quiet = false;
        try { await this.broadcast(!ended && this.phase.phase !== "choices"); }
        catch (error) { console.error(`spex: records state failed: ${error instanceof Error ? error.message : String(error)}`); }
      }
    })();
  }

  /** Enter a step. Check enters with no Stop, offered once its Git child
   * runs (space-16). */
  private async enter(step: SyncStep, cancelable: boolean): Promise<void> {
    this.phase = { phase: "running", op: this.op, step, since: Date.now(), cancelable, quiet: this.quiet };
    await this.broadcast(false);
    await this.host.beforeStep?.({ op: this.op, step, repository: this.key });
    // What an Apply wrote is always read again; a push writes nothing here.
    if (step !== "refresh") this.giveWay(step !== "push");
  }

  /** A quiet sync ends here where it was asked to, or where a turn began
   * and this step would read or write beneath it. */
  private giveWay(records: boolean): void {
    if (this.quiet && (this.yielding || (records && this.host.turnRunning(this.key)))) throw new QuietYield();
  }

  /** Wait out a quiet sync, asked to give way; true where an operation
   * the reader began runs instead. */
  private async taken(): Promise<boolean> {
    while (this.current) {
      if (!this.quiet) return true;
      this.cancel();
      await this.current;
    }
    return false;
  }

  /** The core's own sync of this clone (DR-275), `tip` being its branch as
   * just listed: only where one side holds something the other lacks, and
   * never beneath a turn, over a question the reader has not answered, or
   * for a clone a terminal left unready. It applies no deletion. Ends with
   * the sync. */
  async syncQuietly(url: string, tip: string | null, eligible: () => boolean): Promise<void> {
    const waits = (): boolean => !eligible() || this.current !== undefined || this.host.turnRunning(this.key)
      || this.phase.phase === "choices" || this.phase.phase === "unrelated";
    if (this.branch() === null || waits()) return;
    const repo = await this.readRepository();
    if (!repo.root || repo.head === null || repo.checkedOut !== SPEX_BRANCH || repo.mergePending || waits()) return;
    if (tip === null && repo.remote !== null) return this.noteTip(url, null);
    if (this.phase.phase === "removed") this.phase = { phase: "idle" };
    this.learnt(tip === null);
    if (tip === repo.remote && repo.head === repo.remote && !(await this.changes()).others) return;
    if (waits() || this.blocking(false)) return;
    this.runOperation("sync", () => this.syncNow({ choices: {}, pushAgain: false, quiet: { tip } }), true);
    await this.current;
  }

  /** Show an act refused before it began, where no reply can say so. */
  refused(error: CoreError): void {
    if (this.current) return;
    this.phase = { phase: "stopped", op: "sync", step: "save", cause: "validation", message: error.message, guidance: retryGuidance(), retry: true };
  }

  /** A clone just opened from its branch, holding `received` units. */
  opened(received: number): void {
    const at = Date.now();
    this.host.store.setPref(this.lastSyncKey(), { at, sent: 0, received });
    this.learnt(false);
    this.phase = { phase: "done", at, sent: 0, received, pushed: false };
  }

  /** Pair the project with its code in `folder` (DR-275): a Git folder
   * there already, else the code cloned from where the records name it. */
  async openCode(folder: string): Promise<void> {
    if (await this.taken()) return;
    this.runOperation("open", async () => {
      const received = this.lastSync()?.received ?? 0;
      await this.enter("code", false);
      if (!(await this.host.isWorkTreeRoot(folder))) await this.cloneCode(folder);
      this.host.store.rebindProject({ id: this.key, path: folder });
      this.host.environmentPaired(this.key);
      this.host.repositoriesChanged();
      await this.host.rescanSessions(this.key);
      this.host.ledgerChanged([this.key]);
      this.ended = { phase: "done", at: Date.now(), sent: 0, received, pushed: false };
    });
  }

  /** Clone the project's code beside `folder`, then name it so: a clone
   * cut short leaves nothing under the name the reader chose. */
  private async cloneCode(folder: string): Promise<void> {
    const guidance = i18n._({
      id: "The records are here — Choose folder… for the code",
      comment: "Guidance after opening a project brought its records but not its code; Choose folder… is the row's control that pairs the records with a folder holding the code",
    });
    const stop = (failure: Pick<GitFailure, "cause" | "message" | "command">): RecordsStopped => new RecordsStopped("code", { ...failure, guidance, retry: false });
    // Records can still name another computer's SSH address of public code.
    const named = this.project()?.remote;
    if (!named) {
      throw stop({ cause: "gone", message: i18n._({
        id: "The records name no address for the code",
        comment: "Opening a project stopped: its code was on another computer alone, with no Git remote to clone it from",
      }) });
    }
    const remote = canonicalCodeRemote(named);
    const checked = validateRemoteUrl(remote);
    if (!checked.ok) throw stop({ cause: "validation", message: checked.reason });
    const partial = join(dirname(folder), `.${basename(folder)}.spex-open`);
    mkdirSync(dirname(folder), { recursive: true });
    discardTree(partial, "an interrupted clone of the code");
    try {
      const run = await this.git.run(["clone", "--progress", "--", remote, partial], { transport: true });
      if (run.code !== 0) throw stop(classifyTransportFailure(run, remote, gitCommand(["clone", remote, folder])));
      // An empty folder gives its name up; any other refuses here.
      if (existsSync(folder)) rmdirSync(folder);
      renameSync(partial, folder);
    } finally { discardTree(partial, "an interrupted clone of the code"); }
  }

  /** A sync the reader asked for (space-12): one asked while another of
   * theirs runs joins it, and a quiet one gives way to it. Nothing beneath
   * the clone is refused meanwhile (space-21). */
  async sync(input: { branch?: { name: string; existing: boolean }; choices?: Record<string, RecordsChoice>; join?: boolean; pushAgain?: boolean }): Promise<{ accepted: true }> {
    if (await this.taken()) return { accepted: true };
    if (this.owner.url() === null) throw new CoreError("invalid_request", connectFirst());
    const repo = await this.requireReady();
    const first = await this.firstBranch(repo.branch, input.branch);
    // The operation repairs its marker again first (space-67), so the
    // finding an earlier repair left never refuses this admission.
    const blocking = this.blocking(false);
    if (blocking) throw new CoreError("invalid_request", `${blocking.file}: ${blocking.reason}`);
    // A sync begun while this one was admitted is the one it joins.
    if (await this.taken()) return { accepted: true };
    const choices = this.chosen(input.choices ?? {});
    if (input.join) this.combining = true;
    this.runOperation("sync", () => this.syncNow({ choices, pushAgain: input.pushAgain === true, ...(first ? { first } : {}) }));
    return { accepted: true };
  }

  /** Refuse a name no project's branch has. */
  async requireBranch(name: string): Promise<void> {
    if (name.startsWith(PROJECT_BRANCHES) && await this.git.succeeds(["check-ref-format", "--branch", name])) return;
    throw new CoreError("invalid_request", i18n._({
      id: "{branch} is not a branch name Spex can use — type another",
      values: { branch: name },
      comment: "Refusal: the name typed for a project's branch in the records repository is no valid Git branch name, or does not begin with project/; {branch} is what was typed",
    }));
  }

  /** The branch a project's first sync names, checked before anything
   * runs; undefined for a clone that syncs already. */
  private async firstBranch(held: string | null, named: SyncInput["first"]): Promise<SyncInput["first"]> {
    const refuse = (message: string): never => { throw new CoreError("invalid_request", message); };
    if (held !== null) {
      if (named && named.name !== held) {
        refuse(i18n._({
          id: "{name} syncs with {branch} already — stop syncing it first",
          values: { name: projectNameOf(this.key), branch: held },
          comment: "Refusal: a sync named another branch for a project that syncs already; {name} is the project, {branch} the Git branch it syncs with",
        }));
      }
      return undefined;
    }
    if (!named) {
      return refuse(i18n._({
        id: "Choose a branch for {name} first",
        values: { name: projectNameOf(this.key) },
        comment: "Refusal: a sync was asked of a project that syncs with no branch of the records repository yet; {name} is the project",
      }));
    }
    await this.requireBranch(named.name);
    const other = this.owner.syncedBy(named.name, this.key);
    if (other !== undefined) {
      refuse(branchTaken(other, named.name));
    }
    return named;
  }

  /** The reader's choices, validated against the plan they answer
   * (space-18). */
  private chosen(given: Record<string, RecordsChoice>): Record<string, StorageChoice> {
    const choices: Record<string, StorageChoice> = {};
    for (const [name, choice] of Object.entries(given)) {
      const unit = this.plan?.units.find((u) => u.name === name);
      if (!unit) throw new CoreError("invalid_request", unknownUnit(name));
      if (unit.choice !== "conflict") {
        const label = [...this.lists.local, ...this.lists.incoming].find((u: RecordsUnit) => u.unit === name)?.label ?? name;
        throw new CoreError("invalid_request", i18n._({
          id: "{label} needs no choice — Sync again",
          values: { label },
          comment: "Refusal: a choice was sent for a change both sides agree on; {label} is the change's own label; Sync is the row's control",
        }));
      }
      choices[name] = choice === "mine" ? "ours" : "theirs";
    }
    return choices;
  }

  /** The first blocking diagnostic refusing this clone's sync (space-11):
   * one of a file inside this clone or of a home file outside
   * `workspace/`, never another clone's. A refresh's finding is what the
   * files said when it last re-read them; it stays under issues but
   * admits the sync, whose Save validates the exact staged files. While
   * the repair marker stands, admission sets aside every diagnostic of a
   * file inside this clone — the repair's own finding and what a half
   * applied selection reads as among them — which `repaired` reads again
   * once this operation's repair has run (space-67). */
  private blocking(repaired: boolean): StorageDiagnostic | undefined {
    const deferred = !repaired && existsSync(this.markerPath());
    const own = deferred ? [] : this.diagnostics().filter((d) => d !== this.refreshProblem && (repaired || !d.file.endsWith(`/${APPLY_MARKER}`)));
    const home = resolve(this.host.home);
    const workspace = this.host.store.home.workspace;
    const within = (dir: string, file: string): boolean => { const rel = relative(dir, file); return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel); };
    const mine = (file: string): boolean => {
      const path = resolve(home, file);
      return within(this.dir, path) ? !deferred : !within(workspace, path);
    };
    return [...this.owner.storageDiagnostics().filter((d) => mine(d.file)), ...own].find((d) => d.blocking);
  }

  /** Stop (space-16): end the step's Git child, and a quiet sync at its
   * next step. */
  cancel(): boolean {
    this.yielding = this.quiet;
    return this.git.cancel() || this.yielding;
  }

  /** Cancel a transport and wait for the operation to settle. */
  async stop(): Promise<void> {
    this.cancel();
    await this.fetching;
    await this.current;
  }

  // -- the steps (space-12, space-15) ----------------------------------------

  /** An admitted sync's work: the repair marker finished first, the
   * blocking issues read once it has ended (space-67), then the steps. A
   * push rejected runs them once more from Check, and an Apply whose unit
   * changed since its base once more from Save (space-19). */
  private async syncNow(input: SyncInput): Promise<void> {
    await this.repairIfMarked();
    const found = this.blocking(true);
    if (found) {
      throw new RecordsStopped("save", {
        cause: "validation",
        message: `${found.file}: ${found.reason}`,
        guidance: i18n._({
          id: "Nothing was saved. Fix or remove the file, then sync again.",
          comment: "Guidance where a file under the home failed validation before the save",
        }),
        retry: true,
      });
    }
    let next: "save" | "check" | "compare" | "apply" | "push" = "save";
    let restarts = 0;
    let rechecks = 0;
    let pending: Pending | undefined;
    let sent = 0;
    let received = 0;
    // Both are read once, at Check, for the whole of its round: a change
    // of either waits for this operation (DR-111).
    let url = "";
    let branch = "";
    for (;;) {
      switch (next) {
        case "save": {
          await this.enter("save", false);
          await this.save();
          next = "check";
          break;
        }
        case "check": {
          await this.enter("check", false);
          const named = input.first?.name ?? this.branch();
          const at = this.owner.url();
          if (at === null || named === null) {
            throw new RecordsStopped("check", { cause: "git", message: connectFirst(), guidance: retryGuidance(), retry: false });
          }
          url = at;
          branch = named;
          const found = await this.check(url, branch, input, rechecks === 0 ? input.quiet : undefined);
          if (found === "removed") { this.ended = { phase: "removed" }; return; }
          if (found === "empty") {
            sent = planStorageUnits({ ours: readStorageTree(this.dir, "HEAD"), theirs: new Map(), base: new Map() }).length;
            next = "push";
          } else next = "compare";
          break;
        }
        case "compare": {
          await this.enter("compare", false);
          const result = await this.compare(input.choices);
          if (result.outcome === "unrelated") { this.ended = { phase: "unrelated" }; return; }
          if (result.outcome === "deletions") { this.ended = { phase: "deletions" }; return; }
          if (result.outcome === "choices") { this.ended = { phase: "choices" }; return; }
          if (result.outcome === "nothing") { sent = result.counts.sent; next = "push"; break; }
          pending = result.pending;
          sent = pending.counts.sent;
          next = "apply";
          break;
        }
        case "apply": {
          await this.enter("apply", false);
          if (await this.apply(pending as Pending) === "restart") {
            if (restarts >= 1) throw changedTwice();
            restarts += 1;
            next = "save";
            break;
          }
          received += (pending as Pending).counts.received;
          await this.enter("refresh", false);
          await this.refresh();
          next = "push";
          break;
        }
        case "push": {
          await this.enter("push", true);
          const pushed = await this.push(url, branch);
          if (pushed === "rejected") {
            if (rechecks >= 1) throw rejectedTwice(remoteHost(url));
            rechecks += 1;
            next = "check";
            break;
          }
          const at = Date.now();
          this.host.store.setPref(this.lastSyncKey(), { at, sent, received });
          this.combining = false;
          this.ended = { phase: "done", at, sent, received, pushed: pushed === "ok" };
          return;
        }
      }
    }
  }

  /** Capture published code changes only at Save, never during reads. */
  private async refreshCodeRemote(): Promise<void> {
    const paired = this.host.store.home.folderOf(this.key);
    if (!paired || !existsSync(join(paired.path, ".git")) || !existsSync(this.repository.projectFile)) return;
    const git = new RecordsGit(paired.path, this.host.env);
    const root = await git.ok(["rev-parse", "--show-toplevel"]);
    if (realpathSync(root) !== realpathSync(paired.path)) return;
    const remotes = await git.ok(["remote"]);
    const origin = remotes.split(/\r?\n/).includes("origin")
      ? await git.ok(["remote", "get-url", "origin"]) : null;
    if (origin !== null) {
      const checked = validateRemoteUrl(origin);
      if (!checked.ok) throw new RecordsStopped("save", { cause: "validation", message: checked.reason, guidance: retryGuidance(), retry: true });
    }
    const remote = origin === null ? null : canonicalCodeRemote(origin);
    // A pair or clone may move while Git runs. Never write an old pair,
    // and read the latest file here so another writer's name survives.
    if (this.host.store.home.folderOf(this.key)?.path !== paired.path) return;
    const file = this.repository.projectFile;
    const project = parseProjectFile(readJsonFile(file), file);
    // Another computer may reach the same code by another address: the
    // one recorded stands, or each would write its own at every sync.
    const recorded = project.remote;
    if (remote !== null && recorded !== null && canonicalCodeRemote(recorded) === recorded && repositoryIdentity(recorded) === repositoryIdentity(remote)) return;
    if (project.remote !== remote) writeApplicationFile(file, { ...project, remote });
  }

  private async save(): Promise<void> {
    const stop = (message: string, guidance: string, retry = true): RecordsStopped => new RecordsStopped("save", { cause: "validation", message, guidance, retry });
    // The HEAD this Save stages against, read before anything is staged:
    // the commit's parent and the version its ref update names.
    const head = await this.git.ok(["rev-parse", "HEAD"]);
    // A clone removed meanwhile refuses with nothing made where it stood,
    // as any failing system call does, through the retryable stop.
    try { prepareStorageGitFiles(this.dir, this.host.store.untrackedSessionPaths(this.key)); }
    catch (error) { if (systemFailure(error)) throw error; throw stop(error instanceof StorageFormatError ? `${error.file}: ${error.reason}` : error instanceof Error ? error.message : String(error), i18n._({
      id: "Nothing was saved. Fix the sync rules file, then sync again.",
      comment: "Guidance where the sync rules file could not be refreshed",
    })); }
    await this.refreshCodeRemote();
    if (this.owner.holdsCodeOf(this.key)) {
      throw stop(codeInRecords(projectNameOf(this.key)), i18n._({
        id: "Nothing was sent. Choose Change… and name another repository, then Sync",
        comment: "Guidance where a project's code turned out to be in the records repository; Change… and Sync are controls of the Records surface",
      }), false);
    }
    this.tooLarge = await this.stage();
    // A session in an earlier storage format leaves Git, its files where
    // they are: ignored as if absent (storage-17, DR-254).
    // Its paths go through stdin: a long history outgrows a command line.
    const earlier = this.host.store.earlierSessionPaths(this.key);
    if (earlier.length) {
      await this.git.ok(["rm", "--cached", "-r", "-q", "--ignore-unmatch", "--pathspec-from-file=-", "--pathspec-file-nul"], { input: earlier.join("\0") });
    }
    const staged = (await this.git.ok(["diff", "--cached", "--name-only", "-z"])).split("\0").filter(Boolean);
    const leak = staged.find((p) => !portable(p));
    if (leak) {
      await this.git.run(["reset", "-q"]);
      throw stop(
        i18n._({
          id: "Refusing to share {leak}",
          values: { leak },
          comment: "A stopped save's message: a staged file belongs to a family the home never shares; {leak} is its path",
        }),
        i18n._({
          id: "This file never syncs — nothing was saved",
          comment: "Guidance under a save that refused to share a file of a kind that never leaves this computer; the sync rules say which",
        }),
      );
    }
    // What is validated is the staged tree itself, and that tree is what
    // the commit records, on the HEAD it was staged against: a file written
    // beside the Save stays a local change, and a HEAD moved meanwhile
    // refuses the commit as Git's conditional ref write does.
    const tree = await this.git.ok(["write-tree"]);
    // The staged files validated whole supersede a refresh's earlier finding.
    try { await validateStorageSnapshot(this.dir, tree, this.validation()); this.refreshProblem = undefined; }
    catch (error) {
      await this.git.run(["reset", "-q"]);
      if (systemFailure(error)) throw error;
      throw stop(error instanceof StorageFormatError ? `${error.file}: ${error.reason}` : error instanceof Error ? error.message : String(error), i18n._({
        id: "Nothing was saved. Fix or remove the file, then sync again.",
        comment: "Guidance where a file under the home failed validation before the save",
      }));
    }
    await this.host.beforeStep?.({ op: "sync", step: "save", repository: this.key, at: "commit" });
    this.giveWay(true);
    if (tree === await this.git.ok(["rev-parse", `${head}^{tree}`])) return;
    const packages = specPackageFolders(readStorageTree(this.dir, tree).keys());
    const units = [...new Set(staged.map((file) => storageUnitName(file, packages)))].sort();
    const commit = await this.git.run([...(await this.git.committerArgs()), "commit-tree", tree, "-p", head, "-m", `Sync from ${hostname()}\n\n${units.join("\n")}`]);
    if (commit.code !== 0) {
      throw new RecordsStopped("save", {
        cause: "git",
        message: failureSummary(commit.stderr) || i18n._({
          id: "Git could not commit",
          comment: "A stopped save's message where git failed and printed nothing",
        }),
        guidance: i18n._({
          id: "Retry; if it fails again, run git commit in a terminal for detail.",
          comment: "Guidance under a commit git failed; git commit is the command's own name",
        }),
        retry: true,
      });
    }
    const saved = commit.stdout.toString("utf8").trim();
    const moved = await this.git.run(["update-ref", `refs/heads/${SPEX_BRANCH}`, saved, head]);
    if (moved.code !== 0) throw new RecordsStopped("save", { cause: "git", message: failureSummary(moved.stderr), guidance: retryGuidance(), retry: true });
  }

  private validation(): ApplyStorageOptions["validate"] {
    return {
      own: this.own, libraryDir: this.host.libraryDir,
      ...(this.quiet ? { sessionReader: this.host.store.sessionReader } : {}),
    };
  }

  /** Step 2 — Check: ask the records repository for the branch, then
   * fetch it without merging (space-8, space-12). `empty` where the
   * repository holds no such branch and this clone never synced with it,
   * or the reader asked to push it again; `removed` where this clone had
   * synced with it. A project's first sync settles its branch here. */
  private async check(url: string, branch: string, input: SyncInput, listed: SyncInput["quiet"]): Promise<"empty" | "held" | "removed"> {
    const tip = listed ? listed.tip : await this.tipOf(url, branch);
    const held = tip !== null;
    this.owner.branchSeen(branch, tip);
    if (input.first) this.nameBranch(input.first, held);
    if (!held) {
      const synced = await this.commitOf(RECORDS_REF) !== null;
      this.learnt(true);
      if (synced && !input.pushAgain) return "removed";
      if (synced) await this.git.ok(["update-ref", "-d", RECORDS_REF]);
      return "empty";
    }
    // A fetch cut short may have moved the ref and left large files behind.
    if (await this.commitOf(RECORDS_REF) !== tip || storageTreeUsesLfs(this.dir, RECORDS_REF)) await this.fetch(url, branch);
    const holder = await this.arrivingHeld();
    if (holder) {
      // A branch this project never shared leaves it on this computer only.
      const shared = await this.git.succeeds(["merge-base", RECORDS_REF, "HEAD"]);
      if (!shared) this.forgetBranch();
      throw heldElsewhere(holder, branch, shared);
    }
    this.learnt(false);
    return "held";
  }

  /** The project here that holds a record the branch as fetched would
   * bring this one (space-169). */
  private async arrivingHeld(): Promise<ReturnType<RecordsOwner["holderOf"]>> {
    if (this.own || await this.git.succeeds(["merge-base", "--is-ancestor", RECORDS_REF, "HEAD"])) return undefined;
    const tree = readStorageTree(this.dir, RECORDS_REF);
    const files = new Map<string, string>();
    for (const [path, blob] of tree) if (isAuthoringFile(path)) files.set(path, await this.git.ok(["cat-file", "blob", blob]));
    const arriving = recordsAmong(tree.keys(), (path) => files.get(path)!);
    for (const record of recordsIn(this.dir)) arriving.delete(record);
    return arriving.size === 0 ? undefined : this.owner.holderOf(arriving, this.key);
  }

  /** The branch's tip at the records repository; null where it has none. */
  private async tipOf(url: string, branch: string): Promise<string | null> {
    const ref = `refs/heads/${branch}`;
    const heads = await this.git.run(["ls-remote", "--heads", url, ref], { transport: true });
    if (heads.code !== 0) throw new RecordsStopped("check", classifyTransportFailure(heads, url, gitCommand(["ls-remote", url])));
    return heads.stdout.toString("utf8").split(/\r?\n/).find((line) => line.endsWith(`\t${ref}`))?.split("\t")[0] ?? null;
  }

  /** Record the branch a first sync named, once the records repository
   * answered as the reader expected: a new one it does not hold, or one
   * it does. */
  private nameBranch(first: { name: string; existing: boolean }, held: boolean): void {
    if (this.branch() === first.name) return;
    if (first.existing !== held) {
      throw new RecordsStopped("check", {
        cause: held ? "refused" : "gone",
        message: held
          ? i18n._({
              id: "The records repository has {branch} already",
              values: { branch: first.name },
              comment: "A stopped first sync: the branch the reader named as new exists there; {branch} is the Git branch",
            })
          : i18n._({
              id: "The records repository no longer has {branch}",
              values: { branch: first.name },
              comment: "A stopped first sync: the branch the reader picked was removed meanwhile; {branch} is the Git branch",
            }),
        guidance: i18n._({
          id: "Refresh, then choose the project's branch again",
          comment: "Guidance under a first sync whose branch was not as the reader saw it; Refresh is the Records surface's control",
        }),
        retry: false,
      });
    }
    // Another project may have taken it since this sync was admitted.
    const other = this.owner.syncedBy(first.name, this.key);
    if (other !== undefined) throw new RecordsStopped("check", { cause: "validation", message: branchTaken(other, first.name), guidance: "", retry: false });
    this.gitStep(["update-ref", "-d", RECORDS_REF]);
    this.gitStep(["config", "--local", BRANCH_KEY, first.name]);
    this.boundary += 1;
  }

  /** The global clone holds the remote itself, where a second address
   * would have Git push twice. */
  private named(url: string): string[] { return this.own ? [] : namedRemote(url); }

  private fetch(url: string, branch: string): Promise<void> {
    return fetchBranch(this.git, this.dir, url, branch, this.named(url), ["-C", this.dir, "fetch", url, branchRefspec(branch)]);
  }

  /** Step 3 — Compare: the plan of HEAD against the branch as fetched,
   * over their ancestor, or the empty tree where the reader combines two
   * histories (space-13, space-14, space-33). A clone holding nothing of
   * its own joins an unrelated history by itself, taking its side of every
   * unit both hold (space-59). */
  private async compare(choices: Record<string, StorageChoice>): Promise<CompareResult> {
    const head = await this.git.ok(["rev-parse", "HEAD"]);
    const remote = await this.git.ok(["rev-parse", RECORDS_REF]);
    const merged = await this.git.run(["merge-base", head, remote]);
    const unrelated = merged.code !== 0;
    const adopts = unrelated && await this.holdsNothingOfItsOwn(head, remote);
    if (unrelated && !this.combining && !adopts) return { outcome: "unrelated" };
    const base = unrelated ? EMPTY_TREE : merged.stdout.toString("utf8").trim();
    const trees: StorageTrees = { ours: readStorageTree(this.dir, head), theirs: readStorageTree(this.dir, remote), base: readStorageTree(this.dir, base) };
    const units = planStorageUnits(trees);
    const reported = this.reported(units);
    this.lists = await this.reader.describe(reported, trees, { ours: head, theirs: remote, base });
    this.plan = { ours: head, oursTree: head, theirs: remote, base, units };
    this.listsRevision += 1;
    const local = reported.filter((u) => u.choice === "ours" && u.changed.ours && !u.changed.theirs);
    const incoming = units.filter((u) => u.choice === "theirs");
    const conflicts = units.filter((u) => u.choice === "conflict");
    if (await this.git.succeeds(["merge-base", "--is-ancestor", remote, head])) {
      return { outcome: "nothing", counts: { sent: local.length, received: 0 } };
    }
    if (adopts && Object.keys(choices).length === 0) {
      choices = Object.fromEntries(conflicts.map((c) => [c.name, "theirs" as const]));
    }
    const mismatch = conflicts.some((c) => choices[c.name] === undefined)
      || Object.keys(choices).some((name) => { const unit = units.find((u) => u.name === name); return !unit || (unit.choice !== "conflict" && unit.choice !== choices[name]); });
    if (mismatch) return { outcome: "choices" };
    const gone = (unit: StorageMergeUnit): boolean => !unit.paths.some((path) => trees.theirs.has(path));
    if (this.quiet && incoming.some(gone)) return { outcome: "deletions" };
    // Its local change stands in no commit, so neither side may win.
    const held = this.tooLarge.find(({ unit }) => units.some((u) => u.name === unit && u.changed.theirs));
    if (held) {
      throw new RecordsStopped("compare", {
        cause: "size_limit",
        message: i18n._({
          id: "“{label}” is too large to sync, and it changed at the records repository too",
          values: { label: held.label },
          comment: "A stopped sync's message: a file over the size limit keeps this change on this computer, while another computer's change of the same record arrived; {label} names the record",
        }),
        guidance: i18n._({
          id: "Make its large file smaller or remove it, then Retry.",
          comment: "Guidance under a sync stopped because a record changed on both sides and is too large to send",
        }),
        retry: true,
      });
    }
    const resolved = resolveStorageChoices(units, Object.fromEntries(conflicts.map((c) => [c.name, choices[c.name]])));
    const counts = {
      sent: local.length + conflicts.filter((c) => resolved.get(c.name) === "ours").length,
      received: incoming.length + conflicts.filter((c) => resolved.get(c.name) === "theirs").length,
    };
    return { outcome: "apply", pending: { head, remote, base, units, resolved, counts } };
  }

  /** Whether the clone still holds only what Spex generated in it
   * (space-59): its recorded bootstrap's files, beside the `spex.lock` the
   * core resolves from the bootstrap's requests and any file already the
   * records repository's own. Missing proof makes the reader decide. */
  private async holdsNothingOfItsOwn(head: string, remote: string): Promise<boolean> {
    const proof = await this.git.run(["config", "--local", "--get", "spex.bootstrap"]);
    const bootstrap = proof.stdout.toString("utf8").trim();
    if (proof.code !== 0 || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(bootstrap)) return false;
    if (!(await this.git.succeeds(["merge-base", "--is-ancestor", bootstrap, head]))) return false;
    const entries = async (commit: string): Promise<string[]> => (await this.git.ok(["ls-tree", "-r", "-z", "--full-tree", commit]))
      .split("\0").filter((line) => line !== "");
    const [kept, generated, hosted] = [await entries(head), await entries(bootstrap), await entries(remote)];
    const pathOf = (line: string): string => line.slice(line.indexOf("\t") + 1);
    // On disk, files Git ignores among them: a session, intent or
    // authoring session is the reader's unless the remote holds it. An id
    // begins each name, after a dot for the lease an Apply took.
    const recordOf = (path: string): string => (/^[^/]+\/\.?[^./]+/.exec(path)?.[0] ?? path).replace("/.", "/");
    const records = new Set(hosted.map((line) => recordOf(pathOf(line))));
    for (const folder of ["sessions", "intents", "authoring"]) {
      let names: string[];
      try { names = readdirSync(join(this.dir, folder)); }
      catch (error) {
        // A folder that does not read may hold anything: the join asks.
        if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) continue;
        return false;
      }
      if (names.some((name) => !records.has(recordOf(`${folder}/${name}`)))) return false;
    }
    const paths = new Set(kept.map(pathOf));
    if (!generated.every((line) => paths.has(pathOf(line)))) return false;
    const unowned = new Set([...generated, ...hosted]);
    const others = kept.filter((line) => !unowned.has(line)).map(pathOf);
    if (others.length === 0) return true;
    if (others.length > 1 || others[0] !== "spex.lock") return false;
    const read = async (file: string): Promise<string> => (await this.git.run(["show", file])).stdout.toString("utf8");
    try { return parseLock(await read(`${head}:spex.lock`)).requests === requestsDigest(await read(`${bootstrap}:spex.yaml`)); }
    catch { return false; }
  }

  private markerPath(): string { return join(this.dir, APPLY_MARKER); }

  /** The Apply's and the repair's write options: the clone's session
   * store, whose lease each session's write takes, and the check an
   * authoring unit's write meets at its instant (space-19). */
  private writeOptions(): ApplyStorageOptions {
    return {
      sessions: this.repository.store,
      prefsFile: prefsFileOf(this.host.home),
      validate: this.validation(),
      beforeAuthoringWrite: (unit) => this.host.assertAuthoringWritable?.(this.key, unit.slice("authoring/".length)),
    };
  }

  /** Write a selection while no session starts in the clone, which could
   * take over one just arriving (DR-275). */
  private async writeSelection(...selection: Parameters<typeof applyStorageSelection>): ReturnType<typeof applyStorageSelection> {
    const end = await this.host.store.sessionsTurn(this.key);
    try { return await applyStorageSelection(...selection); }
    finally { end(); }
  }

  /** Step 4 — Apply: the validated selection written unit by unit under
   * the version Save committed, then one merge commit of the candidate's
   * tree or a fast-forward, never a Git merge (space-19). A refused write
   * records no merge commit. */
  private async apply(pending: Pending): Promise<"restart" | void> {
    const marker = this.markerPath();
    let result: Awaited<ReturnType<typeof applyStorageSelection>>;
    try {
      result = await this.writeSelection(
        this.dir,
        { ours: pending.head, theirs: pending.remote, base: pending.base, unrelated: pending.base === EMPTY_TREE, units: pending.units },
        Object.fromEntries(pending.resolved),
        {
          ...this.writeOptions(),
          beforeWrite: () => {
            this.giveWay(true);
            const record: ApplyMarker = { v: 1, ours: pending.head, theirs: pending.remote, base: pending.base, choices: Object.fromEntries(pending.resolved), at: Date.now() };
            writeApplicationFile(marker, record);
          },
        },
      );
    } catch (error) {
      // A held lease interrupts the apply: the marker stays, and the next
      // admission's repair finishes the recorded selection once it is free,
      // so units that name one another never stand half applied. A changed
      // unit makes the selection obsolete: what was written is an ordinary
      // local change, and the sync replans from Save.
      if (error instanceof StorageDestinationRefused) throw this.unsafeDestination(error);
      if (error instanceof StorageWriteRefused && error.reason === "lease") throw inUseStop("apply", error.unit, this.host.store);
      if (error instanceof StorageWriteRefused && error.reason === "changed") {
        if (error.written.length > 0) await this.reindex(error.written.includes("config/playbook.config.yaml"));
        rmSync(marker, { force: true });
        return "restart";
      }
      if (error instanceof StorageFormatError) {
        rmSync(marker, { force: true });
        throw new RecordsStopped("apply", {
          cause: "validation",
          message: `${error.file}: ${error.reason}`,
          guidance: i18n._({
            id: "Choose the other side or fix the file, then Retry.",
            comment: "Guidance where the side chosen for a change failed validation",
          }),
          retry: true,
        });
      }
      throw error;
    }
    const headAfter = await this.commitSelection(pending.head, pending.remote, result.tree, pending.resolved);
    rmSync(marker, { force: true });
    this.applied = { headBefore: pending.head, headAfter };
  }

  /** The merge commit of the validated candidate's tree, or `spex` moved
   * to the fetched commit where that tree equals its tree (space-19). */
  private async commitSelection(head: string, remote: string, tree: string, resolved: Map<string, StorageChoice>): Promise<string> {
    const fastForward = await this.git.succeeds(["merge-base", "--is-ancestor", head, remote]);
    const remoteTree = await this.git.ok(["rev-parse", `${remote}^{tree}`]);
    let commit = remote;
    if (!(fastForward && tree === remoteTree)) {
      const chosen = [...resolved].filter(([, side]) => side === "theirs").map(([name]) => `remote: ${name}`);
      const kept = [...resolved].filter(([, side]) => side === "ours").map(([name]) => `mine: ${name}`);
      const message = `Merge the records repository's branch\n\n${[...chosen, ...kept].join("\n")}`;
      commit = await this.git.ok([...(await this.git.committerArgs()), "commit-tree", tree, "-p", head, "-p", remote, "-m", message]);
    }
    await this.git.ok(["update-ref", `refs/heads/${SPEX_BRANCH}`, commit, head]);
    return commit;
  }

  /** Step 5 — Refresh: re-validate and re-index the running core so every
   * view reflects the selected state (space-20). */
  private async refresh(): Promise<void> {
    const applied = this.applied as Applied;
    await this.reindex(!(await this.git.succeeds(["diff", "--quiet", applied.headBefore, applied.headAfter, "--", "config/playbook.config.yaml"])));
    this.applied = undefined;
    // The lists are recomputed at Refresh (space-29): the working tree
    // now holds the selected state.
    await this.broadcast(true);
  }

  /** Re-validate and re-index what an Apply wrote, merged or not
   * (space-20). */
  private async reindex(configChanged: boolean): Promise<void> {
    const safe = (): void => {
      try { assertStorageRefreshSafe(this.dir); }
      catch (error) {
        if (error instanceof StorageDestinationRefused) throw this.unsafeDestination(error);
        throw error;
      }
    };
    safe();
    this.refreshProblem = undefined;
    try { await validateStorageTree(this.dir, this.validation()); }
    catch (error) {
      this.refreshProblem = error instanceof StorageFormatError
        ? { file: error.file, reason: error.reason, blocking: true }
        : { file: this.dir, reason: error instanceof Error ? error.message : String(error), blocking: true };
    }
    safe();
    this.host.store.reload();
    if (configChanged) await this.host.reloadConfig();
    safe();
    await this.host.rescanSessions(this.key);
    this.host.ledgerChanged([this.key]);
  }

  /** Step 6 — Push `spex` to the branch, never forced and with no tag. */
  private async push(url: string, branch: string): Promise<"ok" | "nothing" | "rejected"> {
    const head = await this.git.ok(["rev-parse", "HEAD"]);
    if (await this.commitOf(RECORDS_REF) === head) return "nothing";
    const refspec = `refs/heads/${SPEX_BRANCH}:refs/heads/${branch}`;
    const run = await this.git.run([...this.named(url), "push", "--progress", "--no-follow-tags", "records", refspec], { transport: true });
    if (run.code === 0) {
      await this.git.ok(["update-ref", RECORDS_REF, head]);
      this.owner.branchSeen(branch, head);
      this.learnt(false);
      return "ok";
    }
    const failure = classifyTransportFailure(run, url, gitCommand(["-C", this.dir, "push", url, refspec]));
    if (failure.cause === "rejected") return "rejected";
    throw new RecordsStopped("push", failure);
  }

  // -- repair (space-67) -----------------------------------------------------

  async repairAtStartup(): Promise<void> {
    if (!existsSync(this.markerPath())) return;
    try {
      await this.repair();
      this.host.store.reload();
    } catch (error) {
      this.repairFailure = error instanceof Error ? error.message : String(error);
    }
  }

  private async repairIfMarked(): Promise<void> {
    if (!existsSync(this.markerPath())) { this.repairFailure = undefined; return; }
    // The repair finishes an Apply, and reads as that step.
    this.phase = { phase: "running", op: this.op, step: "apply", since: Date.now(), cancelable: false, quiet: this.quiet };
    await this.broadcast(false);
    let written: string[];
    try { written = await this.repair(); }
    catch (error) { throw this.repairFailed(error); }
    this.repairFailure = undefined;
    try { await this.reindex(written.includes("config/playbook.config.yaml")); }
    catch (error) { throw this.repairFailed(error); }
  }

  private unsafeDestination(error: StorageDestinationRefused): RecordsStopped {
    const guidance = i18n._({
      id: "Restore the reported path to its expected file or folder, then Retry. Refresh is deferred; written records and existing repair evidence are kept.",
      comment: "Sync guidance after an unsafe destination refuses Apply or partial refresh",
    });
    this.refreshProblem = { file: join(this.dir, error.file), reason: `${error.reason}. ${guidance}`, blocking: true };
    return new RecordsStopped("apply", { cause: "validation", message: `${error.file}: ${error.reason}`, guidance, retry: true });
  }

  private repairFailed(error: unknown): RecordsStopped {
    this.repairFailure = error instanceof Error ? error.message : String(error);
    if (error instanceof RecordsStopped) return error;
    if (error instanceof StorageDestinationRefused) return this.unsafeDestination(error);
    if (error instanceof StorageWriteRefused && error.reason === "lease") return inUseStop("apply", error.unit, this.host.store);
    return new RecordsStopped("apply", { cause: "git", message: `${APPLY_MARKER}: ${repairFailureReason(this.repairFailure)}`, guidance: retryGuidance(), retry: true });
  }

  /** Finish an interrupted apply from its marker; the units written. */
  private async repair(): Promise<string[]> {
    const marker = readJsonFile(this.markerPath()) as Partial<ApplyMarker>;
    if (marker.v !== 1 || typeof marker.ours !== "string" || typeof marker.theirs !== "string" || typeof marker.base !== "string" || typeof marker.choices !== "object" || marker.choices === null) {
      // Both failures below reach the reader as the cause inside the
      // repair diagnostic's reason, so they are his words too.
      throw new Error(i18n._({
        id: "the repair marker is malformed",
        comment: "Why an interrupted sync's repair failed: the marker file it left cannot be read",
      }));
    }
    const version = await this.git.version();
    if (!version.ok) throw new Error(version.guidance);
    const head = await this.git.ok(["rev-parse", "HEAD"]);
    if (head !== marker.ours) {
      // The ref update landed before the marker was removed — a merge
      // commit whose parents are the recorded sides, or a fast-forward
      // onto the remote's commit — or `spex` moved on without it, a commit
      // from a terminal making the selection obsolete. Either way nothing
      // is re-applied: what was written is an ordinary local change, and
      // the sync saves and replans.
      rmSync(this.markerPath(), { force: true });
      return [];
    }
    const trees: StorageTrees = { ours: readStorageTree(this.dir, marker.ours), theirs: readStorageTree(this.dir, marker.theirs), base: readStorageTree(this.dir, marker.base) };
    const units = planStorageUnits(trees);
    const choices = marker.choices as Record<string, StorageChoice>;
    // Each unit is finished as Apply writes it, a file already holding
    // its selection accepted. One changed since by another hand makes the
    // selection obsolete: it is left as it stands, the marker goes with no
    // merge commit, and the next sync replans from Save. A held lease
    // leaves the marker for a later repair.
    let applied: Awaited<ReturnType<typeof applyStorageSelection>>;
    assertStorageRefreshSafe(this.dir);
    try {
      applied = await this.writeSelection(this.dir, { ours: marker.ours, theirs: marker.theirs, base: marker.base, unrelated: marker.base === EMPTY_TREE, units }, choices, this.writeOptions());
    } catch (error) {
      if (error instanceof StorageWriteRefused && error.reason === "changed") {
        if (error.written.length > 0) assertStorageRefreshSafe(this.dir);
        rmSync(this.markerPath(), { force: true }); return error.written;
      }
      throw error;
    }
    await this.commitSelection(marker.ours, marker.theirs, applied.tree, resolveStorageChoices(units, choices));
    rmSync(this.markerPath(), { force: true });
    return applied.written;
  }

  // -- diff (space-10) -------------------------------------------------------

  /** A text unit's diff against the last plan. */
  async diff(unit: string, path: string, side: RecordsChoice): Promise<{ patch: string; truncated: boolean }> {
    if (!this.plan) await this.state(true);
    const plan = this.plan;
    if (!plan) throw new CoreError("invalid_request", initializeFirst());
    const found = plan.units.find((u) => u.name === unit);
    if (!found) throw new CoreError("invalid_request", unknownUnit(unit));
    const kind = recordsUnitKind(unit);
    if (kind === "session" || kind === "intent" || kind === "authoring") {
      throw new CoreError("invalid_request", i18n._({
        id: "a session, an intent or an authoring session offers no text diff",
        comment: "Refusal: a diff was asked of a unit that is read as a summary, not as text",
      }));
    }
    if (!found.paths.includes(path)) {
      throw new CoreError("invalid_request", i18n._({
        id: "{path} is not part of {name}",
        values: { path, name: unit },
        comment: "Refusal: the diff names a path the change does not hold; {name} is the change's file or folder",
      }));
    }
    const run = await this.git.run(["diff", "--no-color", plan.base, side === "remote" ? plan.theirs : plan.oursTree, "--", path]);
    if (run.code !== 0 && run.code !== 1) {
      throw new CoreError("invalid_request", failureSummary(run.stderr) || i18n._({
        id: "Git could not diff",
        comment: "Refusal where git failed to diff and printed nothing",
      }));
    }
    const cut = capText(run.stdout.toString("utf8"), DIFF_CAP_BYTES, Number.MAX_SAFE_INTEGER);
    return { patch: cut.text, truncated: cut.truncated };
  }
}
