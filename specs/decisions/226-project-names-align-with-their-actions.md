<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-226: Project Names Align with Their Actions

## Status

Accepted (2026-11-08) under the owner's design delegation; revised (2026-12-24).
Amends [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-209](209-a-project-row-with-one-menu.md).
Amended by [DR-275](275-records-in-the-readers-git-repository.md).

## Context

The owner reviewed the records page's rows.
A project name followed by metadata forms a taller block than its opening action, so centering the action against that block places it below the name.
A code glyph alone on the metadata line leaves its meaning behind a tooltip, and the owner asked what it meant.

## Decision

- Amends [DR-172](172-surfaces-a-fresh-user-reads.md) in code-location presentation and [DR-209](209-a-project-row-with-one-menu.md) in project-row alignment.
- A row of the Records surface aligns its project name and action group within matching 28-pixel leading frames, with secondary metadata beneath the name at the same leading edge.
  At narrow widths the action group wraps within the row.
- Configured code reads as the secondary caption "Code: <where>", retaining the same phrase in its tooltip and the existing omission below 28rem.

## Consequences

The project name and opening action share one visual line while metadata can vary in height.
The code location is readable without interpreting a glyph or hovering it.
Browser verification includes a long-named project not on this computer, rows with other metadata, and narrow reflow.
