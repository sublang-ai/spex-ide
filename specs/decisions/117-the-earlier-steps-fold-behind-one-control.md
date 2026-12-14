<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-117: The Earlier Steps Fold Behind One Control

## Status

Accepted (2026-10-11).
Amends [DR-075](075-a-failure-says-what-and-what-now.md).
Amended by [DR-263](263-controls-for-a-parked-run.md).

## Context

- At the 2026-10-11 workshop, after the core restarted under a running `/shape`, the notice drew one Retry, six "Resume from: …" controls and Drop, each label ellipsed at its control's width.
- Retry was the right act and stood first, but six resumes reading alike asked a participant to understand the machine before continuing.
- Playbook advertises a resume, `jump:<stateId>`, for every earlier step the parked run can re-enter, labelled with that step's description, so their count follows the machine rather than the failure.

## Decision

- The notice groups every earlier step behind a single secondary control, shared with the other options in [DR-263](263-controls-for-a-parked-run.md).
- Playbook's `jump:` verb identifies a resume, independent of its label.
- One gesture reveals the steps in place in advertised order.
  Each remains a separate choice with its full label wrapped and its standing visible ([DR-075](075-a-failure-says-what-and-what-now.md)).
  The list scrolls within its bounds.

## Consequences

- The notice reads at a glance: the failure's own act and the way out, the rarer entry points a gesture away.
- A longer machine adds rows to a scrolling list rather than controls to the row, so the notice fits its pane's floor however many steps a run can re-enter.
- A step's wording can change without moving it to another group.
