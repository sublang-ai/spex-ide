// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Application files belong to Spex; session files and mutations belong
// to Playbook. The home pairs working folders with spex repositories,
// one clone each under `workspace/` with its own session store
// (storage-1, storage-14, DR-103). The home, the clones, project files
// and intents are read from disk when asked (DR-111); a clone's
// descriptor is kept only as its paths and session store. The session
// maps are rebuilt projections for UI and run folds.

import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  constants as fsConstants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  type Dirent,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createSessionStore, isUncertainTurnDiscardable, validateSessionContext, type SharedSessionStore, type SessionManifest, type SessionRecovery, type SessionStructuralProjection, type StoredSessionManifest } from "@sublang/playbook/session-store";
import { acquireRootLease, assertFormerLeaseReleased, type RootLease } from "./root-lease.js";
import { SessionReader } from "./session-reader.js";
import { SessionReadings } from "./session-scans.js";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  intentFileOf, intentInfoOf, parsePrefs, parseProjectFile, readIntentFiles, repairKey, writeIntentFile,
  type ProjectFile, type StorageDiagnostic,
} from "./app-storage.js";
import { discardTree, makePrivateDirectory, moveFolder, portable, readJsonFile, removeTree, StorageFormatError, VersionConflictError, writeApplicationFile } from "@sublang/spex/files";
import { Home, repositoryNameFor, WORKSPACE_DEPTH } from "./home.js";
import { folderRemote, needsGroupsMigration, migrateFormerHome } from "./migrate-home.js";
import { environmentReceipt } from "./migrate-environment.js";
import { needsBoundedSessionImport, stageBoundedHomeSessions, finishBoundedHomeSessions } from "./migrate-bounded-sessions.js";
import { SEGMENT_NAME } from "./replay-tails.js";
import { initializeClone, isEarlierStorageVersion, refusedStorageVersion, SESSION_STORAGE_VERSION } from "./storage-git.js";
import { SEED_PREF, seedConfig, type SeedCredentials, type SeedHome, type SeedRecord } from "./config.js";
import { createRequire } from "node:module";
import { i18n } from "./i18n.js";
import { isLanguage, type Language } from "./language.js";

import type {
  AssignedRuntime,
  ForgeState,
  IntentInfo,
  IntentSource,
  IntentSourceKind,
  ParkedRun,
  ParkedRunAction,
  ProjectInfo,
  SessionAgentSettings,
  SessionInfo,
  SessionAgentSettingsMap,
  StoredRecord,
  TmuxPlayRecord,
} from "./protocol.js";
import { hasPresentationHeader } from "./protocol.js";
import {
  foldAgentActivity,
  foldAgentReportedModels,
  foldTurnEvent,
  foldUsage,
  sanitizeRecord,
  type TurnEvent,
  type UsageEntry,
  type UsageTotals,
} from "./stream-fold.js";
import { continuingTurnIds, failureStands, openingTurn } from "./ledger.js";
import { isInvestigationAction, recordedRuntime, runsElsewhere, runsOnPhrase } from "./control-record.js";

export type { UsageEntry, UsageTotals } from "./stream-fold.js";

const META_VERSION = 1;

function storedStructure(manifest: StoredSessionManifest): SessionStructuralProjection | undefined {
  if (manifest.schemaVersion !== 7) return undefined;
  const checked = manifest as SessionManifest;
  return "structuralProjection" in checked ? checked.structuralProjection : undefined;
}

/** Playbook's own discard predicate over a manifest, whose recovery
 * fields are the record's (core-service-32, DR-088): the client draws
 * Discard from this, never from a guess. A manifest the predicate
 * cannot read offers no Discard; Playbook's store refuses it anyway. */
function discardable(manifest: SessionManifest): boolean {
  try { return isUncertainTurnDiscardable(manifest as unknown as SessionRecovery); }
  catch { return false; }
}

export { StateRootHeldError, StateRootLeaseError } from "./root-lease.js";

export interface StoreOptions {
  /** The Spex home; unset runs the store on a scratch home removed at close. */
  dir?: string;
  /** This machine's identity from Playbook's facade, required with
   * `dir`: the root lease carries it (storage-26, DR-108). */
  machineIdentity?: string;
  /** A legacy SQLite store to import once (CORE-64): skipped when the
   * `<store>.imported` marker beside it says a root already did. */
  legacyDbPath?: string;
  /** The environment Git is run in. */
  env?: NodeJS.ProcessEnv;
  /** The local home used for sign-in and model routing (core-service-3). */
  home?: SeedHome;
  /** The agents the seed counts as set up, confirmed before the store
   * opens; the credential variables alone where absent (core-service-3). */
  seedCredentials?: SeedCredentials;
  /** The personal records folder name for a new home; this device's user
   * name by default (storage-2). */
  own?: string;
  /** The home's compiled-playbook library, for the migration's checks. */
  libraryDir?: string;
  /** Internal: Store.open runs the migration the constructor defers. */
  deferMigration?: boolean;
  /** Write the environment at `root` (environments-2, DR-165): `global`,
   * the global records clone, when the home is made — as its config is
   * seeded, before its first commit — requesting the default playbooks
   * (environments-11, DR-271); else a new project's working folder at its
   * registration where it holds neither file, requesting nothing
   * (storage-6, environments-26). The migration calls it for each
   * environment it makes. */
  prepareRepository?: (dir: string, key: string, global: boolean) => void;
}

/** One spex repository's clone and the files it holds (storage-1). */
export interface SpexRepository {
  key: string;
  dir: string;
  sessionsDir: string;
  intentsDir: string;
  authoringDir: string;
  configPath: string;
  projectFile: string;
  /** Playbook's shared session store over this clone's `sessions/`. */
  store: SharedSessionStore;
}

/** Playbook's answer on continuing a session, with all it follows from
 * (core-service-159): the session's files, folder and execution checked. */
export interface ContinuationCheck {
  files: string;
  cwd: string;
  /** The execution projection, as JSON. */
  execution: string;
  /** Why it cannot continue; null where it can. */
  refusal: string | null;
}

/** Volatile results of projecting the current config onto a session. */
export interface ContinuationReading {
  refusal?: string;
  retainedAdapters?: SessionInfo["retainedAdapters"];
}

interface SessionMeta {
  id: string;
  /** The key of the spex repository holding the session (storage-6). */
  projectId: string;
  /** The working directory its manifest records. */
  cwd?: string;
  createdAt: number;
  endedAt: number | null;
  live: boolean;
  externalWriter?: "active" | "unknown";
  players: SessionInfo["players"];
  initialVisible: string[];
  /** The runtime the session is assigned to (storage-43, DR-134): the
   * first runtime record of its stream, null where that record cannot
   * be read — an unknown runtime, never this home's — and absent where
   * the stream holds none, the session keeping today's rules. */
  runtime?: AssignedRuntime | null;
  /** Set when an append failed: the file is a complete prefix only up
   * to this sequence; later records lived in memory only (DR-036). */
  streamIncompleteAfterSeq?: number;
  /** Legacy presentation label, never recovery authority. */
  foreign?: true;
  /** Shared directory used to detect removal by another host. */
  originDir?: string;
  continuable?: boolean;
  /** The shared store's own words for why this session cannot continue. */
  continuationReason?: string;
  /** The core's own reason instead, phrased when the session is read
   * (core-service-111) rather than when the scan recorded it. */
  continuationRecovery?: true;
  recovery?: SessionInfo["recovery"];
}

interface TurnRow {
  attachmentTitle?: string;
  turnId: number;
  prompt: string;
  startedAt: number;
  endedAt: number | null;
  status: string | null;
}

function turnTitle(turn: TurnRow | undefined): string | undefined {
  return turn?.prompt.trim() ? turn.prompt : turn?.attachmentTitle;
}

interface StoreMeta {
  version: number;
  importedLegacy?: string[];
}

function isHidden(record: TmuxPlayRecord): boolean {
  return (
    "visibility" in record &&
    (record as { visibility?: string }).visibility === "hidden"
  );
}

/** One session's listing row plus its folded summary, in the single
 * shape every listing and broadcast shares (core-service-32). A session
 * assigned to another runtime — `runsOn`, its label — is not
 * continuable here, whatever its checkpoint holds, with the phrase as
 * its reason before any other and no recovery offered (DR-134). */
function sessionInfo(
  meta: SessionMeta,
  path: string,
  title: string | undefined,
  workTitle: string | undefined,
  turns: number,
  failed: boolean,
  costUsd: number | undefined,
  agentSettings: SessionAgentSettingsMap | undefined,
  activity: Pick<SessionInfo, "agentActiveMs" | "turnActivity">,
  agentReportedModels: SessionInfo["agentReportedModels"],
  parked: ParkedRun | undefined,
  runsOn: string | undefined,
): SessionInfo {
  return {
    id: meta.id,
    projectId: meta.projectId,
    projectPath: path,
    createdAt: meta.createdAt,
    live: meta.live || meta.externalWriter === "active",
    endedAt: meta.externalWriter ? null : meta.endedAt,
    ...(meta.externalWriter ? {externalWriter: meta.externalWriter, turnActive: meta.externalWriter === "active" && !!meta.recovery} : {}),
    players: meta.players,
    initialVisible: meta.initialVisible,
    ...(title !== undefined ? { title } : {}),
    ...(workTitle !== undefined ? { workTitle } : {}),
    turns,
    failed,
    ...(costUsd !== undefined ? { costUsd } : {}),
    ...activity,
    ...(agentReportedModels !== undefined ? { agentReportedModels } : {}),
    ...(meta.streamIncompleteAfterSeq !== undefined
      ? { streamIncompleteAfterSeq: meta.streamIncompleteAfterSeq }
      : {}),
    ...(meta.foreign ? { foreign: true } : {}),
    ...(runsOn !== undefined ? { runsOn } : {}),
    ...(!meta.live && !meta.externalWriter && meta.continuable && runsOn === undefined ? { continuable: true } : {}),
    // Phrased here, when the session is read (core-service-111): a
    // reason the core owns follows the home's language, while one the
    // shared store gave is that store's own words, kept as they are.
    ...(runsOn !== undefined
      ? { continuationReason: runsOnPhrase(runsOn) }
      : meta.externalWriter
      ? {continuationReason: meta.externalWriter === "active"
          ? i18n._({
              id: "Session is open on another computer",
              comment: "Why a session cannot continue here: another computer is writing it",
            })
          : i18n._({
              id: "Session ownership cannot be verified",
              comment: "Why a session cannot continue here: its lease cannot be read",
            })}
      : meta.continuationReason ? { continuationReason: meta.continuationReason }
      : meta.continuationRecovery ? { continuationReason: i18n._({
          id: "Restore the interrupted turn first",
          comment: "Refusal; Restore is the control the interface offers for interrupted work",
        }) }
      : {}),
    ...(meta.recovery && !meta.externalWriter && runsOn === undefined ? { recovery: meta.recovery } : {}),
    ...(agentSettings && Object.keys(agentSettings).length > 0 ? { agentSettings } : {}),
    ...(parked ? { parked } : {}),
  };
}

const agentSettingsKey = (sessionId: string): string => `session:${sessionId}:agents`;
const parkedRunKey = (sessionId: string): string => `session:${sessionId}:parked`;
/** The home's one interface language (storage-5). */
const LANGUAGE_PREF = "language";
/** The agents this computer sets for itself (storage-5, DR-276). */
const COMPUTER_AGENTS_PREF = "agents";

/**
 * The interface language `<dir>/local/prefs.json` stores, read before any
 * store opens so the load's own diagnostics already speak it
 * (core-service-111). A missing, unreadable or unknown value reads as
 * none: the store's load reports a damaged file itself.
 */
export function readStoredLanguage(dir: string): Language | null {
  const prefsFile = prefsFileOf(dir);
  try {
    if (!existsSync(prefsFile)) return null;
    const stored = parsePrefs(readJsonFile(prefsFile), prefsFile)[LANGUAGE_PREF];
    return isLanguage(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** A parked run's captured controls, read defensively: a hand-edited
 * or older preference never invalidates the rest of the session. */
function readParkedRun(value: unknown): ParkedRun | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  if (source.reason !== "failure" && source.reason !== "question") return undefined;
  const control = (entry: unknown): ParkedRunAction | undefined => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return undefined;
    const held = entry as Record<string, unknown>;
    if (typeof held.id !== "string" || !held.id || typeof held.label !== "string") return undefined;
    return {
      id: held.id, label: held.label,
      ...(held.standing === "ready" || held.standing === "no-op" || held.standing === "blocked" ? {standing: held.standing} : {}),
      ...(typeof held.reason === "string" && held.reason ? {reason: held.reason} : {}),
    };
  };
  const actions = (Array.isArray(source.actions) ? source.actions : [])
    .map(control).filter((entry): entry is ParkedRunAction => entry !== undefined);
  const ending = control(source.ending);
  const runId = typeof source.runId === "string" && source.runId ? source.runId : undefined;
  const candidate = source.reason === "failure" && runId ? control(source.investigation) : undefined;
  const investigation = candidate && isInvestigationAction(candidate.id) ? candidate : undefined;
  const closeDeliveredOffered = source.reason === "failure" && runId && source.closeDeliveredOffered === true;
  if (actions.length === 0 && !ending && !investigation && !closeDeliveredOffered) return undefined;
  return {
    reason: source.reason,
    ...(runId ? {runId} : {}),
    actions,
    ...(ending ? {ending: {id: ending.id, label: ending.label}} : {}),
    ...(investigation ? {investigation} : {}),
    ...(closeDeliveredOffered ? {closeDeliveredOffered: true} : {}),
  };
}

/** One agent's stored tuning, read defensively: a hand-edited or
 * older preference file never invalidates the rest of the session. */
function readAgentSettings(value: unknown): SessionAgentSettings | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const entry: SessionAgentSettings = {};
  for (const field of ["model", "subagentModel", "effort", "subagentEffort"] as const) {
    const held = source[field];
    if (held === false || (typeof held === "string" && held.length > 0)) entry[field] = held;
  }
  if (typeof source.fastMode === "boolean") entry.fastMode = source.fastMode;
  if (typeof source.ultracode === "boolean") entry.ultracode = source.ultracode;
  if (typeof source.browser === "boolean") entry.browser = source.browser;
  return Object.keys(entry).length > 0 ? entry : undefined;
}

/** Atomic whole-file replace: a reader never sees a torn file. */
function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

function readJson<T>(file: string): T | undefined {
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** The marker written beside a legacy store once a root imported it
 * (CORE-64): the one record a brand-new root can read, since its own
 * `meta.json` starts empty. */
function legacyImportMarker(legacyDbPath: string): string {
  return `${legacyDbPath}.imported`;
}

function usageTotals(entries: UsageEntry[]): UsageTotals {
  const sources = new Set<string>();
  const totals = { inputTokens: 0, outputTokens: 0, toolUses: 0, totalCostUsd: 0 };
  for (const entry of entries) {
    totals.inputTokens += entry.inputTokens ?? 0;
    totals.outputTokens += entry.outputTokens ?? 0;
    totals.toolUses += entry.toolUses;
    totals.totalCostUsd += entry.totalCostUsd ?? 0;
    if (entry.costSource) sources.add(entry.costSource);
  }
  return { ...totals, costSources: [...sources].sort() };
}

/** The home's preference file (storage-5). */
export function prefsFileOf(dir: string): string { return join(dir, "local", "prefs.json"); }

/** The rebuildable forge cache, on this device alone (storage-1). */
function forgeCacheFileOf(dir: string): string { return join(dir, "local", "forge-cache.json"); }

/** A session file opens without following a link or waiting on a pipe
 * or device; a flag the platform lacks is left out. */
const OPEN_SESSION_FILE = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0);
/** The most a session's root is read for its fingerprint: its whole
 * manifest, past which Playbook moves values into blob parts. */
const FINGERPRINT_LIMIT = 16 * 1024 * 1024;

/** A session file read only where it is a regular file — never through a
 * link, from a pipe or from a device — with what identifies that file:
 * "absent" where nothing stands there, none where anything else does or
 * it holds more than `limit` bytes. A pipe read synchronously would hold
 * the whole core (core-service-159). */
function readSessionFile(path: string, limit = Infinity): { bytes: Buffer; stamp: string } | "absent" | undefined {
  try {
    if (!lstatSync(path).isFile()) return undefined;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : undefined;
  }
  let fd: number;
  try { fd = openSync(path, OPEN_SESSION_FILE); }
  catch { return undefined; }
  try {
    // What was opened, should the path have changed since it was looked at.
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile() || Number(stat.size) > limit) return undefined;
    return { bytes: readFileSync(fd), stamp: `${stat.ino}:${stat.size}:${stat.mtimeNs}` };
  } catch {
    return undefined;
  } finally {
    closeSync(fd);
  }
}

/** What a session's files in `sessionsDir` stand at; none
 * where its root is not a regular file, or a folder named for it is not
 * a folder, so such a session never stands unchanged (core-service-159).
 * The root counts by its bytes — they bind the sealed replay segments and
 * blob parts by hash — and by the file holding it, so a root put back as
 * it once stood is a change all the same; its replay, blob and
 * attachment folders by their time, which a file joining or leaving one
 * changes; and its newest replay segment, the one appended to past the
 * root's binding, by its size and time (DR-254). Keep the open segment's
 * identity separate from its length so a writer can keep appending. */
function sessionFilesSnapshot(sessionsDir: string, id: string) {
  const hash = createHash("sha256");
  const root = readSessionFile(join(sessionsDir, `${id}.json`), FINGERPRINT_LIMIT);
  if (root === undefined || root === "absent") return undefined;
  hash.update(`\0${id}.json\0`).update(root.stamp).update("\0").update(root.bytes);
  const directoryStamp = (path: string): string | undefined => {
    try {
      const stat = lstatSync(path, { bigint: true });
      return stat.isDirectory() ? `${stat.ino}:${stat.mtimeNs}` : undefined;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT" ? "!ENOENT" : undefined;
    }
  };
  for (const name of [`${id}.replay`, `${id}.blobs`, `${id}.assets`]) {
    const stood = directoryStamp(join(sessionsDir, name));
    if (stood === undefined) return undefined;
    hash.update(`\0${name}\0${stood}`);
  }
  let segments: string[] = [];
  try { segments = readdirSync(join(sessionsDir, `${id}.replay`)).filter((name) => SEGMENT_NAME.test(name)).sort(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") return undefined; }
  const newest = segments.at(-1);
  if (newest === undefined) return { files: hash.digest("hex") };
  try {
    const tail = lstatSync(join(sessionsDir, `${id}.replay`, newest), { bigint: true });
    if (!tail.isFile()) return undefined;
    const source = hash.update(`\0${newest}\0${tail.dev}:${tail.ino}`).digest("hex");
    return { source, size: tail.size, files: `${source}:${tail.size}:${tail.mtimeNs}` };
  } catch { return undefined; }
}

/** The portable files and folders in `sessionsDir` named for a session,
 * whatever Playbook's format: none of its hints, leases or temporary
 * files (DR-254). */
function sessionEntries(sessionsDir: string, id: string): string[] {
  try { return readdirSync(sessionsDir).filter((name) => name.startsWith(`${id}.`) && portable(`sessions/${name}`)).sort(); }
  catch { return []; }
}

/** Whether a session stands as its record stream alone, a file of an
 * earlier storage format: neither its root nor anything of the present
 * format's replay or blob folder is beside it (storage-12, DR-254). */
function streamAlone(sessionsDir: string, id: string): boolean {
  if (!existsSync(join(sessionsDir, `${id}.records.jsonl`)) || existsSync(join(sessionsDir, `${id}.json`))) return false;
  return [`${id}.replay`, `${id}.blobs`].every((name) => {
    try { return readdirSync(join(sessionsDir, name)).length === 0; }
    catch (error) { return (error as NodeJS.ErrnoException).code === "ENOENT"; }
  });
}

/** A clone's record, the files it holds named once (storage-1). */
export function spexRepository(key: string, dir: string, reader?: SessionReader): SpexRepository {
  const sessionsDir = join(dir, "sessions");
  const options = { sessionsDir, createSessionsDir: false };
  return {
    key,
    dir,
    sessionsDir,
    intentsDir: join(dir, "intents"),
    authoringDir: join(dir, "authoring"),
    configPath: join(dir, "config", "playbook.config.yaml"),
    projectFile: join(dir, "project.json"),
    // Its sessions folder is made by the store's own writes alone, never
    // by a lease or a record: a clone moved or removed meanwhile is never
    // made again at its former path (space-19, space-21).
    store: reader ? reader.store(options) : createSessionStore(options),
  };
}

const unpairedReason = (name: string): string =>
  i18n._({ id: "{name} has no folder on this computer", comment: "Repair row: the project's records are here, but no project folder on this computer holds it",
    values: { name } });
const missingCloneReason = (path: string): string =>
  i18n._({ id: "the records of {path} are missing on this computer",
    comment: "Repair row: a project folder whose records are gone from this computer; {path} is the folder", values: { path } });

export class Store {
  readonly sessionReader = new SessionReader();
  readonly unread = new SessionReadings();
  /** Inputs for one initial assessment. The session, its records and
   * diagnostics stay out of the published indexes until it settles. */
  private assessing?: { meta: SessionMeta; records: StoredRecord[] };
  private readonly toPrepare = new Map<SpexRepository, Promise<void> | undefined>();
  private deferredRepository?: string;
  /** The home this store serves. */
  readonly dir: string;
  private readonly scratch: boolean;
  private readonly env: NodeJS.ProcessEnv;
  private readonly options: StoreOptions;
  private lease?: RootLease;
  private migrationPending = false;
  /** Whether a legacy store was imported into the former layout this
   * open, which the groups migration carries into the home. */
  private legacyImported = false;
  /** Whether this open seeded the starter into the global records clone. */
  seededConfig = false;

  private meta: StoreMeta = { version: META_VERSION };
  private homeFile!: Home;
  private homeProblem?: StorageDiagnostic;
  /** Each clone's descriptor by key, as the last walk found it: a handle
   * on its paths and session store, never a fact about its files. */
  private readonly repositories = new Map<string, SpexRepository>();
  private readonly prefs = new Map<string, unknown>();
  private readonly forgeCache = new Map<string, { at: number; state: ForgeState }>();
  private readonly sessionProblems = new Map<string, StorageDiagnostic>();
  private readonly continuationReadings = new Map<string, ContinuationReading>();
  private readonly untrackedSessions = new Set<string>();
  /** Sessions in an earlier storage format, ignored as if absent: never
   * listed, read or reported, kept out of Git (DR-254). */
  private readonly earlierSessions = new Set<string>();
  /** A local reservation spans preparation and settlement. Only during
   * execution does it carry the last sequence before the turn began. */
  private readonly localSessions = new Map<string, number | undefined>();
  /** Each session's last continuation check (core-service-159). */
  private readonly continuationChecks = new Map<string, ContinuationCheck>();
  /** The structure precedes any contextual check. A refused projection
   * and a session held elsewhere can both still need it (DR-281). */
  private readonly sessionStructures = new Map<string, { files: string; structure?: SessionStructuralProjection }>();
  /** What each session's files stood at when Playbook last read it whole
   * for this core, in the clone it was read from (core-service-159). */
  private readonly sessionReads = new Map<string, { repository: SpexRepository; files: string }>();
  /** The whole read of each session now in flight, by what its files
   * stood at when it began; `done` never rejects. */
  private readonly sessionReading = new Map<string, { repository: SpexRepository; files: string; done: Promise<void> }>();
  /** The preferred root for each session. Its diagnostic and Git
   * exclusion stay there even if another clone supplies the history. */
  private readonly sessionLocations = new Map<string, string>();
  private prefsProblem?: StorageDiagnostic;
  private cacheProblem?: StorageDiagnostic;
  private readonly sessions = new Map<string, SessionMeta>();
  /** When each clone's last turn at its sessions ends (sessionsTurn). */
  private readonly sessionsTurns = new Map<string, Promise<void>>();
  /** Another computer's sessions this core keeps from a new one now. */
  private readonly keptSessions = new Set<string>();
  private readonly records = new Map<string, StoredRecord[]>();
  private readonly turns = new Map<string, Map<number, TurnRow>>();
  private readonly usage = new Map<string, UsageEntry[]>();

  constructor(options: StoreOptions = {}) {
    this.options = options;
    this.env = options.env ?? process.env;
    this.scratch = !options.dir;
    this.dir = resolve(options.dir ?? (process.platform === "win32"
      ? join(tmpdir(), `spex-memory-home-${randomUUID()}`)
      : mkdtempSync(join(tmpdir(), "spex-memory-home-"))));
    if (process.platform === "win32") makePrivateDirectory(this.dir);
    else mkdirSync(this.dir, { recursive: true });
    this.acquireRootLease();
    try {
      this.meta = existsSync(this.metaFile()) ? readJsonFile(this.metaFile()) as StoreMeta : { version: 0 };
      if (!this.meta || typeof this.meta !== "object" || Array.isArray(this.meta) || ![0, META_VERSION].includes(this.meta.version) || Object.keys(this.meta).some((key) => !["version", "importedLegacy"].includes(key)) ||
          (this.meta.importedLegacy !== undefined && (!Array.isArray(this.meta.importedLegacy) || !this.meta.importedLegacy.every((value) => typeof value === "string")))) {
        throw new StorageFormatError(this.metaFile(), i18n._({
          id: "unsupported migration metadata; original bytes preserved",
          comment: "Storage diagnostic: the state root's own metadata file cannot be read",
        }));
      }
      // A legacy store imports into the former layout, which the groups
      // migration then carries into spex repositories (storage-9).
      const imported = this.importLegacy(options.legacyDbPath);
      this.legacyImported = imported;
      this.meta.version = META_VERSION;
      writeAtomic(this.metaFile(), JSON.stringify(this.meta));
      if (imported || needsGroupsMigration(this.dir) || needsBoundedSessionImport(this.dir)) {
        // English, deliberately: a caller's programming failure.
        if (!options.deferMigration) throw new Error(`${this.dir} holds the former layout; open it with Store.open to migrate`);
        this.migrationPending = true;
        return;
      }
      this.openHome();
    } catch (error) {
      this.releaseRootLease();
      if (this.scratch) removeTree(this.dir);
      throw error;
    }
  }

  /** Open a home, migrating the former layout once under the home lease
   * before any writer is admitted (storage-9, core-service-15). */
  static async open(options: StoreOptions = {}): Promise<Store> {
    const store = new Store({ ...options, deferMigration: true });
    if (store.migrationPending) {
      try {
        await stageBoundedHomeSessions(store.dir);
        // The migration merges a late legacy import into the home as it
        // reads it.
        if (Home.exists(store.dir)) Home.upgrade(store.dir);
        if (store.legacyImported || needsGroupsMigration(store.dir)) await migrateFormerHome(store.dir, {
          env: store.env,
          ...(options.own ? { own: options.own } : {}),
          libraryDir: options.libraryDir ?? join(store.dir, "playbooks"),
          ...(options.prepareRepository ? { prepareRepository: options.prepareRepository } : {}),
        });
        store.migrationPending = false;
        store.openHome();
        await finishBoundedHomeSessions(store.dir, store.homeFile);
      } catch (error) {
        store.close();
        throw error;
      }
    }
    return store;
  }

  // -- root lease (CORE-61, storage-26) --------------------------------------

  /** Take the home's root lease (storage-26). A scratch home is this
   * store's own and takes none. A writer of the former layout holding
   * `.lock/` keeps this one out while it lives or is another machine's
   * (storage-9); a dead one of this machine is left for the migration. */
  private acquireRootLease(): void {
    if (this.scratch) return;
    const machineIdentity = this.options.machineIdentity;
    if (machineIdentity === undefined) {
      throw new TypeError("a Spex home store requires this machine's identity (storage-26)");
    }
    this.lease = acquireRootLease(this.dir, { machineIdentity });
    try {
      assertFormerLeaseReleased(this.dir, { machineIdentity });
    } catch (error) {
      this.releaseRootLease();
      throw error;
    }
  }

  /** Retire this store's own lease (storage-26); a successor stands. */
  private releaseRootLease(): void {
    const lease = this.lease;
    this.lease = undefined;
    lease?.release();
  }

  // -- the home (storage-2) -------------------------------------------------

  private metaFile(): string {
    return join(this.dir, "meta.json");
  }

  /** The home file this store serves, as `home.yaml` reads now. */
  get home(): Home { this.refreshHome(); return this.homeFile; }

  /** Read or create `home.yaml`, make sure the global records repository stands, and index every clone under `workspace/`. */
  private openHome(): void {
    if (Home.exists(this.dir)) {
      try {
        Home.upgrade(this.dir);
        this.homeFile = Home.load(this.dir);
        if (this.homeFile.followMovedClones()) this.homeFile.save();
      }
      catch (error) {
        if (!(error instanceof StorageFormatError)) throw error;
        // Startup stays available on a damaged home file; every write
        // that needs it refuses with its cause (storage-12).
        this.homeProblem = { file: error.file, reason: error.reason, blocking: true };
        this.homeFile = this.placeholderHome();
      }
    } else {
      this.homeFile = Home.create(this.dir, { ...(this.options.own ? { own: this.options.own } : {}), env: this.env });
      this.homeFile.save();
    }
    makePrivateDirectory(join(this.dir, "local"));
    this.ensureOwnRepository();
    this.prepareSessionDirs();
    this.loadApplication();
  }

  /** The global records clone always stands, its config seeded from the
   * starter and its `spex` branch begun with one commit (storage-6); the
   * seed's run requests the default playbooks in the global
   * environment, once, so a later removal stands (environments-11). */
  private ensureOwnRepository(): void {
    const dir = this.homeFile.clonePath(this.homeFile.own());
    const empty = !existsSync(dir) || readdirSync(dir).length === 0;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const config = join(dir, "config", "playbook.config.yaml");
    // The seed is the playbook CLI's own for these credentials
    // (core-service-3); where it cannot be read, the core reports the
    // missing config itself.
    try {
      const home = this.options.home === undefined ? this.env.HOME ?? homedir() : this.options.home;
      const version = this.options.seedCredentials
        ? seedConfig(config, this.env, home, this.options.seedCredentials)
        : seedConfig(config, this.env, home);
      this.seededConfig = version !== null;
      if (version !== null) this.recordSeed(config, version);
    } catch { /* reported as a missing config */ }
    const prepared = this.seededConfig && this.prepareRepository(this.homeFile.own(), dir, true);
    const generatedBootstrap = empty && this.seededConfig && prepared
      && existsSync(join(dir, "spex.yaml"));
    if (!existsSync(join(dir, ".git")) && existsSync(join(dir, "sessions")) &&
        readdirSync(join(dir, "sessions")).some((file) => /^[0-9a-f-]{36}\.json$/.test(file))) {
      // A first commit must exclude the sessions Playbook refuses too.
      this.deferredRepository = dir;
    } else this.initializeRepository(dir, generatedBootstrap);
  }

  /** Prepare an environment (environments-11); its failure leaves the
   * folder as it is, reported, never failing the open. */
  private prepareRepository(key: string, root: string, global: boolean): boolean {
    try {
      // Recovery owns both environment files until its pending plan is
      // complete. Store opens before EnvironmentManager resumes that plan.
      if (environmentReceipt(this.dir)?.pending?.some((plan) => plan.key === key || plan.root === root)) return false;
      this.options.prepareRepository?.(root, key, global);
      return true;
    }
    catch (error) { console.error(`spex: ${key} was not prepared: ${error instanceof Error ? error.message : String(error)}`); return false; }
  }

  /** Called once a project's pair is forgotten, with its working
   * folder: what exports wrote there is removed (environments-8). */
  onProjectRemoving?: (key: string, folder: string | undefined) => void;

  /** A clone becomes a repository on its `spex` branch with one commit;
   * where Git cannot run, it stays a plain folder until it can. */
  private initializeRepository(dir: string, generatedBootstrap = false, unsupported?: string[]): void {
    try { initializeClone(dir, { env: this.env, generatedBootstrap, unsupported }); }
    catch (error) { console.error(`spex: ${dir} is not a repository yet: ${error instanceof Error ? error.message : String(error)}`); }
  }

  /** Walk non-hidden folders under `workspace/` up to WORKSPACE_DEPTH
   * segments. A folder whose relative path is a valid repository key
   * ends that branch of the walk. Keep descriptors for clones found
   * again and drop those whose folders are gone. */
  private currentRepositories(): Map<string, SpexRepository> {
    const found = new Map<string, string>();
    const walk = (dir: string, depth: number): void => {
      if (depth >= WORKSPACE_DEPTH) return;
      let entries: Dirent[];
      try { entries = readdirSync(dir, { withFileTypes: true }); }
      catch (error) {
        if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return;
        throw error;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const path = join(dir, entry.name);
        const key = this.homeFile.keyOf(path);
        if (key) found.set(key, path);
        else walk(path, depth + 1);
      }
    };
    walk(this.homeFile.workspace, 0);
    for (const key of [...this.repositories.keys()]) if (!found.has(key)) this.repositories.delete(key);
    for (const [key, dir] of found) if (!this.repositories.has(key)) this.repositories.set(key, spexRepository(key, dir, this.sessionReader));
    return this.repositories;
  }

  /** Each clone's `sessions/`, made where missing by the store's own
   * writes — its open, a registration, a clone — never by a read:
   * sessions are private, and Playbook's store refuses a sessions
   * directory that is not 0700. */
  private prepareSessionDirs(): void {
    for (const repository of this.currentRepositories().values()) mkdirSync(repository.sessionsDir, { recursive: true, mode: 0o700 });
  }

  /** `project.json` as it reads now (storage-3): the file, or the
   * diagnostic of one that will not read; neither where none stands. */
  private readProjectFile(repository: SpexRepository): { file?: ProjectFile; problem?: StorageDiagnostic } {
    if (!existsSync(repository.projectFile)) return {};
    try { return { file: parseProjectFile(readJsonFile(repository.projectFile), repository.projectFile) }; }
    catch (error) {
      if (!(error instanceof StorageFormatError)) throw error;
      return { problem: { file: error.file, reason: error.reason, blocking: false } };
    }
  }

  private projectInfo(repository: SpexRepository, path: string): ProjectInfo {
    let registeredAt = 0;
    try { const stat = statSync(repository.dir); registeredAt = Math.round(stat.birthtimeMs || stat.ctimeMs); } catch { registeredAt = 0; }
    return {
      id: repository.key,
      path,
      name: this.readProjectFile(repository).file?.name ?? (repository.key === this.homeFile.own() ? this.homeFile.ownName : basename(path)),
      registeredAt,
      repository: { key: repository.key, name: repository.key.slice(repository.key.lastIndexOf("/") + 1) },
    };
  }

  /** Every clone this home holds. */
  listRepositories(): SpexRepository[] {
    this.currentRepositories();
    return this.orderedRepositories();
  }

  private orderedRepositories(): SpexRepository[] {
    return [...this.repositories.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  repository(key: string): SpexRepository | undefined { return this.currentRepositories().get(key); }

  /** The global records repository: made at the store's open alone
   * (storage-6), and refused, never made again, where it went since. */
  ownRepository(): SpexRepository {
    this.refreshHome();
    return this.requireRepository(this.homeFile.own());
  }

  private requireRepository(key: string): SpexRepository {
    const repository = this.repository(key);
    if (!repository) throw new StorageFormatError(join("workspace", key), i18n._({ id: "no records {key} on this computer",
      comment: "Refusal: the key names no project records under workspace/; {key} is their path", values: { key } }));
    return repository;
  }

  private saveHome(): void {
    if (this.homeProblem) throw new StorageFormatError(this.homeProblem.file, this.homeProblem.reason);
    this.homeFile.save();
  }

  /** `home.yaml` as it stands now (DR-111), read at each of the store's
   * operations and queries — never inside `Home`'s own getters, so a
   * change made and saved in one synchronous step is never read over. A
   * change made since this store last read or wrote it — an editor's —
   * is taken; a file that will not read, or was deleted once read, stands
   * as the home's problem, refusing every write that needs it, and from
   * its first failed read the store answers with an unsaved empty home
   * keeping the device last read, so no remembered pair routes a command
   * and work settling meanwhile stays this device's (storage-2); a
   * repaired file clears it and its pairs read. */
  private refreshHome(): void {
    try { this.homeFile.refresh(); }
    catch (error) {
      if (!(error instanceof StorageFormatError)) throw error;
      if (!this.homeProblem) this.homeFile = this.placeholderHome(this.homeFile.device);
      this.homeProblem = { file: error.file, reason: error.reason, blocking: true };
      return;
    }
    if (this.homeProblem && Home.exists(this.dir)) this.homeProblem = undefined;
  }

  /** A home not yet written, with no pairs: what this store answers
   * while `home.yaml` does not read (storage-2), keeping `device` where
   * one was read before. */
  private placeholderHome(device?: string): Home {
    return Home.create(this.dir, { ...(this.options.own ? { own: this.options.own } : {}), env: this.env, ...(device ? { device } : {}) });
  }

  /** The file the preferences were last read from or written to, by its
   * inode, size and change time: a write by anyone else — a sync's Apply
   * clearing viewed markers — reads as a different stamp. */
  private prefsStamp?: string;

  private stampOf(file: string): string {
    try { const info = statSync(file); return `${info.ino}:${info.size}:${info.mtimeMs}`; }
    catch { return "absent"; }
  }

  /** The preferences as `local/prefs.json` holds them now (storage-5):
   * the in-memory copy is a cache validated by the file's stamp at each
   * use, read again where the file changed (DR-111). */
  private currentPrefs(): Map<string, unknown> {
    const file = prefsFileOf(this.dir);
    const stamp = this.stampOf(file);
    if (stamp !== this.prefsStamp) this.loadPrefs();
    return this.prefs;
  }

  private loadPrefs(): void {
    const prefsFile = prefsFileOf(this.dir);
    this.prefs.clear();
    this.prefsProblem = undefined;
    this.prefsStamp = this.stampOf(prefsFile);
    try {
      for (const [key, value] of Object.entries(existsSync(prefsFile) ? parsePrefs(readJsonFile(prefsFile), prefsFile) : {})) this.prefs.set(key, value);
    } catch (error) {
      if (!(error instanceof StorageFormatError)) throw error;
      this.prefsProblem = {file:error.file, reason:error.reason, blocking:true};
    }
  }

  /** Change the preferences in one synchronous step: read as the file
   * holds them now, changed, and written whole (storage-5). */
  private changePrefs(change: (prefs: Map<string, unknown>) => boolean): void {
    const prefs = this.currentPrefs();
    if (!change(prefs)) return;
    this.savePrefs();
  }

  private savePrefs(): void {
    if (this.prefsProblem) return;
    const file = prefsFileOf(this.dir);
    writeAtomic(
      file,
      JSON.stringify({ format: 1, prefs: Object.fromEntries(this.prefs) }),
    );
    this.prefsStamp = this.stampOf(file);
  }

  private saveForgeCache(): void {
    const file = forgeCacheFileOf(this.dir);
    writeAtomic(
      file,
      JSON.stringify({ format: 1, entries: Object.fromEntries(this.forgeCache) }),
    );
    this.cacheProblem = undefined;
    this.cacheStamp = this.stampOf(file);
  }

  /** The forge cache file as last read or written, by the preferences'
   * stamp: a cache another writer changed, repaired or removed is read
   * again before its diagnostic is reported (storage-12). */
  private cacheStamp?: string;

  // -- load (the restart fold, CORE-10/52) ----------------------------------

  /**
   * After an in-app sync (space-20): each clone it brought gets its
   * `sessions/`, and the preferences and forge cache are read again from
   * the same loaders the restart fold uses; the home, project files and
   * intents are read when asked, and sessions re-index through their own
   * rescan.
   */
  reload(): void {
    this.prepareSessionDirs();
    this.loadApplication();
  }

  private loadApplication(): void {
    this.loadPrefs();
    this.loadForgeCache();
  }

  private loadForgeCache(): void {
    const cacheFile = forgeCacheFileOf(this.dir);
    this.forgeCache.clear();
    this.cacheProblem = undefined;
    this.cacheStamp = this.stampOf(cacheFile);
    try {
      for (const [projectId, entry] of Object.entries(
        readJson<{ entries: Record<string, { at: number; state: ForgeState }> }>(cacheFile)?.entries ?? {},
      )) this.forgeCache.set(projectId, entry);
    } catch (error) {
      this.cacheProblem = {file:cacheFile, reason:i18n._({
        id: "Unreadable cache; refresh to rebuild: {cause}",
        comment: "Storage diagnostic; `cause` is the read failure's own words",
        values: { cause: String(error) },
      }), blocking:false};
    }
  }

  // -- sessions, one shared store per clone (storage-14) --------------------

  /** A clone's session store; the global records repository’s by default: where the
   * XDG import lands (storage-18) and what a session-less caller reads.
   * A key naming no clone now is refused, never served by another's. */
  sessionStore(key?: string): SharedSessionStore {
    return (key === undefined ? this.ownRepository() : this.requireRepository(key)).store;
  }

  /** A session's open makes its clone's `sessions/` where missing, never
   * the clone (storage-2): one non-recursive, private mkdir, so a clone
   * gone since it was read stays absent. False only where that clone is
   * gone; every other failure is thrown. */
  openSessionsDir(key: string): boolean {
    const repository = this.repository(key);
    if (!repository) return false;
    try { mkdirSync(repository.sessionsDir, { mode: 0o700 }); }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return false;
      if (code !== "EEXIST") throw error;
    }
    return true;
  }

  /** Read assets, leases and any pending restore from the clone that
   * supplied the history, even when another copy is damaged. */
  private sessionSource(id: string): string | undefined {
    return this.sessionInputs(id)?.projectId ?? this.sessionLocations.get(id);
  }

  sessionStoreFor(sessionId: string): SharedSessionStore {
    return this.sessionStore(this.sessionSource(sessionId));
  }

  /** The key of the spex repository holding a session. */
  sessionRepository(sessionId: string): string | undefined {
    return this.sessionLocations.get(sessionId);
  }

  /** Prepare each clone's session store and index every session
   * (core-service-60): Playbook tightens what it may before reading. */
  async initializeSessions(): Promise<void> {
    for (const repository of [...this.repositories.values()]) {
      if (this.repositories.get(repository.key) !== repository) continue;
      await repository.store.prepare();
    }
    await this.adoptForeignSessions();
    this.finishRepository(this.homeFile.own());
  }

  finishRepository(key: string): void {
    if (!this.deferredRepository || key !== this.homeFile.own()) return;
    if (this.repository(key)?.dir === this.deferredRepository) {
      this.initializeRepository(this.deferredRepository, false, this.untrackedSessionPaths(key));
    }
    this.deferredRepository = undefined;
  }

  /** An older sync could leave the same session in two clones. Visit
   * both in key order so the last copy wins at startup and on rescan. */
  private *sessionRoots(repositories: Iterable<SpexRepository>, ids?: ReadonlySet<string>): Generator<[string, SpexRepository]> {
    for (const repository of repositories) {
      if (!existsSync(repository.sessionsDir)) continue;
      const names = ids
        ? [...ids].map((id) => `${id}.json`).filter((name) => existsSync(join(repository.sessionsDir, name)))
        : readdirSync(repository.sessionsDir).sort();
      for (const name of names) {
        if (!/^[0-9a-f-]{36}\.json$/.test(name)) continue;
        yield [name.slice(0, -5), repository];
      }
    }
  }

  /** Only names are needed to open the endpoint (core-service-185). */
  discoverSessions(): void {
    const repositories = this.listRepositories();
    for (const repository of repositories) {
      if (existsSync(repository.sessionsDir)) this.toPrepare.set(repository, undefined);
    }
    this.queueSessionRoots(repositories);
  }

  /** A surviving copy exposed by removal needs the same reading as a
   * newly discovered session before its project's ledger can rely on it. */
  private queueSessionRoots(repositories: SpexRepository[], ids?: ReadonlySet<string>): void {
    for (const [id, repository] of this.sessionRoots(repositories, ids)) {
      this.unread.add(repository.key, id);
      this.sessionLocations.set(id, repository.key);
    }
  }

  readingProjects(): string[] { return this.unread.projectIds(); }

  /** A retry may find the preferred copy gone while another remains. */
  nextUnread(): { id: string; key: string } | undefined {
    const next = this.unread.next();
    if (!next) return;
    const { id, keys } = next;
    let index = keys.length - 1;
    while (index > 0) {
      const repository = this.repositories.get(keys[index]);
      if (repository && existsSync(join(repository.sessionsDir, `${id}.json`))) break;
      index--;
    }
    return { id, key: keys[index] };
  }

  /** Prepare a clone before its first reading, and empty stores too. */
  prepareNext(key?: string): Promise<void> | undefined {
    const repository = key ? this.repositories.get(key) : this.toPrepare.keys().next().value;
    if (!repository || !this.toPrepare.has(repository)) return;
    if (this.repositories.get(repository.key) !== repository) {
      this.toPrepare.delete(repository);
      return Promise.resolve();
    }
    const preparing = this.toPrepare.get(repository);
    if (preparing) return preparing;
    const started = repository.store.prepare().catch((error) => {
      // Playbook will still judge each root and report any refusal.
      console.error(`spex: sessions of ${repository.key} not prepared: ${String(error)}`);
    }).finally(() => this.toPrepare.delete(repository));
    this.toPrepare.set(repository, started);
    return started;
  }

  /** An unreadable session must also stay out of a save. */
  excludeUnreadableSession(id: string, key: string, error: unknown): void {
    const repository = this.repositories.get(key);
    if (!repository) return;
    this.unlistSession(id);
    this.untrackedSessions.add(id);
    this.sessionProblems.set(id, { file: join(repository.sessionsDir, `${id}.json`),
      reason: error instanceof Error ? error.message : String(error), blocking: true });
  }

  /** A replacement, including a restore's own append, gets a new read
   * before publication. A vanished root simply finishes as absent. */
  async readInitial(id: string, key: string, assess: (records: StoredRecord[], canRestore: boolean, current: () => boolean) => Promise<"ready" | "reread">): Promise<boolean> {
    const repository = this.repository(key);
    if (!repository) return true;
    const stamp = (path: string) => {
      const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
      return stat && `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}`;
    };
    // If the preferred root is damaged, both its refusal and the
    // history read from a different clone must still stand at publish.
    const copies: Array<(held: boolean) => boolean> = [];
    const watch = (copy: SpexRepository) => {
      const root = join(copy.sessionsDir, `${id}.json`);
      const version = stamp(root);
      const clone = lstatSync(copy.dir, { bigint: true, throwIfNoEntry: false })?.ino;
      const before = sessionFilesSnapshot(copy.sessionsDir, id);
      copies.push((held) => {
        if (!version || this.repository(copy.key) !== copy || stamp(root) !== version ||
          lstatSync(copy.dir, { bigint: true, throwIfNoEntry: false })?.ino !== clone) return false;
        const now = sessionFilesSnapshot(copy.sessionsDir, id);
        // The validated prefix still stands through an append. Keep the
        // old fingerprint so the tail watcher picks up the new records.
        return before?.files === now?.files || (held && before?.size !== undefined && now?.size !== undefined &&
          before.source === now.source && now.size > before.size);
      });
      return { version, files: before?.files };
    };
    const before = watch(repository);
    if (!before.version) return true;
    let stale = false;
    const current = (held = false) => {
      stale ||= !copies.every((stands, i) => stands(held && i === copies.length - 1));
      return !stale;
    };
    this.sessionLocations.set(id, key);
    try {
      await this.readSession(id, false, before.files, { current, watch, assess: async (records, canRestore) => {
        if (await assess(records, canRestore, current) === "reread") stale = true;
      } });
    } catch (error) {
      if (current()) throw error;
    }
    if (this.repositories.get(key) !== repository) stale = true;
    if (stale) this.unlistSession(id);
    return !stale;
  }

  /**
   * Adopt every session another host wrote into a clone's shared session
   * store (core-service-60) — one clone's where `key` names it, and
   * those `ids` name alone where given: a session is its clone's
   * project's, whatever its working directory (storage-6). Foreign
   * sessions refresh from the readable prefix; sessions this core holds
   * are never replaced. Returns changes only, with new records to stream
   * where the prior history is a prefix.
   */
  async adoptForeignSessions(key?: string, ids?: ReadonlySet<string>): Promise<{ id: string; appended: StoredRecord[]; replaced?: boolean; unlistedProjectId?: string }[]> {
    const changed: { id: string; appended: StoredRecord[]; replaced?: boolean; unlistedProjectId?: string }[] = [];
    const repositories = key ? [this.requireRepository(key)] : this.orderedRepositories();
    for (const [id, repository] of new Map(this.sessionRoots(repositories, ids))) {
      if (this.sessionReader.closed) return changed;
      if (this.repositories.get(repository.key) !== repository) continue;
      if (this.holdsSession(id) || this.unread.has(id)) continue;
      this.sessionLocations.set(id, repository.key);
      const update = await this.refreshSession(id, false);
      if (update) changed.push(update);
    }
    return changed;
  }

  /** Whether this core holds a session — reserved for its runtime, or
   * running it: such a session is never read from its files beside the
   * core's own picture of it, so a change to them is the core's own
   * (core-service-158). */
  holdsSession(id: string): boolean {
    return this.localSessions.has(id) || !!this.sessions.get(id)?.live;
  }

  /** What a session's files stand at, as one digest (core-service-159);
   * none where its record cannot be read. */
  sessionFiles(id: string): string | undefined {
    const repository = this.repositories.get(this.sessionSource(id) ?? this.homeFile.own());
    return repository && sessionFilesSnapshot(repository.sessionsDir, id)?.files;
  }

  /** Only a listing supplies a fingerprint. Admission always reads afresh. */
  async sessionStructure(id: string, files?: string): Promise<SessionStructuralProjection | undefined> {
    const kept = this.sessionStructures.get(id);
    if (kept && kept.files === files) return kept.structure;
    const structure = storedStructure(await this.sessionStoreFor(id).readManifest(id));
    if (files !== undefined && this.sessions.has(id)) this.sessionStructures.set(id, { files, structure });
    return structure;
  }

  /**
   * Read a session from its files into the core's picture of it, and
   * return what changed. A session another host may write (`live` false)
   * standing as this core last read it is not read again
   * (core-service-159): only its lease is, which names its writer; and a
   * read of the same files already in flight is joined, not repeated.
   */
  async refreshSession(id: string, live?: boolean): Promise<{ id: string; appended: StoredRecord[]; replaced?: boolean; unlistedProjectId?: string } | undefined> {
    if (live !== false) return this.readSession(id, live);
    if (this.localSessions.has(id)) return;
    const key = this.sessionLocations.get(id) ?? this.homeFile.own();
    const repository = this.repositories.get(key);
    if (!repository) return;
    const files = sessionFilesSnapshot(repository.sessionsDir, id)?.files;
    if (files === undefined) {
      this.sessionReads.delete(id);
      return this.readSession(id, false);
    }
    const reading = this.sessionReading.get(id);
    if (reading && reading.repository === repository && reading.files === files) {
      await reading.done;
      return this.refreshSession(id, false);
    }
    const read = this.sessionReads.get(id);
    const prior = this.sessions.get(id);
    if (read && read.repository === repository && read.files === files && prior && !prior.live) {
      const current = (): boolean => this.repositories.get(key) === repository &&
        (this.sessionLocations.get(id) ?? this.homeFile.own()) === key && !this.localSessions.has(id);
      const writer = await this.leaseState(repository.store, id).catch((error: unknown) => {
        if (!current()) return undefined;
        throw error;
      });
      const standing = this.sessions.get(id);
      if (writer === undefined || !current() || !standing || standing.live) return;
      if ((standing.externalWriter ?? "idle") === writer) return;
      const { externalWriter: _priorWriter, ...unchanged } = standing;
      this.sessions.set(id, { ...unchanged, ...(writer === "idle" ? {} : { externalWriter: writer }) });
      return { id, appended: [] };
    }
    const done = this.readSession(id, false, files);
    const entry = { repository, files, done: done.then(() => {}, () => {}) };
    this.sessionReading.set(id, entry);
    try { return await done; }
    finally { if (this.sessionReading.get(id) === entry) this.sessionReading.delete(id); }
  }

  /** One whole read of a session's files; `files` is what they stood at
   * before it, kept once the read has been published. */
  private async readSession(id: string, live?: boolean, files?: string, initial?: {
    current(held?: boolean): boolean;
    watch(copy: SpexRepository): void;
    assess(records: StoredRecord[], canRestore: boolean): Promise<void>;
  }, history?: { copy: SpexRepository; problem: StorageDiagnostic }): Promise<{ id: string; appended: StoredRecord[]; replaced?: boolean; unlistedProjectId?: string } | undefined> {
    if (live === false && this.localSessions.has(id)) return;
    const key = this.sessionLocations.get(id) ?? this.homeFile.own();
    const repository = this.repositories.get(key);
    if (!repository) return;
    this.sessionReads.delete(id);
    // A checkpoint read under our live writer's lease belongs to that
    // operation. It must not queue behind unrelated background history.
    const source = history?.copy ?? repository;
    const shared = live ? createSessionStore({ sessionsDir: repository.sessionsDir, createSessionsDir: false }) : source.store;
    const currentLocation = (): boolean => this.repositories.get(key) === repository &&
      (this.sessionLocations.get(id) ?? this.homeFile.own()) === key;
    const currentRead = (): boolean => !this.sessionReader.closed && currentLocation() && !(live === false && this.localSessions.has(id));
    let manifest: SessionManifest;
    let stored: StoredRecord[];
    let continuable = false;
    let reason: string | undefined;
    // The core's own reason is kept as a fact and phrased when read.
    let recoveryReason = false;
    let incompleteAfterSeq: number | undefined;
    let problem: StorageDiagnostic | undefined;
    let excludeFromSync: boolean | undefined;
    // Publish one observation only while it still describes this
    // location, including failures whose fallback could not be read.
    let earlier = false;
    const publishReadStatus = (held = false): boolean => {
      if (!currentRead() || (initial && !initial.current(held))) return false;
      if (history) {
        problem = history.problem;
        excludeFromSync = true;
        earlier = false;
      }
      if (earlier) this.earlierSessions.add(id); else this.earlierSessions.delete(id);
      if (excludeFromSync === true) this.untrackedSessions.add(id);
      else if (excludeFromSync === false) this.untrackedSessions.delete(id);
      if (problem) this.sessionProblems.set(id, problem);
      else this.sessionProblems.delete(id);
      return true;
    };
    // A failed root still owns its diagnostic and Git exclusion. Only
    // when it supplies no history, look back in the same order an older
    // sync's copies were read. Never let a copy authorize a continuation.
    const unreadable = async () => {
      if (!currentRead() || (initial && !initial.current())) return;
      if (live === false && problem) {
        const copy = this.orderedRepositories().reverse().find((repo) => repo.key.localeCompare(source.key) < 0 &&
          existsSync(join(repo.sessionsDir, `${id}.json`)));
        if (copy) {
          initial?.watch(copy);
          await this.prepareNext(copy.key);
          if (!currentRead() || (initial && !initial.current())) return;
          return this.readSession(id, false, undefined, initial, { copy, problem: history?.problem ?? problem });
        }
      }
      publishReadStatus();
    };
    let validated = false;
    try {
      const checked = await shared.validate(id);
      if (!currentRead()) return;
      validated = true;
      manifest = checked.manifest as SessionManifest;
      if (manifest.schemaVersion === 7 && !checked.integrityValid) problem = {file:join(shared.sessionsDir, `${id}.json`), reason:checked.reasons.join(
        i18n._({ id: "; ", comment: "Separates reasons listed in one message" }),
      ) || i18n._({
        id: "session checkpoint and replay disagree",
        comment: "Session diagnostic: the stored checkpoint and its replay do not match",
      }), blocking:true};
      stored = checked.history.entries.map(({ v: _v, ...entry }) => entry as unknown as StoredRecord);
      // Continuation follows Playbook's own validation (core-service-73,
      // DR-074): unresolved effects are evidence a restored session
      // fences, never a refusal of the core's own invention.
      continuable = manifest.schemaVersion === 7 && checked.resumable && manifest.state === "settled";
      reason = checked.reasons.join(
        i18n._({ id: "; ", comment: "Separates reasons listed in one message" }),
      ) || undefined;
      recoveryReason = reason === undefined && manifest.state === "uncertain";
      // An unfinished final record is an append not yet made — still in
      // progress, or one Playbook's next lease truncates — withheld, never
      // damage (DR-254).
      if (checked.history.incomplete || (manifest.schemaVersion === 7 && manifest.replay.incomplete)) {
        incompleteAfterSeq = Math.min(checked.history.lastReadableSeq, manifest.schemaVersion === 7 ? manifest.replay.seq : checked.history.lastReadableSeq);
      }
    } catch (error) {
      if (!currentRead()) return;
      reason = error instanceof Error ? error.message : String(error);
      excludeFromSync = true;
      // The version Playbook refused, which it names even for a root past
      // the per-file bound (DR-254).
      const version = refusedStorageVersion(error, shared.sessionsDir, id);
      // An earlier format is ignored as if absent: unread, unreported and
      // kept out of Git, its files unchanged (DR-254). A session read
      // before — an earlier root since checked out over it — leaves the
      // listing and its history (core-service-10).
      if (isEarlierStorageVersion(version)) {
        earlier = true;
        const prior = this.sessions.get(id);
        if (prior && !prior.live) this.unlistSession(id);
        publishReadStatus();
        return prior && !prior.live ? { id, appended: [], unlistedProjectId: prior.projectId } : undefined;
      }
      // A later Playbook's storage version is unsupported here, never damage.
      const unsupported = version !== undefined && version !== SESSION_STORAGE_VERSION;
      problem = {file:join(shared.sessionsDir, `${id}.json`), reason, blocking: !unsupported && !/unsupported.*version|version.*unsupported/i.test(reason)};
      // Unknown versions remain opaque and readable; these fields only
      // associate history, never authorize recovery or rewrite the file.
      let raw: Record<string, unknown> | undefined;
      // A root keeps association fields readable even when a blob part it
      // names is damaged: schema 9 under its `manifest`, another version
      // perhaps at its top. These fields associate history only, never
      // recovery; shared validation remains execution authority.
      try {
        const read = readSessionFile(join(shared.sessionsDir, `${id}.json`));
        raw = read !== undefined && read !== "absent" ? JSON.parse(read.bytes.toString("utf8")) as Record<string, unknown> : undefined;
      } catch { return unreadable(); }
      const logical = raw && typeof raw.manifest === "object" && raw.manifest !== null && !Array.isArray(raw.manifest)
        ? raw.manifest as Record<string, unknown> : raw;
      if (!raw || !logical || raw.sessionId !== id || typeof logical.cwd !== "string") return unreadable();
      manifest = { sessionId: id, cwd: logical.cwd, createdAt: logical.createdAt, updatedAt: logical.updatedAt } as unknown as SessionManifest;
      try {
        const history = await shared.readHistory(id);
        if (!currentRead()) return;
        stored = history.entries.map(({ v: _v, ...entry }) => entry as unknown as StoredRecord);
        if (history.incomplete) incompleteAfterSeq = history.lastReadableSeq;
      } catch { return unreadable(); }
    }
    if (!currentRead()) return;
    if (manifest.schemaVersion === 7 && !problem) excludeFromSync = false;
    if (typeof manifest.cwd !== "string") {
      problem = {file:join(shared.sessionsDir, `${id}.json`),reason:i18n._({
        id: "session working directory is missing or invalid",
        comment: "Session diagnostic: the session names no readable project folder",
      }),blocking:manifest.schemaVersion === 7};
      return unreadable();
    }
    let players: SessionInfo["players"] = [];
    let initialVisible: string[] = [];
    let hasContext = false;
    // The first runtime record names the session's runtime (storage-43).
    let runtime: AssignedRuntime | null | undefined;
    for (const entry of stored) {
      if (runtime === undefined) runtime = recordedRuntime(entry.record as TmuxPlayRecord);
      if ((entry.record as {type?: unknown}).type !== "session_context") continue;
      try {
        const context = validateSessionContext(entry.record);
        hasContext = true;
        players = context.configuration.players.map((player) => ({
          id: player.id as string, adapter: player.adapter as SessionInfo["players"][number]["adapter"],
          ...(player.model?.kind === "value" ? { model: player.model.value as string } : {}),
          ...(typeof player.fastMode === "boolean" ? { fastMode: player.fastMode } : {}),
          ...(typeof player.ultracode === "boolean" ? { ultracode: player.ultracode } : {}),
        }));
        initialVisible = [...context.initialVisible];
      } catch { /* Unsupported context does not invalidate other history. */ }
    }
    if (!hasContext) {
      const ids = new Set(stored.filter(({record}) => hasPresentationHeader(record) && ["player_prompt", "player_event", "player_finished"].includes(record.type)).map(({record}) => (record as {playerId?: unknown}).playerId).filter((value): value is string => typeof value === "string"));
      players = [...ids].map((id) => ({ id })) as SessionInfo["players"];
      initialVisible = [...ids];
    }
    const prior = this.sessions.get(id);
    const writer = live ? "idle" : await this.leaseState(shared, id).catch((error: unknown) => {
      if (!currentRead()) return undefined;
      throw error;
    });
    if (!currentRead()) return;
    // A session's last activity is the latest its own history records
    // (core-service-32): Playbook rewrites the manifest's updatedAt
    // whenever it releases the runtime, which need not be near the last
    // turn, so the manifest speaks only for records that carry no time.
    const lastRecorded = stored.reduce((last, {record}) => hasPresentationHeader(record) ? Math.max(last, record.timestamp) : last, 0);
    const meta: SessionMeta = {
      id, projectId: source.key, cwd: manifest.cwd,
      createdAt: Date.parse(manifest.createdAt) || stored.find(({record}) => hasPresentationHeader(record))?.record.timestamp || 0,
      endedAt: live ? null : lastRecorded || Date.parse(manifest.updatedAt) || 0,
      live: live ?? prior?.live ?? false,
      ...(writer !== "idle" ? {externalWriter: writer} : {}),
      players, initialVisible, originDir: shared.sessionsDir,
      ...(runtime !== undefined ? { runtime } : {}),
      ...(continuable && !history ? { continuable: true } : {}),
      ...(history ? { continuationReason: history.problem.reason } : reason ? { continuationReason: reason } : recoveryReason ? { continuationRecovery: true } : {}),
      ...(!history && manifest.state === "uncertain" && manifest.uncertain
        ? { recovery: {state: "uncertain", input: manifest.uncertain.input, discardable: discardable(manifest)} as const } : {}),
      ...(incompleteAfterSeq !== undefined ? { streamIncompleteAfterSeq: incompleteAfterSeq } : {}),
    };
    if (files !== undefined && validated) this.sessionStructures.set(id, { files, structure: storedStructure(manifest) });
    const held = validated && !problem && writer !== "idle";
    if (initial) {
      if (!initial.current(held)) return;
      this.assessing = { meta, records: stored };
      try {
        await initial.assess(stored, writer === "idle" && runsElsewhere(runtime, this.home.device) === undefined);
      } finally { this.assessing = undefined; }
    }
    if (!publishReadStatus(held)) return;
    if (files !== undefined && validated) this.sessionReads.set(id, { repository, files });
    const previous = this.records.get(id) ?? [];
    const prefix = previous.every((entry,index) => isDeepStrictEqual(entry, stored[index]));
    if (prefix && previous.length === stored.length && JSON.stringify(prior) === JSON.stringify(meta)) return;
    if (!prefix) this.changePrefs((prefs) => prefs.delete(`viewed:${id}`));
    this.sessions.set(id, meta);
    this.records.set(id, stored);
    this.turns.delete(id);
    this.usage.delete(id);
    for (const entry of stored) this.foldRecord(id, entry.record);
    return { id, appended: prefix ? stored.slice(previous.length) : [], ...(!prefix && prior ? {replaced:true} : {}) };
  }

  /** Admission revalidates ownership without consuming foreign replay that
   * the service's scanner still owes its subscribers (core-service-73). */
  async refreshSessionOwnership(id: string): Promise<void> {
    if (this.localSessions.has(id)) return;
    const shared = this.sessionStoreFor(id);
    const key = this.sessionSource(id) ?? this.homeFile.own();
    const repository = this.repositories.get(key);
    const currentLocation = (): boolean => this.repositories.get(key) === repository &&
      (this.sessionSource(id) ?? this.homeFile.own()) === key;
    const writer = await this.leaseState(shared, id).catch((error: unknown) => {
      if (!currentLocation() || this.localSessions.has(id)) return undefined;
      throw error;
    });
    const current = this.sessions.get(id);
    if (!currentLocation() || !current || current.live || this.localSessions.has(id)) return;
    const { externalWriter: _priorWriter, ...unchanged } = current;
    this.sessions.set(id, { ...unchanged, ...(writer === "idle" ? {} : { externalWriter: writer }) });
  }

  /** Each damaged session file's diagnostic while its file stands
   * (storage-12): one whose file is gone since leaves, and so does the
   * mark keeping an unindexed session's files out of Git once none of
   * them stands. */
  sessionDiagnostics(): StorageDiagnostic[] {
    for (const id of [...this.sessionProblems.keys()]) this.sessionProblem(id);
    return [...this.sessionProblems.values()];
  }

  private sessionProblem(id: string): StorageDiagnostic | undefined {
    const problem = this.sessionProblems.get(id);
    if (!problem || existsSync(problem.file)) return problem;
    this.sessionProblems.delete(id);
    const dir = dirname(problem.file);
    if (!this.sessions.has(id) && sessionEntries(dir, id).length === 0) this.untrackedSessions.delete(id);
    return undefined;
  }

  /** The session files of one clone Playbook has yet to accept, its
   * attachments among them, as Git paths relative to the clone, so its
   * rules keep them out of Git (storage-17). */
  untrackedSessionPaths(key: string): string[] {
    return this.sessionPaths(key, this.untrackedSessions);
  }

  /** The files of one clone's sessions in an earlier storage format, as
   * Git paths relative to the clone: a Save takes them out of Git, their
   * files unchanged (storage-17, DR-254). */
  earlierSessionPaths(key: string): string[] {
    return this.sessionPaths(key, this.earlierSessions);
  }

  /** Whether a clone's session is in an earlier storage format, ignored
   * as if absent (DR-254). */
  isEarlierSession(key: string, id: string): boolean {
    const repository = this.repository(key);
    return this.earlierSessions.has(id) || (repository !== undefined && streamAlone(repository.sessionsDir, id));
  }

  private sessionPaths(key: string, ids: ReadonlySet<string>): string[] {
    const repository = this.repository(key);
    if (!repository) return [];
    const directory = relative(repository.dir, repository.sessionsDir);
    if (directory.startsWith("..") || isAbsolute(directory)) return [];
    const prefix = directory.split(sep).join("/");
    // A stream alone names no session to index: it is read from the
    // folder at each asking, for an earlier format on either count.
    const streams = (existsSync(repository.sessionsDir) ? readdirSync(repository.sessionsDir) : [])
      .flatMap((name) => /^([0-9a-f-]{36})\.records\.jsonl$/.exec(name)?.[1] ?? [])
      .filter((id) => streamAlone(repository.sessionsDir, id));
    return [...new Set([...[...ids].filter((id) => this.sessionLocations.get(id) === key), ...streams])]
      .flatMap((id) => sessionEntries(repository.sessionsDir, id).map((name) => `${prefix}/${name}`));
  }

  /** Reserve local admission before any asynchronous host/scan work; a
   * new session names the clone it is written into. */
  setLocalSession(id: string, owned: boolean, key?: string): void {
    if (key) this.sessionLocations.set(id, key);
    if (owned) this.localSessions.set(id, undefined); else this.localSessions.delete(id);
  }

  /** An earlier interrupted turn must not become live when the host
   * reopens the session, even before its next turn_started arrives. */
  setLocalTurnAfter(id: string, seq: number | undefined): void {
    if (this.localSessions.has(id)) this.localSessions.set(id, seq);
  }

  /** Refused while `home.yaml`, read now, does not stand (storage-12). */
  assertProjectsWritable(): void {
    this.refreshHome();
    if (this.homeProblem) throw new StorageFormatError(this.homeProblem.file, this.homeProblem.reason);
  }

  /** Whether the ledger's own acts can be written for this project
   * (dashboard-54): a verdict closing an intent goes through
   * assertWritable, and a viewed marker through the preferences file,
   * so a blocking problem in either refuses every answer a summons
   * could have. */
  ledgerActable(projectId: string): boolean {
    this.currentPrefs();
    if (this.prefsProblem) return false;
    try {
      this.assertWritable({ projectId });
      return true;
    } catch {
      return false;
    }
  }

  assertWritable(scope: {projectId: string; sessionId?: never} | {projectId?: never; sessionId: string}): void {
    this.assertProjectsWritable();
    const sessionProblem = scope.sessionId ? this.sessionProblem(scope.sessionId) : undefined;
    if (sessionProblem?.blocking) throw new StorageFormatError(sessionProblem.file, sessionProblem.reason);
  }

  /**
   * Forget every foreign session whose record left its clone's shared
   * session store while this core runs (core-service-76): the CLI's own
   * removal, or a deletion from elsewhere — among those named, where any
   * are. Returns what was dropped, with its project so the removal can be
   * announced.
   */
  forgetVanishedForeignSessions(ids?: ReadonlySet<string>): { id: string; projectId: string }[] {
    const gone: { id: string; projectId: string }[] = [];
    for (const meta of [...this.sessions.values()]) {
      if (ids && !ids.has(meta.id)) continue;
      if (meta.live || !meta.originDir) continue;
      if (existsSync(join(meta.originDir, `${meta.id}.json`))) continue;
      this.dropSession(meta.id);
      gone.push({ id: meta.id, projectId: meta.projectId });
    }
    return gone;
  }

  /** Fold one record this core appended: its turn and usage, and the
   * session's runtime where it is the stream's first runtime record
   * (storage-43). */
  foldStoredRecord(sessionId: string, record: TmuxPlayRecord): void {
    const meta = this.sessions.get(sessionId);
    if (meta && meta.runtime === undefined) {
      const runtime = recordedRuntime(record);
      if (runtime !== undefined) meta.runtime = runtime;
    }
    this.foldRecord(sessionId, record);
  }

  /** The runtime a session is assigned to (storage-43, DR-134): null
   * where its record cannot be read, undefined where it names none or
   * the session is unknown. */
  sessionRuntime(id: string): AssignedRuntime | null | undefined {
    return this.sessions.get(id)?.runtime;
  }

  /** Whether a session here is this runtime's own to continue (DR-134):
   * assigned to it, or naming no runtime; never an unknown one. */
  runsHere(id: string): boolean {
    const session = this.sessions.get(id);
    return session !== undefined && runsElsewhere(session.runtime, this.homeFile.device) === undefined;
  }

  /** Wait until nothing else brings sessions into a clone, takes one out
   * or starts one there, and keep the next waiting until the function
   * returned is called (DR-275). A start keeps its turn until Playbook
   * stands or fails, so a sync's writes or a deletion may wait that long. */
  async sessionsTurn(key: string): Promise<() => void> {
    const before = this.sessionsTurns.get(key);
    let end = (): void => {};
    const turn = new Promise<void>((done) => { end = done; });
    this.sessionsTurns.set(key, turn);
    await before;
    return end;
  }

  /** An idle root needs no history for exclusivity. Resolve a possible
   * holder first, including the runtime to which that work belongs. */
  async readHolders(key: string): Promise<void> {
    await this.prepareNext(key);
    const store = this.repositories.get(key)?.store;
    if (!store) return;
    for (const id of this.unread.inProject(key)) {
      if (await this.leaseState(store, id) !== "idle") await this.unread.waitForSession(id);
    }
  }

  /**
   * Keep a new session in `cwd` off another computer's (DR-275), until
   * the function returned is called. Playbook offers a new session the
   * folder's newest settled one, whoever made it, and rewrites the one it
   * takes over; one whose lease is held it passes over, trying no older
   * one. So the lease of the newest is held where another computer made
   * it, and no sync or deletion changes which is the newest meanwhile.
   * One another program holds is kept as well; the next is then held
   * too, should that one go. Any other refusal of a lease throws. One
   * that cannot be read is left alone: while one stands, Playbook gives
   * a new session no work at all, and a damaged one may refuse a lease,
   * which would refuse every start.
   * Calling again releases a lease that could not be before.
   * Playbook releases that ask `mayAdoptFrom` need none of this.
   */
  async keepFromTakeover(key: string, cwd: string): Promise<() => Promise<void>> {
    const end = await this.sessionsTurn(key);
    let kept: { sessionId: string; release(): Promise<void> } | undefined;
    const release = async (): Promise<void> => {
      try {
        await kept?.release();
        if (kept) this.keptSessions.delete(kept.sessionId);
        kept = undefined;
      } catch (error) { console.error(`spex: lease of session ${kept?.sessionId} not released: ${String(error)}`); }
      end();
    };
    try {
      const store = this.repository(key)?.store;
      // A clone gone meanwhile keeps nothing; the open itself refuses it.
      if (!store) return release;
      // A folder others may read is not listed until tightened, as
      // Playbook does itself where it opens a session.
      const { sessions } = await store.listSummaries().catch(async () => {
        await store.prepare();
        return store.listSummaries();
      });
      for (const { sessionId, state, cwd: folder } of sessions) {
        if (state !== "settled" || folder !== cwd) continue;
        if (this.unread.has(sessionId)) await this.unread.waitForSession(sessionId);
        if (this.runsHere(sessionId)) break;
        this.keptSessions.add(sessionId);
        try { kept = await store.acquireManagement(sessionId); break; }
        catch (error) {
          this.keptSessions.delete(sessionId);
          if ((error as { code?: unknown }).code !== "PLAYBOOK_SESSION_LEASE_ACTIVE") throw error;
        }
      }
      return release;
    } catch (error) { await release(); throw error; }
  }

  /** Who else holds a session's lease: nobody where this core keeps it
   * from a new session, which is no turn of its own to show. */
  private async leaseState(shared: SharedSessionStore, id: string): Promise<"active" | "idle" | "unknown"> {
    if (this.keptSessions.has(id)) return "idle";
    const state = await shared.readLeaseState(id);
    return this.keptSessions.has(id) ? "idle" : state;
  }

  private foldRecord(sessionId: string, record: TmuxPlayRecord): void {
    this.applyRecordFold(sessionId, foldTurnEvent(record), foldUsage(sessionId, record));
  }

  private applyRecordFold(sessionId: string, turnEvent: TurnEvent | undefined, usage: UsageEntry | undefined): void {
    if (turnEvent) {
      if (turnEvent.kind === "start") {
        this.startTurnInMemory(sessionId, turnEvent.turnId, turnEvent.prompt, turnEvent.at, turnEvent.attachmentTitle);
      } else {
        this.endTurnInMemory(sessionId, turnEvent.turnId, turnEvent.status, turnEvent.at);
      }
    }
    if (usage) this.usageOf(sessionId).push(usage);
  }

  // -- legacy import (CORE-64) ----------------------------------------------

  /** Whether rows were imported into the former layout, which the
   * migration then carries into the groups layout. */
  private importLegacy(legacyDbPath: string | undefined): boolean {
    if (!legacyDbPath || !existsSync(legacyDbPath)) return false;
    if (this.meta.importedLegacy?.includes(legacyDbPath)) {
      // This root imported it before the file carried a mark: stamp
      // it now, so a root created later on this machine skips it.
      this.markLegacyImported(legacyDbPath);
      return false;
    }
    // The file's own mark is what a brand-new root reads: another root
    // on this machine already took these rows, and the old app that
    // wrote them never runs again.
    if (existsSync(legacyImportMarker(legacyDbPath))) return false;
    try {
      this.runLegacyImport(legacyDbPath);
      this.meta.importedLegacy = [
        ...(this.meta.importedLegacy ?? []),
        legacyDbPath,
      ];
      this.markLegacyImported(legacyDbPath);
      return true;
    } catch (error) {
      // An unreadable legacy store must not brick every startup: the
      // import stays unmarked (a repaired file imports on a later
      // start), the failure is reported, and serving proceeds. Every
      // write in the import is idempotent, so a retry re-clobbers
      // nothing.
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `spex: legacy store ${legacyDbPath} could not be imported (${message}); ` +
          "continuing without it",
      );
      return false;
    }
  }

  /** Marks the legacy file imported beside itself. A mark that cannot
   * be written (a read-only directory) is reported and leaves this
   * root's own record standing, so this root never re-imports. */
  private markLegacyImported(legacyDbPath: string): void {
    const marker = legacyImportMarker(legacyDbPath);
    if (existsSync(marker)) return;
    try {
      writeAtomic(marker, `${JSON.stringify({ v: 1, importedAt: Date.now(), root: this.dir })}\n`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `spex: legacy store ${legacyDbPath} was imported but could not be marked (${message}); ` +
          "a state root created later will import it again",
      );
    }
  }

  /** The legacy rows, written in the former layout the groups migration
   * then carries into spex repositories (storage-9). */
  private runLegacyImport(legacyDbPath: string): void {
    // Read the untouched pre-DR-036 store. Windows uses Node's bundled
    // SQLite so a desktop install needs no Electron-ABI-specific addon.
    const require = createRequire(import.meta.url);
    const Database = (process.platform === "win32" ? require("node:sqlite").DatabaseSync : require("better-sqlite3")) as new (
      path: string,
      options?: { readonly?: boolean; readOnly?: boolean },
    ) => {
      prepare(sql: string): { all(...args: unknown[]): Record<string, unknown>[] };
      close(): void;
    };
    const db = new Database(legacyDbPath, process.platform === "win32" ? { readOnly: true } : { readonly: true });
    try {
      if (process.platform === "win32") db.prepare("PRAGMA schema_version").all();
      const rows = (sql: string): Record<string, unknown>[] => {
        try {
          return db.prepare(sql).all();
        } catch {
          // A table an older release never created imports as empty.
          return [];
        }
      };
      const dir = this.dir;
      // The import merges into whatever the root already holds — a
      // second shell's legacy store must never clobber the first's
      // imported state or anything written since.
      const registryFile = join(dir, "projects.json");
      const pathsFile = join(dir, "local", "project-paths.json");
      const current = readJson<{ v: number; projects: { id: string; name: string; registeredAt: number; path?: string }[] }>(registryFile);
      if (current && current.v !== 1 && current.v !== 2) throw new StorageFormatError("projects.json", i18n._({
        id: "unsupported registry version",
        comment: "Storage diagnostic: the project registry was written by a later Spex",
      }));
      const projects = [...(current?.projects ?? [])];
      const bindings = current?.v === 2
        ? [...(readJson<{ v: 1; bindings: { id: string; path: string; aliases: string[] }[] }>(pathsFile)?.bindings ?? [])]
        : [];
      const takenIds = new Set(projects.map((project) => project.id));
      const takenPaths = new Set([...projects.map((project) => project.path), ...bindings.map((binding) => binding.path)].filter(Boolean));
      for (const row of rows("SELECT id, path, name, registered_at FROM projects")) {
        if (takenIds.has(row.id as string) || takenPaths.has(row.path as string)) continue;
        if (current?.v === 2) {
          projects.push({ id: row.id as string, name: row.name as string, registeredAt: row.registered_at as number });
          bindings.push({ id: row.id as string, path: row.path as string, aliases: [] });
        } else {
          projects.push({ id: row.id as string, path: row.path as string, name: row.name as string, registeredAt: row.registered_at as number });
        }
        takenIds.add(row.id as string); takenPaths.add(row.path as string);
      }
      if (current?.v === 2) {
        makePrivateDirectory(join(dir, "local"));
        writeAtomic(pathsFile, JSON.stringify({ v: 1, bindings }));
        writeAtomic(registryFile, JSON.stringify({ v: 2, projects }));
      } else if (projects.length > 0) {
        writeAtomic(registryFile, JSON.stringify({ v: 1, projects }));
      }
      const prefs: Record<string, unknown> = {};
      for (const row of rows("SELECT key, value_json FROM prefs")) {
        prefs[row.key as string] = JSON.parse(row.value_json as string);
      }
      // Existing preferences win over imported ones: they are newer.
      Object.assign(
        prefs,
        readJson<{ prefs: Record<string, unknown> }>(join(dir, "prefs.json"))
          ?.prefs ?? {},
      );
      writeAtomic(
        join(dir, "prefs.json"),
        JSON.stringify({ v: 1, prefs }),
      );
      mkdirSync(join(dir, "intents"), { recursive: true });
      for (const row of rows("SELECT * FROM intents ORDER BY created_at, id")) {
        const source: IntentSource | undefined =
          row.source_kind != null && row.source_ref != null
            ? {
                kind: row.source_kind as IntentSource["kind"],
                ref: row.source_ref as string,
                ...(row.source_url != null ? { url: row.source_url as string } : {}),
              }
            : undefined;
        const intent = {
          id: row.id as string,
          projectId: row.project_id as string,
          text: row.text as string,
          ...(source ? { source } : {}),
          rank: row.rank as string,
          ...(row.after_id != null ? { afterId: row.after_id as string } : {}),
          createdAt: row.created_at as number,
          ...(row.dispatched_session_id != null && row.dispatched_turn_id != null
            ? {
                dispatched: {
                  sessionId: row.dispatched_session_id as string,
                  turnId: row.dispatched_turn_id as number,
                  at: row.dispatched_at as number,
                },
              }
            : {}),
          ...(row.closed_at != null ? { closedAt: row.closed_at as number } : {}),
          ...(row.closed_as != null
            ? { closedAs: row.closed_as as "done" | "dropped" }
            : {}),
        };
        const log = join(dir, "intents", `${intent.projectId}.jsonl`);
        const existing = existsSync(log) ? readFileSync(log, "utf8") : "";
        if (existing.split("\n").some((line) => line.includes(`"id":"${intent.id}"`) && line.includes(`"act":"queue"`))) continue;
        appendFileSync(log, `${JSON.stringify({ v: 1, act: "queue", intent })}\n`);
      }
      const sessionsDir = join(dir, "sessions");
      mkdirSync(sessionsDir, { recursive: true, mode: 0o700 });
      for (const row of rows(
        "SELECT id, project_id, created_at, ended_at, players_json, initial_visible_json FROM sessions",
      )) {
        // A session the root already holds is never overwritten: the
        // file state is newer than any legacy copy of it.
        if (existsSync(join(sessionsDir, `${row.id}.spex.json`)) || existsSync(join(sessionsDir, `${row.id}.json`))) continue;
        const meta: SessionMeta = {
          id: row.id as string,
          projectId: row.project_id as string,
          createdAt: row.created_at as number,
          endedAt: (row.ended_at as number | null) ?? null,
          // A session live when the legacy store last closed is not
          // live now (core-service-10).
          live: false,
          players: JSON.parse(row.players_json as string) as SessionInfo["players"],
          initialVisible: JSON.parse(row.initial_visible_json as string) as string[],
        };

        const lines: string[] = [];
        let recordRows: Record<string, unknown>[];
        try {
          recordRows = db
            .prepare("SELECT seq, payload_json, role FROM records WHERE session_id = ? ORDER BY seq")
            .all(meta.id);
        } catch {
          recordRows = db
            .prepare("SELECT seq, payload_json FROM records WHERE session_id = ? ORDER BY seq")
            .all(meta.id);
        }
        for (const rec of recordRows) {
          const stored: StoredRecord = {
            seq: rec.seq as number,
            // Legacy payloads carry resume tokens (results and
            // playbook.trace); the projection strips them on import.
            record: sanitizeRecord(
              JSON.parse(rec.payload_json as string) as TmuxPlayRecord,
            ),
            ...(rec.role != null ? { role: rec.role as string } : {}),
          };
          lines.push(JSON.stringify({ v: 1, ...stored }));
        }
        writeAtomic(join(sessionsDir, `${meta.id}.records.jsonl`), lines.length ? `${lines.join("\n")}\n` : "");
        // Stage legacy metadata for Playbook's conversion, publishing it
        // after the complete replay so interrupted imports can retry.
        writeAtomic(join(sessionsDir, `${meta.id}.spex.json`), JSON.stringify({v:1, ...meta}));
      }
    } finally {
      db.close();
    }
  }

  close(): void {
    this.unread.stop();
    void this.sessionReader.close();
    this.releaseRootLease();
    // A scratch home's clones hold Git's read-only objects.
    if (this.scratch) removeTree(this.dir);
  }

  // -- projects (projects-10, storage-6) ------------------------------------

  /** Pair a working folder with a new local spex repository under the personal records
   * folder, or select the pair it already has (storage-6). */
  registerProject(path: string, name: string, _at?: number): ProjectInfo {
    this.assertProjectsWritable();
    const normalized = resolve(path);
    const paired = this.homeFile.keyForFolder(normalized);
    const project = paired ? this.getProject(paired) : undefined;
    if (project) return project;
    if (paired) throw new StorageFormatError(Home.file(this.dir), i18n._({ id: "path {path} needs explicit rebinding",
      comment: "Refusal: the folder is recorded for a project already, so Add cannot claim it", values: { path: normalized } }));
    const key = this.freeKey(name || basename(normalized));
    const dir = this.homeFile.clonePath(key);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeApplicationFile(join(dir, "project.json"), { format: 1, name: name || basename(normalized), remote: folderRemote(normalized, this.env) });
    // The environment lives with the code (environments-26): written at
    // the working folder's root where it holds no `spex.yaml`, a stray
    // lock left as it is, a folder holding one being installed from it,
    // never in the clone (storage-6).
    if (!existsSync(join(normalized, "spex.yaml"))) this.prepareRepository(key, normalized, false);
    this.initializeRepository(dir);
    this.homeFile.pair(normalized, key);
    this.saveHome();
    this.prepareSessionDirs();
    return this.getProject(key)!;
  }

  /** The key a project's new clone takes: its name's, numbered where a
   * clone, a pair or `taken` has it. */
  freeKey(name: string, taken: (key: string) => boolean = () => false): string {
    const base = repositoryNameFor(name).slice(0, -"-spex".length);
    let key = `${this.homeFile.ownName}/${base}-spex`;
    for (let n = 2; existsSync(this.homeFile.clonePath(key)) || this.homeFile.folderOf(key) || taken(key); n += 1) {
      key = `${this.homeFile.ownName}/${base}-${n}-spex`;
    }
    return key;
  }

  /** Pair a folder with an existing clone (storage-22): the supplied
   * aliases replace the list, omitted ones keep it. */
  rebindProject(options: { id: string; path: string; aliases?: string[] }): ProjectInfo {
    this.assertProjectsWritable();
    const repository = this.requireRepository(options.id);
    const normalized = resolve(options.path);
    const other = this.homeFile.keyForFolder(normalized);
    if (other && other !== repository.key) throw new StorageFormatError(Home.file(this.dir), i18n._({ id: "path or alias already belongs to another project",
      comment: "Refusal: another project holds the folder this binding names" }));
    try { this.homeFile.pair(normalized, repository.key, options.aliases); }
    catch (error) {
      if (error instanceof StorageFormatError) throw new StorageFormatError(Home.file(this.dir), i18n._({ id: "path or alias already belongs to another project",
        comment: "Refusal: another project holds the folder this binding names" }));
      throw error;
    }
    this.saveHome();
    return this.getProject(repository.key)!;
  }

  /** A clone that came under `workspace/` from outside the store — a
   * project's opened from the records repository — gets its `sessions/`
   * (space-63); its intents are read when asked. */
  adoptRepositories(): void {
    this.prepareSessionDirs();
  }

  /** Forget the pair and delete the clone, all or nothing (projects-9,
   * projects-10): the clone is set aside to a hidden `.removed-<uuid>`
   * first, the pair forgotten next — the clone put back where that write
   * fails — and what was set aside deleted as garbage. The working folder
   * stays as it is. The caller releases what it holds open in the clone
   * before. */
  removeProject(key: string): boolean {
    this.assertProjectsWritable();
    const folder = this.homeFile.folderOf(key);
    const repository = this.repository(key);
    if (!folder && !repository) return false;
    const clone = repository && key !== this.homeFile.own() ? repository.dir : undefined;
    const aside = clone && join(dirname(clone), `.removed-${randomUUID()}`);
    // Held open, as Windows refuses it, the rename throws FolderInUseError,
    // which the caller tries again once the holder lets go.
    if (clone && aside) moveFolder(clone, aside);
    if (folder) {
      try { this.homeFile.unpairAndSave(key); }
      catch (error) {
        if (clone && aside) {
          try { moveFolder(aside, clone); }
          catch (back) { console.error(`spex: the records of ${key}, set aside at ${aside}, did not move back: ${back instanceof Error ? back.message : String(back)}`); }
        }
        throw error;
      }
    }
    try { this.onProjectRemoving?.(key, folder?.path); }
    catch (error) { console.error(`spex: exports of ${key} were not removed: ${error instanceof Error ? error.message : String(error)}`); }
    if (aside) {
      // The removal has committed: what follows is cleanup, whose
      // failures are said on the console, the project removed.
      const displaced = new Set<string>();
      for (const [id, location] of [...this.sessionLocations]) {
        if (location !== key && this.sessions.get(id)?.projectId !== key) continue;
        displaced.add(id);
        this.sessionLocations.delete(id);
        try { this.dropSession(id); }
        catch (error) { console.error(`spex: the preferences of session ${id} of the removed ${key} were not cleared: ${error instanceof Error ? error.message : String(error)}`); }
      }
      this.repositories.delete(key);
      if (displaced.size) this.queueSessionRoots(this.orderedRepositories(), displaced);
      discardTree(aside, `the records of the removed ${key}`);
    }
    return true;
  }

  /** Every damaged or unresolved stored file as the files read now
   * (core-service-86, storage-12): a repaired or removed file's report
   * leaves with it. */
  storageDiagnostics(): StorageDiagnostic[] {
    this.currentPrefs();
    if (this.stampOf(forgeCacheFileOf(this.dir)) !== this.cacheStamp) this.loadForgeCache();
    this.refreshHome();
    const repositories = this.listRepositories();
    const reports: StorageDiagnostic[] = [
      ...(this.homeProblem ? [this.homeProblem] : []),
      ...this.readIntents().problems,
      ...repositories.flatMap((repository) => this.readProjectFile(repository).problem ?? []),
      ...(this.prefsProblem ? [this.prefsProblem] : []),
      ...(this.cacheProblem ? [this.cacheProblem] : []),
    ];
    const paired = new Set(this.homeFile.folders().map((folder) => folder.repository));
    for (const repository of repositories) {
      if (paired.has(repository.key)) continue;
      const held = [...this.sessions.values()].filter((meta) => meta.projectId === repository.key);
      // The global records clone needs a folder only once it holds sessions.
      const reading = this.unread.hasProject(repository.key);
      if (repository.key === this.homeFile.own() && held.length === 0 && !reading) continue;
      const directories = [...new Set(held.map((meta) => meta.cwd).filter((cwd): cwd is string => typeof cwd === "string"))].sort();
      const name = repository.key.slice(repository.key.lastIndexOf("/") + 1);
      const projectName = this.readProjectFile(repository).file?.name;
      const label = projectName ?? name;
      const conversations = held.map((meta) => {
        const turns = [...(this.turns.get(meta.id)?.values() ?? [])].sort((a, b) => a.turnId - b.turnId);
        const words = turnTitle(turns[0])?.replace(/\s+/g, " ").trim();
        const title = words && words.length > 120 ? `${words.slice(0, 119)}…` : words;
        // Older sidecars can lack an end time even though their replay
        // has later work. Use the known activity without inventing a date.
        const lastRecorded = (this.records.get(meta.id) ?? []).reduce((last, { record }) =>
          hasPresentationHeader(record) && Number.isFinite(record.timestamp) ? Math.max(last, record.timestamp) : last, 0);
        const times = [meta.createdAt, meta.endedAt, lastRecorded, ...turns.flatMap((turn) => [turn.startedAt, turn.endedAt])].filter((time): time is number =>
          typeof time === "number" && Number.isFinite(time) && time > 0);
        const updatedAt = times.length ? times.reduce((last, time) => Math.max(last, time), 0) : undefined;
        return { id: meta.id, ...(title ? { title } : {}), ...(updatedAt !== undefined ? { updatedAt } : {}) };
      }).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, 3);
      reports.push({
        file: relative(this.dir, repository.dir),
        reason: unpairedReason(label),
        blocking: false,
        repair: { kind: "repository", repository: repository.key, name,
          ...(projectName !== undefined ? { projectName } : {}), ...(conversations.length ? { conversations } : {}),
          directories, sessions: held.length, ...(reading ? { reading: true } : {}), key: repairKey(repository.key, directories) },
      });
    }
    const cloned = new Set(repositories.map((repository) => repository.key));
    for (const folder of this.homeFile.folders()) {
      if (cloned.has(folder.repository)) continue;
      reports.push({
        file: "home.yaml",
        reason: missingCloneReason(folder.path),
        blocking: false,
        repair: { kind: "folder", repository: folder.repository, directories: [folder.path], sessions: 0, key: repairKey(folder.repository, [folder.path]) },
      });
    }
    return reports;
  }

  validateStorage(): StorageDiagnostic[] { return this.storageDiagnostics(); }

  /** Each paired folder's project, as `home.yaml`, its clone and its
   * `project.json` stand now (storage-2, storage-3). */
  listProjects(): ProjectInfo[] {
    this.refreshHome();
    const repositories = this.currentRepositories();
    return this.homeFile.folders()
      .flatMap((folder) => {
        const repository = repositories.get(folder.repository);
        return repository ? [this.projectInfo(repository, folder.path)] : [];
      })
      .sort((a, b) => a.registeredAt - b.registeredAt || a.id.localeCompare(b.id));
  }

  getProject(id: string): ProjectInfo | undefined {
    this.refreshHome();
    const folder = this.homeFile.folderOf(id);
    const repository = folder ? this.repository(id) : undefined;
    return folder && repository ? this.projectInfo(repository, folder.path) : undefined;
  }

  getProjectByPath(path: string): ProjectInfo | undefined {
    this.refreshHome();
    const key = this.homeFile.keyForFolder(path);
    return key ? this.getProject(key) : undefined;
  }

  // -- sessions -------------------------------------------------------------

  createSession(session: SessionInfo): void {
    const meta: SessionMeta = {
      id: session.id,
      projectId: session.projectId,
      cwd: session.projectPath,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      live: session.live,
      players: session.players,
      initialVisible: session.initialVisible,
    };
    this.sessionLocations.set(session.id, session.projectId);
    this.sessions.set(meta.id, meta);
  }

  endSession(id: string, endedAt: number): void {
    const meta = this.sessions.get(id);
    if (!meta) return;
    meta.live = false;
    meta.endedAt = endedAt;
  }

  /** A message continued the ended session (core-service-73): live
   * again on the same id, its end time cleared, its roster the lanes
   * now running. */
  reopenSession(id: string, players: SessionInfo["players"]): void {
    const meta = this.sessions.get(id);
    if (!meta) return;
    meta.live = true;
    meta.endedAt = null;
    meta.players = players;
  }

  /** Settings checks need only the roster and location. Avoid folding
   * the entire record stream again for every session on a listing. */
  sessionIds(): string[] { return [...this.sessions.keys()]; }

  sessionInputs(id: string): Readonly<SessionMeta> | undefined {
    return this.assessing?.meta.id === id ? this.assessing.meta : this.sessions.get(id);
  }

  /** Shared lease and manifest-last deletion, followed by index cleanup. */
  async deleteSession(id: string): Promise<void> {
    if (this.sessions.get(id)?.live) throw new Error(i18n._({
      id: "wait for the running turn to finish, or abort it, before deleting",
      comment: "Refusal: the session being deleted has a turn in flight",
    }));
    const key = this.sessionLocations.get(id) ?? this.homeFile.own();
    const end = await this.sessionsTurn(key);
    try { await this.sessionStore(key).delete(id); }
    finally { end(); }
    this.dropSession(id);
  }

  forgetSession(id: string): void { this.dropSession(id); }

  /** Every in-memory trace of a session, gone. */
  private dropSession(id: string): void {
    this.unlistSession(id);
    this.sessionProblems.delete(id);
    this.untrackedSessions.delete(id);
    this.earlierSessions.delete(id);
    this.changePrefs((prefs) => [prefs.delete(`viewed:${id}`), prefs.delete(agentSettingsKey(id)), prefs.delete(parkedRunKey(id))].some(Boolean));
  }

  /** Forget a session's listing and history, keeping its diagnostic,
   * its exclusion from Git and its preferences. */
  private unlistSession(id: string): void {
    this.sessions.delete(id);
    this.sessionReads.delete(id);
    this.sessionStructures.delete(id);
    this.continuationChecks.delete(id);
    this.continuationReadings.delete(id);
    this.records.delete(id);
    this.turns.delete(id);
    this.usage.delete(id);
  }

  /** Local runtime liveness is never restored from stored history. */
  markAllSessionsNotLive(): void {
    for (const meta of this.sessions.values()) {
      if (!meta.live) continue;
      meta.live = false;
    }
  }

  /** One session's listing row, carrying the same conversation
   * summary a listing carries (core-service-32) — what the broadcasts
   * that must stay truthful between listings send (core-service-34). */
  describeSession(id: string): SessionInfo | undefined {
    const meta = this.sessions.get(id);
    if (!meta) return undefined;
    const project = this.getProject(meta.projectId);
    if (!project && !this.repository(meta.projectId)) return undefined;
    // The project's read took `home.yaml` as it stands: its device is
    // this runtime's (DR-134).
    return this.summarize(meta, project?.path ?? meta.cwd ?? "", this.homeFile.device, !project);
  }

  /** A settled checkpoint this runtime may continue: never one of a
   * session assigned to another runtime (core-service-32, DR-134). */
  hasContinuableCheckpoint(id: string, device = this.home.device): boolean {
    const meta = this.sessionInputs(id);
    return !!meta?.continuable && !meta.live && !meta.externalWriter &&
      (meta.runtime === undefined || runsElsewhere(meta.runtime, device) === undefined);
  }

  /** A known session's last continuation check, kept until the session
   * is forgotten; whoever reads it compares what it was checked against. */
  continuationCheck(id: string): ContinuationCheck | undefined {
    return this.continuationChecks.get(id);
  }

  keepContinuationCheck(id: string, check: ContinuationCheck | undefined): void {
    if (check && this.sessionInputs(id)) this.continuationChecks.set(id, check);
    else {
      this.continuationChecks.delete(id);
      this.continuationReadings.delete(id);
    }
  }

  continuationReading(id: string): ContinuationReading | undefined { return this.continuationReadings.get(id); }

  setContinuationReading(id: string, reading: ContinuationReading): void {
    if (this.sessionInputs(id)) this.continuationReadings.set(id, reading);
    else this.continuationReadings.delete(id);
  }

  /** The first context predates conversation tuning. Never skip an
   * unreadable one and inherit an override from a later turn (DR-268). */
  initialExecution(id: string) {
    const records = this.assessing?.meta.id === id ? this.assessing.records : this.records.get(id);
    const first = records?.find(({record}) => (record as {type?: unknown}).type === "session_context");
    return validateSessionContext(first?.record).configuration;
  }

  /** `device` is this runtime's, read once per listing (DR-134). */
  private summarize(meta: SessionMeta, path: string, device: string, historyOnly = false): SessionInfo {
    const turns = [...(this.turns.get(meta.id)?.values() ?? [])].sort(
      (a, b) => a.turnId - b.turnId,
    );
    const costed = (this.usage.get(meta.id) ?? []).filter(
      (entry) => entry.totalCostUsd !== undefined,
    );
    const cost =
      costed.length > 0
        ? costed.reduce((sum, entry) => sum + (entry.totalCostUsd ?? 0), 0)
        : undefined;
    // A stream marked incomplete establishes neither fold: its retained
    // prefix cannot say what an agent spent, nor what its latest call ran
    // (core-service-102, core-service-115).
    const complete = meta.streamIncompleteAfterSeq === undefined;
    const records = this.records.get(meta.id) ?? [];
    // Whether a failure still stands, read from the visible stream as
    // the ledger reads it — never whether one was ever recorded
    // (core-service-32, DR-061). A record without a presentation
    // header is opaque and says nothing (core-service-10).
    const failed = failureStands(records.filter((entry) =>
      hasPresentationHeader(entry.record) && !isHidden(entry.record)));
    // For another host, the active writer and uncertain checkpoint
    // establish liveness by the same rule as turnActive (core-service-32).
    const liveAfter = meta.externalWriter === "active" && meta.recovery ? 0 : this.localSessions.get(meta.id);
    const activity = complete ? foldAgentActivity(records, liveAfter) : {};
    const agentReportedModels = complete ? foldAgentReportedModels(records) : undefined;
    // An answer or a control can continue work, but never names it.
    const opening = openingTurn(turns, continuingTurnIds(this, meta.id));
    const summary = sessionInfo(
      meta,
      path,
      turnTitle(turns[0]),
      turnTitle(opening),
      turns.length,
      failed,
      cost,
      this.sessionAgentSettings(meta.id),
      activity,
      agentReportedModels,
      this.parkedRun(meta.id),
      // A session this core holds runs here; any other assigned to
      // another runtime runs there alone (core-service-32, DR-134).
      meta.live ? undefined : runsElsewhere(meta.runtime, device),
    );
    const {refusal, retainedAdapters} = this.continuationReadings.get(meta.id) ?? {};
    if (retainedAdapters) summary.retainedAdapters = retainedAdapters;
    if (summary.continuable && refusal !== undefined) {
      delete summary.continuable;
      summary.continuationReason = refusal;
    }
    // Reading saved records needs no working folder. Their original
    // execution and ownership checks still govern any later work.
    if (historyOnly) {
      delete summary.continuable;
      delete summary.recovery;
    }
    return summary;
  }

  listSessions(): SessionInfo[] {
    const out: SessionInfo[] = [];
    const projects = new Map(this.listProjects().map((project) => [project.id, project]));
    // Read with the projects, once for the listing (DR-134).
    const device = this.homeFile.device;
    for (const meta of [...this.sessions.values()].sort(
      (a, b) => a.createdAt - b.createdAt,
    )) {
      const project = projects.get(meta.projectId);
      // A missing folder makes history read-only; a removed record
      // repository remains absent, even if indexed metadata survives.
      if (!project && !this.repositories.has(meta.projectId)) continue;
      out.push(this.summarize(meta, project?.path ?? meta.cwd ?? "", device, !project));
    }
    return out;
  }

  // -- turns ----------------------------------------------------------------

  private turnsOf(sessionId: string): Map<number, TurnRow> {
    let map = this.turns.get(sessionId);
    if (!map) {
      map = new Map();
      this.turns.set(sessionId, map);
    }
    return map;
  }

  private startTurnInMemory(
    sessionId: string,
    turnId: number,
    prompt: string,
    at: number,
    attachmentTitle?: string,
  ): void {
    this.turnsOf(sessionId).set(turnId, {
      turnId,
      prompt,
      ...(attachmentTitle ? {attachmentTitle} : {}),
      startedAt: at,
      endedAt: null,
      status: null,
    });
  }

  private endTurnInMemory(
    sessionId: string,
    turnId: number,
    status: string,
    at: number,
  ): void {
    const turn = this.turnsOf(sessionId).get(turnId);
    if (!turn) return;
    turn.status = status;
    turn.endedAt = at;
  }

  startTurn(sessionId: string, turnId: number, prompt: string, at: number): void {
    this.startTurnInMemory(sessionId, turnId, prompt, at);
  }

  endTurn(sessionId: string, turnId: number, status: string, at: number): void {
    this.endTurnInMemory(sessionId, turnId, status, at);
  }

  /** Every turn a session held, in order — the ledger fold's turn
   * ranges and statuses come from here (DR-035). */
  listTurns(sessionId: string): TurnRow[] {
    return [...(this.turns.get(sessionId)?.values() ?? [])].sort(
      (a, b) => a.turnId - b.turnId,
    );
  }

  /** The highest turn id the session's stream holds — a continued
   * session's runtime numbers past it (core-service-74). */
  maxTurnId(sessionId: string): number {
    let max = 0;
    for (const turnId of this.turns.get(sessionId)?.keys() ?? []) {
      if (turnId > max) max = turnId;
    }
    return max;
  }

  /** Reviewer-role player calls inside a turn range — the review
   * rounds a finished intent reports (DR-035). An open upper bound
   * (`toTurnId` null) runs to the session's end. */
  countRolePrompts(
    sessionId: string,
    role: string,
    fromTurnId: number,
    toTurnId: number | null,
  ): number {
    let count = 0;
    for (const entry of this.records.get(sessionId) ?? []) {
      if (!hasPresentationHeader(entry.record)) continue;
      const turnId = entry.record.turnId;
      if (entry.role !== role || entry.record.type !== "player_prompt") continue;
      if (turnId === null || turnId < fromTurnId) continue;
      if (toTurnId !== null && turnId >= toTurnId) continue;
      count += 1;
    }
    return count;
  }

  // -- records --------------------------------------------------------------

  private recordsOf(sessionId: string): StoredRecord[] {
    let list = this.records.get(sessionId);
    if (!list) {
      list = [];
      this.records.set(sessionId, list);
    }
    return list;
  }

  private usageOf(sessionId: string): UsageEntry[] {
    let list = this.usage.get(sessionId);
    if (!list) {
      list = [];
      this.usage.set(sessionId, list);
    }
    return list;
  }

  /** `role` is the resolved role a player record's call served, kept
   * beside the record so a replay reads exactly as the live stream did
   * (DR-032). */
  appendRecord(
    sessionId: string,
    seq: number,
    record: TmuxPlayRecord,
    role?: string,
  ): void {
    const stored: StoredRecord = {
      seq,
      // The stream is a token-free replay projection (DR-036): resume
      // tokens never reach memory or disk through this door.
      record: sanitizeRecord(record),
      ...(role !== undefined ? { role } : {}),
    };
    this.recordsOf(sessionId).push(stored);
  }

  getRecords(
    sessionId: string,
    options: { afterSeq?: number; includeHidden?: boolean } = {},
  ): StoredRecord[] {
    const after = options.afterSeq ?? 0;
    return (this.records.get(sessionId) ?? []).filter(
      (entry) =>
        entry.seq > after && (options.includeHidden || !isHidden(entry.record)),
    );
  }

  maxSeq(sessionId: string): number {
    const list = this.records.get(sessionId);
    return list && list.length > 0 ? list[list.length - 1].seq : 0;
  }

  // -- usage ----------------------------------------------------------------

  addUsage(entry: UsageEntry): void {
    this.usageOf(entry.sessionId).push(entry);
  }

  usageByDay(): { day: string; totals: UsageTotals }[] {
    const byDay = new Map<string, UsageEntry[]>();
    for (const entries of this.usage.values()) {
      for (const entry of entries) {
        // UTC day bucketing, as the SQLite rollup bucketed it.
        const day = new Date(entry.at).toISOString().slice(0, 10);
        const list = byDay.get(day);
        if (list) list.push(entry);
        else byDay.set(day, [entry]);
      }
    }
    return [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 30)
      .map(([day, entries]) => ({ day, totals: usageTotals(entries) }));
  }

  sessionUsage(sessionId: string): UsageTotals {
    return usageTotals(this.usage.get(sessionId) ?? []);
  }

  // -- intents, one file each (storage-4, core-service-52) ------------------

  /** Every intent as the files of every clone read now (storage-4,
   * DR-111): each readable file by its id — the first clone by key
   * holding it — and a diagnostic for each file that will not read or
   * repeats an id, its intent listed nowhere. Nothing is kept between
   * reads. */
  private readIntents(): { intents: Map<string, { intent: IntentInfo; repository: SpexRepository }>; problems: StorageDiagnostic[] } {
    const intents = new Map<string, { intent: IntentInfo; repository: SpexRepository }>();
    const problems: StorageDiagnostic[] = [];
    for (const repository of this.listRepositories()) {
      const read = readIntentFiles(repository.intentsDir);
      problems.push(...read.problems);
      for (const file of read.intents) {
        if (intents.has(file.id)) {
          const path = join(repository.intentsDir, `${file.id}.json`);
          problems.push({ file: path, reason: i18n._({
            id: "duplicate queue {intentId}",
            comment: "Storage diagnostic: two acts queue the same intent",
            values: { intentId: file.id },
          }), blocking: false });
          continue;
        }
        intents.set(file.id, { intent: intentInfoOf(file, repository.key), repository });
      }
    }
    return { intents, problems };
  }

  /** One intent as its file reads at this instant (DR-111): an edit since
   * the last read is taken, and a file gone meanwhile names no intent;
   * a file of its id that will not read is refused with its cause. Each
   * write that follows lands in the same synchronous step. */
  private requireIntent(id: string): { intent: IntentInfo; repository: SpexRepository } {
    const { intents, problems } = this.readIntents();
    const found = intents.get(id);
    if (found) return found;
    const damaged = problems.find((problem) => basename(problem.file) === `${id}.json`);
    if (damaged) throw new StorageFormatError(damaged.file, damaged.reason);
    throw new StorageFormatError(join("intents", `${id}.json`), i18n._({
      id: "no intent {intentId}", comment: "Refusal: no intent of this id is in the ledger", values: { intentId: id } }));
  }

  /** An intent as its file reads now, or undefined where none stands. */
  currentIntent(id: string): IntentInfo | undefined {
    const { intents, problems } = this.readIntents();
    const found = intents.get(id);
    if (found) return structuredClone(found.intent);
    const damaged = problems.find((problem) => basename(problem.file) === `${id}.json`);
    if (damaged) throw new StorageFormatError(damaged.file, damaged.reason);
    return undefined;
  }

  /** Rewrite one intent's file whole (storage-4), as the intent read:
   * its format and runtime kept as they were. */
  private writeIntent(repository: SpexRepository, intent: IntentInfo): void {
    this.assertWritable({ projectId: intent.projectId });
    writeIntentFile(repository.intentsDir, intentFileOf(intent));
  }

  /** The directory beside an intent's file holding its attachments. */
  intentAssetsDir(id: string, projectId?: string): string {
    const key = projectId ?? this.readIntents().intents.get(id)?.repository.key;
    if (!key) throw new StorageFormatError(join("intents", `${id}.assets`), i18n._({
      id: "no intent {intentId}", comment: "Refusal: no intent of this id is in the ledger", values: { intentId: id } }));
    return join(this.requireRepository(key).intentsDir, `${id}.assets`);
  }

  /** Store a new intent as one file of its project's spex repository
   * (core-service-42): refused where any clone's intent holds its id or
   * a file stands at its name, read now and checked again at the instant
   * of the write, so no file is replaced. */
  addIntent(intent: IntentInfo): void {
    const repository = this.requireRepository(intent.projectId);
    this.assertWritable({ projectId: intent.projectId });
    const file = join(repository.intentsDir, `${intent.id}.json`);
    const duplicate = (): StorageFormatError => new StorageFormatError(file, i18n._({
      id: "duplicate queue {intentId}", comment: "Storage diagnostic: two acts queue the same intent", values: { intentId: intent.id } }));
    if (this.readIntents().intents.has(intent.id) || existsSync(file)) throw duplicate();
    try { writeIntentFile(repository.intentsDir, intentFileOf(structuredClone(intent)), true); }
    catch (error) {
      if (error instanceof VersionConflictError) throw duplicate();
      throw error;
    }
  }

  getIntent(id: string): IntentInfo | undefined {
    const found = this.readIntents().intents.get(id);
    return found ? structuredClone(found.intent) : undefined;
  }

  /** Every intent the files hold now, as stored. */
  private currentIntents(): IntentInfo[] {
    return [...this.readIntents().intents.values()].map((entry) => entry.intent);
  }

  /** The open intent holding a source artifact, if any (DR-035). */
  openIntentBySource(
    projectId: string,
    kind: IntentSourceKind,
    ref: string,
  ): IntentInfo | undefined {
    for (const intent of this.currentIntents()) {
      if (
        intent.projectId === projectId &&
        intent.closedAt === undefined &&
        intent.source?.kind === kind &&
        intent.source.ref === ref
      ) {
        return structuredClone(intent);
      }
    }
    return undefined;
  }

  /** Every open intent of a project on this device, oldest first by
   * capture time, then by id (core-service-107). */
  listOpenIntents(): IntentInfo[] {
    const projects = new Set(this.listProjects().map((project) => project.id));
    return this.currentIntents()
      .filter((intent) => intent.closedAt === undefined && projects.has(intent.projectId))
      .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((intent) => structuredClone(intent));
  }

  /** One History page: closed intents newest first (DR-035), those
   * `include` admits — the filter runs before paging, so an excluded
   * intent never shortens a page (DR-038). */
  listClosedIntents(
    projectId: string,
    limit: number,
    before?: { closedAt: number; intentId: string },
    include: (intent: IntentInfo) => boolean = () => true,
  ): IntentInfo[] {
    return this.currentIntents()
      .filter(
        (intent): intent is IntentInfo & { closedAt: number } =>
          intent.projectId === projectId &&
          intent.closedAt !== undefined &&
          include(intent),
      )
      .filter(
        (intent) =>
          !before ||
          intent.closedAt < before.closedAt ||
          (intent.closedAt === before.closedAt && intent.id < before.intentId),
      )
      .sort((a, b) =>
        a.closedAt === b.closedAt
          ? a.id < b.id
            ? 1
            : -1
          : b.closedAt - a.closedAt,
      )
      .slice(0, limit)
      .map((intent) => structuredClone(intent));
  }

  /** Every dispatch stamped into a session — open and closed intents
   * alike, because a closed dispatch still bounds its neighbours' turn
   * ranges (DR-035). A removed intent's no longer does (core-service-79). */
  listSessionDispatches(
    sessionId: string,
  ): { intentId: string; turnId: number; open: boolean; closedAt?: number }[] {
    return this.currentIntents()
      .filter((intent) => intent.dispatched?.sessionId === sessionId)
      .sort(
        (a, b) =>
          (a.dispatched as { turnId: number }).turnId -
          (b.dispatched as { turnId: number }).turnId,
      )
      .map((intent) => ({
        intentId: intent.id,
        turnId: (intent.dispatched as { turnId: number }).turnId,
        open: intent.closedAt === undefined,
        ...(intent.closedAt !== undefined ? { closedAt: intent.closedAt } : {}),
      }));
  }

  /** Replace a queued intent's text and any supplied attachments
   * (core-service-43); the file is rewritten whole. */
  editIntent(id: string, text: string, attachments?: IntentInfo["attachments"]): void {
    const { intent, repository } = this.requireIntent(id);
    const next: IntentInfo = { ...structuredClone(intent), text };
    if (attachments !== undefined) {
      if (attachments.length) next.attachments = structuredClone(attachments);
      else delete next.attachments;
    }
    this.writeIntent(repository, next);
  }

  /** The dispatch binding, stamped when the turn starts and re-written
   * by a later dispatch (DR-035). */
  stampIntentDispatch(
    id: string,
    sessionId: string,
    turnId: number,
    at: number,
  ): void {
    const { intent, repository } = this.requireIntent(id);
    this.writeIntent(repository, { ...structuredClone(intent), dispatched: { sessionId, turnId, at } });
  }

  /** Record a verdict on the intent's file (core-service-46); with
   * `remove`, a drop before any work deletes the file and its
   * attachments, so no read sees it (core-service-52, DR-038). */
  closeIntent(id: string, as: "done" | "dropped", at: number, remove = false): void {
    const { intent, repository } = this.requireIntent(id);
    if (remove) { this.deleteIntentFiles(repository, intent); return; }
    this.writeIntent(repository, { ...structuredClone(intent), closedAt: at, closedAs: as });
  }

  /** Retire an intent (core-service-79): its file and attachments go,
   * recoverable from the spex repository's history alone. Its turns pass
   * to the preceding dispatch once its stamp is gone, so the session's
   * viewed marker first advances past its last ended turn: work already
   * ruled on summons no review. */
  removeIntent(id: string, _at?: number): void {
    const { intent, repository } = this.requireIntent(id);
    const lastEnded = this.lastEndedTurnOf(intent);
    this.deleteIntentFiles(repository, intent);
    if (lastEnded) {
      const key = `viewed:${lastEnded.sessionId}`;
      const viewed = this.getPref<number>(key) ?? -1;
      if (lastEnded.turnId > viewed) this.setPref(key, lastEnded.turnId);
    }
  }

  /** The last ended turn a dispatched intent attributes: from its
   * dispatch turn up to the next dispatch of another intent in the
   * session, or the session's end (DR-035). */
  private lastEndedTurnOf(intent: IntentInfo): { sessionId: string; turnId: number } | undefined {
    const bound = intent.dispatched;
    if (!bound) return undefined;
    const next = this.listSessionDispatches(bound.sessionId)
      .find((dispatch) => dispatch.turnId > bound.turnId && dispatch.intentId !== intent.id);
    const last = this.listTurns(bound.sessionId)
      .filter((turn) => turn.turnId >= bound.turnId && (next === undefined || turn.turnId < next.turnId) && turn.endedAt !== null)
      .at(-1);
    return last ? { sessionId: bound.sessionId, turnId: last.turnId } : undefined;
  }

  private deleteIntentFiles(repository: SpexRepository, intent: IntentInfo): void {
    this.assertWritable({ projectId: intent.projectId });
    rmSync(join(repository.intentsDir, `${intent.id}.assets`), { recursive: true, force: true });
    rmSync(join(repository.intentsDir, `${intent.id}.json`), { force: true });
  }

  // -- prefs ----------------------------------------------------------------

  setPref(key: string, value: unknown): void {
    this.currentPrefs();
    if (this.prefsProblem) throw new StorageFormatError(this.prefsProblem.file, this.prefsProblem.reason);
    this.changePrefs((prefs) => { prefs.set(key, value); return true; });
  }

  /** The config the core seeded here, by its path and the version it
   * wrote (storage-5, DR-156); a preferences file that cannot be
   * written leaves the seed unrecorded, so it is never reseeded. */
  recordSeed(path: string, version: string): void {
    try { this.setPref(SEED_PREF, { path, version } satisfies SeedRecord); } catch { /* unrecorded */ }
  }

  getPref<T>(key: string): T | undefined {
    const prefs = this.currentPrefs();
    return prefs.has(key) ? (prefs.get(key) as T) : undefined;
  }

  /** The preference keys under one prefix, so a family can be pruned
   * of records naming things that no longer stand (space-54). */
  prefKeys(prefix: string): string[] {
    return [...this.currentPrefs().keys()].filter((key) => key.startsWith(prefix));
  }

  /** A session's own tuning (core-service-100, DR-067): what its
   * agents are set to run, above everything the config resolves. It is
   * this host's ad-hoc choice, so it lives with the local preferences
   * rather than in the config the launcher reads. */
  sessionAgentSettings(sessionId: string): SessionAgentSettingsMap | undefined {
    const stored = this.getPref<unknown>(agentSettingsKey(sessionId));
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return undefined;
    const tuning: SessionAgentSettingsMap = {};
    for (const [agentId, value] of Object.entries(stored as Record<string, unknown>)) {
      const entry = readAgentSettings(value);
      if (entry) tuning[agentId] = entry;
    }
    return Object.keys(tuning).length > 0 ? tuning : undefined;
  }

  /** The agents this computer sets for itself, by `captain` or player
   * id, each block as stored (storage-5, DR-276); composition judges it. */
  computerAgents(): Record<string, unknown> {
    const stored = this.getPref<unknown>(COMPUTER_AGENTS_PREF);
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, unknown> : {};
  }

  /** Set one agent for this computer, or return it to the global block;
   * nothing is written where none stood. */
  setComputerAgent(agentId: string, block: object | undefined): void {
    const agents = new Map(Object.entries(this.computerAgents()));
    if (block !== undefined) agents.set(agentId, block);
    else if (!agents.delete(agentId)) return;
    if (agents.size === 0) this.deletePref(COMPUTER_AGENTS_PREF);
    else this.setPref(COMPUTER_AGENTS_PREF, Object.fromEntries(agents));
  }

  /** What a session's parked run advertised when its shell was last
   * held (core-service-32, DR-074): a local, rebuildable reading the
   * summary carries across restarts (storage-5). */
  parkedRun(sessionId: string): ParkedRun | undefined {
    return readParkedRun(this.getPref<unknown>(parkedRunKey(sessionId)));
  }

  /** No parked run is no key: the reading leaves rather than standing
   * for a run that has moved on. */
  setParkedRun(sessionId: string, parked: ParkedRun | undefined): void {
    if (!parked) this.deletePref(parkedRunKey(sessionId));
    else this.setPref(parkedRunKey(sessionId), parked);
  }

  /** The home's interface language (storage-5, DR-078): one choice for
   * every client of the home. A value no catalog holds reads as none,
   * so a hand-edited file leaves the reader on his system's language
   * rather than on a language the interface cannot speak. */
  interfaceLanguage(): Language | null {
    const stored = this.getPref<unknown>(LANGUAGE_PREF);
    return isLanguage(stored) ? stored : null;
  }

  /** The reader's system is no key: null forgets the choice. */
  setInterfaceLanguage(language: Language | null): void {
    if (language === null) this.deletePref(LANGUAGE_PREF);
    else this.setPref(LANGUAGE_PREF, language);
  }

  /** An empty tuning is no tuning: the key leaves rather than standing
   * as an empty object nobody can see. */
  setSessionAgentSettingsMap(sessionId: string, tuning: SessionAgentSettingsMap): void {
    if (Object.keys(tuning).length === 0) this.deletePref(agentSettingsKey(sessionId));
    else this.setPref(agentSettingsKey(sessionId), tuning);
  }

  /** Forget a preference; a key never set is no error. */
  deletePref(key: string): void {
    this.currentPrefs();
    if (this.prefsProblem) throw new StorageFormatError(this.prefsProblem.file, this.prefsProblem.reason);
    this.changePrefs((prefs) => prefs.delete(key));
  }

  // -- forge cache (dashboard-14) -------------------------------------------

  getForgeCache(projectId: string): { at: number; state: ForgeState } | undefined {
    return this.forgeCache.get(projectId);
  }

  setForgeCache(projectId: string, entry: { at: number; state: ForgeState }): void {
    this.forgeCache.set(projectId, entry);
    this.saveForgeCache();
  }

  /** Forget every cached forge state that carries guidance rather than
   * lists (core-service-111): guidance is prose composed in a language,
   * so a change of the home's language must compose it again, while an
   * entry holding issue and pull-request lists stays served as before
   * (dashboard-14). */
  dropForgeGuidance(): void {
    let dropped = false;
    for (const [projectId, entry] of this.forgeCache) {
      if (entry.state.guidance !== undefined) {
        this.forgeCache.delete(projectId);
        dropped = true;
      }
    }
    if (dropped) this.saveForgeCache();
  }
}
