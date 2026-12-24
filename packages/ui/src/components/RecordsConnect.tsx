// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The reader's records repository (DR-275): the form that connects or
// changes it, with the reasons to confirm in place, and the connected
// repository's line with Refresh, Change, Disconnect and Sync all. The
// computer's own Git reaches the repository, so no host is named or
// favoured and nothing signs in here.

import { useEffect, useId, useRef, useState } from "react";
import type { RecordsConnectReason, RecordsState } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { needsReader } from "../lib/records.js";
import { relativeAge } from "../lib/time.js";
import { useAppStore } from "../state/store.js";
import { InlineConfirm } from "./InlineConfirm.js";
import {
  FIELD,
  FailureNote,
  LINK,
  PRIMARY,
  SECONDARY,
  failureOf,
  type Failure,
  type Note,
} from "./RecordsControls.js";

const CARD = "@container flex min-w-0 flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900";

/** Who can read what syncs: said wherever a repository is named. */
const accessNote = (): string =>
  i18n._({ id: "Everyone with access to this repository can read every conversation.", comment: "on the Records surface, beside the records repository's address" });

/** How many other branches a confirmation names before "and N more". */
const NAMED_BRANCHES = 3;

function reasonText(reason: RecordsConnectReason): string {
  switch (reason.kind) {
    case "other_content": {
      const named = reason.branches.slice(0, NAMED_BRANCHES).join(", ");
      const rest = reason.branches.length - NAMED_BRANCHES;
      return rest > 0
        ? i18n._({ id: "This repository already holds other branches: {branches} and {count} more. Spex leaves them alone.", values: { branches: named, count: rest }, comment: "a reason to confirm before connecting: the repository was not made for Spex; {branches} names the first ones" })
        : i18n._({ id: "This repository already holds other branches: {branches}. Spex leaves them alone.", values: { branches: named }, comment: "a reason to confirm before connecting: the repository was not made for Spex" });
    }
    case "uploads":
      return i18n._({ id: "{count, plural, =0 {Your global records will be sent to it.} one {Your global records and # synced project will be sent to it.} other {Your global records and # synced projects will be sent to it.}}", values: { count: reason.projects }, comment: "a reason to confirm before changing the records repository: what already syncs goes to the new one" });
  }
}

/** The address form (DR-275): Connect asks the core, which connects or
 * answers with reasons the reader confirms in place. */
function ConnectForm({ initial, connected, submitLabel, busyLabel, onConnected, onCancel, onNote }: {
  initial: string;
  connected: boolean;
  submitLabel: string;
  busyLabel: string;
  onConnected(): void;
  /** Absent while no repository is connected: nothing to go back to. */
  onCancel?(): void;
  onNote: Note;
}) {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState<RecordsConnectReason[]>();
  const [failure, setFailure] = useState<Failure>();
  const fieldRef = useRef<HTMLInputElement>(null);
  const id = useId();
  // The form opened by Change takes focus; a failed or declined attempt
  // hands it back to the address.
  const tried = useRef(onCancel !== undefined);
  useEffect(() => {
    if (tried.current && !busy && !reasons) fieldRef.current?.focus();
  }, [busy, reasons]);
  const connect = async (confirmed: boolean) => {
    const address = url.trim();
    if (!address || busy || !connected) return;
    tried.current = true;
    setBusy(true);
    setFailure(undefined);
    setReasons(undefined);
    try {
      const result = await useAppStore.getState().recordsConnect(address, confirmed);
      if (result.status === "confirm") {
        setReasons(result.reasons);
        return;
      }
      tried.current = false;
      onNote(i18n._({ id: "Connected", comment: "the live note once the records repository is connected" }));
      onConnected();
    } catch (cause) {
      setFailure(failureOf(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form data-testid="records-connect" className="flex min-w-0 flex-col gap-2"
      onSubmit={(event) => { event.preventDefault(); void connect(false); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !onCancel) return;
        event.stopPropagation();
        if (!busy) onCancel();
      }}>
      <label htmlFor={id} className="text-sm font-medium">
        {i18n._({ id: "Repository address", comment: "field: the Git address of the reader's records repository" })}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input id={id} ref={fieldRef} type="text" data-testid="records-address" value={url} disabled={busy} spellCheck={false} autoComplete="off" autoCapitalize="none"
          aria-invalid={failure ? true : undefined} className={`${FIELD} min-w-0 flex-1 basis-48 font-mono text-xs`}
          onChange={(event) => { setUrl(event.target.value); setFailure(undefined); setReasons(undefined); }} />
        {reasons ? null : (
          <button type="submit" data-testid="records-connect-submit" className={PRIMARY} disabled={!connected || busy || !url.trim()}>
            {busy ? busyLabel : submitLabel}
          </button>
        )}
        {onCancel && !reasons ? (
          <button type="button" data-testid="records-connect-cancel" className={SECONDARY} disabled={busy} onClick={onCancel}>
            {i18n._({ id: "Cancel", comment: "leave the editor without changing anything" })}
          </button>
        ) : null}
      </div>
      {reasons ? (
        <div data-testid="records-confirm" role="group" aria-label={i18n._({ id: "Use this repository?", comment: "the question before connecting a repository that gives a reason to ask" })}
          className="flex min-w-0 flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <ul className="flex min-w-0 flex-col gap-1">
            {reasons.map((reason) => <li key={reason.kind} className="[overflow-wrap:anywhere]">{reasonText(reason)}</li>)}
          </ul>
          <InlineConfirm testId="records-connect"
            question={<span className="mr-1 font-medium">{i18n._({ id: "Use this repository?", comment: "the question before connecting a repository that gives a reason to ask" })}</span>}
            confirmLabel={i18n._({ id: "Use it", comment: "confirm: connect this records repository" })}
            onConfirm={() => void connect(true)} onCancel={() => setReasons(undefined)} />
        </div>
      ) : null}
      {failure ? <FailureNote failure={failure} testId="records-connect-refused" onNote={onNote} /> : null}
    </form>
  );
}

/** No repository yet: what connecting does, and what to make first. */
export function ConnectCard({ connected, onNote }: { connected: boolean; onNote: Note }) {
  return (
    <section data-testid="records-not-connected" aria-labelledby="records-connect-heading" className={CARD}>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="records-connect-heading" className="text-sm font-medium">
          {i18n._({ id: "Keep your records in a Git repository of yours", comment: "heading of the form that connects the records repository" })}
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {i18n._({ id: "Your other computers can then read these conversations.", comment: "what connecting a records repository does" })}
        </p>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p>{i18n._({ id: "Create an empty private repository first, then enter its address.", comment: "before connecting the records repository" })}</p>
        <p>{accessNote()}</p>
      </div>
      <ConnectForm initial="" connected={connected} onNote={onNote} onConnected={() => {}}
        submitLabel={i18n._({ id: "Connect", comment: "connect the records repository" })}
        busyLabel={i18n._({ id: "Connecting…", comment: "the Connect control while the repository is checked" })} />
    </section>
  );
}

/** The connected repository (DR-275). */
export function RepositoryCard({ records, now, connected, refreshing, onRefresh, onNote }: {
  records: RecordsState;
  now: number;
  connected: boolean;
  refreshing: boolean;
  onRefresh(): void;
  onNote: Note;
}) {
  const repository = records.repository!;
  const { check } = repository;
  const [asking, setAsking] = useState<"change" | "disconnect">();
  const [busy, setBusy] = useState<"disconnect" | "all">();
  const [failure, setFailure] = useState<Failure>();
  const changeRef = useRef<HTMLButtonElement>(null);
  const disconnectRef = useRef<HTMLButtonElement>(null);
  const reading = refreshing || check.phase === "running";
  const syncable = records.repositories.some((repo) => repo.branch !== null && !needsReader(repo.sync));
  const syncing = busy === "all" || records.repositories.some((repo) => repo.sync.phase === "running" && !repo.sync.quiet && repo.sync.op === "sync");
  const back = (to: typeof changeRef) => {
    setAsking(undefined);
    requestAnimationFrame(() => to.current?.focus());
  };
  const run = async (which: "disconnect" | "all", action: () => Promise<void>) => {
    setBusy(which);
    setFailure(undefined);
    try {
      await action();
    } catch (cause) {
      setFailure(failureOf(cause));
    } finally {
      setBusy(undefined);
    }
  };
  const state = useAppStore.getState();
  return (
    <section data-testid="records-connected" aria-label={i18n._({ id: "Records repository", comment: "accessible name of the connected repository's card" })} className={CARD}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span data-testid="records-url" className="min-w-0 flex-1 basis-40 truncate font-mono text-sm" title={repository.url}>{repository.url}</span>
        <button type="button" data-testid="records-sync-all" className={`${PRIMARY} shrink-0`} disabled={!connected || syncing || !syncable}
          title={i18n._({ id: "Syncs the global records and every project that has a branch", comment: "title of Sync all" })}
          onClick={() => void run("all", state.recordsSyncAll)}>
          {syncing
            ? i18n._({ id: "Syncing…", comment: "the Sync control, while the sync it asked for starts" })
            : i18n._({ id: "Sync all", comment: "sync the global records and every project that has a branch" })}
        </button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" data-testid="records-refresh" className={`${LINK} min-h-6`} disabled={!connected || reading} onClick={onRefresh}
          title={repository.checkedAt !== null
            ? i18n._({ id: "Last refreshed {age}", values: { age: relativeAge(repository.checkedAt, now) }, comment: "Refresh's title: when the records repository's branches were last read; {age} is relative, such as '5m ago'" })
            : undefined}>
          {reading
            ? i18n._({ id: "Reading…", comment: "Refresh while the records repository's branches are read" })
            : i18n._({ id: "Refresh", comment: "read the records repository's branches again" })}
        </button>
        <button ref={changeRef} type="button" data-testid="records-change" className={`${LINK} min-h-6`} aria-expanded={asking === "change"} disabled={!connected || busy !== undefined}
          onClick={() => setAsking(asking === "change" ? undefined : "change")}>
          {i18n._({ id: "Change…", comment: "use another records repository; asks for its address" })}
        </button>
        <button ref={disconnectRef} type="button" data-testid="records-disconnect" className={`${LINK} min-h-6`} aria-expanded={asking === "disconnect"} disabled={!connected || busy !== undefined}
          onClick={() => setAsking("disconnect")}>
          {i18n._({ id: "Disconnect", comment: "stop using the records repository" })}
        </button>
      </div>
      {asking === "change" ? (
        <div className="border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <ConnectForm initial={repository.url} connected={connected} onNote={onNote} onConnected={() => back(changeRef)} onCancel={() => back(changeRef)}
            submitLabel={i18n._({ id: "Change", comment: "use the records repository entered instead of the current one" })}
            busyLabel={i18n._({ id: "Connecting…", comment: "the Connect control while the repository is checked" })} />
        </div>
      ) : null}
      {asking === "disconnect" ? (
        <InlineConfirm testId="records-disconnect"
          question={i18n._({ id: "Stop syncing? Nothing is deleted here or in the repository", comment: "confirm disconnecting the records repository" })}
          confirmLabel={i18n._({ id: "Disconnect", comment: "stop using the records repository" })}
          onConfirm={() => { setAsking(undefined); void run("disconnect", state.recordsDisconnect); }}
          onCancel={() => back(disconnectRef)} />
      ) : null}
      {check.phase === "failed" ? <FailureNote failure={check} testId="records-check-failed" standing onNote={onNote} /> : null}
      {failure ? <FailureNote failure={failure} testId="records-refused" onNote={onNote} /> : null}
      <p className="text-xs text-neutral-500">{accessNote()}</p>
    </section>
  );
}
