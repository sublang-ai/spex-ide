// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The parked-run notice (run-view-128). A question takes its answer
// through the composer. Only a failed run offers recovery. Both share
// End run with the working line and Now (DR-263).

import { useEffect, useRef } from "react";
import type { FailureCause, ParkedRun as ParkedRunSummary } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { failureCardLines, type FailureContext } from "./FailureCard.js";
import { controlBlock, ParkedActions, type ParkedControl } from "./ParkedActions.js";

export function ParkedRun({
  reason,
  command,
  step,
  name,
  linked,
  playbookId,
  state,
  parked,
  cause,
  connected,
  turnActive,
  onControl,
  focusActions,
  aborted = false,
}: {
  /** Which park the run stands in: the failure a recovery answers, or
   * the reply it waits for (run-view-128). */
  reason: "failure" | "question";
  /** The command that started the parked run, where a configured
   * playbook names one; absent when none does (run-view-128). */
  command?: string;
  step?: string;
  name?: FailureContext["name"];
  linked: boolean | undefined;
  /** The run's own playbook id: an identifier belongs in the tooltip, never in the copy
   * (DR-010 §2). */
  playbookId?: string;
  /** The raw state id, which rides the notice's tooltip and never the
   * copy (DR-010 §2). */
  state?: string;
  /** The controls the session summary publishes for this run
   * (core-service-32); absent where that settlement captured none. */
  parked?: ParkedRunSummary;
  /** The cause the runtime attached to the failure, phrased by the
   * catalogue (run-view-147). */
  cause?: FailureCause;
  connected: boolean;
  turnActive: boolean;
  onControl(control: ParkedControl): Promise<void>;
  focusActions?: boolean;
  /** The failure park is the Boss's own stop: the run reads aborted,
   * not failed (run-view-186). */
  aborted?: boolean;
}) {
  const notice = useRef<HTMLElement>(null);
  const failed = reason === "failure";
  const failure = failed && parked?.reason === "failure" ? parked : undefined;
  const blocked = controlBlock(connected, turnActive);
  useEffect(() => {
    if (focusActions && failed) notice.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
  }, [focusActions, failed]);
  const tone = failed && aborted
    ? "border-neutral-300 bg-neutral-50 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
    : failed
    ? "border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
    : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200";

  // The card reports standings in its text. In the notice each reason
  // belongs beside the corresponding choice (run-view-128, -204).
  const lines = failed
    ? failureCardLines(aborted ? { code: "aborted" } : cause, undefined, { command, step, name })
    : undefined;
  const next = lines?.next ? [lines.next] : [];
  if (!failed) next.push(i18n._("Answer below."));
  else if (!failure?.actions.length) next.push(i18n._("Send a message to continue."));

  return (
    <section
      ref={notice}
      aria-label={
        failed ? i18n._("Failed workflow") : i18n._("Workflow waiting for you")
      }
      data-testid="failed-workflow"
      data-reason={reason}
      data-aborted={aborted ? "true" : undefined}
      title={
        [
          playbookId
            ? i18n._({
                id: "playbook: {playbookId}",
                values: { playbookId },
                comment: "tooltip: which workflow the parked run belongs to",
              })
            : undefined,
          state
            ? i18n._({
                id: "state: {state}",
                values: { state },
                comment: "tooltip: the machine state the run stands in",
              })
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ") || undefined
      }
      className={`min-w-0 rounded-md border px-3 py-2 text-sm [overflow-wrap:anywhere] ${tone}`}
    >
      <p data-testid="failed-workflow-what" className="font-medium">
        {lines ? lines.what
          : command
            ? i18n._("The /{command} workflow is waiting for your answer.", { command })
            : i18n._("The workflow is waiting for your answer.")}
      </p>
      {lines?.why && (
        <p data-testid="failed-workflow-why" className="text-neutral-700 dark:text-neutral-300">
          {lines.why}
        </p>
      )}
      {next.length > 0 && (
        <p data-testid="failed-workflow-next" className="text-neutral-600 dark:text-neutral-400">
          {next.join(" · ")}
        </p>
      )}
      <ParkedActions
        failure={failure}
        linked={linked}
        blocked={blocked}
        onControl={async (control) => {
          await onControl(control);
          notice.current?.closest('[data-testid="captain-column"]')?.querySelector("textarea")?.focus();
        }}
      />
    </section>
  );
}
