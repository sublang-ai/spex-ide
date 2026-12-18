// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { useEffect, useRef, useState, type RefObject } from "react";
import type { AttentionEntry, SessionInfo } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { useAppStore } from "../state/store.js";
import { InlineConfirm } from "./InlineConfirm.js";

/** The run awaiting action can predate the error that drew attention. */
export function entryPark(entry: AttentionEntry) {
  if (entry.controlPark) return entry.controlPark;
  if (entry.kind === "question" || entry.parked) {
    return { reason: entry.kind, runId: entry.runId, playbookId: entry.playbookId, turnId: entry.turnId };
  }
}

/** A recorded park is enough, including after a restart that left no
 * cached actions. The conversation's current controls alone cannot tell
 * which intent owns the run (core-service-46). */
export function intentPark(
  attention: readonly AttentionEntry[],
  intentId: string,
  session: SessionInfo,
) {
  const entry = attention.find((item) => item.intentId === intentId && item.sessionId === session.id);
  if (entry) {
    const park = entryPark(entry);
    if (!park) return undefined;
    const published = session.parked?.reason === park.reason ? session.parked.runId : undefined;
    return { runId: park.runId ?? published };
  }
  // During recovery the ledger sets aside the failure. Never turn a
  // known park into an independent verdict in that interval.
  if (session.parked && !attention.some((item) => {
    const park = entryPark(item);
    return item.sessionId === session.id && park && park.runId === session.parked?.runId;
  })) {
    return { runId: session.parked.runId };
  }
}

export function ownershipReason(writer: NonNullable<SessionInfo["externalWriter"]>) {
  return writer === "active"
    ? i18n._("Session is in use elsewhere")
    : i18n._("Session ownership is unknown · controls are unavailable");
}

export function parkRestriction(session: SessionInfo) {
  if (session.externalWriter) return ownershipReason(session.externalWriter);
  if (session.recovery && !session.turnActive) {
    return session.recovery.discardable
      ? i18n._("Open the conversation to Restore or Discard the interrupted turn.")
      : i18n._("Open the conversation to Restore the interrupted turn.");
  }
  if (!session.continuable && (!session.live || session.continuationReason)) {
    return session.continuationReason ?? i18n._("History — this session can't be continued");
  }
}

/** One ruling, one command. A linked close ends the run before it
 * records the verdict. Neither command dispatches staged work. */
export function endRun(session: Pick<SessionInfo, "id" | "parked">, intentId?: string, runId?: string) {
  const store = useAppStore.getState();
  if (store.stagedIntents[session.id]) store.clearStagedIntent(session.id);
  return intentId
    ? store.closeIntent(intentId, "dropped", runId)
    : store.submitSessionControl(session.id, "ending", session.parked?.ending?.id, runId ?? session.parked?.runId);
}

export function endedNote(title: string) {
  return i18n._("Run ended. Dropped “{title}”.", {title});
}

export function RetainedWork() {
  return (
    <span className="min-w-0 text-neutral-600 dark:text-neutral-400">
      {i18n._("Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.")}
    </span>
  );
}

export function EndRun({
  linked, testId, confirmId, questionId, buttonRef, disabled, busy, refused, blocked, onAsk, onCancel, onEnd, className, inRow,
}: {
  linked: boolean;
  testId: string;
  confirmId?: string;
  questionId?: string;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  disabled: boolean;
  busy: boolean;
  refused?: boolean;
  blocked?: string;
  onAsk?: () => void;
  onCancel?: () => void;
  onEnd: () => void;
  className?: string;
  /** A shared row places the retained-work line below all controls. */
  inRow?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const local = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? local;
  const returning = useRef<"keep" | "end" | undefined>(undefined);
  useEffect(() => {
    if (confirming || busy || !returning.current) return;
    if (returning.current === "keep" || refused) button.current?.focus();
    returning.current = undefined;
  }, [button, confirming, busy, refused]);
  const label = i18n._({id: "End run", comment: "act: end a parked run without resuming it"});
  return (
    <span className={inRow ? "contents" : "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"}>
      {confirming ? (
        <span data-testid={confirmId} className="min-w-0">
          <InlineConfirm
            testId={testId}
            question={<span data-testid={questionId}>{linked
              ? i18n._("This run cannot resume. The linked intent will close as dropped.")
              : i18n._("This run cannot resume.")}</span>}
            confirmLabel={label}
            cancelLabel={i18n._({id: "Keep", comment: "confirm: leave the run as it is"})}
            disabled={disabled || busy}
            onCancel={() => { returning.current = "keep"; setConfirming(false); onCancel?.(); }}
            onConfirm={() => { returning.current = "end"; setConfirming(false); onEnd(); }}
          />
        </span>
      ) : (
        <button
          type="button"
          ref={button}
          data-testid={testId}
          disabled={disabled || busy}
          aria-busy={busy || undefined}
          title={blocked ?? label}
          onClick={() => { onAsk?.(); setConfirming(true); }}
          className={className ?? "min-h-6 shrink-0 rounded border border-neutral-300 px-2 py-0.5 hover:border-red-400 hover:text-red-700 disabled:opacity-50 dark:border-neutral-700 dark:hover:text-red-300"}
        >
          {busy ? i18n._("Ending…") : label}
        </button>
      )}
      {!inRow && <RetainedWork />}
    </span>
  );
}
