<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-262: Qualify Playbook 21 Before Adoption

## Status

Accepted (2026-12-13), revised (2026-12-14).
Amends [DR-241](241-reviewable-builtin-gears.md).

## Context

Playbook requires shared-writer compatibility [[1]] and a recorded audit of the exact CLI and embedded SDK pair [[2]] before publishing 21.0.0.
Spex requires published inputs and one installed copy each of Playbook, Cligent and xstate under [DR-167](167-the-compiler-shares-the-apps-engine.md).
Playbook 20.0.0 and slc 0.24.0 both require Cligent `^0.40.0`, which excludes 0.41.0.
Forcing 0.41.0 would also break the compiler's import of the removed Gemini adapter [[3]].

## Decision

### Qualify the pair in isolation

Use the same packed Playbook 21.0.0 candidate for the installed CLI and the IDE's embedded SDK, with Cligent 0.41.0.
Build in a separate copy with isolated homes and stores.
Record the paired results outside the repository under [[release-60](../packages/release.md#release-60)].
This evidence qualifies the session hosts only.
It grants no exception to the dependency checks on the delivered tree.

### Adopt one compatible set

Keep the published ranges in [DR-241](241-reviewable-builtin-gears.md) until Playbook 21.0.0 and a compatible slc are published and verified.
The compiler's required Playbook peer must admit 21.0.0 and its Cligent range must admit 0.41.0.
Move the core to Cligent `^0.41.0`, all Playbook consumers to `^21.0.0` and both shells to a caret on that published compiler release.
Stage the built-ins from the installed Playbook and verify the clean registry installation again.
Changes requiring the new contract land with these floors.

- Both shells keep supplying all three SDKs under [DR-024](024-app-supplied-agent-runtimes.md), even though Playbook 21 also installs Claude and Codex.
  Cligent supplies the running installation's verdict and repair [[3]].
- The launcher and IDE admit only Claude Code, Codex and OpenCode on this set.
  Refuse `gemini` and `kimi` configurations without rewriting them or substituting another agent.
- Playbook and slc interpret REVIEW, including the new assessment with `verdict`, `evaluatedRevision` and `reviewerOutput` [[4]].
  Spex presents the recorded outcomes and lets the session host continue a call across exchanges.
  The shared session host owns lease operations, including reading hints, clearing each before dispatch and moving eligible hints on adoption.

### Coordinate the writers

Playbook 20 and 21 both use schema 9, but published 20.0.0 rejects the `reportedEvidence` in a 21.0.0 shell snapshot before consuming hints [[5]].
The separate observation that 20.0.0 overwrites v2 hints came from a synthetic checkpoint it could read [[5]].

Resolve outstanding work on 20.0.0 before upgrading the CLI's default catalog or the IDE's managed global built-ins.
Start a new session on 21.0.0 for further work.
Six bundled intents change [[5]].
The whole recorded catalog must match, even for chat, starting another job or Restore after an interruption.
Finishing a job on 20 does not make its session compatible.

The CLI default resolves the installed package.
The IDE advances its global registry selection in place at startup [[environments-11](../packages/environments.md#environments-11)].
For a message, the core refuses a change to any recorded intent before opening the runtime [[core-service-92](../packages/core-service.md#core-service-92)], even in an idle conversation that never called that playbook.
Restore uses the attempted configuration, so Playbook checks the saved catalog and the core relays any refusal [[core-service-82](../packages/core-service.md#core-service-82)].
Changing settings back cannot restore the managed built-ins.
For independently managed modules, keep the working directory, definitions and module locations unchanged and upgrade the runtime they load along with the host.

Stop every CLI, Spex shell and other embedded writer sharing the store across all synced devices.
Snapshot the home and upgrade them together before restarting any writer.
Playbook owns the checkpoint and private hints under [DR-045](045-unified-session-storage.md).

Repository entry has a separate scope.
When replacing the earlier 21 development claim layout, stop and upgrade every Playbook host on the OS account together before restarting any of them [[5]].
Hosts using different claim stores can enter the same working tree concurrently.
Leave the old store untouched.
Playbook coordinates repository entry independently of the Spex home lease in [DR-108](108-the-root-lease-names-the-machine.md) and session storage in [DR-144](144-bounded-session-storage.md).

## Consequences

A failed or incomplete pairing blocks a compatibility claim.
A successful pairing can unblock Playbook publication while the IDE still ships the prior set.
The IDE release follows publication and verification of the compatible compiler and engine.

## References

[1]: https://github.com/sublang-ai/playbook/blob/4d2156822f0c3ad916bf4f54bc19c962c72a360f/specs/packages/release.md#release-35 "Playbook release-35, shared-writer gate"
[2]: https://github.com/sublang-ai/playbook/blob/4d2156822f0c3ad916bf4f54bc19c962c72a360f/specs/packages/release.md#release-36 "Playbook release-36, recovery audit"
[3]: https://github.com/sublang-ai/cligent/blob/v0.41.0/CHANGELOG.md#0410---2026-12-12 "Cligent 0.41.0 runtime readiness, SDK peers and retired adapters"
[4]: https://github.com/sublang-ai/playbook/blob/4d2156822f0c3ad916bf4f54bc19c962c72a360f/CHANGELOG.md#2100---2026-12-13 "Playbook 21.0.0 host contracts"
[5]: https://github.com/sublang-ai/playbook/blob/798b4ce66acb2ab19758847a6d9c046e9fffd0c3/docs/releases/21.0.0-preparation.md "Playbook 21.0.0 active jobs, shared-store and repository-entry compatibility"
