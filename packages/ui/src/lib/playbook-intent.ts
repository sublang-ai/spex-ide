// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A playbook's intent as the reader reads it (localization-4). The
// default playbooks are written in English, each registry entry
// carrying its intent; the catalog holds each of those intents as a
// message keyed by that English text, byte for byte, so the intent
// itself is the lookup, and a release that rewords one adds a key. Any
// other intent — a team's own playbook's — is the team's words and
// renders as given.
//
// Every surface that shows a playbook's intent — the quick-start card,
// the slash menu, the project's Playbooks tab — reads it through
// `playbookIntent`.
//
// Each key is written twice, as the table's key and inside its
// `i18n._` call, because the extractor reads only a literal. The
// localization test reads the installed Playbook's registry entries
// and the words of the published packages that differ from them, so a
// Playbook whose intent moved fails the suite rather than falling back
// to English unnoticed.

import { i18n } from "../i18n.js";

const CODE_INTENT = "implement and verify a coding request directly or through an intent record, then obtain one review of the requested scope and all phase commits";
const REVIEW_INTENT = "assess committed changes against the requested intent, criteria, required checks and intended use";

const DEFAULT_INTENTS: ReadonlyMap<string, () => string> = new Map([
  [
    CODE_INTENT,
    () =>
      i18n._({
        id: "implement and verify a coding request directly or through an intent record, then obtain one review of the requested scope and all phase commits",
        comment: "the default /code playbook's intent, as its registry entry states it",
      }),
  ],
  [
    REVIEW_INTENT,
    () =>
      i18n._({
        id: "assess committed changes against the requested intent, criteria, required checks and intended use",
        comment: "the default /review playbook's intent, as its registry entry states it",
      }),
  ],
  [
    "synthesize independent Coder and Reviewer proposals into one design commit and review it against the topic and any stated use",
    () =>
      i18n._({
        id: "synthesize independent Coder and Reviewer proposals into one design commit and review it against the topic and any stated use",
        comment: "the default /decide playbook's intent, as its registry entry states it",
      }),
  ],
  [
    "carry a development request through any needed design decision, an intent record, verified implementation and review, then merge through a pull request by default unless Boss asks for local work or the repository has no remote",
    () =>
      i18n._({
        id: "carry a development request through any needed design decision, an intent record, verified implementation and review, then merge through a pull request by default unless Boss asks for local work or the repository has no remote",
        comment: "the default /dev playbook's intent, as its registry entry states it",
      }),
  ],
  [
    "carry a development request through any needed design decision, verified implementation and review, then merge through a pull request by default unless Boss asks for local work or the repository has no remote",
    () =>
      i18n._({
        id: "carry a development request through any needed design decision, verified implementation and review, then merge through a pull request by default unless Boss asks for local work or the repository has no remote",
        comment: "the default /dev playbook's intent, as sublang/dev 1.0.0 states it",
      }),
  ],
  [
    "confirm the pull-request destination and check out a new branch for the issue or request at the current commit, preserving local changes",
    () =>
      i18n._({
        id: "confirm the pull-request destination and check out a new branch for the issue or request at the current commit, preserving local changes",
        comment: "the default /branch playbook's intent, as its registry entry states it",
      }),
  ],
  [
    "verify the delivery destination and create a new branch or confirm explicit continuation on the named current branch, preserving local changes",
    () =>
      i18n._({
        id: "verify the delivery destination and create a new branch or confirm explicit continuation on the named current branch, preserving local changes",
        comment: "the default /branch playbook's intent, as sublang/branch 1.0.0 states it",
      }),
  ],
  [
    "publish a branch head with clean independent review and passing verification for the full proposed delivery, wait for its pull request checks, repair actionable failures through code, and merge it",
    () =>
      i18n._({
        id: "publish a branch head with clean independent review and passing verification for the full proposed delivery, wait for its pull request checks, repair actionable failures through code, and merge it",
        comment:
          "the default /pr playbook's intent, as its registry entry states it; `code` is the /code playbook",
      }),
  ],
  [
    "inspect supplied material or a running web interface and explain observed evidence without changing the repository",
    () =>
      i18n._({
        id: "inspect supplied material or a running web interface and explain observed evidence without changing the repository",
        comment: "the default /inspect playbook's intent, as its registry entry states it",
      }),
  ],
]);

/** A playbook's intent in the interface language: a default
 * playbook's from the catalog, any other as its registry entry gives it. */
export function playbookIntent(intent: string): string;
export function playbookIntent(intent: string | null): string | null;
export function playbookIntent(intent: string | null): string | null {
  if (intent === null) return null;
  const phrase = DEFAULT_INTENTS.get(intent);
  return phrase ? phrase() : intent;
}

/** Abbreviate only a default playbook's intent under its own command. */
export function playbookIntentPreview(command: string, intent: string): string {
  if (command === "code" && intent === CODE_INTENT) return i18n._("build and review step by step");
  if (command === "review" && intent === REVIEW_INTENT) return i18n._("review committed changes");
  return playbookIntent(intent);
}
