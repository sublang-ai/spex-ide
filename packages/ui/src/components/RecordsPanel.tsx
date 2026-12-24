// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// An opened row of the Records surface (DR-211): its folder, then its
// Sync and Explore tabs. Records that sync nowhere have Explore alone.

import { useEffect, useRef, type ComponentProps, type KeyboardEvent } from "react";
import type { RecordsState, RepositoryState } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { clonePath, rowName, tildify } from "../lib/records.js";
import { PanelCloseButton } from "./PanelCloseButton.js";
import { ATTACHED_PANEL, PathControls, useKeepFocus, type Note } from "./RecordsControls.js";
import { ExploreTab } from "./RecordsExplorer.js";
import { SyncTab } from "./RecordsSync.js";

export type RecordsTab = "sync" | "explore";

/** Whether a row has anything to say about syncing: a branch, or a first
 * sync that has begun. */
export function hasSyncTab(records: RecordsState, repo: RepositoryState): boolean {
  return records.repository !== null && (repo.branch !== null || repo.own || repo.sync.phase !== "idle");
}

export function RecordsPanel({ records, repo, tab: asked, onTab, focusRequest, onClose, chosen, onChoose, now, connected, onOpenSession, onNote }: {
  records: RecordsState;
  repo: RepositoryState;
  tab: RecordsTab;
  onTab(tab: RecordsTab): void;
  /** Counts the reader's own openings: each moves focus here. */
  focusRequest: number;
  onClose(): void;
  now: number;
  connected: boolean;
  onOpenSession(sessionId: string): void;
  onNote: Note;
} & Pick<ComponentProps<typeof SyncTab>, "chosen" | "onChoose">) {
  const panelRef = useRef<HTMLElement>(null);
  useKeepFocus(panelRef);
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [focusRequest]);
  const name = rowName(repo);
  const root = clonePath(records.home, repo.key);
  const syncs = hasSyncTab(records, repo);
  const tab: RecordsTab = syncs ? asked : "explore";

  const onTabKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next: RecordsTab = tab === "sync" ? "explore" : "sync";
    onTab(next);
    document.getElementById(`records-tab-${next}`)?.focus();
  };
  const tabButton = (which: RecordsTab, label: string) => (
    <button
      type="button"
      role="tab"
      id={`records-tab-${which}`}
      data-testid={`records-tab-${which}`}
      aria-selected={tab === which}
      aria-controls={`records-panel-${which}`}
      tabIndex={tab === which ? 0 : -1}
      onClick={() => onTab(which)}
      onKeyDown={onTabKey}
      className={`min-h-7 rounded px-3 py-1 text-sm ${
        tab === which
          ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-300"
          : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
      }`}
    >
      {label}
    </button>
  );
  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      id="records-repository"
      data-testid="records-repository"
      aria-label={name}
      className={`@container flex min-w-0 flex-col gap-3 focus:outline-none ${ATTACHED_PANEL}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        {syncs ? (
          <div role="tablist" aria-label={i18n._("Views of {name}", { name })} className="flex items-center gap-1">
            {tabButton("sync", i18n._({ id: "Sync", comment: "tab and control: send and bring back changes" }))}
            {tabButton("explore", i18n._({ id: "Explore", comment: "tab: browse the files of a project's records" }))}
          </div>
        ) : null}
        <span data-testid="records-repository-folder" className="hidden min-w-0 flex-1 truncate text-right font-mono text-xs text-neutral-500 @md:block" title={repo.folder ?? undefined}>
          {repo.folder ? tildify(repo.folder) : null}
        </span>
        <span className="flex-1 @md:hidden" />
        <PanelCloseButton data-testid="records-repository-close" onClick={onClose} />
      </div>
      <div
        {...(syncs ? { role: "tabpanel", id: `records-panel-${tab}`, "aria-labelledby": `records-tab-${tab}` } : {})}
        className="flex min-h-0 min-w-0 flex-col gap-3"
      >
        {tab === "sync" ? (
          <SyncTab repo={repo} now={now} connected={connected} chosen={chosen} onChoose={onChoose} onOpenSession={onOpenSession} onNote={onNote} />
        ) : (
          <>
            <PathControls path={root} testId="records-clone-path" onNote={onNote} />
            <ExploreTab repo={repo} name={name} root={root} connected={connected} onOpenSession={onOpenSession} onNote={onNote} />
          </>
        )}
      </div>
    </section>
  );
}
