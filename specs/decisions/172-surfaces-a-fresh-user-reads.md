<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-172: Package and Records Surfaces a Fresh User Reads

## Status

Accepted (2026-10-31) on the owner's direction to make every package and records operation easy to understand for a person who installed Spex today; revised (2026-12-24).
Amends [DR-010](010-interface-craft.md), [DR-011](011-project-workspace.md), [DR-041](041-chrome-that-fits.md), [DR-057](057-space-surface.md), [DR-058](058-chat-assisted-playbook-authoring.md), [DR-069](069-key-phrases-not-sentences.md), [DR-078](078-the-interface-speaks-the-readers-language.md), [DR-103](103-the-home-and-its-groups.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-135](135-a-welcome-page-before-the-first-project.md), [DR-137](137-specs-first-welcome-and-distinct-project-paths.md), [DR-151](151-publish-local-spec-packages.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-168](168-independent-package-registry.md).
Amended by [DR-174](174-what-a-package-provides-is-placed.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-189](189-repairs-explain-the-next-step.md), [DR-194](194-saved-work-is-a-choice-not-setup-debt.md), [DR-209](209-a-project-row-with-one-menu.md), [DR-218](218-write-a-playbook-before-publishing.md), [DR-225](225-bounded-surfaces-and-attached-records.md), [DR-226](226-project-names-align-with-their-actions.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-271](271-playbooks-come-from-the-registry.md), [DR-275](275-records-in-the-readers-git-repository.md).

## Context

A fresh-user audit of every phrase and flow of the package and records operations, in the code, the catalogs, the journeys and the English catalog read with no other context, found the same roots behind the owner's examples.
This computer had three names on one screen; "records" meant a project's synced history, a decision record and a transcript line.
The package manager's own nouns stood on surfaces as if they were the user's: environment, request, resolve, lock, namespace, manifest.
The records surface listed spex repositories named `<name>-spex`; "Join" named two acts — cloning records here, and merging two unrelated histories — under one phrase; a repair named a spex repository and a path where the reader knows the project by its name.
A project row assembled its standing from a dot, two phrases, a badge and a count; the IDE said "Resolve again" where the command line said update.
A sync's conflict read "Needs your choice" on the row, its picker in a tab the row opened.

## Decision

The IDE exposes actions in the scope that owns them. A project’s Packages tab manages its environment and the Records surface manages its records.

### Principles

- Extends [DR-010](010-interface-craft.md) and [DR-069](069-key-phrases-not-sentences.md) with these principles.
- One name per thing, the user's, identical in the IDE, the command line, the core's phrases and the documentation.
- A surface shows the exception, not the norm: a row states only what deviates from a healthy, synced, installed state.
- A choice stands before a field: a list to pick from, and a field only behind "Other…" or where no list can be read.
- Kinds and places are icons with tooltips; a standing is one phrase; a consequence lives in its control's tooltip.
- One primary act that says what it gets you; every other act in one overflow, as a whole phrase.
- The IDE keeps the acts daily work needs.
- A failure says what happened and what to do, as a phrase in the user's words; internals stay behind Details.

### One model

- A person's projects are on this computer; each project's records — its sessions, intents and history — can sync to the one Git repository they name, and its code stays in its own Git working folder.
- The person meets no spex repository, unit or namespace by name; the one Git thing shown is the repository they named and the branch a project syncs with.

### Vocabulary

| The user's word | Replaces on every surface |
| --- | --- |
| records repository; "the repository" once it is named | remote, host, destination |
| project; project folder | working folder, bound, registered, paired |
| records | spex repository, clone, `-spex`, unit; "decision record" and "intent record" in full |
| this computer | device, machine |
| package; "spec package" where its nature is explained | artifact; the user's own spec files are "specs" |
| registry, by its display name | package destination, namespace; "org" is a package name's first half |
| `spex.yaml`, `spex.lock`, `meta.yaml` | environment, manifest, request, lock as nouns |
| Update; Install | resolve, resolve again |
| Add; Remove | request, stop requesting |
| Publish | upload |
| Sync; "2 records to sync"; "Synced 3 min ago" | push, apply, units, local changes |
| Started separately — Combine… | unrelated history, merge histories, Join |
| Changed here and in the repository — Resolve | — |
| Code: ⟨where⟩ | on a remote |

- Amends [DR-078](078-the-interface-speaks-the-readers-language.md): the Chinese catalog follows one glossary — 项目, 记录, 记录仓库, 本机, 规约包, 注册中心, 更新, 安装, 添加, 移除, 发布, 同步, 解决, 合并 — and 托管平台, 注册表, 软件包 and 此设备 retire.

### The map

- Amends [DR-011](011-project-workspace.md): a project's workspace holds the tabs Specs, Playbooks, Packages and Overview, then one per installed applet.
- Amends [DR-104](104-spec-package-format-and-client-environments.md) and [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md): the Packages tab holds the project's packages with add, update, remove and publish, and the registry the project's `spex.yaml` names with the person's sign-in there.
- Amends [DR-058](058-chat-assisted-playbook-authoring.md): the Playbooks tab holds what a session in the project can run, with authoring and compile; nothing of packages or the registry.
- The Records surface holds the records repository, the records on this computer, the projects the repository holds beyond them, and Files & history; package management and registry sign-in never stand there ([DR-168](168-independent-package-registry.md)).
- Settings holds agents, the language and the config; no accounts page and no registries page.
- The command line is the Packages tab without an app, verb for verb, with the same words.

### The Records surface

- Amends [DR-057](057-space-surface.md) and [DR-103](103-the-home-and-its-groups.md) in the rows: a row is a project, named as its code is, never a spex repository named `<name>-spex`; it carries one standing phrase in a fixed precedence, one primary act and one overflow.
- A unit changed on both sides reads "Changed here and in the repository" on its row with Resolve, which opens the picker in place beneath the row, the choices reading "Keep this computer's" and "Take the repository's"; histories that started apart read "Started separately", never Join.
- The Sync tab names the steps as Saving, Checking, Comparing, Merging, Reloading and Sending.
- Amends [DR-041](041-chrome-that-fits.md) in its label budget: a menu's entry, and a row's act a decision fixes as a whole phrase, may exceed fourteen characters and wraps within its row.

### Opening a project

- Opening a project this computer lacks brings its records and its code into a folder the reader picks, the picker opened by the act itself, or takes a working folder the reader already has.
- Amends [DR-135](135-a-welcome-page-before-the-first-project.md) and [DR-137](137-specs-first-welcome-and-distinct-project-paths.md): the welcome page also offers "Open from another computer", opening the Records surface.

### The Packages tab

- A header with the registry chooser, the sign-in and one Update beside "Add…"; chips "spex.yaml, spex.lock not committed" and "spex.yaml changed".
- One row per package with its version, a source glyph, what it provides and its standing, Remove in the overflow with its consequence as the tooltip; a row expands to what it provides, one line each.
- Amends [DR-151](151-publish-local-spec-packages.md): one "Add…" opens the registry search, a folder and a Git source, with a known name the registry does not list addable where it was typed; Publish shows the registry's display name, the package's name and version, the file count and the org, and reads "Sign in to publish" while signed out.

## Consequences

- The English and Chinese catalogs, the interface tests and the browser journeys follow each surface; the fit journey measures four pinned tabs at the narrowest width.
