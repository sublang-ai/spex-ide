<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-090: Readiness Names What Cligent Finds Missing

## Status

Accepted (2026-09-28), revised (2026-12-17).
Amends [DR-024](024-app-supplied-agent-runtimes.md).

## Context

- The Claude Agent SDK and the Codex SDK spawn a native executable that npm installs from an optional platform package, and npm drops such a package without failing the install.
- The SDK module still loads without it, so readiness read the adapter ready and its first run failed with the executable not found.
- Which package holds the executable for a host is each SDK's own layout rule; a copy of it in Spex drifts with every SDK release and answers readiness apart from the load a session start performs, which [DR-024](024-app-supplied-agent-runtimes.md) forbids.
- Cligent can determine the actual installation an adapter loads and which repairs reach it.

## Decision

Cligent owns runtime usability, including executable discovery.
Spex keeps no SDK layout rules.

Spex uses Cligent's `getAgentRuntimeReadiness` and its `repair.guidance` for the selected runtime.
It phrases the states and guidance kinds in the home's language, preserving Cligent's diagnostic, commands, paths and manual instructions as supplied ([DR-079](079-the-core-speaks-the-homes-language.md)).
Spex supplies no competing install command or fallback repair.

## Consequences

The installation that starts a session determines the guidance a reader sees.
Cligent 0.41 supplies this contract under [DR-262](262-qualify-playbook-21-before-adoption.md).
