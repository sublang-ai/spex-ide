<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-137: Qualify the Shared Playbook Runtime

## Status

In progress (2026-12-13).
The design is recorded in `43b28608`, `5009f660` and `e5b0e513`.
Tasks 1–6 are complete. Task 7, investigating crash recovery, is next.
The candidate qualification is blocked on resuming active Playbook 20 jobs.

## Intent

Give Playbook maintainers evidence that the installed CLI and the Spex IDE can share sessions on Playbook 21.0.0 and Cligent 0.41.0.
Deliver the changes that work on the published dependency set in one pull request under [DR-262](../decisions/262-qualify-playbook-21-before-adoption.md).

## Deliverables

- [x] A core that builds with the packed candidate in isolation and preserves launcher parity on the published set.
- [x] A separate, retained compatibility report for the exact CLI and embedded SDK pair, including the previous writer.
- [x] Runtime readiness and localized guidance verified separately from credential faults.
- [x] Verified shell SDK installation, with an account of what replaces each emergency change in `node_modules` and when.
- [x] Verified run presentation for both Playbook contracts.
- [x] An evidence-backed follow-up for long-session memory growth.
- [ ] A tested fix or a separate evidence-backed follow-up for the lock left after a crash.
- [ ] Upgrade instructions and exact remaining steps for the published engine, compiler and IDE.

## Tasks

Each task takes one commit, including any corresponding spec, map and integration test updates.
Keep changes that require unpublished contracts separate for the handoff.

1. **Resolve adapters from the installed runtime.** Remove unconditional dependencies on the Gemini and Kimi exports from core loading, types and fixtures.
   Exercise configuration, authoring, compiler selection and native skill folders against the installed roster.
   Preserve the published launcher's choices and reject unavailable adapters without rewriting configuration.
2. **Report readiness for the running installation.** Use Cligent's installation verdicts where supplied and retain the published runtime's version-only path under [DR-090](../decisions/090-readiness-names-what-cligent-finds-missing.md).
   Verify the protocol, localized Settings guidance and distinct credential faults under [[core-service-113](../packages/core-service.md#core-service-113)].
3. **Prepare the shared-session handoff.** Verify continuation and recovery on both builds under [[core-service-77](../packages/core-service.md#core-service-77)] and [[core-service-84](../packages/core-service.md#core-service-84)].
   Address host incompatibilities without duplicating Playbook's lease or REVIEW logic.
   Document the coordinated upgrade in `docs/storage.md`, distinguishing shared writers from account-wide repository claims.
   Run the separate qualification below as soon as the embedded build is ready.
4. **Verify shell SDK supply.** Exercise all three declared SDKs from clean desktop and server installations under [DR-024](../decisions/024-app-supplied-agent-runtimes.md).
   Add installation coverage for the resolved SDKs and executables, refreshing the npm lock only where needed.
   Compare the installed Codex SDK and patched Cligent behavior with clean registry inputs and the candidate.
5. **Render continued calls and their outcomes.** Cover exchange identity, round counting, REVIEW and PR labels, and receipt-backed revisions in both languages using [[run-view-192](../packages/run-view.md#run-view-192)].
   Preserve existing traces and test the recorded shapes of both contracts.
6. **Investigate the reported 12 GB heap requirement.** Measure retained memory across comparable turns, settlement and reopening in an isolated server.
   Check runtime release under [[core-service-91](../packages/core-service.md#core-service-91)] and distinguish retained objects from transient replay costs.
7. **Investigate crash recovery.** Reproduce abrupt exit in a disposable host, identify the blocking owner and exercise restart.
   Distinguish the home lease [[storage-26](../packages/storage.md#storage-26)] from Playbook's session lease and repository claims, preserving refusals for live or unverifiable owners.

For each investigation, commit a small, understood fix with a regression test or record a separate follow-up with reproduction steps, evidence and remaining work under Verification.

## Verification

### Adapter compatibility

The core and UI built in separate copies with Cligent 0.40.0 and Playbook 20.0.0, and with Cligent 0.41.0 and the packed Playbook 21.0.0 candidate.
The published set kept all five launcher adapters. The candidate admitted Claude, Codex and OpenCode and refused Gemini and Kimi without changing the file.
The candidate copy omitted slc 0.24.0 because its peer range excludes Playbook 21. The compiler selection checks use a stub.

### Runtime readiness

On each dependency set above, 17 core checks and 115 UI tests passed.
The protocol checks exercised the installed Claude and Codex SDKs and controlled runtime failures, including multiple target faults and separate credential guidance.
With OpenCode absent from a scratch process's search path, the candidate reported the missing CLI alone and preserved Cligent's diagnostic in English and Chinese.

### Candidate qualification

The paired audit ran in isolation, with its redacted report retained outside Git.
Both candidate hosts continued each other's sessions and restored interrupted work.
The previous writer's retained work resumed from chat, but active jobs waiting for a reply failed the candidate's snapshot check.
Keep the release gate closed until Playbook resolves that incompatibility and the corrected candidate passes the audit.
The coordinated upgrade procedure is in [Storage](../../docs/storage.md#coordinated-writer-upgrades).

On each dependency set, 116 distinct integration tests passed, including the 31 named for [[core-service-77](../packages/core-service.md#core-service-77)] and [[core-service-84](../packages/core-service.md#core-service-84)].
The core now distinguishes the shell's ending from investigation and follows a retried run's destination when the trace omits its previous state.

Build in a separate copy using the supplied `sublang-playbook-21.0.0.tgz` for both the installed CLI and the IDE's embedded SDK.
Keep setup, paired checks and evidence outside Git, retaining the redacted report beyond scratch cleanup.
Follow [[release-60](../packages/release.md#release-60)] and run every case in [[release-61](../packages/release.md#release-61)]:

- Record the digest, IDE revision and exact versions resolved by both hosts, including Cligent 0.41.0.
- Exercise both directions of handoff, interrupted-call recovery and nonempty job hints on host-written data.
- Use pristine published 20.0.0 for forward migration and refusal on disposable copies of real 21-written sessions.
- Check the upgrade instructions and report each pass, failure or unrun case with its reason and evidence location.

### Shell SDK supply

Separate production installs of each shell passed [[app-shell-47](../packages/app-shell.md#app-shell-47)] and [[server-shell-25](../packages/server-shell.md#server-shell-25)] on macOS arm64 with both runtime sets above.
The desktop used Electron as Node and the server used Node. The candidate installs again omitted the incompatible compiler.
The adapters loaded Claude SDK 0.3.325, Codex SDK 0.177.3 and OpenCode SDK 1.18.33.
Cligent's bundled executable paths ran Claude Code 2.1.325 and Codex 0.177.3. OpenCode's external mode exercised the SDK without the operator's managed CLI.

The installed Codex SDK and CLI matched the registry's 0.177.3 packages byte for byte.
The lock now reproduces that pair and its platform packages instead of 0.166.0, replacing the `--no-save` install.
The local Cligent 0.40.0 edits changed delegation guidance and its Claude and Codex call sites.
The candidate's published Cligent 0.41.0 supplies the same guidance for explicit and inherited models. It replaces the patch at the coordinated floor change under [DR-262](../decisions/262-qualify-playbook-21-before-adoption.md).

### Run presentation

The UI built and 230 tests passed on each runtime set above, including replay of the existing traces and the English and Chinese cases in [[run-view-192](../packages/run-view.md#run-view-192)].
Exchanges sharing a call UUID kept separate lines in one round. Only the exchange with the accepted review outcome showed the evaluated revision.
An opened pull request showed its short published revision when supplied. A refusal and all three check diagnoses showed none.

### Long-session memory follow-up

The isolated server retained replay after settlement. The reported 12 GB heap requirement remains unexplained.

To reproduce at `501a0db6` (macOS arm64, Node 25.8.0, locked Playbook 20.0.0 and Cligent 0.40.0):

1. In a clean copy run `startServer` on loopback port 0 with `node --expose-gc --max-old-space-size=1024`, a fresh scratch home and Git project per series, and a separate subscribed WebSocket client.
2. Submit 64 numbered chat turns to one session. Use the real Captain with `fakeAdapterImports` returning 32 ASCII text deltas per turn, one small tool result and a fixed short acknowledgement. Clear the fake's `stats.runs` after each turn.
3. Wait for the expected turn count, inactive and non-live, then check the shared lease. Sample `heapUsed` every 5 ms and at open, release and send. At turn 1 and every eighth settlement collect three times on separate event-loop ticks. Request `history.get`, drain the socket, then reopen the same home in a fresh process and submit turn 65.

All sizes are MiB. Replay measures the serialized records in `Store.records` at turn 64. Heap readings follow collection except the sampled high.

| Bytes per delta | Replay | Heap at turns 1 / 32 / 64 | Sampled high | RSS at 64 | Heap on cold open / after turn 65 |
| --- | --- | --- | --- | --- | --- |
| 16 | 1.75 | 49.15 / 52.58 / 54.66 | 151.97 | 293.28 | 45.87 / 51.03 |
| 4096 | 9.71 | 49.24 / 56.57 / 62.70 | 166.09 | 659.48 | 53.84 / 58.26 |

- All 130 settlements left the lease idle [[core-service-91](../packages/core-service.md#core-service-91)]. Weak references to the live entries, controllers and hosts cleared at each collection checkpoint.
- Both histories returned 837 visible records out of 3,206. Removing only that session's `Store.records` entry in the disposable processes after the history read freed 3.63 and 11.60 MiB of heap respectively. RSS stayed high.
- In fresh servers, validate each fixed 65-turn history 32 times through `sessionStoreFor(id).validate(id)`. On the larger history the first result held heap at 65.47 MiB, falling to 53.51 after release. The 32nd fell from 64.25 to 52.28. The extra copy was transient.

Profile V8 and native allocations separately with representative long player runs and multiple indexed sessions. Assess loading older replay on demand in `Store.readSession` while preserving history, replacement detection and the ledger's hidden control records. The measurements do not justify dropping records at settlement.

### Delivery

Set a scratch `SPEX_HOME` for every check and build only in clean copies.
Leave the live server on port 8137, its build, local exclusions and personal skills untouched.
Use signed-in agents for live checks, report key-only checks as unrun and remove scratch directories.
Verify changed inputs with the affected suites, spec lint, dependency and pre-push checks.
Keep the single installation required by [DR-167](../decisions/167-the-compiler-shares-the-apps-engine.md) and commit only published dependencies.
After independent review, deliver one pull request with auto-merge under [[release-29](../packages/release.md#release-29)] and the artifact policy [[release-58](../packages/release.md#release-58)].

### Handoff for publication

Record the exact outstanding steps with the prepared changes before delivery.
Once the registry supplies Playbook 21.0.0 and a compatible slc, verify the compiler's peer and Cligent ranges, then update [DR-241](../decisions/241-reviewable-builtin-gears.md) and [DR-237](../decisions/237-published-agent-runtime-floors.md) with the coordinated floor change.
Move the core to Cligent `^0.41.0`, all four Playbook consumers to `^21.0.0` and both shells to the compatible compiler.
Remove obsolete adapter and readiness paths, regenerate the lock, stage built-ins, refresh runtime fixtures and repeat the affected integration and shared-store checks on the published set.
The approved IDE release follows Playbook and slc, with no tagging or publishing in this work.
