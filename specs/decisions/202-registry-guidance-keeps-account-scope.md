<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-202: Registry Guidance Keeps Account Scope

## Status

Accepted (2026-11-02).
Amends [DR-200](200-publishing-names-need-registry-authority.md).
Amended by [DR-218](218-write-a-playbook-before-publishing.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md).

## Context

The owner asked that the registry account's visitor guidance be corrected.
The unscoped `/account/orgs` destination can open another account at the same origin, or a package-management handoff, even when the author is already signed in to the registry.
That detour obscures which account grants publishing rights.

## Decision

Use the registry-scoped account and organization management URL wherever the IDE offers registry publication guidance.

This decision amends [DR-200](200-publishing-names-need-registry-authority.md) in the namespace-management destination used by authoring, export and publication guidance.

## Consequences

An author reaches the relevant account directly even when the origin also provides another service.
Existing integration coverage checks the complete URL in export guidance, publication refusals and the IDE's ordinary external claim link.
