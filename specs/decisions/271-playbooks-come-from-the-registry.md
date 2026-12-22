<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-271: Playbooks Come from the Registry

## Status

Accepted (2026-12-22); revised (2026-12-22).
Amends [DR-014](014-released-toolchain.md), [DR-015](015-reference-content.md), [DR-032](032-session-players.md), [DR-037](037-playbook-12-adoption.md), [DR-059](059-issue-delivery-through-dev.md), [DR-103](103-the-home-and-its-groups.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-105](105-playbook-17-5-0-adoption.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-241](241-reviewable-builtin-gears.md), [DR-251](251-installs-copy-from-the-store.md), [DR-254](254-sessions-are-a-manifest-and-a-replay-log.md), [DR-262](262-qualify-playbook-21-before-adoption.md), [DR-267](267-adopting-spec-package-format-3.md).

## Context

- BRANCH, CODE, DECIDE, DEV, INSPECT, PR and REVIEW are now spec packages of their own, `sublang/<id>` at the public registry.
- Spex copied them out of the Playbook npm package at build and shipped them as one package, `sublang/playbooks`, which no registry holds.
  That second route needed its own seeding, offline serving, upgrades, labels and commands.
- Spex refused a module without a marker its own compiler wrapper writes, and exempted its shipped package.
  Packages compiled elsewhere carry no such marker.
- The registry client sets no time limit on a request.
- Resolving and downloading the published seven took about 19 seconds with requests one at a time and 3.5 to 5 seconds side by side, measured from the owner's network on 2026-12-22.
- Replacing the installed old package while clients are connected ends every conversation using it, and resolving the whole environment to do so can advance unrelated packages or fail on one of them.
- A new home's first sign-in moves its records folder, so it meets a home whose playbooks are still arriving.
- A playbook's module imports files beside it, and a running process keeps those it has loaded, so a newer release on disk runs mixed with the old one or not at all.

## Decision

The seven are the default playbooks: ordinary packages that a new home's global environment requests and the package manager installs from the registry.
Playbook remains a dependency for its engine — the runtime, the Captain, the session host and the stores — and the documents the authoring agent reads ([DR-058](058-chat-assisted-playbook-authoring.md)); Spex installs no playbook from it.

- **A new home requests them once**, by a caret on their first release and with no lock, so removing one stands [[environments-11](../packages/environments.md#environments-11)].
- **No start and no sign-in waits for a registry to install packages.**
  But for the bounded move below, a start admits clients first, reports which packages are missing and why, and repeats an attempt that could not reach the registry until it succeeds [[environments-60](../packages/environments.md#environments-60)] [[environments-101](../packages/environments.md#environments-101)].
  It collects the store before that, over the locks then standing, so no collection meets an operation of the core's own [[environments-52](../packages/environments.md#environments-52)].
  A sign-in starts what is still missing where the records then lie, and goes on [[space-4](../packages/space.md#space-4)].
- **An untouched home joins its account without a choice, whenever its playbooks arrive.**
  Neither the lock Spex resolves nor a file already the Space's own copy counts as the reader's change [[space-59](../packages/space.md#space-59)].
- **One Update brings newer releases.**
  It stands beside "Add…" for each environment, takes every package to the newest release its request allows, and says what moved or that nothing did [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
  Being always there, it replaces the Update a chip or a failure carried.
- **An updated playbook runs without a restart**, as the installed release whole [[environments-9](../packages/environments.md#environments-9)].
- **A project with no playbook to list leads to the Playbooks surface**, which already says what is missing and why [[playbook-library-1](../packages/playbook-library.md#playbook-library-1)].
- **An existing home moves before a start admits clients, or at the reader's Update.**
  The seven replace a registry request for `sublang/playbooks` together, since the old package and the new ones provide the same playbooks and cannot stand together; role bindings follow the playbook ids, which stay.
  Beside a current lock, only the seven are resolved and every other package keeps its locked release [[environments-102](../packages/environments.md#environments-102)].
  The files change only once the new releases are on this device, so a registry that fails part way leaves the old package running.
  A start waits ten seconds at most, which suffices because the registry is asked for the seven side by side; a home that has not moved by then keeps running the old package until its next start or Update.
  Where another installed package prevents that, a start changes nothing and names it, and the reader's Update, which may change that package, replaces the request in resolving the whole environment.
  Without a current lock no playbook of the environment runs, so there is nothing to protect, and whatever resolution comes next replaces the request [[environments-99](../packages/environments.md#environments-99)].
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
- saying that a newer release exists: the core would have to ask the registry unprompted, with rules for how often and for being offline;
- an Update for one package: the others would need holding at their releases, and `spex update` takes them together too;
- updating packages at a start or in the background: a changed playbook can end a conversation in use;
- repeating the global environment's failure in each project: it is a second account of one state, a link away;
- moving a home in the background, on the repeated attempt or after a sync: it would end a conversation in use;
- downloading in the background and moving at the next start: it needs a plan kept between two starts to save a wait of seconds, once;
- resolving the whole global environment to move it at a start: it can change or fail on an unrelated package, so only the reader's Update does it, and only where the seven alone do not fit;
- moving a project's request for `sublang/playbooks`: `spex.yaml` there is the project's committed file, so the failure tells the reader to remove the request [[environments-14](../packages/environments.md#environments-14)].

## Consequences

- A first start without the network opens with no playbook until the registry answers.
- A conversation begun on the old package stays readable and needs a new session to go on [[core-service-92](../packages/core-service.md#core-service-92)].
- After an Update a conversation goes on with the new release, unless the playbook's definition changed, such as its intent, which takes a new session [[core-service-92](../packages/core-service.md#core-service-92)].
- An app upgrade no longer updates playbooks; the reader's Update does, together with every other package of the environment.
- The first start after the upgrade may take up to ten seconds longer, and so does each later one while the registry answers too slowly.
- A home whose chosen registry lacks one of the seven keeps the installed `sublang/playbooks` and shows why.
- An app left running moves only at its next start or Update, and so does a home whose old request arrives by a sync, whose failed installation names Update.
- A sign-in can send the global records before their lock exists; the lock follows with the next sync, and another new device resolves its own until then.
  Where a release appears between the two resolutions, a later sync can ask which lock to keep.
- Where no release of a package goes without `sublang/playbooks` or fits beside the seven, the home keeps the old package until the reader removes or changes that one.
- Adding or removing a global package before the move also moves the home: the changed requests already stop its playbooks until a resolution succeeds, and none can while they include `sublang/playbooks`.
- A project requesting `sublang/playbooks` runs it while it is installed, but a new device cannot install it and changing that project's packages fails until the request is removed.
- An earlier Spex sharing the global records refuses the seven for want of the marker, so every device upgrades together.
- A Playbook release that moves or drops its copy of the seven changes that test support and the documents the authoring agent reads.
- An app release that requests the seven relies on the public registry serving them, as it has since 2026-12-22.
