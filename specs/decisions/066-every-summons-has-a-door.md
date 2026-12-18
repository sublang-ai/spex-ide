<!--
SPDX-License-Identifier: Apache-2.0
SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>
-->

# DR-066: Every summons has a door

## Status

Accepted (2026-09-15).
Amends [DR-009](009-at-hand-interaction.md), [DR-010](010-interface-craft.md), [DR-029](029-session-history-home.md), [DR-035](035-intent-ledger.md), [DR-061](061-run-state-from-frames.md), [DR-062](062-ending-a-failed-workflow.md).
Amended by [DR-073](073-letting-go-ends-the-parked-run.md), [DR-098](098-live-tool-approvals.md), [DR-264](264-what-needs-attention.md).

## Context

The Dashboard summoned the reader with "turn to review" on sessions whose turns had finished before this client ever saw them — synced from another device, or written into the shared session store by the playbook CLI.
That entry clears when the session's last-viewed marker passes the turn, and exactly one place in the product advanced that marker: the record-stream handler, on a `turn_finished` record arriving live while that session was the shown one.
No such record ever arrives for a turn that finished elsewhere.
Opening the session, reading it, and closing it changed nothing; no control anywhere said "I have read this".
The summons was permanent.

The label compounded it.
"turn to review" names a band and an activity, not a state, and asks for an act no control performed.

The defect is not the label and not the dot.
It is that Spex attached the clearing act to the session's *runtime* rather than to the summons, so the act inherited every condition the runtime carries — being live, being continuable, being owned by this host, being watched at the instant a turn ended.
`finish` is the one kind built the other way: Confirm and Drop ride the row and read no session state, which is why that kind has never had this failure.

An audit of every kind found the same shape elsewhere.
A `permission` entry could never be answered at all: no command answers a permission request, no pane offers a control, and the product states the policy outright — Spex answers no permission request, so the agent's own default decides.
The interface asked for a decision it could not accept, counted it in the badge, and carried it to the dock.
A stand-in failure ignored the parked rule the specs already stated for it, clearing on any later turn.
And a project whose stored state refuses writes raises entries whose every act — a verdict, a marker — the store refuses.

## Decision

**No summons without a door.**
Every attention entry names the next available act or opens the session at the reason it cannot proceed.
Verdicts and marking a turn reviewed act on the row.
A parked run's available actions also work there, with a reply or free-form follow-up going through the conversation's composer ([DR-264](264-what-needs-attention.md)).
The interface reports a refusal where the reader acted and keeps the entry until its condition changes.

The fold raises only the kinds with such a path:

- recorded `permission` telemetry is not raised: no control answers a recorded request.
  The request stays visible where it is true — as a line in the asking player's pane, saying that the agent's own default decided.
  A live native approval request, which a control does answer, summons through the approval inbox's own ephemeral attention ([DR-098](098-live-tool-approvals.md)), outside this fold.
- a project whose stored state refuses writes raises nothing: its conditions stand as storage diagnostics, where the repair is — exactly as a session whose project holds no local binding already does.

**The marker means the reader saw it.**
A session's last-viewed marker records the greatest *ended* turn of that session the reader has had in front of them — nothing about the runtime, the lease, or which host can continue it.
It is a standing condition, not an event: while the workspace shows a session with its transcript loaded, that session's greatest ended turn is viewed, however the reader arrived and whether or not this core could continue the conversation.
Stating it as a standing condition is what makes it survive a refusal — a one-shot write lost to a Space operation would never retry, because the tab is already shown.
The core refuses a marker naming a turn that has not ended, so no client can suppress the next summons by naming a turn in flight.

A glance clears it.
Requiring a scroll would make the marker a claim about comprehension it cannot honestly make, and would break for a transcript shorter than its pane.

This does not contradict [DR-065](065-repairs-the-reader-answers.md).
Opening a conversation is a gesture taken *on that conversation*: it has a subject, it is the reader's own act, and the next finished turn undoes it.
A list drawing a row is none of those, and still settles nothing.

**The corollary, so this cannot recur.**
A spec item naming an entry's clearing condition names the act that produces it.
That single sentence is the whole defect: the specs said the marker advances, and no item anywhere said who advances it.

**Amended decisions.**

- [DR-035](035-intent-ledger.md): `permission` leaves the attention fold and the interrupted-intent states, the last-viewed marker's meaning is fixed with the act that produces it named, and a project whose stored state refuses writes raises no entry; the two bands, the fold's determinism and every other contract stand.
  DR-035 already decided that a glance clears the finished-turn summons — "cleared as today — viewing for the finished chat turn" — so marking on showing restores that decision.
- [DR-010](010-interface-craft.md) gains a principle: every summons has a door.
- [DR-062](062-ending-a-failed-workflow.md): the same conditions govern the verdict on an interrupted intent in the conversation and on its Dashboard row.
- [DR-029](029-session-history-home.md): a session's status mark speaks its entry's own kind, in four word sets rather than two.
- [DR-009](009-at-hand-interaction.md): clearing a summons no longer requires switching surface, because the act that clears it is on its row.
- [DR-061](061-run-state-from-frames.md): the project palette reads the one published fold instead of deriving a count of its own; a run's frames still answer for its state, inside that fold.

## Consequences

- The protocol's attention-entry kinds narrow to question, failure, finish, and review, and a failure publishes whether it parked a run so its row can name the next step honestly; the protocol version rises.
- Recorded permission telemetry summons nobody; a live native approval request is answered from the approval inbox ([DR-098](098-live-tool-approvals.md)).
- The marker lives in the shared Spex home, so one device clearing an unread turn clears it on every device. That is correct for a shared ledger, and worth stating because it is invisible.
- A Space sync resets the markers of every session whose stored history changed, which can raise a burst of unread-turn rows. Each is one click, and a bulk control is deliberately declined: at most one such entry stands per project.
- End run on a row linked to an open intent ends that run and records the verdict together, or is refused with its cause ([DR-073](073-letting-go-ends-the-parked-run.md)).
- A verdict independent of a parked run stays available on the row and in the session even when the core cannot continue the conversation.
  Where a linked run must end first, a blocked ending also blocks its verdict ([DR-073](073-letting-go-ends-the-parked-run.md), [DR-264](264-what-needs-attention.md)).
