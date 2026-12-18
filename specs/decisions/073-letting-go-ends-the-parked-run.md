<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-073: Letting Go Ends The Parked Run

## Status

Accepted (2026-09-17); revised (2026-12-17).
Amends [DR-062](062-ending-a-failed-workflow.md), [DR-066](066-every-summons-has-a-door.md), [DR-075](075-a-failure-says-what-and-what-now.md).
Amended by [DR-263](263-controls-for-a-parked-run.md), [DR-264](264-what-needs-attention.md).

## Context

- The owner reported that a `/dev` run parked on the Analyst's question, Drop on its intent recorded the verdict and nothing else, and the next message reached that Analyst as its answer — "it began another playbook in a messy state".
- A run parked on a question is stuck in exactly the way a run parked in its failure state is: nothing moves until the Boss acts, and any ordinary message reaches the parked run as its answer.
- [DR-062](062-ending-a-failed-workflow.md) gave the failure park a door and said a verdict rules on the intent alone, leaving the run to "the conversation's own control".
  That control is the failed-workflow notice, which exists only for the failure state.
  A question park therefore had no control anywhere.
- Dropping such an intent recorded `close … dropped` and changed nothing else.
  The fold then reraised the same question as a session stand-in, the Now band read the dropped text as the session's latest Boss turn, and the only ways out left were prose the Captain had to read as a dismissal, or deleting the whole conversation.
- The defect is the split, not the missing control: a Drop taken on work whose run is parked is one act in the reader's hand and two rulings in the product's.

## Decision

**One ruling ends a parked run and closes its work.**
When an open intent is closed as `dropped` and a run stands parked on the Boss within its turns, the core ends the run through the shell first.
The close must name that run by its recorded identity, so even an older record with no identity cannot turn a plain Drop into an ending.
It records the verdict only after that turn settles with the run ended.
A refusal or a run still parked leaves the intent open and the cause visible.
The client sends one command.
Where no run stands parked, Drop rules on the intent alone.

**The same exit for a question and a failure.**
Where session controls are available, End run applies to either park ([DR-263](263-controls-for-a-parked-run.md)), in the session and on the Dashboard ([DR-264](264-what-needs-attention.md)).
A question takes its answer through the composer.
The run's own recovery choices apply only on a failure ([DR-075](075-a-failure-says-what-and-what-now.md)).

**The fold's rules do not move.**
The ending disposes the run inside a turn, which is already how the fold stops a park from summoning; the verdict closes the intent; History lists it dropped where a turn of it ended finished ([DR-038](038-history-is-done-work.md)).

**What this amends.**
This applies the law of [DR-066](066-every-summons-has-a-door.md) — every summons has a door, and a control is offered and its refusal reported — and amends:

- [DR-062](062-ending-a-failed-workflow.md): dropping interrupted work is the whole ruling rather than a verdict alone, and the run's own control extends from a failed run to any run parked on the Boss; its model-free give-up, the one-ruling gesture and the History tag stand.
- [DR-075](075-a-failure-says-what-and-what-now.md): the parked-run notice stands for a run parked on a question as it does for a run parked in its recoverable failure state.
- [DR-066](066-every-summons-has-a-door.md): ending a parked run from its row rules on the linked intent too.

## Consequences

- No summons outlives the act that was meant to end it: a dropped intent leaves no orphaned park behind it.
- End run can be refused — another device taking the session, a turn starting meanwhile, a shell advertising no ending — and says so where it was taken, the work still owed a ruling.
- The ending appears in the thread as the Boss's own stop line, as [DR-062](062-ending-a-failed-workflow.md) already gives it, so the conversation records that the Boss stopped the run.
- A parked question in a session serving no intent gains an exit that spends no model call, where before only prose could dismiss it.
- End run waits for its turn to settle before announcing the outcome.
