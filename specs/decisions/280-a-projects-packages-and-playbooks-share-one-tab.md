<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-280: A Project's Packages and Playbooks Share One Tab

## Status

Accepted (2026-12-27).
Amends [DR-011](011-project-workspace.md), [DR-015](015-reference-content.md), [DR-058](058-chat-assisted-playbook-authoring.md), [DR-059](059-issue-delivery-through-dev.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-274](274-the-skills-in-agents-folders-are-shown.md).

## Context

Installing a package changes what a project can run.
To see that change or trace a playbook back to its package, readers had to switch between two tabs that separated Specs from Overview.
The global Playbooks page already shows each package with its playbooks.

## Decision

- Pin **Specs → Overview → Packages** (规约 → 概览 → 规约包), then show the installed applets.
  The two daily views stay together ahead of occasional configuration.
- **Packages** names what supplies playbooks, skills, specs and applets, and what writing a playbook creates.
  “Playbooks” already names the global page and “Setup” could mean Settings.
  The tooltip makes playbooks and role assignments discoverable in both languages ([DR-078](078-the-interface-speaks-the-readers-language.md)).
- Keep the project's registry, account and package controls together.
  Show each playbook card beneath its project package, visible even with the package's contents collapsed.
  The expanded inventory still identifies the release's artifacts.
  A playbook placed in both scopes has one card here and keeps its project override and “Same as global” (与全局一致).
- Follow the project packages with Authoring and New playbook (编写、新建规程), Global playbooks (全局规程) for the remaining cards, Example (示例) and Skill folders (技能文件夹).
  Writing comes before the global collection so adding global packages never pushes drafts further down.
  The slash menu still goes straight to the command field.
- Returning to the tab resumes its open workspace.
  A link to a specific destination reveals it in the owning scope, leaving any draft available to reopen.
  The project tab changes only the project.
  The rail's Playbooks, Records and Settings keep their scope and position.

## Consequences

The list is longer, and viewing packages while writing takes a step back from the workspace.
In exchange, the reader can see what an installation provides and who plays each role in one place.
Missing or invalid global configuration blocks only the playbook parts, so package repair and skill inspection remain available.
The merge needs no new setting, protocol message or stored state.
