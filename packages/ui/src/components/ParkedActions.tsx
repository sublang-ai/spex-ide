// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The shared row for a parked run (DR-263). The runtime owns the
// choices and their order. Only the row's short labels belong to us.

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { ParkedRun, ParkedRunAction } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { useAppStore } from "../state/store.js";
import { disabledReason, failureChoices, standingLine } from "../lib/failure-catalogue.js";
import { EndRun, RetainedWork, endRun } from "./EndRun.js";
import { InlineConfirm } from "./InlineConfirm.js";

export type ParkedControl =
  | { kind: "recovery" | "investigation"; actionId: string }
  | { kind: "ending"; actionId?: string };

type List = "retries" | "options";

/** A control continues the named run, never the work staged for a new
 * dispatch. Leave the composer's text in place, including on refusal. */
export async function submitParkedControl(
  sessionId: string, parked: ParkedRun | undefined, intentId: string | undefined,
  runId: string | undefined, control: ParkedControl,
) {
  if (control.kind === "ending") {
    await endRun({ id: sessionId, parked }, intentId, runId);
    return;
  }
  const store = useAppStore.getState();
  if (store.stagedIntents[sessionId]) store.clearStagedIntent(sessionId);
  await store.submitSessionControl(sessionId, control.kind, control.actionId, runId ?? parked?.runId);
}

export function controlBlock(connected: boolean, turnActive: boolean) {
  if (!connected) return i18n._("Reconnecting…");
  if (turnActive) return i18n._("Wait for the running turn");
}

// Keep two buttons side by side at 320px. “Investigating…” needs the
// full width inside the border with Linux's default sans font.
const button = "h-8 w-24 max-w-full rounded-md border text-xs font-medium disabled:opacity-50";
const primary = `${button} border-brand-600 bg-brand-600 text-white hover:bg-brand-500`;
const secondary = `${button} border-neutral-400 bg-white text-neutral-800 hover:border-brand-500 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100`;

export function ParkedActions({
  failure, linked, blocked, onControl, onReply,
}: {
  /** Question parks and older readings without actions offer only End run. */
  failure?: ParkedRun;
  linked: boolean | undefined;
  blocked?: string;
  /** A question on the Dashboard opens the conversation's composer. */
  onReply?: () => void;
  onControl(control: ParkedControl): Promise<void>;
}) {
  const { retries, retry, investigation, options } = failureChoices(failure);
  const [ending, setEnding] = useState(false);
  const [open, setOpen] = useState<List>();
  const [abandon, setAbandon] = useState(false);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  const sending = useRef(false);
  const disabled = !!blocked || !!pending;
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const opener = open === "retries" ? retryButton : moreButton;
  const returning = useRef(false);

  // A different verdict needs fresh confirmation. Keep other controls
  // mounted so a retry in progress stays busy when the ledger arrives.
  useEffect(() => setEnding(false), [linked]);

  // Wait for the click. Removing the list on pointer down can move the
  // next control out from under the pointer before release in a short pane.
  useEffect(() => {
    const choices = list.current;
    if (!open || !choices) return;
    const target = returning.current
      ? choices.querySelector<HTMLButtonElement>('[data-action-id="abandon:unresolved-effect"]')
      : choices.querySelector<HTMLButtonElement>("button:enabled");
    returning.current = false;
    if (!abandon) (target ?? choices).focus();
    const outside = (event: MouseEvent) => {
      if (sending.current || !(event.target instanceof Node) ||
          choices.contains(event.target) || opener.current?.contains(event.target)) return;
      setOpen(undefined);
      setAbandon(false);
    };
    const doc = choices.ownerDocument;
    doc.addEventListener("click", outside, true);
    return () => doc.removeEventListener("click", outside, true);
  }, [open, opener, abandon]);

  function toggle(next?: List) {
    setAbandon(false);
    if (!next || next === open) {
      setOpen(undefined);
      opener.current?.focus();
    } else setOpen(next);
  }

  function cancelAbandon() {
    returning.current = true;
    setAbandon(false);
  }

  function navigate(event: KeyboardEvent<HTMLUListElement>) {
    if (disabled || abandon) return;
    const choices = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
    const index = choices.findIndex((el) => el === event.target);
    if (event.key === "Enter" && index >= 0) {
      event.preventDefault();
      choices[index].click();
    } else if (choices.length && ["ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      choices[(index + delta + choices.length) % choices.length].focus();
    }
  }

  async function run(control: ParkedControl) {
    if (disabled || sending.current) return;
    sending.current = true;
    setError(undefined);
    setEnding(false);
    setAbandon(false);
    setPending(control.kind === "ending" ? "ending" : control.actionId);
    try {
      await onControl(control);
      setOpen(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      sending.current = false;
      setPending(undefined);
    }
  }

  function choose(action: ParkedRunAction) {
    if (disabledReason(action)) return;
    if (action.id === "abandon:unresolved-effect") setAbandon(true);
    else void run({ kind: "recovery", actionId: action.id });
  }

  function disclosure(kind: List, label: string) {
    return (
      <button
        type="button"
        key={kind}
        id={`${id}-${kind}`}
        ref={kind === "retries" ? retryButton : moreButton}
        data-testid={`failed-workflow-${kind}`}
        data-primary={kind === "retries" || undefined}
        aria-expanded={open === kind}
        aria-controls={open === kind ? id : undefined}
        disabled={disabled}
        title={blocked}
        onClick={() => toggle(kind)}
        className={kind === "retries" ? primary : secondary}
      >{label}</button>
    );
  }

  function choice(action: ParkedRunAction, index: number) {
    const why = disabledReason(action);
    const busy = pending === action.id;
    const earlier = action.id.startsWith("jump:");
    const confirming = abandon && action.id === "abandon:unresolved-effect";
    return (
      <li key={action.id} className="min-w-0 [overflow-wrap:anywhere]">
        {earlier && <span id={`${id}-earlier-${index}`} className="text-xs">{i18n._("Earlier step")}</span>}
        {confirming ? (
          <InlineConfirm
            testId="failed-workflow-abandon"
            question={<span data-testid="failed-workflow-abandon-ask">
              {i18n._("Abandoning ends this engagement without recording a verdict.")}
            </span>}
            confirmLabel={action.label}
            cancelLabel={i18n._("Keep")}
            disabled={disabled}
            onCancel={cancelAbandon}
            onConfirm={() => void run({ kind: "recovery", actionId: action.id })}
          />
        ) : (
          <button
            type="button"
            data-testid="failed-workflow-action"
            data-action-id={action.id}
            disabled={disabled || !!why}
            aria-describedby={[earlier && `${id}-earlier-${index}`, why && `${id}-why-${index}`].filter(Boolean).join(" ") || undefined}
            aria-busy={busy || undefined}
            title={standingLine(action) ?? blocked}
            className="relative block min-h-8 w-full rounded border border-neutral-400 px-2 py-1 text-left text-sm whitespace-normal hover:border-brand-500 disabled:opacity-60 dark:border-neutral-600"
            onClick={() => choose(action)}
          >
            <span className={busy ? "invisible" : undefined}>{action.label}</span>
            {busy && <span className="absolute inset-0 grid place-items-center">{i18n._("Working…")}</span>}
          </button>
        )}
        {why && <span id={`${id}-why-${index}`}>{why}</span>}
      </li>
    );
  }

  return (
    <div
      className="mt-2 min-w-0 space-y-1.5 text-xs text-neutral-700 dark:text-neutral-300"
      onKeyDown={(event) => {
        if (open && !pending && event.key === "Escape") {
          event.stopPropagation();
          if (abandon) cancelAbandon();
          else toggle();
        }
      }}
    >
      <div data-testid="failed-workflow-row" className="flex flex-wrap gap-1">
        {!ending && onReply && (
          <button
            type="button"
            data-testid="attention-reply"
            disabled={disabled}
            title={blocked}
            onClick={onReply}
            className={secondary}
          >{i18n._("Reply")}</button>
        )}
        {!ending && retry && (
          <button
            type="button"
            data-testid="failed-workflow-action"
            data-action-id={retry.id}
            data-primary="true"
            aria-busy={pending === retry.id || undefined}
            aria-describedby={`${id}-retry`}
            title={blocked ?? standingLine(retry) ?? retry.label}
            disabled={disabled || !!disabledReason(retry)}
            onClick={() => choose(retry)}
            className={primary}
          >{pending === retry.id ? i18n._("Retrying…") : i18n._("Retry")}</button>
        )}
        {!ending && retries.length > 1 && disclosure("retries", i18n._("Retry…"))}
        {!ending && investigation && (
          <button
            type="button"
            data-testid="failed-workflow-investigate"
            data-action-id={investigation.id}
            aria-busy={pending === investigation.id || undefined}
            title={blocked ?? i18n._("Ask the Captain to diagnose the failure without retrying or changing the run.")}
            disabled={disabled || !!disabledReason(investigation)}
            onClick={() => void run({ kind: "investigation", actionId: investigation.id })}
            className={secondary}
          >{pending === investigation.id ? i18n._("Investigating…") : i18n._("Investigate")}</button>
        )}
        {!ending && options.length > 0 && disclosure("options", i18n._("More options"))}
        <EndRun
          key={String(linked)}
          inRow
          linked={!!linked}
          testId="failed-workflow-drop"
          questionId="failed-workflow-confirm-ask"
          disabled={disabled || linked === undefined}
          busy={pending === "ending"}
          refused={error !== undefined}
          blocked={blocked}
          onAsk={() => { setOpen(undefined); setAbandon(false); setEnding(true); }}
          onCancel={() => setEnding(false)}
          onEnd={() => void run({ kind: "ending" })}
          className={secondary}
        />
      </div>
      {open && (
        <ul
          id={id}
          ref={list}
          data-testid="failed-workflow-choices"
          aria-labelledby={`${id}-${open}`}
          tabIndex={-1}
          onKeyDown={navigate}
          className="relative max-h-48 space-y-1.5 overflow-y-auto p-1"
        >
          {(open === "retries" ? retries : options).map(choice)}
        </ul>
      )}
      {retry && (
        <p id={`${id}-retry`} className="[overflow-wrap:anywhere]">
          <span data-testid="failed-workflow-retry-description">{retry.label}</span>
          {disabledReason(retry) && <> · {disabledReason(retry)}</>}
        </p>
      )}
      {investigation && disabledReason(investigation) && (
        <p>{standingLine({ ...investigation, label: i18n._("Investigate") })}</p>
      )}
      {failure?.closeDeliveredOffered && (
        <p>{linked
          ? i18n._("This IDE can’t close the run as delivered. End run drops the linked intent.")
          : i18n._("This IDE can’t close the run as delivered. End run stops it without recording delivery.")}</p>
      )}
      <p><RetainedWork /></p>
      {pending && (
        <p role="status" className="sr-only">
          {pending === "ending" ? i18n._("Ending…")
            : pending === investigation?.id ? i18n._("Investigating…")
            : pending === retry?.id ? i18n._("Retrying…") : i18n._("Working…")}
        </p>
      )}
      {error && <p role="alert" data-testid="failed-workflow-error" className="text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
