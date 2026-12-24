// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Records surface's words and groupings (DR-275): the home's path
// in the reader's shorthand, the one phrase and one act a row offers,
// what needs the reader at all, the kinds' order and labels, the sync
// steps' names, the catalog's sharing marks, each entry's family word,
// and the families that stay on this computer. Pure functions; the
// surface renders them.
//
// Every word here is a message of the catalog (localization-4), so a
// table of phrases holds thunks read at render — a table of strings
// would freeze the language this module was imported in.

import type {
  RecordsEntry,
  RecordsPhase,
  RecordsState,
  RecordsUnit,
  RecordsUnitKind,
  RepositoryState,
  SyncCause,
  SyncStep,
} from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { absoluteTitle, relativeAge } from "./time.js";

/** A path with the user's home directory as `~`: the full path rides
 * the title. Only the two POSIX layouts the app runs on are known
 * (DR-178). */
export function tildify(path: string): string {
  return path.replace(/^(\/Users\/[^/]+|\/home\/[^/]+)(?=\/|$)/, "~");
}

/** A row's name: the global records by what they are, a project by its
 * own name, one named only by its clone's folder without the suffix. */
export function rowName(repo: RepositoryState): string {
  return repo.own
    ? i18n._({ id: "Global records", comment: "the first row of the Records surface: the records that belong to no project — settings, global packages and playbook drafts" })
    : projectName(repo.name);
}

/** A project's name: a clone's folder is `<name>-spex`. */
export function projectName(name: string): string {
  return name.replace(/-spex$/i, "") || name;
}

/** A clone's path: its key is its path under `workspace/` (storage-1). */
export function clonePath(home: string, key: string): string {
  return `${home.replace(/\/$/, "")}/workspace/${key}`;
}

/** The causes the next quiet sync may clear by itself; every other stop
 * waits for something the reader does. */
const PASSING_CAUSES: ReadonlySet<SyncCause> = new Set(["unreachable", "throttled", "timeout", "stopped", "rejected", "lease", "writer"]);

/** Whether a sync waits for the reader: a choice, records started
 * separately, a removed branch, a deletion, or a stop that no later
 * sync clears by itself. */
export function needsReader(sync: RecordsPhase): boolean {
  switch (sync.phase) {
    case "choices":
    case "unrelated":
    case "removed":
    case "deletions":
      return true;
    case "stopped":
      return !PASSING_CAUSES.has(sync.cause);
    default:
      return false;
  }
}

/** Whether the navigation entry carries the mark. */
export function recordsNeedReader(state: RecordsState | undefined): boolean {
  return state?.repository != null && state.repositories.some((repo) => needsReader(repo.sync));
}

/** The one next act a row offers beside its phrase: a sync, the first
 * sync's branch, the stopped sync again, or the opened row's Sync tab,
 * where the choice, the confirmation or the terminal command is. */
export type RowAct = "sync" | "first" | "retry" | "resolve" | "details";

/** The phrase a row reads: its words, the fuller reading for its title,
 * and its tone. */
export interface RowPhrase {
  text: string;
  title: string;
  tone: "idle" | "running" | "attention" | "stopped";
  act?: RowAct;
}

/** "Changed here and in the repository": choices are owed. */
export function changedOnBoth(): string {
  return i18n._({
    id: "Changed here and in the repository",
    comment: "a project's row or card: a sync found records changed both on this computer and in the records repository, choices owed; Resolve stands beside it",
  });
}

/** This computer's records and the branch's share no history. */
export function startedSeparately(): string {
  return i18n._({
    id: "Started separately",
    comment: "a project's row or card: its records here and the ones on the repository's branch were started apart and share no history; Combine… stands in the card",
  });
}

/** The branch this project synced with is gone. */
export function removedPhrase(): string {
  return i18n._({
    id: "Removed from the repository",
    comment: "a project's row or card: the branch that held its records is no longer in the records repository",
  });
}

export function deletionsPhrase(): string {
  return i18n._({
    id: "Deletions waiting",
    comment: "a project's row or card: a quiet sync found records deleted on one side and applied none; the reader's own Sync applies them",
  });
}

/** "<step> stopped — <message>". */
export function stoppedPhrase(step: SyncStep, message: string): string {
  return i18n._({
    id: "{step} stopped — {message}",
    values: { step: STEP_NAMES[step](), message },
    comment: "{step} is the sync step's name, as Sending; {message} is the cause, in Git's or the host's words where it gave any",
  });
}

/** "<n> record(s) to sync": the records this computer changed that the
 * repository does not hold yet, its title naming them by kind. */
export function toSendPhrase(units: readonly RecordsUnit[]): { text: string; title: string } {
  return {
    text: i18n._({
      id: "{count, plural, one {# record to sync} other {# records to sync}}",
      values: { count: units.length },
      comment: "a project's row: how many Spex records this computer changed that are not sent yet, not code files or Git commits; Sync stands beside it",
    }),
    title: groupUnits(units)
      .map(({ kind, units: those }) =>
        i18n._({
          id: "{kind} ({count})",
          values: { kind: KIND_LABELS[kind](), count: those.length },
          comment: "one kind of records waiting to be sent, in a project's title: {kind} is the kind's heading, as Sessions; {count} how many",
        }),
      )
      .join(" · "),
  };
}

/** A row's last completed sync. */
function lastSyncPhrase(repo: RepositoryState, now: number): RowPhrase {
  if (!repo.lastSync) {
    const text = i18n._({ id: "Never synced", comment: "a project's row: it has a branch, and no sync of it has completed here" });
    return { text, title: text, tone: "idle" };
  }
  return {
    text: i18n._({
      id: "Synced {age}",
      values: { age: relativeAge(repo.lastSync.at, now) },
      comment: "a project's row: when its records last synced",
    }),
    title: absoluteTitle(repo.lastSync.at),
    tone: "idle",
  };
}

/** A row's one phrase, the first of these its state holds: the step in
 * flight, what waits for the reader, a stop, what is left to send or
 * receive, a unit too large to send, its last sync. A quiet sync says
 * nothing here: the row marks it and keeps its phrase. */
export function rowPhrase(repo: RepositoryState, now: number): RowPhrase {
  const sync = repo.sync;
  const waiting = (text: string, act: RowAct): RowPhrase => ({ text, title: text, tone: "attention", act });
  if (sync.phase === "running" && !sync.quiet) {
    const text =
      sync.op === "open" && sync.step !== "code"
        ? i18n._({ id: "Opening…", comment: "a project's row while it is opened here: its records are downloaded" })
        : STEP_LINES[sync.step]();
    return { text, title: text, tone: "running" };
  }
  if (sync.phase === "choices") return waiting(changedOnBoth(), "resolve");
  if (sync.phase === "unrelated") return waiting(startedSeparately(), "resolve");
  if (sync.phase === "removed") return waiting(removedPhrase(), "resolve");
  if (sync.phase === "deletions") return waiting(deletionsPhrase(), "details");
  if (sync.phase === "stopped") {
    const text = stoppedPhrase(sync.step, sync.message);
    const unnamed = repo.branch === null && !repo.own;
    const act: RowAct = sync.retry
      ? !sync.command || sync.op === "open" ? "retry" : "details"
      // A first sync whose branch was not as expected asks for it again.
      : unnamed ? "first" : "details";
    return { text, title: sync.guidance || text, tone: needsReader(sync) ? "stopped" : "idle", act };
  }
  if (repo.branch === null && !repo.own) {
    const text = i18n._({ id: "On this computer only", comment: "a project's row: its records sync nowhere; Sync… stands beside it" });
    return { text, title: text, tone: "idle", act: "first" };
  }
  // The global records' branch has one name, so a first sync asks nothing.
  if (repo.local.length > 0) return { ...toSendPhrase(repo.local), tone: "idle", act: "sync" };
  if (repo.incoming.length > 0 || (repo.behind ?? 0) > 0) {
    const text = i18n._({ id: "Newer in the repository", comment: "a project's row: the records repository holds changes this computer has not received; Sync stands beside it" });
    return { text, title: text, tone: "idle", act: "sync" };
  }
  if (repo.tooLarge.length > 0) {
    return { ...tooLargePhrase(repo), tone: "idle", act: "details" };
  }
  return lastSyncPhrase(repo, now);
}

/** "<n> record(s) too large to sync", the title naming them. */
export function tooLargePhrase(repo: RepositoryState): { text: string; title: string } {
  return {
    text: i18n._({
      id: "{count, plural, one {# record too large to sync} other {# records too large to sync}}",
      values: { count: repo.tooLarge.length },
      comment: "a project's row or card: records holding a file over the size limit, which stay on this computer",
    }),
    title: repo.tooLarge.map((unit) => `${unit.label} · ${formatSize(unit.size)}`).join("\n"),
  };
}

/** What a project's records line on the Projects surface reads
 * (projects-4). */
export function recordsLine(state: RecordsState, repo: RepositoryState, now: number): string {
  return state.repository === null
    ? i18n._({ id: "On this computer only", comment: "a project's row: its records sync nowhere; Sync… stands beside it" })
    : rowPhrase(repo, now).text;
}

/** A project of the records repository opening here (run-view-200,
 * run-view-201). */
export interface OpeningProject {
  id: string;
  name: string;
  step: SyncStep;
  /** The cause the open stopped with; absent while it runs. */
  stopped?: string;
}

function openingOf(repo: RepositoryState | undefined): OpeningProject | undefined {
  if (!repo) return undefined;
  const sync = repo.sync;
  if ((sync.phase !== "running" && sync.phase !== "stopped") || sync.op !== "open") return undefined;
  return {
    id: repo.key,
    name: projectName(repo.name),
    step: sync.step,
    ...(sync.phase === "stopped" ? { stopped: sync.message } : {}),
  };
}

/** The sidebar's opening rows (run-view-200). */
export function openingProjects(state: RecordsState | undefined, projects: readonly { id: string }[]): OpeningProject[] {
  if (!state) return [];
  return state.repositories
    .map((repo) => openingOf(repo))
    .filter((entry): entry is OpeningProject => entry !== undefined && entry.stopped === undefined && !projects.some((project) => project.id === entry.id));
}

/** The selected project's opening or stopped state (run-view-200, run-view-201). */
export function openingAt(state: RecordsState | undefined, id: string | undefined): OpeningProject | undefined {
  if (!state || id === undefined) return undefined;
  return openingOf(state.repositories.find((repo) => repo.key === id));
}

/** The kinds in the order the lists group them (space-7). */
export const KIND_ORDER: readonly RecordsUnitKind[] = [
  "session",
  "intent",
  "authoring",
  "environment",
  "settings",
  "code",
  "rules",
  "other",
];

export const KIND_LABELS: Record<RecordsUnitKind, () => string> = {
  session: () => i18n._("Sessions"),
  intent: () => i18n._({ id: "Intents", comment: "heading over a project's changed intents" }),
  authoring: () => i18n._({ id: "Authoring", comment: "heading over a project's changed authoring sessions" }),
  environment: () => i18n._({ id: "Packages", comment: "heading over a project's changed spex.yaml and spex.lock: the packages it adds" }),
  settings: () => i18n._("Settings"),
  code: () => i18n._({ id: "Code", comment: "heading over the file naming where a project's code lives" }),
  rules: () => i18n._("Sync rules"),
  other: () => i18n._({ id: "Other", comment: "heading over units of no named kind" }),
};

/** One unit of a kind, for the row that names a single conflict
 * (space-17): the singular each language forms for itself. */
export const KIND_SINGULAR: Record<RecordsUnitKind, () => string> = {
  session: () => i18n._({ id: "Session", comment: "one unit's kind: a session" }),
  intent: () => i18n._({ id: "Intent", comment: "one unit's kind: an intent with its attachments" }),
  authoring: () => i18n._({ id: "Authoring session", comment: "one unit's kind: an authoring session" }),
  environment: () => i18n._({ id: "unit.packages", message: "Packages", comment: "one record's kind: the project's spex.yaml and spex.lock, the packages it adds" }),
  settings: () => i18n._({ id: "Setting", comment: "one unit's kind: the settings file" }),
  code: () => i18n._({ id: "unit.code", message: "Code", comment: "one unit's kind: the file naming where the code lives" }),
  rules: () => i18n._({ id: "Sync rule", comment: "one unit's kind: a sync rule file" }),
  other: () => i18n._({ id: "Other", comment: "heading over units of no named kind" }),
};

/** Units grouped by kind in the kinds' order, empty kinds omitted. */
export function groupUnits(
  units: readonly RecordsUnit[],
): { kind: RecordsUnitKind; units: RecordsUnit[] }[] {
  return KIND_ORDER.map((kind) => ({
    kind,
    units: units.filter((unit) => unit.kind === kind),
  })).filter((group) => group.units.length > 0);
}

/** The six steps in order (space-12). */
export const STEP_ORDER: readonly SyncStep[] = [
  "save",
  "check",
  "compare",
  "apply",
  "refresh",
  "push",
];

/** A step's name on the rail and in a stop, "Sending stopped — …"
 * (space-12, space-15). */
export const STEP_NAMES: Record<SyncStep, () => string> = {
  save: () => i18n._({ id: "Saving", comment: "sync step's name: saving this computer's changes to the records" }),
  check: () => i18n._({ id: "Checking", comment: "sync step's name: reading what the records repository holds" }),
  compare: () => i18n._({ id: "Comparing", comment: "sync step's name: comparing both sides" }),
  apply: () => i18n._({ id: "Merging", comment: "sync step's name: bringing both sides' records together" }),
  refresh: () => i18n._({ id: "Reloading", comment: "sync step's name: reading the records again" }),
  push: () => i18n._({ id: "Sending", comment: "sync step's name: sending the records to the repository" }),
  // An open's step while its code clones (space-63).
  code: () => i18n._({ id: "Downloading code", comment: "a project's open, step's name: downloading the project's code into its folder" }),
};

/** What the step line reads while a step runs (space-12). */
export const STEP_LINES: Record<SyncStep, () => string> = {
  save: () => i18n._({ id: "Saving…", comment: "sync step running: saving this computer's changes to the records" }),
  check: () => i18n._({ id: "Checking…", comment: "sync step running: reading what the records repository holds" }),
  compare: () => i18n._({ id: "Comparing…", comment: "sync step running: comparing both sides" }),
  apply: () => i18n._({ id: "Merging…", comment: "sync step running: bringing both sides' records together" }),
  refresh: () => i18n._({ id: "Reloading…", comment: "sync step running: reading the records again" }),
  push: () => i18n._({ id: "Sending…", comment: "sync step running: sending the records to the repository" }),
  code: () => i18n._({ id: "Downloading code…", comment: "a project's open, step running: downloading the project's code into its folder" }),
};

/** A byte count in the reader's units: "312 B", "4.1 KB", "2.3 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return i18n._({ id: "{size} B", values: { size: bytes }, comment: "a file size in bytes" });
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    const size = kb < 10 ? kb.toFixed(1) : String(Math.round(kb));
    return i18n._({ id: "{size} KB", values: { size }, comment: "a file size in kilobytes" });
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    const size = mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
    return i18n._({ id: "{size} MB", values: { size }, comment: "a file size in megabytes" });
  }
  return i18n._({
    id: "{size} GB",
    values: { size: (mb / 1024).toFixed(1) },
    comment: "a file size in gigabytes",
  });
}

/** The sharing mark's words (space-23): color never carries it alone. */
export const SHARING_LABELS: Record<RecordsEntry["sync"], () => string> = {
  shared: () => i18n._({ id: "Shared", comment: "entry mark: this file syncs and is already sent" }),
  pending: () => i18n._("Not yet shared"),
  local: () => i18n._({ id: "Stays here", comment: "entry mark: this file never leaves this computer" }),
  git: () => i18n._({ id: "Git data", comment: "entry mark: the repository's own files" }),
};

/** The word this interface calls each catalog family by, keyed by the
 * family the core sends (space-23): the core names the family in one
 * closed English vocabulary the page holds against it (storage-1), so
 * every comparison stays on that raw value and only the reading passes
 * through here, whose English is the core's own word. Thunks, never
 * strings: a table read at module load would freeze the language it
 * was imported in. */
export const FAMILY_LABELS: Record<string, () => string> = {
  "Git data": () => i18n._({ id: "Git data", comment: "entry mark: the repository's own files" }),
  lease: () => i18n._({ id: "in-use file", comment: "what a file is, in the records' tree: it marks which Spex is writing the records right now" }),
  "temporary write": () => i18n._({ id: "temporary copy", comment: "what a file is, in the records' tree: a copy made while writing" }),
  "config backup": () => i18n._({ id: "Settings backup", comment: "what a file is, in the records' tree: a copy of the settings kept before a write" }),
  "sync repair marker": () => i18n._({ id: "interrupted sync", comment: "what a file is, in the records' tree: it marks a sync that stopped midway, which the next sync finishes" }),
  "session bundles": () => i18n._({ id: "sessions", comment: "what a folder is, in the records' tree: every session's files" }),
  "session manifest": () => i18n._({ id: "session file", comment: "what a file is, in the records' tree: one session's own file" }),
  "session records": () => i18n._({ id: "session transcript", comment: "what a file is, in the records' tree: one session's transcript, every turn as it happened" }),
  "session chunks": () => i18n._({ id: "session history", comment: "what a folder is, in the records' tree: the saved pieces of one session's history" }),
  "session attachments": () => i18n._({ id: "session attachments", comment: "what a folder is, in the records' tree: the files attached to one session's turns" }),
  "provider hints": () => i18n._({ id: "provider hints", comment: "a file family that stays on this computer" }),
  "legacy session sidecar": () => i18n._({ id: "older session file", comment: "what a file is, in the records' tree: a session file an earlier release wrote" }),
  intents: () => i18n._({ id: "intents", comment: "what a folder is, in the records' tree: every intent's file" }),
  intent: () => i18n._({ id: "intent", comment: "what a file is, in the records' tree: one intent's file" }),
  "intent attachments": () => i18n._({ id: "intent attachments", comment: "what a folder is, in the records' tree: the files attached to one intent" }),
  "authoring sessions": () => i18n._({ id: "authoring sessions", comment: "what a folder is, in the records' tree: every playbook being written" }),
  "authoring session": () => i18n._({ id: "authoring session", comment: "what a file is, in the records' tree: one playbook being written" }),
  "authoring records": () => i18n._({ id: "authoring transcript", comment: "what a file is, in the records' tree: the transcript of one playbook being written" }),
  "authoring attachments": () => i18n._({ id: "authoring attachments", comment: "what a folder is, in the records' tree: the files attached to one playbook being written" }),
  "spec package requests": () => "spex.yaml",
  "spec package lock": () => "spex.lock",
  "spec package": () => i18n._({ id: "package", comment: "what a folder or file is, in the records' tree: a package kept in the records, or a file in it" }),
  "upload staging": () => i18n._({ id: "uploads not yet attached", comment: "what a folder is, in the records' tree: files uploaded and not yet attached to a turn" }),
  Settings: () => i18n._({ id: "Settings", comment: "what a file is, in the records' tree: the shared settings the Settings surface edits" }),
  "code remote": () => i18n._({ id: "where the code is", comment: "what a file is, in the records' tree: it names where a project's code is" }),
  "installed spec packages": () => i18n._({ id: "installed packages", comment: "what a folder is, in the records' tree: packages installed on this computer from spex.lock" }),
  "exported skills": () => i18n._({ id: "skills for agents", comment: "what a folder is, in the records' tree: the installed packages' skills, placed where the agents read them" }),
  "sync rules": () => i18n._({ id: "sync rules", comment: "what a file is, in the records' tree: it says what syncs" }),
  "Not a Spex folder": () => i18n._({ id: "Not a Spex folder", comment: "what a folder is, in the records' tree: Spex did not write it" }),
  "Not a Spex file": () => i18n._({ id: "Not a Spex file", comment: "what a file is, in the records' tree: Spex did not write it" }),
};

/** The word an entry's family reads as; a family this interface does
 * not know reads as the core sent it, so a family a later core adds is
 * never renamed into nonsense. */
export function familyName(family: string): string {
  return FAMILY_LABELS[family]?.() ?? family;
}

/** Every ignored family with its plain reason (space-25), read at render. */
export function staysHere(): readonly { family: string; reason: string }[] {
  return [
    {
      family: i18n._({ id: "provider hints", comment: "a file family that stays on this computer" }),
      reason:
        i18n._("resume tokens for this computer's agent conversations; they work nowhere else"),
    },
    {
      family: i18n._({ id: "in-use files", comment: "a file family that stays on this computer: the files marking which Spex is writing now" }),
      reason: i18n._("which process is writing right now"),
    },
    {
      family: i18n._({
        id: "installed packages and skills for agents",
        comment: "a file family that stays on this computer",
      }),
      reason:
        i18n._("copies installed from spex.lock; every computer installs its own"),
    },
    {
      family: i18n._({ id: "where projects live", comment: "a file family that stays on this computer" }),
      reason:
        i18n._("where your project folders are on this computer, in the home file"),
    },
    {
      family: i18n._({ id: "preferences", comment: "a file family that stays on this computer" }),
      reason: i18n._("where you last stopped reading in each session"),
    },
    {
      family: i18n._({ id: "credentials", comment: "a file family that stays on this computer" }),
      reason:
        i18n._({ id: "this computer's sign-in to package registries", comment: "why the credentials stay on this computer" }),
    },
    {
      family: i18n._({
        id: "migration receipts and inputs",
        comment: "a file family that stays on this computer",
      }),
      reason: i18n._("original files kept from an upgrade"),
    },
    {
      family: i18n._({
        id: "temporary files",
        comment: "a file family that stays on this computer",
      }),
      reason: i18n._("copies made while writing"),
    },
  ];
}

/** A session's files under its node read by their part, not their
 * file name (space-23). The family the core sent names the part; the
 * word the row reads is this interface's own. */
export function sessionPartName(entry: RecordsEntry): string {
  switch (entry.family) {
    case "session manifest":
      return i18n._({ id: "file", comment: "a session's part, under its node in the records' tree: the session's own file" });
    case "session records":
      return i18n._({ id: "transcript", comment: "a session's part, under its node in the records' tree: its transcript, every turn as it happened" });
    case "provider hints":
      return i18n._({ id: "provider hints", comment: "a file family that stays on this computer" });
    default:
      return entry.name;
  }
}

/** How the preview renders a text entry (space-24), by its name. */
export function previewKindOf(
  name: string,
): "json" | "jsonl" | "markdown" | "text" {
  if (/\.jsonl$/i.test(name)) return "jsonl";
  if (/\.json$/i.test(name)) return "json";
  if (/\.(md|markdown)$/i.test(name)) return "markdown";
  return "text";
}

/** JSON pretty-printed for the preview; text that is not JSON stands. */
export function prettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/** The phrase a withheld preview reads (space-24): the page's own
 * words for a read the core answered with the `withheld` kind, which
 * is what the page recognizes — never the reason's wording, which the
 * core composes in the home's language (localization-11). */
export function withheldPhrase(): string {
  return i18n._("May hold provider tokens — not shown");
}

/** Whether the page runs on a Mac, for the reveal control's name. */
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as { userAgentData?: { platform?: string } }).userAgentData
      ?.platform ??
    navigator.platform ??
    "";
  return /mac/i.test(platform);
}

/** The reveal control's name (space-26): the file manager's own. */
export function revealLabel(): string {
  return isMacPlatform()
    ? i18n._({ id: "Show in Finder", comment: "reveal a path in macOS Finder" })
    : i18n._({ id: "Show in folder", comment: "reveal a path in the file manager" });
}

/** The native bridge's reveal capability, feature-detected
 * (app-shell-28, DR-008); absent on the served page. */
export function revealBridge(): ((path: string) => Promise<boolean>) | undefined {
  if (typeof window === "undefined") return undefined;
  const native = (window as { spexNative?: { revealPath?: unknown } }).spexNative;
  return typeof native?.revealPath === "function"
    ? (native.revealPath as (path: string) => Promise<boolean>)
    : undefined;
}

/** The native bridge's directory picker, where the shell offers one
 * (DR-008): Open and Choose folder… ask through it (space-63). */
export function pickDirectoryBridge(): (() => Promise<string | null>) | undefined {
  if (typeof window === "undefined") return undefined;
  const native = (window as { spexNative?: { pickDirectory?: unknown } }).spexNative;
  return typeof native?.pickDirectory === "function"
    ? (native.pickDirectory as () => Promise<string | null>)
    : undefined;
}

/** The absolute path of an entry under the home. */
export function absolutePath(home: string, relative: string): string {
  if (!relative || relative === ".") return home;
  return `${home.replace(/\/$/, "")}/${relative.replace(/^\.?\//, "")}`;
}
