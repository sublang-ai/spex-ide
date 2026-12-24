<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-246: Remove Client Groups and Retire Team Servers

## Status

Accepted (2026-11-22) on the owner's approval; revised (2026-12-24).
Amends [DR-002](002-desktop-app-architecture.md), [DR-004](004-config-and-persistence.md), [DR-011](011-project-workspace.md), [DR-029](029-session-history-home.md), [DR-033](033-remote-gui-serving.md), [DR-035](035-intent-ledger.md), [DR-036](036-file-state-store.md), [DR-057](057-space-surface.md), [DR-064](064-honest-remote-failure.md), [DR-065](065-repairs-the-reader-answers.md), [DR-069](069-key-phrases-not-sentences.md), [DR-086](086-tests-in-tiers.md), [DR-103](103-the-home-and-its-groups.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-113](113-a-projects-environment-lives-in-its-working-folder.md), [DR-124](124-skills-reach-every-agent.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-134](134-execution-ownership.md), [DR-135](135-a-welcome-page-before-the-first-project.md), [DR-137](137-specs-first-welcome-and-distinct-project-paths.md), [DR-145](145-merge-on-green.md), [DR-154](154-the-seed-follows-playbooks-rule.md), [DR-156](156-an-untouched-seed-follows-the-credentials.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-161](161-an-applet-is-a-page-the-ide-serves.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-168](168-independent-package-registry.md), [DR-209](209-a-project-row-with-one-menu.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-189](189-repairs-explain-the-next-step.md), [DR-195](195-read-saved-conversations-before-locating-files.md), [DR-214](214-project-navigation-and-contextual-recovery.md), [DR-211](211-a-panel-carries-its-own-way-out.md), [DR-199](199-release-gated-full-validation.md), [DR-202](202-registry-guidance-keeps-account-scope.md), [DR-204](204-workshop-agents-in-one-pass.md), [DR-205](205-agent-cards-read-alike.md), [DR-212](212-panel-dismissal-as-quiet-chrome.md), [DR-213](213-public-github-code-opens-over-https.md), [DR-220](220-tags-own-release-versions.md), [DR-223](223-windows-storage-checks-what-macos-checks.md), [DR-225](225-bounded-surfaces-and-attached-records.md), [DR-228](228-ci-keeps-its-downloads.md).
Amended by [DR-275](275-records-in-the-readers-git-repository.md).

## Context

The published `spex` executable has no group or team-server commands.
Members reach a team-server seat through the IDE relay to open a group's project.
The hub's operator commands can manage seats but provide no way to work on a project.
Spex has no public users who need an upgrade path for these features.

## Decision

### Personal projects alone

**The IDE shows one person's projects and records.**

- The IDE has no groups, membership, invitations or project sharing, and no group choice on the records page, a project row, the welcome screen or the project picker; the client protocol carries none of their commands or listings.
- The records page shows one flat list of projects, with Sync and Explore attached to each row ([DR-225](225-bounded-surfaces-and-attached-records.md)).
- Personal sessions, global settings and playbooks keep their storage, and Files & history keeps local recovery ([DR-214](214-project-navigation-and-contextual-recovery.md)).
- Who can read records elsewhere is decided by who can reach the repository the person names ([DR-275](275-records-in-the-readers-git-repository.md)); the IDE manages no access.

### One core per IDE

The desktop uses its own core, and the standalone browser IDE uses the single core serving the page ([DR-033](033-remote-gui-serving.md)).
The sidebar lists that core's projects and sessions directly, the Dashboard shows its attention queue, and approvals go back to that core.
Remove team-server discovery, admission, ticket sign-in, relays and remote project opening from both IDE shells and their protocol.

Retire this repository's hub and operator command, the server shell and core seat modes, and the seat-only credential, account and lease machinery.
Remove their installer, service units, hub specification, simulations, seat-only tests and privileged CI lane, including its release gate.
The standalone single-user browser shell and its validation continue.

### Effect on earlier decisions

The decisions that recorded these workflows are deleted: client groups, membership, invitations, group deletion and nested creation, the multi-core IDE and Open on a server, and team servers with their seats, ticket sign-in, shared subscriptions, lease sweep and privileged CI lane.

These decisions keep what the scope column says continues, without what it says goes.

| Affected scope | Decisions |
| --- | --- |
| Group work destinations, member labels and client listings | [DR-103](103-the-home-and-its-groups.md) |
| Each IDE's connection, sidebar and Dashboard return to one core | [DR-002](002-desktop-app-architecture.md), [DR-029](029-session-history-home.md), [DR-035](035-intent-ledger.md), [DR-033](033-remote-gui-serving.md) |
| Group actions, alternate opening destinations and automatic server opening. Code matching across devices continues. | [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-209](209-a-project-row-with-one-menu.md), [DR-213](213-public-github-code-opens-over-https.md) |
| The Playbooks place selector and the group-specific panels and dismissal controls. Player bindings still resolve by name. | [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-211](211-a-panel-carries-its-own-way-out.md), [DR-212](212-panel-dismissal-as-quiet-chrome.md) |
| Server-specific location wording and recovery navigation. Local Files & history continues. | [DR-189](189-repairs-explain-the-next-step.md), [DR-195](195-read-saved-conversations-before-locating-files.md), [DR-214](214-project-navigation-and-contextual-recovery.md) |
| Seat-only execution, credentials, configuration, storage checks and applet restrictions. Each home's runtime still owns its work. | [DR-134](134-execution-ownership.md), [DR-156](156-an-untouched-seed-follows-the-credentials.md), [DR-161](161-an-applet-is-a-page-the-ide-serves.md), [DR-168](168-independent-package-registry.md), [DR-204](204-workshop-agents-in-one-pass.md), [DR-205](205-agent-cards-read-alike.md), [DR-223](223-windows-storage-checks-what-macos-checks.md) |
| Group and seat examples in user guidance, and the hub archive, validation lane and download cache | [DR-202](202-registry-guidance-keeps-account-scope.md), [DR-199](199-release-gated-full-validation.md), [DR-220](220-tags-own-release-versions.md), [DR-228](228-ci-keeps-its-downloads.md) |
| Local config, storage and environments | [DR-004](004-config-and-persistence.md), [DR-036](036-file-state-store.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-113](113-a-projects-environment-lives-in-its-working-folder.md), [DR-124](124-skills-reach-every-agent.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-154](154-the-seed-follows-playbooks-rule.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md) |
| Project picker, welcome and recovery navigation | [DR-011](011-project-workspace.md), [DR-065](065-repairs-the-reader-answers.md), [DR-135](135-a-welcome-page-before-the-first-project.md), [DR-137](137-specs-first-welcome-and-distinct-project-paths.md) |
| Personal project listing, wording, attached records and failure guidance | [DR-057](057-space-surface.md), [DR-064](064-honest-remote-failure.md), [DR-069](069-key-phrases-not-sentences.md), [DR-225](225-bounded-surfaces-and-attached-records.md) |
| Retirement of hub validation from the test tiers and merge workflow | [DR-086](086-tests-in-tiers.md), [DR-145](145-merge-on-green.md) |

## Consequences

Start with a fresh Spex home if a development installation depends on Groups or team Servers.
Their records, credentials and pending work have no migration or recovery requirement.
