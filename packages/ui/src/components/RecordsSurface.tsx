// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Records surface (DR-275): the reader's one records repository,
// the global records and every project with what each syncs, and Files &
// history. It reads the core's state on events alone and speaks through
// one polite live region.

import { useCallback, useEffect, useRef, useState } from "react";
import type { RecordsPhase } from "@sublang/spex-core/protocol";

import { useAppStore } from "../state/store.js";
import { i18n } from "../i18n.js";
import { useClock } from "../lib/useClock.js";
import { rowName, rowPhrase } from "../lib/records.js";
import { ConnectCard, RepositoryCard } from "./RecordsConnect.js";
import { ALERT_INK, ATTENTION_INK, FailureNote, SECONDARY, failureOf, useKeepFocus, type Failure, type Note } from "./RecordsControls.js";
import { RecordsPanel, type RecordsTab } from "./RecordsPanel.js";
import { RecordsProjects } from "./RecordsProjects.js";
import { IssuesList } from "./RecordsRepairs.js";
import type { Choices } from "./RecordsSync.js";

export interface RecordsSurfaceProps {
  /** Open a session as its tab (space-7, run-view-68). */
  onOpenSession(sessionId: string): void;
  onOpenProject(projectId: string): void;
  /** A saved conversation returns to its folder choices, even if dismissed. */
  reviewRequest?: number;
  /** Consume the request so a later ordinary visit keeps its own open state. */
  onReviewOpened?(): void;
}

/** What the live region says of a sync the reader asked for (DR-010
 * §7): its steps and its outcome. A quiet sync is never narrated. */
function useNarration(onNote: Note): void {
  const records = useAppStore((state) => state.records);
  const heard = useRef<Map<string, RecordsPhase> | undefined>(undefined);
  useEffect(() => {
    if (!records) return;
    const before = heard.current;
    heard.current = new Map(records.repositories.map((repo) => [repo.key, repo.sync]));
    if (!before) return;
    for (const repo of records.repositories) {
      const was = before.get(repo.key);
      const { sync } = repo;
      if (JSON.stringify(was) === JSON.stringify(sync)) continue;
      const asked = sync.phase === "running" ? !sync.quiet : was?.phase === "running" && !was.quiet;
      if (!asked) continue;
      const text =
        sync.phase === "done"
          ? sync.sent + sync.received === 0
            ? i18n._("Everything is in sync")
            : i18n._("Synced · {sent} sent · {received} received", { sent: sync.sent, received: sync.received })
          : rowPhrase(repo, Date.now()).text;
      onNote(`${rowName(repo)} · ${text}`);
    }
  }, [records, onNote]);
}

export function RecordsSurface({ onOpenSession, onOpenProject, reviewRequest, onReviewOpened }: RecordsSurfaceProps) {
  const records = useAppStore((state) => state.records);
  const recordsError = useAppStore((state) => state.recordsError);
  const recordsChangeSeq = useAppStore((state) => state.recordsChangeSeq);
  const loadRecords = useAppStore((state) => state.loadRecords);
  const recordsRefresh = useAppStore((state) => state.recordsRefresh);
  const connected = useAppStore((state) => state.connection === "open");
  const now = useClock(true, 30_000);
  const surfaceRef = useRef<HTMLElement>(null);
  const [note, setNote] = useState("");
  const onNote = useCallback<Note>((text) => setNote(text), []);
  useNarration(onNote);

  // The opened row, its tab, and the control that opened it (DR-211).
  const [selected, setSelected] = useState<string>();
  const [tab, setTab] = useState<RecordsTab>("sync");
  const [focusRequest, setFocusRequest] = useState(0);
  const rowOpener = useRef<HTMLElement | null>(null);
  const openRow = (key: string, which: RecordsTab, opener: HTMLElement) => {
    rowOpener.current = opener;
    setTab(which);
    setSelected(key);
    setFocusRequest((value) => value + 1);
  };
  const closeRow = () => {
    const key = selected;
    setSelected(undefined);
    setTimeout(() => {
      const opener = rowOpener.current;
      if (opener?.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) opener.focus();
      else {
        const row = Array.from(surfaceRef.current?.querySelectorAll<HTMLButtonElement>("button[data-testid]") ?? [])
          .find((button) => button.dataset.testid === `records-repo-${key}` && !button.disabled);
        (row ?? surfaceRef.current)?.focus();
      }
    }, 0);
  };
  const repo = records?.repositories.find((entry) => entry.key === selected);

  // The choices made on each row's conflicts stand while the surface
  // does, until that row's sync completes: a later round asks afresh.
  const [choices, setChoices] = useState<Choices>({});
  useEffect(() => {
    const done = records?.repositories.filter((entry) => entry.sync.phase === "done" || entry.sync.phase === "idle").map((entry) => entry.key) ?? [];
    setChoices((held) =>
      done.some((key) => key in held) ? Object.fromEntries(Object.entries(held).filter(([key]) => !done.includes(key))) : held);
  }, [records]);

  const [issuesOpen, setIssuesOpen] = useState(false);
  const [issuesPending, setIssuesPending] = useState(false);
  const issuesOpener = useRef<HTMLElement | null>(null);
  const previousBlockers = useRef<ReadonlySet<string>>(new Set());
  const blockerKey = JSON.stringify(records?.diagnostics.filter((entry) => entry.blocking)
    .map((entry) => JSON.stringify([entry.file, entry.reason])).sort() ?? []);
  useEffect(() => {
    const current = new Set<string>(JSON.parse(blockerKey));
    if ([...current].some((key) => !previousBlockers.current.has(key))) setIssuesOpen(true);
    previousBlockers.current = current;
  }, [blockerKey]);
  const closeIssues = () => {
    if (issuesPending) return;
    setIssuesOpen(false);
    setRevealDismissed(undefined);
    setTimeout(() => {
      const opener = issuesOpener.current;
      if (opener?.isConnected && opener !== document.body && opener !== document.documentElement &&
        !(opener instanceof HTMLButtonElement && opener.disabled)) opener.focus();
      if (!opener || document.activeElement !== opener || opener === document.body) {
        (surfaceRef.current?.querySelector<HTMLButtonElement>('[data-testid="records-issues"]') ?? surfaceRef.current)?.focus();
      }
    }, 0);
  };
  const [revealDismissed, setRevealDismissed] = useState<number>();
  useEffect(() => {
    if (reviewRequest === undefined) return;
    issuesOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIssuesOpen(true);
    setRevealDismissed(reviewRequest);
    onReviewOpened?.();
  }, [reviewRequest, onReviewOpened]);
  const focusedReview = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!issuesOpen || revealDismissed === undefined || focusedReview.current === revealDismissed) return;
    // Back to Records removes the reader's button. Land on the named
    // toggle once the state has rendered, and keep it as the review's
    // return target. Ordinary background reads never move focus.
    const control = surfaceRef.current?.querySelector<HTMLButtonElement>('[data-testid="records-issues"]');
    if (!control || control.disabled) return;
    focusedReview.current = revealDismissed;
    issuesOpener.current = control;
    control.focus();
  }, [issuesOpen, revealDismissed, records]);

  // The state is read on events only (space-2): the surface opening, the
  // window regaining focus, and Refresh; the core's broadcasts land
  // through the store, and the announcements below re-read debounced.
  // The surface can open before the core is reachable — a launch
  // restores the surface the reader left (run-view-67) — so the read
  // waits for the connection rather than reporting it as a failure.
  useEffect(() => {
    if (!connected) return;
    void loadRecords();
    const onFocus = () => void loadRecords();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadRecords, connected]);
  const firstSeq = useRef(recordsChangeSeq);
  useEffect(() => {
    if (recordsChangeSeq === firstSeq.current) return;
    const timer = setTimeout(() => void loadRecords(), 300);
    return () => clearTimeout(timer);
  }, [recordsChangeSeq, loadRecords]);

  // A reader's Refresh reads the repository where one is connected, and
  // this computer's state either way; it also lets Files & history lay
  // itself out again (space-48, space-55).
  const [refreshes, setRefreshes] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailure, setRefreshFailure] = useState<Failure>();
  const refresh = async () => {
    setRefreshing(true);
    setRefreshFailure(undefined);
    try {
      if (records?.repository) await recordsRefresh();
      await loadRecords();
    } catch (cause) {
      setRefreshFailure(failureOf(cause));
    } finally {
      setRefreshing(false);
      setRefreshes((count) => count + 1);
    }
  };
  useKeepFocus(surfaceRef);

  const notices = records?.issues ?? 0;
  const issuesLabel = notices > 0
    ? i18n._({ id: "Files & history ({count})", values: { count: notices }, comment: "project-folder choices and saved-file notices; dismissed items do not count" })
    : i18n._({ id: "Files & history", comment: "project-folder choices and saved-file notices, including dismissed reminders" });
  const surfaceName = i18n._({ id: "Records", comment: "the Records destination: the records repository and every project's records" });
  return (
    <section
      ref={surfaceRef}
      tabIndex={-1}
      data-testid="records-surface"
      aria-label={surfaceName}
      // The surface root is the box the surface scrolls in, positioned
      // so its content and the empty side gutters share one scroll area.
      className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden focus:outline-none"
    >
      <div className="@container mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4 p-4 @md:p-6" data-testid="records-content">
        <div role="status" aria-live="polite" className="sr-only" data-testid="records-live">
          {note}
        </div>
        <header className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="min-w-0 flex-1 text-lg font-semibold">{surfaceName}</h1>
          {records && records.diagnostics.length > 0 ? (
            <button type="button" data-testid="records-issues" aria-expanded={issuesOpen} disabled={issuesPending}
              aria-label={notices > 0
                ? i18n._({ id: "Files & history — {count, plural, one {# notice} other {# notices}}", values: { count: notices }, comment: "accessible name for project-folder choices and saved-file notices" })
                : issuesLabel}
              className={`flex min-h-6 min-w-0 max-w-full items-center gap-1 text-sm hover:underline ${notices > 0 ? ATTENTION_INK : "text-neutral-500"}`}
              onClick={(event) => {
                issuesOpener.current = event.currentTarget;
                setIssuesOpen(!issuesOpen);
                setRevealDismissed(undefined);
              }}
            >
              {notices > 0 ? <span aria-hidden>⚠</span> : null}
              <span className="min-w-0 text-left">{issuesLabel}</span>
            </button>
          ) : null}
          {records && !records.repository && issuesOpen ? (
            <button type="button" data-testid="records-refresh" className={SECONDARY} disabled={!connected || refreshing} onClick={() => void refresh()}>
              {refreshing
                ? i18n._({ id: "Reading…", comment: "Refresh while the records repository's branches are read" })
                : i18n._({ id: "Refresh", comment: "read the records repository's branches again" })}
            </button>
          ) : null}
        </header>
        {recordsError ? (
          <p role="alert" className={`text-sm ${ALERT_INK}`}>
            {i18n._({ id: "Couldn't read the records: {reason}", values: { reason: recordsError }, comment: "the Records surface could not read the core's state" })}
          </p>
        ) : null}
        {records ? (
          <>
            <IssuesList
              records={records}
              connected={connected}
              open={issuesOpen}
              revealDismissed={revealDismissed}
              refreshes={refreshes}
              onOpenProject={onOpenProject}
              onOpenSession={onOpenSession}
              onNote={onNote}
              onClose={closeIssues}
              onPendingChange={setIssuesPending}
            />
            {records.git.ok ? (
              <>
                {records.repository ? (
                  <RepositoryCard records={records} now={now} connected={connected} refreshing={refreshing} onRefresh={() => void refresh()} onNote={onNote} />
                ) : (
                  <ConnectCard connected={connected} onNote={onNote} />
                )}
                {refreshFailure ? <FailureNote failure={refreshFailure} testId="records-refresh-failed" onNote={onNote} /> : null}
                <RecordsProjects
                  records={records}
                  now={now}
                  connected={connected}
                  selected={repo?.key}
                  onOpen={openRow}
                  onToggle={(key, opener) => (selected === key ? closeRow() : openRow(key, "sync", opener))}
                  onOpenProject={onOpenProject}
                  onNote={onNote}
                  panel={repo ? (
                    <RecordsPanel
                      key={repo.key}
                      records={records}
                      repo={repo}
                      tab={tab}
                      onTab={setTab}
                      focusRequest={focusRequest}
                      onClose={closeRow}
                      now={now}
                      connected={connected}
                      chosen={choices[repo.key] ?? {}}
                      onChoose={(chosen) => setChoices((held) => ({ ...held, [repo.key]: chosen }))}
                      onOpenSession={onOpenSession}
                      onNote={onNote}
                    />
                  ) : undefined}
                />
              </>
            ) : (
              <div data-testid="records-no-git" className="text-sm">
                <p className="font-medium">{i18n._("Git is not installed")}</p>
                <p className="text-xs text-neutral-500">{records.git.guidance}</p>
              </div>
            )}
          </>
        ) : !recordsError ? (
          <p className="text-sm text-neutral-500">{i18n._({ id: "Reading records…", comment: "the Records surface before the core's state arrives" })}</p>
        ) : null}
      </div>
    </section>
  );
}
