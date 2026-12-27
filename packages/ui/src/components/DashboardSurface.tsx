// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Dashboard (DR-035, dashboard-1..38): one question, top to
// bottom — what needs me, interrupted then finished, and where is
// each project. The two-band attention queue renders the core's one
// ledger fold as served; under it the Running band answers the other
// question — what is working right now, with nothing to answer
// (dashboard-50) — and below both, one ledger group per project, the
// same component the Overview tab draws (DR-038). Work state here is
// derived — the surface writes only Boss acts (queue, close) and its
// reader-owned project disclosure preference.

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type {
  AttentionEntry,
  DerivedIntent,
  IntentInfo,
  IntentStats,
  ProjectInfo,
  SessionInfo,
} from "@sublang/spex-core/protocol";

import { projectsPending, useAppStore } from "../state/store.js";
import { causePhrase, FAILURE_CATALOGUE } from "../lib/failure-catalogue.js";
import { absoluteTitle, duration, relativeAge } from "../lib/time.js";
import { i18n } from "../i18n.js";
import { FinishedEndRun, finishedEnding, intentTitle } from "./DeliveryCard.js";
import { Rich } from "./Rich.js";
import { entryPark, parkRestriction } from "./EndRun.js";
import { controlBlock, ParkedActions, submitParkedControl } from "./ParkedActions.js";
import { RunningMark } from "./RunningMark.js";
import { QueueStandingPhrase } from "./QueuedIntentPresentation.js";
import {
  ProjectGroup,
  TONE_CHIP,
  queueOf,
  sessionStatus,
  sessionWorkTitle,
  turnStartedAt,
  useCaptureReveal,
  useForgeAge,
  useGroupInputs,
  useNow,
} from "./ProjectGroup.js";

// ---------------------------------------------------------------------------
// Copy and formatting
// ---------------------------------------------------------------------------

/** Human reason labels for attention entries (DR-010 §2): each names
 * the state the entry is in, never a band or an activity. Each is a
 * thunk, never a string: a table read at module load would freeze the
 * language it was imported in (localization-4). */
const REASON_LABEL: Record<AttentionEntry["kind"], () => string> = {
  question: () =>
    i18n._({
      id: "needs your reply",
      comment: "attention row: the run parked on a question",
    }),
  failure: () =>
    i18n._({ id: "failed", comment: "a piece of work's state: it failed" }),
  finish: () =>
    i18n._({
      id: "finished — confirm?",
      comment: "attention row: delivered, a verdict is owed",
    }),
  review: () =>
    i18n._({ id: "unread turn", comment: "attention row: a turn nobody has read" }),
};

/** Band tones (DR-029): amber waits on the human, red means chase
 * this — only the unacknowledged failure wears it. */
function entryTone(entry: AttentionEntry): "amber" | "red" {
  return entry.kind === "failure" ? "red" : "amber";
}

const TONE_ROW: Record<"amber" | "red", string> = {
  amber:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200",
  red: "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300",
};

/** The row's secondary lines — stats, cause, act, project and age — in
 * a tone-matched colour of their own: dimming the row's text to 70
 * percent put 12 px text at 4.1:1 on the light amber row, under the
 * 4.5:1 WCAG AA asks (run-view-102). */
const TONE_MUTED: Record<"amber" | "red", string> = {
  amber: "text-amber-800 dark:text-amber-300",
  red: "text-red-700 dark:text-red-400",
};

/** The finished entry's stats line (dashboard-35): review rounds
 * foremost, omitted when absent. */
export function statsLine(stats: IntentStats): string {
  const parts: string[] = [];
  if (stats.reviewRounds) {
    parts.push(
      i18n._("{count, plural, one {# review round} other {# review rounds}}", {
        count: stats.reviewRounds,
      }),
    );
  }
  parts.push(
    i18n._("{count, plural, one {# turn} other {# turns}}", {
      count: stats.turns,
    }),
  );
  if (stats.elapsedMs !== undefined) parts.push(duration(stats.elapsedMs));
  return parts.join(" · ");
}

/** The globally published next queue row, first by sidebar order
 * (dashboard-8): the all-clear state's pull. */
function publishedNextHead(
  intents: DerivedIntent[],
  projects: ProjectInfo[],
): DerivedIntent | undefined {
  for (const project of projects) {
    const head = queueOf(intents, project.id).find((derived) => derived.next);
    if (head) return head;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Attention queue
// ---------------------------------------------------------------------------

/** Keep the activation separate from the actions. Opening a card never
 * sends a turn, and an unavailable session still opens at its reason. */
function Interruption({
  entry, projectName, now, onOpen, onClosed,
}: {
  entry: AttentionEntry;
  projectName: string;
  now: number;
  onOpen: (destination?: "diagnosis" | "reply") => void;
  onClosed: () => void;
}) {
  const description = useId();
  const park = entryPark(entry);
  const session = useAppStore((state) => state.sessions.find((s) => s.id === entry.sessionId));
  const inTranscript = useAppStore((state) => state.views[entry.sessionId]?.turnActive);
  const connected = useAppStore((state) => state.connection === "open");
  const command = useAppStore((state) => {
    const project = state.projectConfigs[entry.projectId];
    const config = project?.status === "valid" ? project : state.configState;
    return config?.status === "valid"
      ? config.summary.playbooks.find((item) => item.id === (park?.playbookId ?? entry.playbookId))?.command
      : undefined;
  });
  const title = entry.title || i18n._("new session");
  const reason = REASON_LABEL[entry.kind]();
  const muted = TONE_MUTED[entryTone(entry)];
  const question = park?.reason === "question";
  const restriction = session && parkRestriction(session);
  // An intent can still own an older park in this conversation. Never
  // borrow a newer run's actions or target it with the older card.
  const cached = session?.parked;
  const matching = park && cached?.reason === park.reason &&
    (park.runId === undefined || park.runId === cached.runId) ? cached : undefined;
  const evidence = entry.kind === "question" ? entry.questionExcerpt
    : entry.cause && Object.hasOwn(FAILURE_CATALOGUE, entry.cause.code) ? causePhrase(entry.cause) : undefined;
  const act = restriction ?? (question
    ? i18n._("Open to reply or choose End run.")
    : !park
      ? i18n._("Open and send a message to pick it up.")
      : matching?.actions.length
        ? i18n._("Choose a recovery option or End run.")
        : i18n._("Send a message to continue."));
  const showAct = evidence && (restriction || !park);
  const actLine = <span data-testid={`attention-act-${entry.intentId ?? entry.sessionId}`}>{act}</span>;
  return (
    <>
      <button
        type="button"
        onClick={() => onOpen()}
        aria-label={i18n._("Open {title} — {reason}", { title, reason })}
        aria-describedby={`${description}-what ${description}-facts${showAct ? " " + description + "-act" : ""}`}
        className="block w-full space-y-1 text-left"
      >
        <span
          id={`${description}-what`}
          data-testid="attention-summary"
          title={evidence ?? act}
          className="line-clamp-2 font-medium"
        >{evidence ?? actLine}</span>
        <span id={`${description}-facts`} className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${muted}`}>
          <span data-testid="attention-reason" className="rounded-full border border-current px-2 py-0.5 font-medium">{reason}</span>
          <span data-testid="attention-project">{projectName}</span>
          {command && <span data-testid="attention-command">/{command}</span>}
          <span data-testid="attention-age" title={absoluteTitle(entry.since)}>{relativeAge(entry.since, now)}</span>
        </span>
        <span data-testid="attention-title" title={title} className={`block text-xs ${muted}`}>{title}</span>
        {showAct && (
          <span id={`${description}-act`} className="block text-xs">{actLine}</span>
        )}
      </button>
      {!restriction && park && (
        <ParkedActions
          failure={question ? undefined : matching}
          linked={!!entry.intentId}
          blocked={controlBlock(connected, session?.turnActive ?? !!inTranscript)}
          onReply={question ? () => onOpen("reply") : undefined}
          onControl={async (control) => {
            await submitParkedControl(entry.sessionId, matching, entry.intentId, park.runId ?? matching?.runId, control);
            if (control.kind === "investigation") onOpen("diagnosis");
            else onClosed();
          }}
        />
      )}
    </>
  );
}

function entryKey(entry: AttentionEntry) {
  const park = entryPark(entry);
  return JSON.stringify([entry.sessionId, entry.intentId, entry.kind, park?.reason, park?.runId, entry.since]);
}

function AttentionRow({
  entry,
  ending,
  projectName,
  now,
  onOpen,
  onClose,
  onReviewed,
  onClosed,
}: {
  entry: AttentionEntry;
  ending?: ReturnType<typeof finishedEnding>;
  projectName: string;
  now: number;
  onOpen: (destination?: "diagnosis" | "reply") => void;
  onClose: (as: "done" | "dropped") => Promise<void>;
  onReviewed: () => Promise<void>;
  /** An act landed and this row is leaving: the parent hands focus
   * on (DR-010 §6). */
  onClosed: () => void;
}) {
  const [busy, setBusy] = useState<"done" | "dropped" | "reviewed">();
  const [error, setError] = useState<string>();
  const [confirmDrop, setConfirmDrop] = useState(false);
  const tone = entryTone(entry);
  const muted = TONE_MUTED[tone];
  const close = (as: "done" | "dropped") => {
    setBusy(as);
    setError(undefined);
    const result = as === "dropped" && ending ? ending.submit() : onClose(as);
    void result
      .then(onClosed, (cause: Error) => setError(cause.message))
      .finally(() => setBusy(undefined));
  };
  // Reading is a statement about the ledger, so it acts on the click
  // exactly as a verdict does (dashboard-55).
  const review = () => {
    setBusy("reviewed");
    setError(undefined);
    void onReviewed()
      .then(onClosed, (cause: Error) => setError(cause.message))
      .finally(() => setBusy(undefined));
  };
  const finishedIntent = entry.kind === "finish" && entry.intentId;
  const interrupted = entry.band === "interrupted";
  const interruptedIntent = interrupted && entry.intentId && !entryPark(entry);
  const act = entry.kind === "review" && i18n._("Nothing owed — open it, or mark it reviewed.");
  return (
    <div
      data-testid={`attention-${entry.intentId ?? entry.sessionId}-${entry.kind}`}
      data-band={entry.band}
      role={interrupted ? "group" : undefined}
      aria-label={interrupted ? entry.title || i18n._("new session") : undefined}
      data-tone={tone}
      className={`rounded-lg border py-2.5 text-sm ${TONE_ROW[tone]} ${interrupted
        ? "min-w-0 px-2 [overflow-wrap:anywhere] @xs:px-4"
        : `@container flex items-center gap-3 px-4 ${ending ? "flex-wrap" : ""}`}`}
    >
      {interrupted ? (
        <Interruption entry={entry} projectName={projectName} now={now} onOpen={onOpen} onClosed={onClosed} />
      ) : (
        <button
          type="button"
          onClick={() => onOpen()}
          aria-label={i18n._("Open {title} — {reason}", {
            title: entry.title,
            reason: REASON_LABEL[entry.kind](),
          })}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="shrink-0 rounded-full border border-current px-2 py-0.5 text-xs font-medium">
            {REASON_LABEL[entry.kind]()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{entry.title}</span>
            {entry.stats ? (
              <span
                className={`block truncate text-xs ${muted}`}
                data-testid={`attention-stats-${entry.intentId ?? entry.sessionId}`}
              >
                {statsLine(entry.stats)}
              </span>
            ) : null}
            {act ? (
              <span
                className={`block truncate text-xs ${muted}`}
                data-testid={`attention-act-${entry.intentId ?? entry.sessionId}`}
              >
                {act}
              </span>
            ) : null}
            {error ? (
              <span className="block truncate text-xs" role="alert">
                {entry.kind === "review"
                  ? i18n._("Couldn't mark it reviewed: {reason}", {
                      reason: error,
                    })
                  : i18n._("Couldn't record the verdict: {reason}", {
                      reason: error,
                    })}
              </span>
            ) : null}
          </span>
          <span
            className={`hidden min-w-0 max-w-40 truncate text-xs @xs:inline ${muted}`}
            title={projectName}
          >
            {projectName}
          </span>
          <span
            className={`hidden shrink-0 text-xs @md:inline ${muted}`}
            title={absoluteTitle(entry.since)}
          >
            {relativeAge(entry.since, now)}
          </span>
        </button>
      )}
      {entry.kind === "review" ? (
        <span className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={busy !== undefined}
            data-testid={`attention-reviewed-${entry.sessionId}`}
            aria-label={i18n._("Mark {title} reviewed", { title: entry.title })}
            onClick={review}
            className="min-h-6 rounded border border-current px-2 py-0.5 text-xs font-medium hover:bg-white/40 disabled:opacity-50 dark:hover:bg-black/20"
          >
            {busy === "reviewed"
              ? i18n._({
                  id: "Marking…",
                  comment: "attention row control, busy: the write is in flight",
                })
              : i18n._({
                  id: "Reviewed",
                  comment: "attention row control: say this turn has been read",
                })}
          </button>
        </span>
      ) : null}
      {finishedIntent ? (
        <span className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={busy !== undefined}
            data-testid={`attention-confirm-${entry.intentId}`}
            onClick={() => close("done")}
            className="min-h-6 rounded border border-current px-2 py-0.5 text-xs font-medium hover:bg-white/40 disabled:opacity-50 dark:hover:bg-black/20"
          >
            {busy === "done"
              ? i18n._({
                  id: "Confirming…",
                  comment: "verdict control, busy: the verdict is in flight",
                })
              : i18n._({
                  id: "Confirm",
                  comment: "verdict control: accept the delivered work",
                })}
          </button>
          {!ending && <button
            type="button"
            disabled={busy !== undefined}
            data-testid={`attention-drop-${entry.intentId}`}
            onClick={() => close("dropped")}
            className={`min-h-6 rounded px-1.5 py-0.5 text-xs ${muted} hover:text-current disabled:opacity-40`}
          >
            {busy === "dropped"
              ? i18n._({
                  id: "Dropping…",
                  comment: "verdict control, busy: the verdict is in flight",
                })
              : i18n._({
                  id: "Drop",
                  comment: "verdict control: let this work go, unaccepted",
                })}
          </button>}
        </span>
      ) : null}
      {ending && (
        <span className="basis-full">
          <FinishedEndRun ending={ending} busy={busy} refused={error !== undefined} testId={`attention-end-${entry.intentId}`} onEnd={() => close("dropped")} />
        </span>
      )}
      {interruptedIntent ? (
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {error && <span role="alert" className="w-full text-xs">
            {i18n._("Couldn't record the verdict: {reason}", { reason: error })}
          </span>}
          {confirmDrop ? (
            <>
              <span className="text-xs">{i18n._("Drop this work?")}</span>
              <button
                type="button"
                disabled={busy !== undefined}
                data-testid={`attention-drop-confirm-${entry.intentId}`}
                onClick={() => close("dropped")}
                className="min-h-6 rounded border border-current px-2 py-0.5 text-xs font-medium hover:bg-white/40 disabled:opacity-50 dark:hover:bg-black/20"
              >
                {busy === "dropped"
                  ? i18n._({
                      id: "Dropping…",
                      comment: "verdict control, busy: the verdict is in flight",
                    })
                  : i18n._({
                      id: "Drop",
                      comment: "verdict control: let this work go, unaccepted",
                    })}
              </button>
              <button
                type="button"
                disabled={busy !== undefined}
                data-testid={`attention-drop-keep-${entry.intentId}`}
                onClick={() => setConfirmDrop(false)}
                className={`min-h-6 rounded px-1.5 py-0.5 text-xs ${muted} hover:text-current disabled:opacity-40`}
              >
                {i18n._({
                  id: "Keep",
                  comment:
                    "cancel a destructive confirm: leave things as they are",
                })}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy !== undefined}
              data-testid={`attention-drop-${entry.intentId}`}
              aria-label={i18n._("Drop {title}", { title: entry.title || i18n._("new session") })}
              onClick={() => setConfirmDrop(true)}
              className={`min-h-6 rounded px-1.5 py-0.5 text-xs ${muted} hover:text-current disabled:opacity-40`}
            >
              {i18n._({
                id: "Drop",
                comment: "verdict control: let this work go, unaccepted",
              })}
            </button>
          )}
        </span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Running band
// ---------------------------------------------------------------------------

/** One live session with a turn in flight and nothing to answer
 * (dashboard-50): the glance at what is working, in the same status
 * vocabulary the Now band speaks. */
function RunningRow({
  session,
  projectName,
  now,
  onOpen,
}: {
  session: SessionInfo;
  projectName: string;
  now: number;
  onOpen: () => void;
}) {
  const view = useAppStore((state) => state.views[session.id]);
  const status = sessionStatus(view, session);
  const player = status.player;
  const startedAt = turnStartedAt(view);
  // The Now band's rule: the turn that opened the work the session is
  // doing, never an answer to its run's question (dashboard-50, DR-119).
  const title = sessionWorkTitle(session);
  return (
    <button
      type="button"
      data-testid={`running-session-${session.id}`}
      data-project-id={session.projectId}
      onClick={onOpen}
      // The name holds still while the run advances (DR-041 §9): the
      // state is live content, read from the row, not from its name.
      aria-label={i18n._("Open {title} — running in {project}", {
        title,
        project: projectName,
      })}
      // The row fits its pane (dashboard-1's grammar, DR-041): the
      // title owns the slack, the state chip truncates beside it, and
      // the yield ladder drops the running player below @sm, the
      // project name below @xs, the elapsed span below @md.
      className="@container flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-left text-sm dark:border-neutral-800 dark:bg-neutral-900"
    >
      <RunningMark running />
      <span
        className="hidden min-w-0 max-w-40 shrink-0 truncate text-xs text-neutral-500 @xs:inline"
        title={projectName}
      >
        {projectName}
      </span>
      {player ? (
        <span className="hidden shrink-0 text-xs text-neutral-500 @sm:inline">
          {player}
        </span>
      ) : null}
      <span
        data-testid={`running-state-${session.id}`}
        className={`min-w-0 truncate rounded px-1.5 py-0.5 text-xs ${TONE_CHIP[status.tone]}`}
        title={status.state}
      >
        {status.text}
      </span>
      <span className="min-w-0 flex-1 truncate" title={title}>
        {title}
      </span>
      {startedAt !== undefined ? (
        <span
          className="hidden shrink-0 text-xs text-neutral-500 @md:inline"
          title={absoluteTitle(startedAt)}
        >
          {duration(Math.max(0, now - startedAt))}
        </span>
      ) : null}
    </button>
  );
}

// ---------------------------------------------------------------------------
// The surface
// ---------------------------------------------------------------------------

export function DashboardSurface({
  onOpenSession,
  onOpenIntent,
  onStartIntent,
  onNavigate,
}: {
  /** Open at the entry's turn or the onset of a failure between turns. */
  onOpenSession: (sessionId: string, turnId?: number, focusAt?: number) => void;
  /** Open an intent record in its project's records reader. */
  onOpenIntent: (projectId: string, path: string, anchor: string) => void;
  /** Stage an intent's dispatch (the App wires this to the store's
   * stageDispatch and switches to the Workspace). */
  onStartIntent: (intent: IntentInfo) => Promise<void> | void;
  /** Optional Projects navigation for empty-state guidance
   * (dashboard-8). */
  onNavigate?: (surface: "Workspace") => void;
}) {
  const home = useAppStore;
  const projects = useAppStore((state) => state.projects);
  const loadingProjects = useAppStore(projectsPending);
  const sessions = useAppStore((state) => state.sessions);
  const views = useAppStore((state) => state.views);
  const ledger = useAppStore((state) => state.ledger);
  const ledgerError = useAppStore((state) => state.ledgerError);
  const loadLedger = useAppStore((state) => state.loadLedger);
  const connection = useAppStore((state) => state.connection);
  const queue = connection === "mismatch" ? [] : ledger?.attention ?? [];
  // Project commands can override the global catalog even when this
  // reader has never opened the conversation in the Workspace.
  useEffect(() => {
    if (connection !== "open" || !ledger) return;
    const state = home.getState();
    const ids = new Set(ledger.attention.filter((entry) => entry.playbookId || entry.controlPark?.playbookId).map((entry) => entry.projectId));
    for (const id of ids) {
      if (!state.projectConfigs[id]) void state.loadProjectConfig(id).catch(() => {});
    }
  }, [connection, ledger]);
  // Reading is an act on the ledger, so it is takeable from the row
  // itself — it depends on no runtime state of the session, and works
  // for a conversation this core could never continue (dashboard-53).
  const markReviewed = (entry: AttentionEntry): Promise<void> =>
    entry.turnId === undefined
      ? Promise.resolve()
      : home.getState().reviewTurn(entry.sessionId, entry.turnId);

  const [projectFilter, setProjectFilter] = useState<string>("all");
  const now = useNow();
  useGroupInputs(projects);
  const fetchedAt = useForgeAge(projects);
  const { highlightId, capture } = useCaptureReveal();

  const selectedProject =
    projectFilter === "all"
      ? undefined
      : projects.find((project) => project.id === projectFilter);
  const effectiveProjectFilter = selectedProject?.id ?? "all";
  useEffect(() => {
    if (projectFilter !== effectiveProjectFilter) {
      setProjectFilter(effectiveProjectFilter);
    }
  }, [effectiveProjectFilter, projectFilter]);
  const filtered =
    effectiveProjectFilter === "all"
      ? projects
      : projects.filter((project) => project.id === effectiveProjectFilter);
  const intents = ledger?.intents ?? [];
  const attention = queue.filter(
    (entry) =>
      effectiveProjectFilter === "all" ||
      entry.projectId === effectiveProjectFilter,
  );
  // Only an interruption of the current work replaces its running
  // row (dashboard-50). Earlier deliveries can still owe a verdict
  // while a later intent runs in the same conversation. Read the
  // unfiltered set so a project filter changes visibility alone. The
  // ledger owns standing interruptions; a transcript may be missing
  // or still catching up and cannot overrule that fold.
  const summoned = new Set(
    queue
      .filter((entry) => entry.band === "interrupted")
      .map((entry) => entry.sessionId),
  );
  const running = filtered.flatMap((project) =>
    sessions.filter(
      (session) =>
        session.live &&
        session.projectId === project.id &&
        (session.turnActive ?? views[session.id]?.turnActive) === true &&
        !summoned.has(session.id),
    ),
  );
  // The filter hides entries and groups; it never changes the global
  // queue reading (dashboard-32).
  const nextHead = publishedNextHead(intents, projects);
  const globalAttentionEmpty = queue.length === 0;
  // Filtering never makes the global ledger complete (dashboard-8).
  const complete = ledger !== undefined && !ledger.reading?.length;
  const loading = ledger
    ? i18n._("Reading sessions…")
    : i18n._({ id: "Loading…", comment: "a read is still in flight" });
  const projectName = (projectId: string) =>
    projects.find((project) => project.id === projectId)?.name ?? projectId;

  // A verdict removes its row; focus moves on to the entry that took
  // its place, else the previous one, else the all-clear — never the
  // page body (DR-010 §6).
  const queueRef = useRef<HTMLDivElement>(null);
  const [handOff, setHandOff] = useState<{ index: number; key: string }>();
  // A standalone ending can publish all-clear just before its unread turn.
  // Check focus before React removes the region (including its Start).
  const allClearHadFocus = useRef(false);
  const trackAllClear = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      allClearHadFocus.current = node.contains(document.activeElement);
    };
  }, []);
  useLayoutEffect(() => {
    const fromAllClear = allClearHadFocus.current;
    allClearHadFocus.current = false;
    if (!handOff && !fromAllClear) return;
    // A successful control can return before the ledger drops its
    // entry. Wait for the published change before handing focus on.
    if (handOff && attention.some((entry) => entryKey(entry) === handOff.key)) return;
    const box = queueRef.current;
    if (!box) return;
    const rows = Array.from(box.querySelectorAll<HTMLElement>("[data-band]"));
    const row = rows[handOff?.index ?? 0] ?? rows[rows.length - 1];
    const target =
      row?.querySelector<HTMLElement>("button") ??
      box.querySelector<HTMLElement>('[data-testid="all-clear-start"]') ??
      box.querySelector<HTMLElement>('[data-testid="attention-all-clear"]') ??
      box.querySelector<HTMLElement>('[data-testid="attention-filter-empty"]') ??
      box.querySelector<HTMLElement>('[data-testid="attention-loading"]') ??
      box.querySelector<HTMLElement>("button");
    target?.focus();
    setHandOff(undefined);
  }, [handOff, attention]);

  // The element the guidance's own words sit inside (localization-4):
  // a link where the App wired one, and the bare words where it did
  // not — a Fragment, so the unwired case adds no element of its own.
  const workspaceLink = onNavigate ? (
    <button
      type="button"
      onClick={() => onNavigate("Workspace")}
      className="text-brand-600 hover:underline dark:text-brand-300"
    />
  ) : (
    <Fragment />
  );

  // The Sources guidance points at the project's Overview, where the
  // repository header shows the GitHub binding (dashboard-8, DR-038).
  const openOverview = (projectId: string) => () => {
    const state = home.getState();
    state.setCurrentProject(projectId);
    state.setWorkspaceTab(projectId, "overview");
    onNavigate?.("Workspace");
  };

  return (
    // The surface root is the box the Dashboard scrolls in (DR-041
    // §9): height-constrained, and the containing block for its own
    // positioned content, so the page itself never scrolls.
    <div
      data-testid="dashboard-scroll"
      className="relative flex w-full min-h-0 flex-1 overflow-y-auto"
    >
      <div
        data-testid="dashboard-column"
        className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6"
      >
      {ledgerError ? (
        <div
          role="alert"
          data-testid="ledger-error"
          className="flex items-center gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          <span className="min-w-0 flex-1 truncate">
            {i18n._("The ledger could not be loaded: {reason}", {
              reason: ledgerError,
            })}
          </span>
          <button
            type="button"
            onClick={() => void loadLedger()}
            className="min-h-6 shrink-0 rounded border border-current px-2 py-0.5 text-xs"
          >
            {i18n._({ id: "Retry", comment: "take the failed read again" })}
          </button>
        </div>
      ) : null}

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-sm font-semibold text-neutral-500">
            {i18n._("Needs attention")}
          </h2>
          <select
            value={effectiveProjectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            className="ml-auto rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-xs dark:border-neutral-700 dark:bg-neutral-900"
            title={i18n._("Filter by project (visibility only)")}
            aria-label={i18n._("Filter by project")}
          >
            <option value="all">{i18n._("All projects")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div
          ref={queueRef}
          className="@container flex flex-col gap-2"
          data-testid="attention-queue"
        >
          {attention.map((entry, index) => (
            <AttentionRow
              key={entryKey(entry)}
              entry={entry}
              ending={entry.controlPark && entry.kind === "finish" ? finishedEnding(entry,
                sessions.find((session) => session.id === entry.sessionId), connection === "open",
                !!views[entry.sessionId]?.turnActive) : undefined}
              projectName={projectName(entry.projectId)}
              now={now}
              onOpen={(destination) => {
                if (destination === "diagnosis") onOpenSession(entry.sessionId);
                else if (destination === "reply") onOpenSession(entry.sessionId, entryPark(entry)?.turnId);
                else if (entry.kind === "failure" && entry.turnId === undefined) {
                  onOpenSession(entry.sessionId, undefined, entry.since);
                } else onOpenSession(entry.sessionId, entry.turnId);
              }}
              onClose={(as) =>
                entry.intentId
                  ? home.getState().closeIntent(entry.intentId, as)
                  : Promise.resolve()
              }
              onReviewed={() => markReviewed(entry)}
              onClosed={() => setHandOff({ index, key: entryKey(entry) })}
            />
          ))}
          {/* No false all-clear (dashboard-8): the box says it is
              loading until the ledger has been read, and says nothing
              beside the failure strip while a load has failed. */}
          {!complete && !ledgerError && attention.length === 0 ? (
            <div
              role="status"
              tabIndex={-1}
              ref={trackAllClear}
              data-testid="attention-loading"
              className="rounded-lg border border-dashed border-neutral-300 px-4 py-4 text-center text-sm text-neutral-500 dark:border-neutral-700"
            >
              {loading}
            </div>
          ) : null}
          {complete &&
          !ledgerError &&
          attention.length === 0 &&
          globalAttentionEmpty ? (
            <div
              ref={trackAllClear}
              data-testid="attention-all-clear"
              tabIndex={-1}
              className="flex items-center gap-3 rounded-lg border border-dashed border-neutral-300 px-4 py-4 text-sm text-neutral-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 dark:border-neutral-700"
            >
              {nextHead ? (
                <>
                  <span className="min-w-0 flex-1 truncate">
                    {/* One whole sentence carrying its own emphasis, so
                        nothing is assembled from fragments
                        (localization-4). */}
                    <Rich
                      text={
                        selectedProject
                          ? i18n._(
                              "All clear across projects. Next up: <0>{title}</0> <1>({project})</1>",
                              {
                                title: intentTitle(nextHead.intent),
                                project: projectName(nextHead.intent.projectId),
                              },
                            )
                          : i18n._(
                              "All clear. Next up: <0>{title}</0> <1>({project})</1>",
                              {
                                title: intentTitle(nextHead.intent),
                                project: projectName(nextHead.intent.projectId),
                              },
                            )
                      }
                      components={[
                        <span
                          key="title"
                          className="font-medium text-neutral-700 dark:text-neutral-200"
                        />,
                        <span key="project" className="text-neutral-500" />,
                      ]}
                    />
                    {nextHead.next ? (
                      <>
                        {" "}
                        <QueueStandingPhrase
                          schedule={nextHead.next}
                          testId="all-clear-standing"
                          className="text-neutral-500"
                        />
                      </>
                    ) : null}
                  </span>
                  {nextHead.next?.manualStart ? (
                    <button
                      type="button"
                      data-testid="all-clear-start"
                      aria-label={i18n._("Start {title} in {project}", {
                        title: intentTitle(nextHead.intent),
                        project: projectName(nextHead.intent.projectId),
                      })}
                      onClick={() => void onStartIntent(nextHead.intent)}
                      className="min-h-6 shrink-0 rounded bg-brand-600 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-brand-700 dark:bg-brand-500 dark:hover:bg-brand-400"
                    >
                      {i18n._({
                        id: "Start",
                        comment: "queue row control: begin this queued intent",
                      })}
                    </button>
                  ) : null}
                </>
              ) : (
                <span className="flex-1 text-center">
                  {selectedProject
                    ? i18n._(
                        "All clear across projects — nothing waiting, nothing queued to start.",
                      )
                    : i18n._(
                        "All clear — nothing waiting, nothing queued to start.",
                      )}
                </span>
              )}
            </div>
          ) : null}
          {complete &&
          !ledgerError &&
          attention.length === 0 &&
          !globalAttentionEmpty &&
          selectedProject ? (
            <div
              data-testid="attention-filter-empty"
              tabIndex={-1}
              className="rounded-lg border border-dashed border-neutral-300 px-4 py-4 text-center text-sm text-neutral-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 dark:border-neutral-700"
            >
              {i18n._("Nothing in {project} needs attention.", {
                project: selectedProject.name,
              })}
            </div>
          ) : null}
        </div>
      </section>

      {/* What is working, with nothing to answer (dashboard-50): the
          band keeps its place whether or not anything runs. */}
      <section>
        <h2 className="mb-2 text-sm font-semibold text-neutral-500">
          {i18n._({
            id: "Running",
            comment: "Dashboard band heading: sessions with a turn in flight",
          })}
        </h2>
        <div className="flex flex-col gap-2" data-testid="running-band">
          {running.map((session) => (
            <RunningRow
              key={session.id}
              session={session}
              projectName={projectName(session.projectId)}
              now={now}
              onOpen={() => onOpenSession(session.id)}
            />
          ))}
          {running.length === 0 && !ledgerError ? (
            <div
              data-testid={complete ? "running-empty" : "running-loading"}
              className="rounded-lg border border-dashed border-neutral-300 px-4 py-4 text-center text-sm text-neutral-500 dark:border-neutral-700"
            >
              {complete ? i18n._("Nothing running.") : loading}
            </div>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-neutral-500">
          {i18n._({
            id: "Projects",
            comment: "Dashboard band heading: one group per project",
          })}
        </h2>
        {loadingProjects ? (
          <div role="status" className="text-sm text-neutral-500">{i18n._("Loading…")}</div>
        ) : projects.length === 0 ? (
          <div
            data-testid="projects-empty"
            className="rounded-lg border border-dashed border-neutral-300 px-4 py-5 text-center text-sm text-neutral-500 dark:border-neutral-700"
          >
            <Rich
              text={i18n._({
                id: "No projects yet · <0>Add a project</0>",
                comment: "the Dashboard's Projects band with no project: the link opens Projects, where a project is added",
              })}
              components={[workspaceLink]}
            />
          </div>
        ) : (
          filtered.map((project) => (
            <ProjectGroup
              key={project.id}
              project={project}
              now={now}
              fetchedAt={fetchedAt(project.id)}
              highlightId={highlightId}
              onOpenSession={onOpenSession}
              onOpenIntent={onOpenIntent}
              onStartIntent={onStartIntent}
              onCapture={capture}
              onOpenOverview={onNavigate ? openOverview(project.id) : undefined}
            />
          ))
        )}
      </section>
      </div>
    </div>
  );
}
