// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the spec view hands to a terminal or to an agent about guards
// (DR-273): text to select or copy and nothing else. The view runs no
// command, fills no composer and sends nothing.

import { useId, useState, type ReactNode } from "react";

import { i18n } from "../i18n.js";
import { Icon } from "./Icon.js";

/** The host's clipboard: what it last copied or failed to copy, and
 * the copy itself, `said` naming long text in the announcement. */
export interface Clipboard {
  copied?: string;
  copyFailed?: string;
  onCopy?: (text: string, said?: string) => void;
}

/** A control that copies `text` and acknowledges in words. */
export function CopyControl({
  text,
  label,
  said,
  testId,
  clipboard,
}: {
  text: string;
  /** The control's accessible name. */
  label: string;
  said?: string;
  testId: string;
  clipboard: Clipboard;
}) {
  const { copied, copyFailed, onCopy } = clipboard;
  if (!onCopy) return null;
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      onClick={() => onCopy(text, said)}
      className="shrink-0 rounded-md border border-neutral-300 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
    >
      {copied === text
        ? i18n._({ id: "Copied ✓", comment: "the copy control, just after it copied" })
        : copyFailed === text
          ? i18n._({ id: "Copy failed", comment: "the command could not be copied" })
          : i18n._({ id: "Copy", comment: "copy the command to the clipboard" })}
    </button>
  );
}

/** One request to give an agent. */
export interface GuardRequest {
  key: "suggest" | "draft" | "resume" | "explain";
  title: string;
  text: string;
}

/** Suggest rules worth guarding, in the project named. */
export function suggestRequest(project: string): GuardRequest {
  return {
    key: "suggest",
    title: i18n._({ id: "Suggest rules to guard", comment: "title of a request to copy to an agent" }),
    text: i18n._({
      id: "Suggest the rules most worth guarding in the project {project}, with the guard-candidates skill. Change no file. If you do not have that skill, say so and stop.",
      values: { project },
      comment: "a request a person copies to an agent; guard-candidates is a skill's name and stays as it is",
    }),
  };
}

/** Draft a guard for one rule, by its ID and file. */
export function draftRequest(rule: string, file: string): GuardRequest {
  return {
    key: "draft",
    title: i18n._({ id: "Draft a guard for this rule", comment: "title of a request to copy to an agent" }),
    text: i18n._({
      id: "Draft a guard for the rule {rule} in {file}, with the guard skill. Leave the approval to me. If you do not have that skill, say so and stop.",
      values: { rule, file },
      comment: "a request a person copies to an agent; `guard skill` is the skill named guard, whose name stays as it is",
    }),
  };
}

/** Take up one guard again. */
export function resumeRequest(guard: string): GuardRequest {
  return {
    key: "resume",
    title: i18n._({ id: "Resume this guard", comment: "title of a request to copy to an agent" }),
    text: i18n._({
      id: "Resume guard {guard}, with the guard skill. Leave the approval to me. If you do not have that skill, say so and stop.",
      values: { guard },
      comment: "a request a person copies to an agent; `guard skill` is the skill named guard, whose name stays as it is",
    }),
  };
}

/** Explain what a check of one guard printed. */
export function explainRequest(guard: string): GuardRequest {
  return {
    key: "explain",
    title: i18n._({ id: "Explain a check's result; paste the result after it", comment: "title of a request to copy to an agent: the person adds what spex verify printed" }),
    text: i18n._({
      id: "Explain this result for guard {guard} against its rule and cases. Distinguish what Spex established from your diagnosis. Do not rerun the check or change the project.",
      values: { guard },
      comment: "a request a person copies to an agent, pasting a check's printed result after it",
    }),
  };
}

/** Requests behind one disclosure, closed at first; each opens as
 * selectable text with its Copy control (spec-view-82, spec-view-83). */
export function GuardRequests({
  title,
  requests,
  testId,
  clipboard,
}: {
  title: string;
  requests: readonly GuardRequest[];
  testId: string;
  clipboard: Clipboard;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div data-testid={testId} className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
      <button
        type="button"
        data-testid={`${testId}-toggle`}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen(!open)}
        className="flex items-start gap-1 self-start rounded text-left text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
      >
        <Icon
          name="caretDown"
          className={`mt-0.5 h-3 w-3 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`}
        />
        {title}
      </button>
      {open ? (
        <div id={panel} className="ml-4 flex flex-col gap-2 py-0.5">
          {requests.map((request) => (
            <div key={request.key} className="flex flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-neutral-500">{request.title}</span>
                <CopyControl
                  text={request.text}
                  label={i18n._("Copy request: {title}", { title: request.title })}
                  said={request.title}
                  testId={`${testId}-copy-${request.key}`}
                  clipboard={clipboard}
                />
              </span>
              <p
                data-testid={`${testId}-text-${request.key}`}
                className="select-text [overflow-wrap:anywhere]"
              >
                {request.text}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
