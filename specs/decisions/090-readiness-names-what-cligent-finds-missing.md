<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-090: Readiness Names What Cligent Finds Missing

## Status

Accepted (2026-09-28), revised (2026-12-13).
Amends [DR-024](024-app-supplied-agent-runtimes.md).

## Context

- The Claude Agent SDK and the Codex SDK spawn a native executable that npm installs from an optional platform package, and npm drops such a package without failing the install.
- The SDK module still loads without it, so readiness read the adapter ready and its first run failed with the executable not found.
- Which package holds the executable for a host is each SDK's own layout rule; a copy of it in Spex drifts with every SDK release and answers readiness apart from the load a session start performs, which [DR-024](024-app-supplied-agent-runtimes.md) forbids.
- Cligent can determine the actual installation an adapter loads and which repairs reach it.

## Decision

Cligent owns runtime usability, including executable discovery.
Spex keeps no SDK layout rules.

- With installation-specific verdicts, Spex uses Cligent's `getAgentRuntimeReadiness` and its `repair.guidance` for the selected runtime.
  It phrases the states and guidance kinds in the home's language, preserving Cligent's diagnostic, commands, paths and manual instructions as supplied ([DR-079](079-the-core-speaks-the-homes-language.md)).
  Spex supplies no competing install command or fallback repair.
- While the published floor offers only version classification, Spex uses the adapter's availability probe and Cligent's targets.
  A missing or unsupported target gets Cligent's pinned setup steps for a `PATH` tool or reinstall guidance for a bundled SDK.
  If no target explains a failed Claude or Codex load, Cligent's executable lookup supplies the missing platform package or unsupported host.
  A missing package calls for `npm ci` in the checkout or reinstalling the app.
  An unsupported host has no install repair.

## Consequences

The installation that starts a session determines the guidance a reader sees.
The version-only path retires with the floor that needs it ([DR-262](262-qualify-playbook-21-before-adoption.md)).
