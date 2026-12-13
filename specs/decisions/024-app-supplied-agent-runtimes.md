<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-024: App-Supplied Agent Runtimes

## Status

Accepted, revised (2026-12-13).
Amends [DR-023](023-runtime-compatibility-from-cligent.md).
Amended by [DR-033](033-remote-gui-serving.md), [DR-081](081-the-app-supplies-the-compiler.md), [DR-090](090-readiness-names-what-cligent-finds-missing.md), [DR-096](096-the-app-supplies-the-scaffold.md), [DR-204](204-workshop-agents-in-one-pass.md).

## Context

The core declares no agent SDK under [DR-023](023-runtime-compatibility-from-cligent.md).
A transitive dependency may disappear or resolve outside the tree the adapter loads.
Each shell promises working default adapters after a clean install, including the packaged desktop's native executables.
Credentials alone cannot establish that a runtime will start.

## Decision

- Both desktop and server supply the Claude Code, Codex and OpenCode SDKs as direct production dependencies at `*`.
  The lock pins versions the running Cligent can resolve and use, including where Playbook also supplies an SDK.
  The operator supplies any required CLI on `PATH`, including the managed OpenCode server.
- The shells also supply the compiler ([DR-081](081-the-app-supplies-the-compiler.md)) and scaffold CLI ([DR-096](096-the-app-supplies-the-scaffold.md)).
  The desktop unpacks the dependency tree for executables [[app-shell-13](../packages/app-shell.md#app-shell-13)].
- Readiness combines Cligent's runtime check ([DR-090](090-readiness-names-what-cligent-finds-missing.md)) with the credential rules of [DR-004](004-config-and-persistence.md).
  The check uses the same runtime loading path as session startup, including the SDK and executable the adapter resolves.
  Runtime and credential faults stay distinct ([DR-204](204-workshop-agents-in-one-pass.md)).
  A usable adapter with no credential rule keeps null readiness with guidance to verify access.

## Consequences

A clean, locked install supplies the SDKs even when Cligent declares them as optional peers.
A missing SDK or executable surfaces before the first turn.
