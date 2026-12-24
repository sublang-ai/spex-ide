// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A project's Sync tab (DR-057, DR-275): what the last sync did, what
// waits for the reader with its one way forward — a choice, records
// started separately, a removed branch, deletions, a stop with its
// terminal command — the running steps with Stop, the records too large
// to send, and both sides' changes by kind with in-place line diffs.
// The other side reads "the repository"; Git's own words never lead.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type {
  RecordsConflict,
  RecordsPhase,
  RecordsSide,
  RecordsUnit,
  RepositoryState,
  SyncStep,
} from "@sublang/spex-core/protocol";

import { useAppStore, type RecordsSyncInput } from "../state/store.js";
import { i18n } from "../i18n.js";
import { relativeAge } from "../lib/time.js";
import {
  KIND_LABELS,
  KIND_SINGULAR,
  STEP_LINES,
  STEP_NAMES,
  STEP_ORDER,
  changedOnBoth,
  deletionsPhrase,
  formatSize,
  groupUnits,
  needsReader,
  removedPhrase,
  startedSeparately,
  stoppedPhrase,
  tooLargePhrase,
} from "../lib/records.js";
import { Icon } from "./Icon.js";
import { InlineConfirm } from "./InlineConfirm.js";
import {
  ATTENTION_INK,
  ALERT_INK,
  CommandLine,
  FailureNote,
  PRIMARY,
  SECONDARY,
  failureOf,
  type Failure,
  type Note,
} from "./RecordsControls.js";

type Side = "mine" | "remote";

/** The choices made for each repository's conflicts, by its key and
 * unit. The surface holds them, so closing a row loses none. */
export type Choices = Readonly<Record<string, Readonly<Record<string, Side>>>>;

/** What a sync repeats while its first one is unfinished: the branch it
 * named, and that it joins a history started separately. */
function unfinished(repo: RepositoryState, last: RecordsSyncInput | undefined): RecordsSyncInput {
  return {
    ...(repo.branch === null && last?.branch ? { branch: last.branch } : {}),
    ...(last?.join ? { join: true } : {}),
  };
}

/** One unit's line diff in place (space-10): the ancestor against this
 * computer's version or the repository's, `+` and `−` marking every line
 * in text beside its tint, scrolling sideways as a canvas (DR-041). */
function DiffBox({
  repository,
  unit,
  side,
  testId,
}: {
  /** The key every `records.*` call names. */
  repository: string;
  unit: RecordsUnit;
  side: Side;
  testId: string;
}) {
  const store = useAppStore;
  const recordsDiff = store((state) => state.recordsDiff);
  const [patches, setPatches] = useState<{ path: string; patch: string; truncated: boolean }[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setPatches(undefined);
    setError(undefined);
    const paths = unit.paths.length > 0 ? unit.paths : [unit.unit];
    Promise.all(
      paths.map((path) => recordsDiff(repository, unit.unit, path, side).then((result) => ({ path, ...result }))),
    )
      .then((results) => {
        if (!cancelled) setPatches(results);
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      });
    return () => {
      cancelled = true;
    };
  }, [repository, unit.unit, unit.paths, side, recordsDiff]);

  if (error) {
    return (
      <p role="alert" data-testid={testId} className={`text-xs ${ALERT_INK}`}>
        {i18n._("Couldn't load the diff: {reason}", { reason: error })}
      </p>
    );
  }
  if (!patches) {
    return (
      <p data-testid={testId} className="text-xs text-neutral-500">
        {i18n._("Loading diff…")}
      </p>
    );
  }
  return (
    <div
      data-testid={testId}
      className="flex flex-col gap-1 rounded border border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <span data-testid={`${testId}-heading`} className="text-xs text-neutral-500">
        {side === "mine"
          ? i18n._({ id: "Changes on this computer", comment: "a diff's heading: this computer's version against the last version both sides shared" })
          : i18n._({
              id: "Changes in the repository",
              comment: "a diff's heading: the records repository's version against the last version both sides shared",
            })}
      </span>
      {patches.map(({ path, patch, truncated }) => (
        <div key={path} className="flex min-w-0 flex-col">
          {patches.length > 1 ? (
            <span className="truncate font-mono text-xs text-neutral-500" title={path}>
              {path}
            </span>
          ) : null}
          {/* The box is the canvas (space-28): it scrolls sideways and
              takes focus for the keyboard; each line is inline text, so
              nothing but the box itself is wider than its place. */}
          <pre
            tabIndex={0}
            className="max-h-64 overflow-auto font-mono text-xs leading-5 whitespace-pre"
          >
            {patch === "" ? (
              <span className="text-neutral-500">{i18n._("No difference")}</span>
            ) : (
              patch.split("\n").map((line, index) => {
                const tone =
                  line.startsWith("+") && !line.startsWith("+++")
                    ? "text-emerald-700 dark:text-emerald-300"
                    : line.startsWith("-") && !line.startsWith("---")
                      ? "text-red-700 dark:text-red-300"
                      : line.startsWith("@@")
                        ? "text-brand-700 dark:text-brand-300"
                        : "";
                return (
                  <span key={index} className={tone}>
                    {line}
                    {"\n"}
                  </span>
                );
              })
            )}
          </pre>
          {truncated ? (
            <span className="text-xs text-neutral-500">
              {i18n._("The diff is cut here; the file is longer.")}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** One change row (space-7): the label owns the slack, the detail
 * hides below @md, and the row's control keeps its accessible name in
 * its icon form (space-28). */
function UnitRow({
  repository,
  unit,
  side,
  conflict,
  onOpenSession,
}: {
  repository: string;
  unit: RecordsUnit;
  side: Side;
  conflict: boolean;
  onOpenSession(sessionId: string): void;
}) {
  const [diffOpen, setDiffOpen] = useState(false);
  const detailLines = unit.detail?.split("\n").filter(Boolean) ?? [];
  const label = labelLines(unit.label);
  // A local session row opens the session as a tab (space-7); an
  // incoming one may not exist on this computer yet.
  const canOpen =
    side === "mine" && unit.kind === "session" && unit.sessionId && unit.change !== "deleted";
  return (
    <li
      data-testid={`records-unit-${side}-${unit.unit}`}
      data-change={unit.change}
      className="@container flex flex-col gap-1"
    >
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span
          aria-hidden
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            unit.change === "deleted" ? "bg-red-400" : unit.change === "new" ? "bg-emerald-500" : "bg-neutral-400"
          }`}
        />
        <span className="min-w-0 flex-1 truncate" title={unit.label}>
          {label.first}
        </span>
        {detailLines.length === 1 ? (
          <span className="hidden shrink-0 text-xs text-neutral-500 @md:inline" title={unit.detail}>
            {detailLines[0]}
          </span>
        ) : null}
        <span className="shrink-0 text-xs text-neutral-500">{changeWord(unit.change)}</span>
        {conflict ? (
          <span
            data-testid={`records-choose-${unit.unit}`}
            className={`shrink-0 text-xs ${ATTENTION_INK}`}
            title={changedOnBoth()}
          >
            <span aria-hidden>⚠ </span>
            {i18n._({ id: "choose", comment: "mark on a unit changed on both sides" })}
          </span>
        ) : null}
        {canOpen ? (
          <button
            type="button"
            aria-label={i18n._("Open session")}
            title={i18n._("Open session")}
            className={`${SECONDARY} shrink-0`}
            onClick={() => onOpenSession(unit.sessionId!)}
          >
            <span className="hidden @md:inline">{i18n._("Open session")}</span>
            <Icon name="open" className="h-3.5 w-3.5 @md:hidden" />
          </button>
        ) : null}
        {unit.diff ? (
          <button
            type="button"
            aria-label={diffOpen ? i18n._("Hide diff") : i18n._("View diff")}
            title={diffOpen ? i18n._("Hide diff") : i18n._("View diff")}
            aria-expanded={diffOpen}
            className={`${SECONDARY} shrink-0`}
            onClick={() => setDiffOpen((open) => !open)}
          >
            <span className="hidden @md:inline">
              {diffOpen ? i18n._("Hide diff") : i18n._("View diff")}
            </span>
            <Icon name="diff" className="h-3.5 w-3.5 @md:hidden" />
          </button>
        ) : null}
      </div>
      {label.rest.length > 0 ? (
        <ul className="pl-3.5 text-sm">
          {label.rest.map((line) => (
            <li key={line} className="truncate" title={line}>
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {detailLines.length > 1 ? (
        <ul className="pl-3.5 text-xs text-neutral-500">
          {detailLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {diffOpen ? (
        <DiffBox
          repository={repository}
          unit={unit}
          side={side}
          testId={`records-diff-${side}-${unit.unit}`}
        />
      ) : null}
    </li>
  );
}

function UnitList({
  repository,
  units,
  side,
  conflicts,
  onOpenSession,
  testId,
}: {
  repository: string;
  units: RecordsUnit[];
  side: Side;
  conflicts: Set<string>;
  onOpenSession(sessionId: string): void;
  testId: string;
}) {
  return (
    <div data-testid={testId} className="flex flex-col gap-2">
      {groupUnits(units).map((group) => (
        <div key={group.kind} className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-neutral-500">{KIND_LABELS[group.kind]()}</h3>
          <ul className="flex flex-col gap-1 pl-2">
            {group.units.map((unit) => (
              <UnitRow
                key={unit.unit}
                repository={repository}
                unit={unit}
                side={side}
                // The incoming list marks the units this computer changed
                // too (space-8); the local list lists them plainly.
                conflict={side === "remote" && conflicts.has(unit.unit)}
                onOpenSession={onOpenSession}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A unit's change as a word (space-17): the protocol's enum, phrased
 * for the reader; an enum value the page does not know reads as itself. */
function changeWord(change: RecordsSide["change"]): string {
  switch (change) {
    case "new":
      return i18n._({ id: "new", comment: "a sync unit's change: it is new on this side" });
    case "updated":
      return i18n._({ id: "updated", comment: "a sync unit's change: it changed on this side" });
    case "deleted":
      return i18n._({ id: "deleted", comment: "a sync unit's change: it is gone on this side" });
    default:
      return change;
  }
}

/** A side's summary in the picker (space-17): its change, when, and its
 * detail — a deleting side reads "deleted" once, never twice. */
function sideSummary(side: RecordsSide, now: number): string {
  const parts: string[] = [changeWord(side.change)];
  if (side.at !== undefined) parts.push(relativeAge(side.at, now));
  const text = parts.join(" ");
  return side.detail && side.detail !== side.change ? `${text} · ${side.detail}` : text;
}

/** A label's lines (space-7): the registry names one difference per
 * line; the first line owns the row, the rest stand beneath it. */
function labelLines(label: string): { first: string; rest: string[] } {
  const [first = "", ...rest] = label.split("\n").filter((line, index) => index === 0 || line.trim() !== "");
  return { first, rest };
}

/** One conflict row: a radio group named by the unit's label with two
 * exclusive choices, nothing preselected, arrow keys moving within it
 * (space-17, DR-010 §6). */
function ConflictRow({
  repository,
  conflict,
  choice,
  marked,
  now,
  disabled,
  onChoice,
}: {
  repository: string;
  conflict: RecordsConflict;
  choice?: Side;
  marked: boolean;
  now: number;
  disabled: boolean;
  onChoice(unit: string, side: Side): void;
}) {
  const { unit } = conflict;
  const [diffSide, setDiffSide] = useState<Side>();
  const groupRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
    const backward = event.key === "ArrowUp" || event.key === "ArrowLeft";
    if (!forward && !backward) return;
    event.preventDefault();
    const radios = Array.from(
      groupRef.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [],
    );
    if (radios.length === 0) return;
    const current = radios.findIndex((radio) => radio === document.activeElement);
    const start = current < 0 ? radios.findIndex((radio) => radio.checked) : current;
    const next = radios[(start + (forward ? 1 : -1) + radios.length) % radios.length];
    next.focus();
    onChoice(unit.unit, next.value as Side);
  };

  const label = labelLines(unit.label);
  const option = (side: Side, label: string, summary: RecordsSide) => {
    const id = `records-choice-${side}-${unit.unit}`;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor={id} className="flex min-w-0 items-center gap-2 text-sm">
          <input
            id={id}
            data-testid={`records-choice-${side}-${unit.unit}`}
            type="radio"
            name={`records-choice-${unit.unit}`}
            value={side}
            checked={choice === side}
            disabled={disabled}
            onChange={() => onChoice(unit.unit, side)}
            className="accent-brand-600"
          />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{label}</span>
            {/* A spoken space: the radio's name reads "Keep this
                computer's updated…", never two words run together. */}
            {" "}
            <span className="min-w-0 text-xs text-neutral-500">{sideSummary(summary, now)}</span>
          </span>
        </label>
        {summary.diff ? (
          <button
            type="button"
            aria-label={diffSide === side ? i18n._("Hide diff") : i18n._("View diff")}
            aria-expanded={diffSide === side}
            className={SECONDARY}
            onClick={() => setDiffSide((open) => (open === side ? undefined : side))}
          >
            {diffSide === side ? i18n._("Hide diff") : i18n._("View diff")}
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={unit.label}
      data-testid={`records-conflict-${unit.unit}`}
      data-marked={marked ? "1" : undefined}
      onKeyDown={onKeyDown}
      className={`flex flex-col gap-1 rounded-lg border p-2 ${
        marked
          ? "border-red-300 dark:border-red-800"
          : "border-neutral-200 dark:border-neutral-800"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span className="shrink-0 text-xs text-neutral-500">{KIND_SINGULAR[unit.kind]()}</span>
        <span className="min-w-0 flex-1 truncate font-medium" title={unit.label}>
          {label.first}
        </span>
      </div>
      {label.rest.length > 0 ? (
        <ul className="pl-3.5 text-sm">
          {label.rest.map((line) => (
            <li key={line} className="truncate" title={line}>
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {option("mine", i18n._({ id: "Keep this computer's", comment: "a choice on records changed on both sides: keep this computer's version" }), conflict.mine)}
      {option("remote", i18n._({ id: "Take the repository's", comment: "a choice on records changed on both sides: take the version in the records repository" }), conflict.remote)}
      {diffSide ? (
        <DiffBox
          repository={repository}
          unit={unit}
          side={diffSide}
          testId={`records-diff-${diffSide}-${unit.unit}`}
        />
      ) : null}
    </div>
  );
}

/** The steps of a running sync: done ones ticked, the current one named
 * by the step line, the upcoming muted; Stop stands only while a
 * transport step runs (space-12, space-16). */
function Rail({ sync, onStop, stopping }: {
  sync: Extract<RecordsPhase, { phase: "running" }>;
  onStop(): void;
  stopping: boolean;
}) {
  const current = STEP_ORDER.indexOf(sync.step);
  const stateOf = (index: number): "done" | "current" | "upcoming" =>
    index < current ? "done" : index === current ? "current" : "upcoming";
  const tone = {
    done: "text-emerald-700 dark:text-emerald-300",
    current: "font-medium text-emerald-800 dark:text-emerald-200",
    upcoming: "text-neutral-500",
  };
  const step = (name: SyncStep, index: number) => {
    const state = stateOf(index);
    return (
      <li key={name} data-testid={`records-step-${name}`} data-state={state} className={`flex items-center gap-1 ${tone[state]}`}>
        {state === "done" ? (
          <Icon name="check" className="h-3 w-3" />
        ) : (
          <span
            aria-hidden
            className={`inline-block h-1.5 w-1.5 rounded-full ${state === "current" ? "animate-pulse bg-emerald-500" : "bg-neutral-400"}`}
          />
        )}
        {STEP_NAMES[name]()}
      </li>
    );
  };
  return (
    <Card testId="records-rail" tone="emerald">
      {current >= 0 ? (
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" aria-label={i18n._("Sync steps")}>
          {STEP_ORDER.map(step)}
        </ol>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="records-step-line" className="font-medium">
          {STEP_LINES[sync.step]()}
        </span>
        {sync.cancelable ? (
          <button type="button" data-testid="records-stop" className={SECONDARY} disabled={stopping} onClick={onStop}>
            {stopping
              ? i18n._({ id: "Stopping…", comment: "the Stop control, while the stop is in flight" })
              : i18n._({ id: "Stop", comment: "stop the running sync" })}
          </button>
        ) : null}
      </div>
    </Card>
  );
}

function Card({ testId, tone, title, children }: {
  testId: string;
  tone: "red" | "amber" | "emerald" | "neutral";
  title?: string;
  children?: ReactNode;
}) {
  const tones = {
    red: "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950",
    amber: "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950",
    emerald: "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950",
    neutral: "border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900",
  };
  return (
    <div data-testid={testId} className={`flex min-w-0 flex-col gap-2 rounded-lg border p-3 text-sm ${tones[tone]}`}>
      {title !== undefined ? <span className="font-medium [overflow-wrap:anywhere]">{title}</span> : null}
      {children}
    </div>
  );
}

type Act = "sync" | "stop" | "stopSyncing" | "apply";

/** A project's Sync tab. */
export function SyncTab({
  repo,
  now,
  connected,
  chosen,
  onChoose,
  onOpenSession,
  onNote,
}: {
  repo: RepositoryState;
  now: number;
  connected: boolean;
  chosen: Readonly<Record<string, Side>>;
  onChoose(choices: Record<string, Side>): void;
  onOpenSession(sessionId: string): void;
  onNote: Note;
}) {
  const state = useAppStore.getState();
  const sync = repo.sync;
  const [busy, setBusy] = useState<Act>();
  // An accepted sync keeps its control busy until the state moves
  // (DR-010 §3).
  const [accepted, setAccepted] = useState<{ act: Act; phase: string }>();
  const [failure, setFailure] = useState<Failure>();
  const [combining, setCombining] = useState(false);
  const phase = JSON.stringify(sync);
  useEffect(() => {
    if (accepted && accepted.phase !== phase) setAccepted(undefined);
  }, [accepted, phase]);
  useEffect(() => {
    setFailure(undefined);
    setCombining(false);
  }, [phase]);
  const acting = busy ?? accepted?.act;
  const disabled = !connected || acting !== undefined;

  const run = async (act: Act, action: () => Promise<unknown>, waits = true): Promise<void> => {
    setBusy(act);
    setFailure(undefined);
    try {
      const landed = await action();
      if (waits && landed !== false) setAccepted({ act, phase });
    } catch (cause) {
      setFailure(failureOf(cause));
    } finally {
      setBusy(undefined);
    }
  };
  const send = (input: RecordsSyncInput, act: Act = "sync") => void run(act, () => state.recordsSync(repo.key, input));
  const last = state.recordsLastSync(repo.key);
  const stop = () =>
    void run("stop", async () => {
      const stopped = await state.recordsCancel(repo.key);
      if (!stopped) onNote(i18n._("Nothing to stop"));
      return stopped;
    });

  const syncButton = (className: string) => (
    <button type="button" data-testid="records-sync" className={className} disabled={disabled || repo.mergePending} onClick={() => send({})}>
      {acting === "sync"
        ? i18n._({ id: "Syncing…", comment: "the Sync control, while the sync it asked for starts" })
        : i18n._({ id: "Sync", comment: "tab and control: send and bring back changes" })}
    </button>
  );
  const conflicts = new Set(repo.conflicts.map((conflict) => conflict.unit.unit));
  const picking = sync.phase === "choices" || (sync.phase === "stopped" && sync.step === "apply");
  // A unit changed on both sides is listed under conflicts alone: while
  // no picker asks about it, its row here reads the repository's change
  // beside the mark to choose (space-8).
  const incoming: RecordsUnit[] = picking
    ? repo.incoming.filter((unit) => !conflicts.has(unit.unit))
    : [
        ...repo.incoming,
        ...repo.conflicts
          .filter((conflict) => !repo.incoming.some((unit) => unit.unit === conflict.unit.unit))
          .map((conflict) => ({ ...conflict.unit, change: conflict.remote.change })),
      ];
  const settled = sync.phase === "idle" || sync.phase === "done" || (sync.phase === "running" && sync.quiet);

  return (
    <div data-testid="records-sync-tab" className="flex min-w-0 flex-col gap-3">
      {settled ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span data-testid="records-last-sync" className="min-w-0 flex-1 text-neutral-500">
            {!repo.lastSync
              ? i18n._({ id: "Never synced", comment: "a project's row: it has a branch, and no sync of it has completed here" })
              : repo.lastSync.sent + repo.lastSync.received === 0
                ? i18n._({ id: "Synced {age}", values: { age: relativeAge(repo.lastSync.at, now) }, comment: "a project's row: when its records last synced" })
                : i18n._("Synced {age} · {sent} sent · {received} received", {
                    age: relativeAge(repo.lastSync.at, now),
                    sent: repo.lastSync.sent,
                    received: repo.lastSync.received,
                  })}
          </span>
          {syncButton(SECONDARY)}
        </div>
      ) : null}
      {repo.mergePending ? (
        <Card testId="records-merge-note" tone="amber"
          title={i18n._({ id: "Finish or abort the merge in your terminal", comment: "a Git merge started in a terminal is pending in a project's records" })} />
      ) : null}
      {sync.phase === "running" && !sync.quiet ? <Rail sync={sync} onStop={stop} stopping={acting === "stop"} /> : null}
      {sync.phase === "unrelated" ? (
        <Card testId="records-unrelated" tone="amber" title={startedSeparately()}>
          <span className="text-xs">
            {i18n._({ id: "This computer's records and the repository's share no history", comment: "under Started separately: why this project cannot sync until the reader combines both sides" })}
          </span>
          {combining ? (
            <InlineConfirm
              testId="records-combine"
              question={i18n._({ id: "Combine both into one? Records that differ will ask for a choice", comment: "confirm combining records started separately on this computer and in the repository" })}
              confirmLabel={i18n._({ id: "Combine", comment: "confirm: make one set of records out of both sides" })}
              onConfirm={() => send({ ...unfinished(repo, last), join: true })}
              onCancel={() => setCombining(false)}
            />
          ) : (
            <button type="button" data-testid="records-combine" className={`${SECONDARY} self-start`} disabled={disabled} onClick={() => setCombining(true)}>
              {acting === "sync"
                ? i18n._({ id: "Combining…", comment: "the Combine… control, while the sync it asked for starts" })
                : i18n._({ id: "Combine…", comment: "make one set of records out of two started separately; asks before it does" })}
            </button>
          )}
        </Card>
      ) : null}
      {sync.phase === "removed" ? (
        <Card testId="records-removed" tone="amber" title={removedPhrase()}>
          <span className="text-xs">
            {i18n._({ id: "The records are still on this computer", comment: "under Removed from the repository: the project's branch is gone there, and nothing was lost here" })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {repo.own ? null : (
              <button type="button" data-testid="records-stop-syncing" className={SECONDARY} disabled={disabled}
                onClick={() => void run("stopSyncing", () => state.recordsStop(repo.key), false)}>
                {i18n._({ id: "Stop syncing", comment: "keep a project's records on this computer only from now on; both copies stay" })}
              </button>
            )}
            <button type="button" data-testid="records-push-again" className={SECONDARY} disabled={disabled} onClick={() => send({ pushAgain: true })}>
              {acting === "sync"
                ? i18n._({ id: "Sending…", comment: "sync step running: sending the records to the repository" })
                : i18n._({ id: "Send again", comment: "create the removed branch again from the records on this computer" })}
            </button>
          </div>
        </Card>
      ) : null}
      {sync.phase === "deletions" ? (
        <Card testId="records-deletions" tone="amber" title={deletionsPhrase()}>
          <span className="text-xs">
            {i18n._({ id: "Records marked deleted below go from both sides", comment: "under Deletions waiting: what the Sync control beside it does to the records listed as deleted; earlier versions stay in Git history" })}
          </span>
          <div>{syncButton(PRIMARY)}</div>
        </Card>
      ) : null}
      {sync.phase === "stopped" ? (
        <Card testId="records-stopped" tone={needsReader(sync) ? "red" : "amber"} title={stoppedPhrase(sync.step, sync.message)}>
          {sync.guidance ? <span className="text-xs">{sync.guidance}</span> : null}
          {sync.command ? <CommandLine command={sync.command} testId="records-stopped-command" onNote={onNote} /> : null}
          {sync.retry && sync.op === "sync" && (repo.branch !== null || repo.own || last) ? (
            <button type="button" data-testid="records-retry" className={`${SECONDARY} self-start`} disabled={disabled} onClick={() => send(last ?? {})}>
              {acting === "sync"
                ? i18n._({ id: "Retrying…", comment: "the Retry control, while the retry is in flight" })
                : i18n._({ id: "Retry", comment: "run the stopped step again" })}
            </button>
          ) : null}
        </Card>
      ) : null}
      {failure ? <FailureNote failure={failure} testId="records-refused" onNote={onNote} /> : null}
      {picking && repo.conflicts.length > 0 ? (
        <ConflictsPicker
          repo={repo}
          now={now}
          connected={connected}
          chosen={chosen}
          applying={acting === "apply"}
          onChoose={onChoose}
          onApply={(choices) => send({ ...unfinished(repo, last), choices }, "apply")}
        />
      ) : null}
      {repo.tooLarge.length > 0 ? (
        <Card testId="records-too-large" tone="neutral" title={tooLargePhrase(repo).text}>
          <span className="text-xs text-neutral-500">
            {i18n._({ id: "They stay on this computer; everything else syncs", comment: "under the records too large to sync" })}
          </span>
          <ul className="flex flex-col gap-1 text-xs">
            {repo.tooLarge.map((unit) => (
              <li key={unit.unit} className="flex min-w-0 gap-2">
                <span className="min-w-0 truncate" title={unit.label}>{unit.label}</span>
                <span className="shrink-0 text-neutral-500">{formatSize(unit.size)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {sync.phase === "running" && sync.op === "open" ? null : (
        <>
          <Changes heading={i18n._({ id: "To send ({count})", values: { count: repo.local.length }, comment: "a Sync tab's heading over the records this computer changed that the repository does not hold yet; {count} how many" })}
            testId="records-local-list" repository={repo.key} units={repo.local} side="mine" conflicts={conflicts} onOpenSession={onOpenSession} />
          <Changes heading={i18n._({ id: "To receive ({count})", values: { count: incoming.length }, comment: "a Sync tab's heading over the records the repository holds that this computer lacks; {count} how many" })}
            testId="records-incoming-list" repository={repo.key} units={incoming} side="remote" conflicts={conflicts} onOpenSession={onOpenSession} />
        </>
      )}
    </div>
  );
}

/** One side's changes under their heading; a side with none takes no
 * room. */
function Changes({ heading, units, ...list }: {
  heading: string;
  testId: string;
  repository: string;
  units: RecordsUnit[];
  side: Side;
  conflicts: Set<string>;
  onOpenSession(sessionId: string): void;
}) {
  if (units.length === 0) return null;
  return (
    <section aria-label={heading} className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-medium">{heading}</h2>
      <UnitList units={units} {...list} />
    </section>
  );
}

/** The choices picker (space-17, space-18): a row per conflicting unit
 * with "Keep this computer's" and "Take the repository's", nothing
 * preselected; two controls filling every row; Apply disabled with "N of
 * M chosen" until every row has a choice, then one inline confirm,
 * Cancel focused, starting the sync carrying the choices. */
function ConflictsPicker({ repo, now, connected, chosen: held, applying, onChoose, onApply }: {
  repo: RepositoryState;
  now: number;
  connected: boolean;
  chosen: Readonly<Record<string, Side>>;
  applying: boolean;
  onChoose(choices: Record<string, Side>): void;
  onApply(choices: Record<string, Side>): void;
}) {
  const [confirming, setConfirming] = useState(false);
  const ids = useId();
  const { conflicts, sync } = repo;
  const units = conflicts.map((conflict) => conflict.unit.unit);
  // A choice for a unit that is no longer a conflict is dropped.
  const chosen = Object.fromEntries(Object.entries(held).filter(([unit]) => units.includes(unit)));
  const chosenCount = Object.keys(chosen).length;
  const total = conflicts.length;
  const remoteCount = Object.values(chosen).filter((side) => side === "remote").length;
  // The unit a stopped Apply's refusal names.
  const marked = sync.phase === "stopped" ? conflicts.find((conflict) => sync.message.includes(conflict.unit.label))?.unit.unit : undefined;
  const all = (side: Side) => onChoose(Object.fromEntries(units.map((unit) => [unit, side])));
  const disabled = !connected || applying;
  const chosenId = `${ids}-chosen`;
  return (
    <section data-testid="records-picker" aria-labelledby={`${ids}-heading`} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`${ids}-heading`} className="min-w-0 flex-1 text-sm font-medium">
          {i18n._("Choose for {count, plural, one {# conflict} other {# conflicts}}", { count: total })}
        </h2>
        <span id={chosenId} data-testid="records-chosen" className="text-xs text-neutral-500">
          {i18n._("{chosen} of {total} chosen", { chosen: chosenCount, total })}
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {conflicts.map((conflict) => (
          <ConflictRow
            key={conflict.unit.unit}
            repository={repo.key}
            conflict={conflict}
            choice={chosen[conflict.unit.unit]}
            marked={marked === conflict.unit.unit}
            now={now}
            disabled={disabled}
            onChoice={(unit, side) => onChoose({ ...chosen, [unit]: side })}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="records-all-mine" className={SECONDARY} disabled={disabled} onClick={() => all("mine")}
          title={i18n._({ id: "Keep this computer's version of every record", comment: "title of All here" })}>
          {i18n._({ id: "All here", comment: "choose this computer's version for every record changed on both sides" })}
        </button>
        <button type="button" data-testid="records-all-remote" className={SECONDARY} disabled={disabled} onClick={() => all("remote")}
          title={i18n._({ id: "Take the repository's version of every record", comment: "title of All there" })}>
          {i18n._({ id: "All there", comment: "choose the records repository's version for every record changed on both sides" })}
        </button>
        <span className="flex-1" />
        {confirming ? (
          <InlineConfirm
            testId="records-apply"
            question={
              remoteCount === 0
                ? i18n._({
                    id: "{count, plural, one {Keep this computer's version? The repository's stays in Git history} other {Keep this computer's version of all #? The repository's stays in Git history}}",
                    values: { count: total },
                    comment: "Apply's confirm, every choice keeping this computer's side",
                  })
                : i18n._({
                    id: "{count, plural, one {Take the repository's version of # record?} other {Take the repository's version of # records?}} The other stays in Git history; a replaced session loses its resume hints and where you stopped reading",
                    values: { count: remoteCount },
                    comment: "Apply's confirm where some choices take the repository's side; {count} how many records it replaces",
                  })
            }
            confirmLabel={i18n._({ id: "Apply", comment: "confirm: apply the chosen versions" })}
            onConfirm={() => {
              setConfirming(false);
              onApply(chosen);
            }}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <button type="button" data-testid="records-apply" className={PRIMARY} aria-describedby={chosenId}
            disabled={disabled || chosenCount < total} onClick={() => setConfirming(true)}>
            {applying
              ? i18n._({ id: "Applying…", comment: "sync step running: applying the chosen versions" })
              : i18n._({ id: "Apply", comment: "confirm: apply the chosen versions" })}
          </button>
        )}
      </div>
    </section>
  );
}
