<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-267: Adopting Spec Package Format 3

## Status

Accepted (2026-12-21); revised (2026-12-22).
Amends [DR-104](104-spec-package-format-and-client-environments.md), [DR-174](174-what-a-package-provides-is-placed.md), [DR-241](241-reviewable-builtin-gears.md).

## Context

The package manager now refuses earlier requests and locks, including those the IDE wrote for its global playbooks [[1]].
Treating a refused lookup as an empty environment could overwrite the reader’s choices or run a different playbook under the same command.
The refusal is written for the terminal, and outside Playbooks a refused home looks like one with no playbooks and no roles bound.

## Decision

- The IDE stages and authors format 3 releases and uses the library’s public names for the entries in `main` [[environments-14](../packages/environments.md#environments-14)].
- Startup leaves refused inputs alone.
  The global Playbooks surface offers one explicit reset to the shipped package [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)].
  While that reset is available, one plain explanation of the cause and the reset’s effect replaces the library’s refusal [[environments-9](../packages/environments.md#environments-9)] and stands on every surface with a way to Playbooks [[playbook-library-132](../packages/playbook-library.md#playbook-library-132)].
  Project files stay under the project’s control, with the library’s explanation and CLI guidance in Packages [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
- If neither the seed nor the registry serves a locked built-in, the IDE reports the failed install by release and keeps the other packages available [[environments-60](../packages/environments.md#environments-60)].
- Refused lookup in either environment blocks the session even if the other environment has a runnable playbook [[environments-9](../packages/environments.md#environments-9)].
  Registry selection therefore keeps a current lock current without moving any package pin [[core-service-143](../packages/core-service.md#core-service-143)], as Space placement does [[space-117](../packages/space.md#space-117)].

## Consequences

Reset replaces all global package requests, including custom sources, with the fresh home’s single built-in request and lock.
The explanation says so but does not list the affected packages.
Compatible homes retain normal built-in upgrades [[environments-11](../packages/environments.md#environments-11)].

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0-beta.4/specs/packages/environments.md#environments-80 "Spex environments-80"
