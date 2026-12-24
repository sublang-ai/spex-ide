// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the Records surface's parts share: the house controls' classes,
// the attached panel's frame, the status inks, and the two copyable
// things it shows — a path, and the one terminal command a failure
// offers.

import { useEffect, useRef, useState, type RefObject } from "react";

import { i18n } from "../i18n.js";
import { SpexCommandError } from "../lib/client.js";
import { revealBridge, revealLabel } from "../lib/records.js";
import { Icon } from "./Icon.js";

/** A control's classes by the house taxonomy (DR-010 §8). */
export const PRIMARY =
  "min-h-7 rounded bg-brand-600 px-3 py-1 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-brand-500 dark:hover:bg-brand-400";
export const SECONDARY =
  "min-h-6 rounded border border-neutral-300 px-1.5 py-0.5 text-xs hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800";
export const LINK =
  "text-xs text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300";
export const FIELD =
  "min-w-0 rounded border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900";

/** An inline task and the heading or row it belongs to share one frame. */
export const ATTACHED_OWNER = "rounded-md border-l-2 border-brand-300 bg-neutral-100/60 dark:border-brand-700 dark:bg-neutral-900/60";

/** The task continues beneath its owner, without another raised card. */
export const ATTACHED_PANEL = "mx-2 mt-2 mb-2 border-t border-neutral-200 pt-3 dark:border-neutral-800";

/* The warm page and attached tint are darker than a white card, so
   light-theme status words take one step darker than the stock amber and
   red to hold WCAG AA (DR-010 §7); dark-theme tones stay as they were. */

/** A needs-you word (DR-010 §8). */
export const ATTENTION_INK = "text-amber-800 dark:text-amber-300";

/** A failed or refused word (DR-010 §8). */
export const ALERT_INK = "text-red-700 dark:text-red-400";

/** The one live note of the surface (DR-010 §7): steps, copies and
 * refusals land here as well as in place. */
export type Note = (text: string) => void;

/** What failed, and the one terminal command that shows or mends it. */
export interface Failure {
  message: string;
  command?: string;
}

/** A refused command as the surface shows it. */
export function failureOf(cause: unknown): Failure {
  const { message } = cause as Error;
  const command = cause instanceof SpexCommandError ? cause.details?.command : undefined;
  return { message, ...(typeof command === "string" ? { command } : {}) };
}

/** Keep the keyboard where the reader was: when the control they last
 * used leaves the page with the state it stood for, focus goes to the
 * part it stood in, never to the document. */
export function useKeepFocus(ref: RefObject<HTMLElement | null>): void {
  const last = useRef<EventTarget | null>(null);
  useEffect(() => {
    const root = ref.current;
    const onFocusIn = (event: FocusEvent) => {
      last.current = event.target;
    };
    root?.addEventListener("focusin", onFocusIn);
    return () => root?.removeEventListener("focusin", onFocusIn);
  }, [ref]);
  useEffect(() => {
    const was = last.current;
    if (!(was instanceof HTMLElement) || was.isConnected || document.activeElement !== document.body) return;
    last.current = null;
    ref.current?.focus({ preventScroll: true });
  });
}

/** Copy to the clipboard, acknowledged in words; a page with no
 * clipboard says so and leaves the text to select. */
function useCopy(text: string, onNote: Note, unavailable: () => string) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  const failed = () => {
    setFallback(true);
    onNote(unavailable());
  };
  const copy = () => {
    const write = navigator.clipboard?.writeText?.(text);
    if (!write) return failed();
    void write
      .then(() => {
        setCopied(true);
        setFallback(false);
        onNote(i18n._("Copied {what}", { what: text }));
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(failed);
  };
  return { copied, fallback, copy };
}

/** A failure in place: its message, then the one command to run in a
 * terminal, which scrolls sideways and copies. */
export function FailureNote({ failure, testId, standing, onNote }: {
  failure: Failure;
  testId: string;
  /** Part of the state, not the answer to an act: read, never announced. */
  standing?: boolean;
  onNote: Note;
}) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-col gap-1">
      <p role={standing ? undefined : "alert"} className={`text-xs [overflow-wrap:anywhere] ${ALERT_INK}`}>{failure.message}</p>
      {failure.command ? <CommandLine command={failure.command} testId={`${testId}-command`} onNote={onNote} /> : null}
    </div>
  );
}

/** One terminal command with its copy control. */
export function CommandLine({ command, testId, onNote }: { command: string; testId: string; onNote: Note }) {
  const { copied, copy } = useCopy(command, onNote, () =>
    i18n._({ id: "Copy unavailable — select the command", comment: "the live note where the page has no clipboard access: the terminal command stands beside the control to select" }));
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-neutral-500">
        {i18n._({ id: "Run this in a terminal, then retry", comment: "above the one terminal command that shows or mends why Git could not reach the records repository" })}
      </span>
      <div className="flex min-w-0 items-center gap-2">
        <code data-testid={testId} tabIndex={0} className="min-w-0 flex-1 overflow-x-auto rounded bg-neutral-100 px-2 py-1 font-mono text-xs whitespace-pre dark:bg-neutral-950">
          {command}
        </code>
        <button type="button" data-testid={`${testId}-copy`} className={`${SECONDARY} shrink-0`}
          aria-label={i18n._({ id: "Copy command", comment: "copy the terminal command beside it" })} onClick={copy}>
          {copied
            ? i18n._({ id: "Copied", comment: "the copy control, just after it copied" })
            : i18n._({ id: "Copy", comment: "copy the command to the clipboard" })}
        </button>
      </div>
    </div>
  );
}

/** What the live note says where no clipboard copies (space-26). */
const copyUnavailable = (): string =>
  i18n._({ id: "Copy unavailable — select the path", comment: "the live note where the page has no clipboard access: the path stands in a field to select" });

/** Reveal in the file manager where the bridge exists, Copy path
 * otherwise (space-26): the copy is acknowledged in words, and a page
 * with no clipboard falls back to a selectable read-only field. */
export function PathControls({
  path,
  testId,
  onNote,
  compact = false,
}: {
  path: string;
  testId: string;
  onNote: Note;
  /** Icon-only forms with their accessible names (DR-041). */
  compact?: boolean;
}) {
  const { copied, fallback, copy } = useCopy(path, onNote, copyUnavailable);
  const [revealFailed, setRevealFailed] = useState(false);
  const reveal = revealBridge();
  const revealName = revealLabel();

  return (
    <span className="flex flex-wrap items-center gap-1">
      {reveal ? (
        <button
          type="button"
          data-testid={`${testId}-reveal`}
          aria-label={revealName}
          title={revealName}
          className={SECONDARY}
          onClick={() => {
            setRevealFailed(false);
            void reveal(path).then((shown) => {
              if (!shown) {
                setRevealFailed(true);
                onNote(i18n._("Couldn't show it in the file manager"));
              }
            });
          }}
        >
          {compact ? <Icon name="folder" className="h-3.5 w-3.5" /> : revealName}
        </button>
      ) : null}
      <button
        type="button"
        data-testid={`${testId}-copy`}
        aria-label={i18n._("Copy path")}
        title={i18n._("Copy path")}
        className={SECONDARY}
        onClick={copy}
      >
        {compact ? (
          <Icon name="copy" className="h-3.5 w-3.5" />
        ) : copied ? (
          i18n._({ id: "Copied", comment: "the copy control, just after it copied" })
        ) : (
          i18n._("Copy path")
        )}
      </button>
      {copied && compact ? (
        <span className="text-xs text-neutral-500">
          {i18n._({ id: "Copied", comment: "the copy control, just after it copied" })}
        </span>
      ) : null}
      {revealFailed ? (
        <span className="text-xs text-neutral-500">
          {i18n._("Couldn't show it in the file manager")}
        </span>
      ) : null}
      {fallback ? (
        <input
          readOnly
          aria-label={i18n._({ id: "Path", comment: "field holding a path to select and copy" })}
          data-testid={`${testId}-field`}
          value={path}
          onFocus={(event) => event.currentTarget.select()}
          className="min-w-0 max-w-full rounded border border-neutral-300 bg-transparent px-1.5 py-0.5 font-mono text-xs dark:border-neutral-700"
        />
      ) : null}
    </span>
  );
}
