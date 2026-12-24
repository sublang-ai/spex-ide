<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-064: A Remote Failure Claims Only What the Host Said

## Status

Accepted (2026-09-14) on the owner's report of a private repository reported as absent; revised (2026-12-24).
Amends [DR-057](057-space-surface.md).
Amended by [DR-103](103-the-home-and-its-groups.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-275](275-records-in-the-readers-git-repository.md).

## Context

A host that answers "not found" has not said the repository is absent.
GitHub returns that answer both for a repository that does not exist and for a private one the presented identity cannot see, so that no one can test private names by asking.
A filesystem remote is as ambiguous: an unreadable directory, an unreadable repository, a missing path and a directory that is no repository answer alike.

The app nevertheless reported "No repository at <URL>", told the reader to check the URL or create the repository, and marked the stop unretryable.
Every part of that is an invention: it converts silence about a cause into a claim about the world, recommends the remedy for the less likely cause, and withdraws the control for the more likely one.

Reporting less than the host said is one failure; reporting more than the app may is another.
A URL bearing a bare token was accepted, written to the repository's configuration, and printed into the interface and its live region.

A host's content-size limit is a server decision before the branch is updated, unrelated to the reader's access.
A generic pre-receive decline says neither, and quoting the host's trailer can hide the only useful cause.

What the app can say without probing is read from the URL it already holds, such as that a local remote answers by its folder's permissions.

Asking the GitHub CLI instead would answer a different question.
It reports whether an account is signed in, which stays true when the signed-in account is the wrong one, when a token lacks a scope, and when an organization has not authorized it — every case that produces this failure — and it says nothing at all about an SSH remote.

## Decision

- Amends [DR-057](057-space-surface.md) §"A sync run by the core": the app stores no credential for a remote and prompts for none, and a failure says what the answer meant.
- A transport failure states what the answer supports and no more; where an answer cannot distinguish absence from denied access, the report names both and claims neither.
- A stop whose remedy lies outside the app is retryable, because no event tells the app that a key, an account or a permission changed.
- Where the way forward is a terminal command, the report shows it beside the cause, for the reader to copy.
- An explicit content-size rejection is a cause of its own: it claims no lost permission, and it says that the selected records were not sent, naming only the size cause and the limit the host stated where every such statement agrees.
  It is recognized only from an entire rejection sentence, never from a file name, an address, a commit subject or a bare hook decline, and a limit is never presented as an available quota.
  Retry repeats the same send and never discards history or changes the host's limit.
- A remote that is a local path names the folder's permissions rather than an account.
- The app consults no second tool to explain a transport failure: the transport it already ran is the only thing that answered the question asked.
- A report prints a remote URL only with its embedded user removed, and a URL embedding a credential in any form is refused.
- A package registry's refusal is shown in its own words under its display name, with the next action its cause supports.
- A host-shaped answer that reaches no rule is classified as the host's error, not shown as the tool's own words.

### Considered and declined

- asking the GitHub CLI who is signed in: true in every failing case, silent for SSH, and a second tool inside a transport path [DR-057](057-space-surface.md) scoped to Git;
- asking a forge API whether the repository exists: the identity that was refused gets the same answer, and it would build the existence oracle the host's ambiguity exists to prevent;
- naming the cause as denied access: the opposite invention, equally unsupported;
- renaming the stop's internal cause: no reader sees it, and the claim to the reader belongs in the message.

## Consequences

- `space.md`: the failure table's rows state only supported causes with Retry, and remote validation refuses every credential form.
- Failures that reached no rule and were shown as raw tool output are classified, so their reports change.
- No new command, no new state, and no new dependency: every fact reported is read from the URL and the answer already in hand.
