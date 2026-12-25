<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-037: Playbook 12's Host Contract

## Status

Accepted (2026-09-01); revised (2026-12-25).
Amends [DR-036](036-file-state-store.md).
Amended by [DR-045](045-unified-session-storage.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-154](154-the-seed-follows-playbooks-rule.md), [DR-271](271-playbooks-come-from-the-registry.md).

## Context

- Playbook 12 changed what an embedding host must do ([DR-003](003-runtime-reuse.md)): registry manifests advertise an artifact schema.

## Decision

- The artifact schemas a manifest may advertise are read from the installed package, never restated in Spex or its fixtures, so a release that moves the schema moves the check with it.

## Consequences

- Adopting an engine of a newer schema changes no list in Spex.
