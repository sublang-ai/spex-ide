<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-263: Controls for a Parked Run

## Status

Accepted (2026-12-14), revised (2026-12-17).
Amends [DR-038](038-history-is-done-work.md), [DR-041](041-chrome-that-fits.md), [DR-062](062-ending-a-failed-workflow.md), [DR-069](069-key-phrases-not-sentences.md), [DR-073](073-letting-go-ends-the-parked-run.md), [DR-074](074-a-parked-run-survives.md), [DR-075](075-a-failure-says-what-and-what-now.md), [DR-117](117-the-earlier-steps-fold-behind-one-control.md).

## Context

Playbook's label explains exactly what a recovery will do, but a sentence on a small button is hard to recognize or read.
A retry can resume a saved result or restore the repository, and a run can offer more than one.
“Drop” names a ledger verdict even when the immediate consequence is ending a run.
A Captain's suggestion to investigate does not establish that the shell can perform it.

## Decision

### Show the next action with its consequences

Name the playbook and failed step in ordinary words.
Give the cause in one plain sentence from the shared catalogue, a narrow exception to [DR-069](069-key-phrases-not-sentences.md).
Keep an outside remedy only when it names something the reader can do.
Remove “Report it” because Spex provides no reporting action.

Use one row of equal-size buttons in the session notice and on the Dashboard.
Keep Retry first and primary, including when space is tight ([DR-041](041-chrome-that-fits.md)).
An advertised Investigate follows, then More options and End run.
Without a retry, leave the row without a primary action to avoid recommending investigation or an exit.
Show only advertised recovery and investigation choices, keeping disabled actions visible with their reasons.

- A single retry shows its full advertised explanation below the row.
- Several retries open a choice under “Retry…” with each explanation in full.
- More options holds every other recovery under its own label, including reconciliation, abandonment and the earlier steps of [DR-117](117-the-earlier-steps-fold-behind-one-control.md).
- Abandonment of an unresolved attempt ends the engagement without a ledger verdict.
  Keep its advertised label and confirm that consequence inline ([DR-010](010-interface-craft.md)).

Each selection names the advertised action for that run ([DR-074](074-a-parked-run-survives.md), [DR-075](075-a-failure-says-what-and-what-now.md)).
The thread preserves “Stop /dev” where it is the runtime's stored Boss turn, so the conversation still matches its replay record.

### Distinguish investigation, ending and judgment

Investigate appears only when the shell advertises a read-only investigation for the identified failed run.
It uses a model and returns a diagnosis in the conversation.
It leaves the run waiting for a decision.
A question still takes its answer through the composer.

In controls, confirmations and explanatory text, call the shell's model-free give-up “End run” ([DR-062](062-ending-a-failed-workflow.md), [DR-073](073-letting-go-ends-the-parked-run.md)).
Say beside it that the commits, branch and conversation stay.
Ending a run neither closes an open pull request nor cancels requested auto-merge, so the pull request may still merge.
Confirm inline that the run cannot resume and that any linked open intent will close as dropped.
Keep “Drop” for a verdict alone ([DR-038](038-history-is-done-work.md)).

Playbook 21 can separately offer `close-delivered` after proving delivery.
Decline that action in the IDE.
Only when the shell reports it ready, explain its absence beside the failed run's controls as an exception to [DR-069](069-key-phrases-not-sentences.md).
The shell can settle a run as delivered, but that would not supply the Boss's verdict on a linked intent ([DR-038](038-history-is-done-work.md)).
End run still drops a linked open intent.

## Consequences

A failed provider can prevent diagnosis without taking away the exit.
Ending a run still takes one ruling, with a refusal leaving the work open.
Neither a commit nor a Captain message establishes delivery ([DR-262](262-qualify-playbook-21-before-adoption.md)).
