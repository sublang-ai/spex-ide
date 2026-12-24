<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-209: A Project Row with One Menu

## Status

Accepted (2026-11-02) after the owner approved the project-row refinement and directed delivery; revised (2026-12-24).
Amends [DR-041](041-chrome-that-fits.md), [DR-172](172-surfaces-a-fresh-user-reads.md).
Amended by [DR-226](226-project-names-align-with-their-actions.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-275](275-records-in-the-readers-git-repository.md).

## Context

- A project row offered Show and an overflow, beside a count with no noun.
  Their wording and separate triggers made the jobs of opening, syncing and managing records hard to distinguish.
- The records repository stores a project's records, never its code: code is on the person's own Git host, or only in a folder.
- The owner requested consistency with the containing page and the app's shared components.

## Decision

- Amends [DR-172](172-surfaces-a-fresh-user-reads.md) in the row vocabulary and actions.
- Keep the compact, flat project row and the existing type, spacing, button, menu, focus, theme and attached-panel grammar.
- The direct action reads Open project, opening the project on this computer; one More overflow holds every secondary action, and the project palette uses that same overflow idiom.
- The records status names its counted object: 1 record to sync or the plural count.
- Amends [DR-041](041-chrome-that-fits.md): standing phrases and code locations retain their informative wording outside the fourteen-character action-label budget and fit within the row's width.

## Consequences

- The Records row and project palette expose one secondary menu.
- A project's recorded code address follows its folder's `origin` at the next sync; no separate linking operation is introduced.
