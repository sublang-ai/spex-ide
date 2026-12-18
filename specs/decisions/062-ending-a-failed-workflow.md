<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-062: Ending a Failed Workflow

## Status

Accepted (2026-09-13).
Amends [DR-035](035-intent-ledger.md), [DR-061](061-run-state-from-frames.md).
Amended by [DR-066](066-every-summons-has-a-door.md), [DR-073](073-letting-go-ends-the-parked-run.md), [DR-074](074-a-parked-run-survives.md), [DR-075](075-a-failure-says-what-and-what-now.md), [DR-088](088-playbook-17-slc-0-12-cligent-0-27-adoption.md), [DR-263](263-controls-for-a-parked-run.md), [DR-264](264-what-needs-attention.md).

## Context

The first failed-workflow notice gave a parked workflow a Retry and said it would stop being a request and start being a call once Playbook advertised its runtime actions to hosts.
The shell also offers a give-up that spends no model call.

Retry answers "make it work".
Nothing answered "I am letting this go".
A Boss whose retry keeps failing could type prose and hope the Captain read it as a stop request, or delete the session with its whole conversation — and when the failure is a refused model call, as a refused adjudication once was, prose fails the same way the workflow did.

Attention meanwhile disagrees with itself.
The notice, the state chip and the project palette read the run's own frames and keep summoning while it stands parked [[run-view-59](../packages/run-view.md#run-view-59)].
The core's ledger stands the Dashboard badge, the sidebar mark and the tab dot down as soon as any later Boss turn starts [[dashboard-10](../packages/dashboard.md#dashboard-10)].
One unrelated message therefore makes the interface half-forget a failure nothing has resolved.

That rule is not careless: until now it was the only thing that could clear a failure at all.
Without an exit, holding the summons would have meant holding it forever, which is why the exit and the rule have to change together.

## Decision

- The notice offers the run's own recovery choices ([DR-075](075-a-failure-says-what-and-what-now.md)) and a confirmed End run ([DR-263](263-controls-for-a-parked-run.md)).
- Recovery selects a specific advertised action directly, without asking a model to interpret a request.
  Where the run advertises none, none is offered.
- End run uses the shell's model-free give-up, so the exit works even when the provider failed.
  Where the run serves an open intent this also takes its dropped verdict in one gesture ([DR-073](073-letting-go-ends-the-parked-run.md)).
- A parked failure needs attention until the run leaves that state, except during its own recovery ([DR-264](264-what-needs-attention.md)).
  An unrelated Boss turn leaves it unresolved.
- A failure that parked no run keeps the rule it has: nothing is stuck, so moving on is acknowledgment.
- The run's ending clears its failure without a separate dismissal record.
- The run's machine card keeps its failure emphasis and its History row keeps the dropped tag it already has ([DR-038](038-history-is-done-work.md)): the work did fail, and the record says so after the summons stops.
- Amends [DR-061](061-run-state-from-frames.md): the ledger holds a parked failure on the terms the frames do, closing the divergence that record left; reading a leaf's state from its own frames stands.
- Amends [DR-035](035-intent-ledger.md): a later Boss turn no longer clears a failure that parked a run; the verdict acts, the two-band queue, and every other fold contract stand.

## Consequences

- Selecting recovery and ending the run both work without a model interpreting prose.
- An ended run cannot resume because Playbook clears its retained generation.
  Starting the command again starts a new run.
- Where no intent was bound, the conversation and the run's history alone record what happened.
- A session with an uncertain turn shows the interrupted-turn controls only without an external writer [[run-view-110](../packages/run-view.md#run-view-110)].
  Restore comes first, and Discard stands only where nothing was recorded ([DR-088](088-playbook-17-slc-0-12-cligent-0-27-adoption.md)).
