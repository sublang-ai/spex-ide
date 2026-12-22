<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-270: Playbooks Come from the Registry

## Status

Accepted (2026-12-22).
Amends [DR-014](014-released-toolchain.md), [DR-015](015-reference-content.md), [DR-032](032-session-players.md), [DR-037](037-playbook-12-adoption.md), [DR-059](059-issue-delivery-through-dev.md), [DR-103](103-the-home-and-its-groups.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-105](105-playbook-17-5-0-adoption.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-241](241-reviewable-builtin-gears.md), [DR-251](251-installs-copy-from-the-store.md), [DR-254](254-sessions-are-a-manifest-and-a-replay-log.md), [DR-262](262-qualify-playbook-21-before-adoption.md), [DR-267](267-adopting-spec-package-format-3.md).

## Context

- BRANCH, CODE, DECIDE, DEV, INSPECT, PR and REVIEW are now spec packages of their own, `sublang/<id>` at the public registry.
- Spex copied them out of the Playbook npm package at build and shipped them as one package, `sublang/playbooks`, which no registry holds.
  That second route needed its own seeding, offline serving, upgrades, labels and commands.
- Spex refused a module without a marker its own compiler wrapper writes, and exempted its shipped package.
  Packages compiled elsewhere carry no such marker.
- The registry client sets no time limit on a request.

## Decision

The seven are the default playbooks: ordinary packages that a new home's global environment requests and the package manager installs from the registry.
Playbook remains a dependency for its engine — the runtime, the Captain, the session host and the stores — and the documents the authoring agent reads ([DR-058](058-chat-assisted-playbook-authoring.md)); Spex installs no playbook from it.

- **A new home requests them once**, by a caret on their first release and with no lock, so removing one stands [[environments-11](../packages/environments.md#environments-11)].
- **No start waits for a registry.**
  The core admits clients first, reports which packages are missing and why, and repeats an attempt that could not reach the registry until it succeeds [[environments-60](../packages/environments.md#environments-60)] [[environments-101](../packages/environments.md#environments-101)].
  It collects the store before that, over the locks then standing, so no collection meets an operation of the core's own [[environments-52](../packages/environments.md#environments-52)].
- **An existing home moves when its global environment resolves.**
  The seven replace a registry request for `sublang/playbooks` in one resolution, since the old package and the new ones provide the same playbooks and cannot stand together [[environments-99](../packages/environments.md#environments-99)].
  The two files change only once that resolution succeeds, and role bindings follow the playbook ids, which stay.
- **Reset uses a new home's requests** and so needs the registry [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)].
- **One compatibility rule serves every module.**
  The artifact schema a registry entry advertises, checked against the installed engine, decides whether it runs [[playbook-library-33](../packages/playbook-library.md#playbook-library-33)].
  Spex's own marker goes, and its exemption with it.
- **Hermetic suites install small fixture packages** from the stand-in registry.
  Only a suite that asserts what a default playbook contains, or runs one, takes the seven from the installed Playbook.
  Test support packs them where a suite installs them, and no build output or release carries those packages.

Considered and declined:

- keeping a shipped copy for an offline first start: it is the second route this decision removes;
- accepting modules without the marker while refusing those with an old one: the schema already refuses what an earlier engine contract compiled, so the marker would add a rule and decide nothing;
- dropping the assertions over the seven's own content: they check that Spex reads and draws real machines, which the playbook repository does not;
- a committed copy of the seven for tests: it would have to be kept in step with the engine by hand;
- a Retry control in place of the repeated attempt: the reader would have to find out when the registry answers;
- moving a project's request for `sublang/playbooks`: `spex.yaml` there is the project's committed file.

## Consequences

- A first start without the network opens with no playbook until the registry answers.
- A conversation begun on the old package stays readable and needs a new session to go on [[core-service-92](../packages/core-service.md#core-service-92)].
- An app upgrade no longer updates playbooks; the reader updates a package as any other.
- The move is an ordinary resolution, so other global packages may advance within their requested ranges.
- A home whose chosen registry lacks one of the seven keeps the installed `sublang/playbooks` and shows why.
- A project requesting `sublang/playbooks` runs it while it is installed, but a new device cannot install it and changing that project's packages fails until the request is removed.
- An earlier Spex sharing the global records refuses the seven for want of the marker, so every device upgrades together.
- A Playbook release that moves or drops its copy of the seven changes that test support and the documents the authoring agent reads.
- The seven must be published before an app release that requests them.
