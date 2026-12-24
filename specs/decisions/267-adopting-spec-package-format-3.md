<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-267: Adopting Spec Package Format 3

## Status

Accepted (2026-12-21); revised (2026-12-24).
Amends [DR-104](104-spec-package-format-and-client-environments.md), [DR-174](174-what-a-package-provides-is-placed.md).
Amended by [DR-271](271-playbooks-come-from-the-registry.md).

## Context

The package manager now refuses earlier requests and locks, including those the IDE wrote for its global playbooks [[1]].
An earlier app also wrote one that requests nothing into every project it paired, so refusing those would stop work in every existing project over a file with nothing in it to review.
Treating a refused lookup as an empty environment could overwrite the reader’s choices or run a different playbook under the same command.
The refusal is written for the terminal, and outside Playbooks a refused home looks like one with no playbooks and no roles bound.

## Decision

- The IDE authors format 3 releases and uses the library’s public names for the entries in `main` [[environments-14](../packages/environments.md#environments-14)].
- A project's environment that requests and locks nothing moves to format 2 by itself when the core comes to read it [[environments-107](../packages/environments.md#environments-107)].
  This is an exception to the library's rule that only an explicit update replaces a format 1 lock [[1]]: the review that rule protects has no request to act on.
  Startup leaves every other refused input alone.
  The global Playbooks surface offers one explicit reset to the default playbooks [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)].
  While that reset is available, one plain explanation of the cause and the reset’s effect replaces the library’s refusal [[environments-9](../packages/environments.md#environments-9)] and stands on every surface with a way to Playbooks [[playbook-library-132](../packages/playbook-library.md#playbook-library-132)].
  The files a reset replaces are kept in the home [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)].
  Other project files stay under the project’s control, with the library’s explanation and CLI guidance in Packages [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
- If a locked release is left out of an install, the IDE reports the failed install by release and keeps the other packages available [[environments-60](../packages/environments.md#environments-60)].
- Refused lookup in either environment blocks the session even if the other environment has a runnable playbook [[environments-9](../packages/environments.md#environments-9)].
  Registry selection therefore keeps a current lock current without moving any package pin [[core-service-143](../packages/core-service.md#core-service-143)], as Space placement does [[space-117](../packages/space.md#space-117)].

## Consequences

Reset replaces all global package requests, including custom sources, with a new home’s requests [[environments-11](../packages/environments.md#environments-11)] and their lock, and needs the registry.
The explanation says so but does not list the affected packages, which the kept files name.
A project's `spex.yaml` and `spex.lock` may show as changed in its Git working folder after the upgrade, and an earlier Spex refuses them, so everyone sharing the project upgrades together.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-80 "Spex environments-80"
