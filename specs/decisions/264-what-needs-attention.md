<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-264: What Needs Attention

## Status

Accepted (2026-12-14).
Amends [DR-035](035-intent-ledger.md), [DR-041](041-chrome-that-fits.md), [DR-047](047-explicit-session-recovery.md), [DR-061](061-run-state-from-frames.md), [DR-062](062-ending-a-failed-workflow.md), [DR-066](066-every-summons-has-a-door.md), [DR-073](073-letting-go-ends-the-parked-run.md), [DR-075](075-a-failure-says-what-and-what-now.md), [DR-119](119-an-answer-continues-its-intent.md), [DR-160](160-the-captain-dispatches-in-plain-sight.md).

## Context

A long opening request can fill the description of a Dashboard entry without telling the reader what needs an answer.
A narrow row can lose the project and age.
While a retry runs, the last failed step may still be the latest state the runtime has reported.

## Decision

### Lead with the interruption

For both linked intents and conversations standing in for them, show the Captain's relay of the pending question ([DR-085](085-boss-talks-through-captain.md)) or the recorded failure's plain cause in at most two lines.
Where that evidence is missing, name the next act.
Show the bounded work title on every interrupted card and include it in the accessible name ([DR-035](035-intent-ledger.md), [DR-119](119-an-answer-continues-its-intent.md)).
A reply or control turn continues the same work and never replaces its title.
Keep the project, known playbook, reason and waiting time visible even at the narrowest width ([DR-041](041-chrome-that-fits.md)).

Offer the session's available controls directly on the entry ([DR-066](066-every-summons-has-a-door.md), [DR-073](073-letting-go-ends-the-parked-run.md), [DR-263](263-controls-for-a-parked-run.md)).
Reply focuses the composer and Investigate opens the conversation for the diagnosis.
Opening the entry itself still goes to the relevant place in the conversation.
Finished work and unread turns keep their titles and verdict or review actions.

### Count only work waiting for a person

From the core's acceptance of a recovery for a particular failed run through settlement, set aside that run's failure in the shared attention calculation ([DR-061](061-run-state-from-frames.md), [DR-062](062-ending-a-failed-workflow.md)).
The work is running unless another interruption stands.
A refusal, an investigation or an unrelated turn leaves the failure in place.
At settlement a surviving failure keeps its age and a fresh failure starts its own.

A cut-off retry can leave both an uncertain turn and a parked run ([DR-047](047-explicit-session-recovery.md), [DR-075](075-a-failure-says-what-and-what-now.md)).
An external writer takes precedence, with the entry identifying the ownership restriction.
Otherwise uncertainty directs the reader to Restore or permitted Discard in the session, ahead of any parked actions.
If neither applies and the session is history-only, show the core's reason and open the session at that notice.
In each case, withhold parked actions on the card and in Now.
Only work with no attributed park offers Drop as an independent ledger verdict.
An uncertain turn reads “interrupted” in Now.
This describes the conversation's recovery boundary, outside the run and step vocabulary of [DR-160](160-the-captain-dispatches-in-plain-sight.md).
The current conversation already includes that case under [DR-077](077-up-next-is-a-committed-queue.md).

## Consequences

The Dashboard, Running band and badges agree even before the recovered step reports a transition.
No dismissal is stored and no question is answered by opening a card.
