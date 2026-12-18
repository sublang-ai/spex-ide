<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-061: A Run's State Comes From Its Own Frames

## Status

Accepted (2026-09-13).
Amended by [DR-062](062-ending-a-failed-workflow.md), [DR-066](066-every-summons-has-a-door.md), [DR-264](264-what-needs-attention.md).

## Context

- Evidence captured against a real core in the hermetic browser harness showed a workflow parked in its failure state reading a neutral "idle" the moment the turn settled.
- One telemetry topic carries more than one machine.
  The leaf run's park and the Captain shell's own controller states arrive on `playbook.fsm.state` alike, in this order:

  ```text
  playbook.fsm.state  {from:"runFirstPhase", to:"failed",   event:"CODE_FAILED"}
  playbook.fsm.state  {from:"hub",           to:"deciding", event:{type:"BOSS_TURN"}}
  playbook.fsm.state  {from:"deciding",      to:"hub",      event:{type:"xstate.error.actor.0.deciding"}}
  ```

- The interface keeps one scalar for that topic and overwrites it on every report, so once a turn settles the scalar holds the shell's rest state `hub`, which the label table reads as "idle".
  A workflow parked in `failed` therefore reads neutral "idle" at rest, and the interface's failure attention — derived from the same scalar — is dead at rest, leaving only its fallback on the current turn's last error.
  A later ordinary turn that succeeds then drops that fallback while the run view still stands its failed-workflow notice: one parked workflow, two surfaces, opposite answers.
- The pending question never drifted, because it is not read from the scalar: the interface latches the question and lets only the parked machine's own departure clear it, the Captain's reports after the park passing it by.
- The core's fold is already right on both counts and this decision leaves it untouched: it reads the question from telemetry under the rule that another machine's state report, the Captain's own included, leaves the question standing, and it reads failure from `runtime_error` records rather than from any state scalar.
- The frames already hold the answer the scalar cannot give.
  They separate each run, and the deepest frame standing in the failure state is the leaf that failed — which is why the notice reads true today while the chip beside it does not.

## Decision

- The interface reads a leaf run's state from that run's own machine frames, never from the session's last reported state.
  That scalar keeps exactly the meaning it has — the last state the record stream reported, whichever machine reported it — and answers no question about the leaf.
- The chip's failure tone comes from the run's frames, as its waiting tone already comes from the derived pending question.
  At rest, a run standing parked in its failure state makes the chip read the failure label in red and carry that run's own state in its tooltip, a reply owed the Boss still speaking first as it does today.
  Every other label stands, the during-turn "working" and "deciding" voices included, and the tooltip carries a raw id and never a phrase.
- The run's frames establish its failure.
  While the core runs a recovery for that run, the shared fold sets its failure aside for attention ([DR-264](264-what-needs-attention.md)).
  The last turn's error keeps covering failures that parked no machine, and the quieter historical mark for a failure that no longer summons is untouched.
- The project palette reads the core's one published attention fold rather than deriving a count of its own; a run's frames still answer for its state inside that fold ([DR-066](066-every-summons-has-a-door.md)).
- The frames the parked-run notice reads ([DR-075](075-a-failure-says-what-and-what-now.md)) also drive the state chip.

## Consequences

- The chip and the notice agree on which workflow is parked.
- The Dashboard badge, sidebar mark and tab dot share the ledger's attention result ([DR-062](062-ending-a-failed-workflow.md), [DR-264](264-what-needs-attention.md)).
- Asking the Captain a question leaves an unresolved failure and its controls in place.
- Whatever else the interface wants to know about a leaf run has one place to ask, and the scalar's remaining duty is the chip's during-turn voice.
- The rule costs one derivation over frames the fold already keeps; no record or protocol changes.
