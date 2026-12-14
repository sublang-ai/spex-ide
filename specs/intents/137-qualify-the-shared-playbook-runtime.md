<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-137: Qualify the Shared Playbook Runtime

## Status

All seven tasks complete (2026-12-13).
The design is recorded in `43b28608`, `5009f660` and `e5b0e513`.
Independent review is complete with the citation gaps in [[core-service-95](../packages/core-service.md#core-service-95)] and [[core-service-105](../packages/core-service.md#core-service-105)] resolved.
Pull request #35 merged in `87296b13`.
The corrected Playbook 21.0.0 pack passed the shared-session qualification on 2026-12-13.
IDE adoption awaits the published engine, a compatible published compiler and the upgrade work in the handoff below.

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
- [x] An evidence-backed follow-up for the lock left after a crash.
- [x] Upgrade instructions and exact remaining steps for the published engine, compiler and IDE.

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
The published set kept all five launcher adapters.
The candidate admitted Claude, Codex and OpenCode and refused Gemini and Kimi without changing the file.
The candidate copy omitted slc 0.24.0 because its peer range excludes Playbook 21.
The compiler selection checks use a stub.

### Runtime readiness

On each dependency set above, 17 core checks and 115 UI tests passed.
The protocol checks exercised the installed Claude and Codex SDKs and controlled runtime failures, including multiple target faults and separate credential guidance.
With OpenCode absent from a scratch process's search path, the candidate reported the missing CLI alone and preserved Cligent's diagnostic in English and Chinese.

### Candidate qualification

**Pass** for the pack from Playbook `798b4ce6` (SHA-256 `c820687d88e81eacde283c71c779d03f2cdd495016f5c81d1da68aa5c769d295`).
The earlier pack failed the snapshot check on active 20.0.0 jobs.
The repeat used IDE `87296b13` and retained the redacted report beside the original in `.spex-rsi/ir-137-playbook-21-c820687d/` outside Git.

- All five previous-writer cases in `legacy.json` used the installed CLI on both sides, from published Playbook 20.0.0 with Cligent 0.40.0 to packed Playbook 21.0.0 with Cligent 0.41.0. With unchanged definitions and module locations, waiting `/code` and `/decide` operations each received the task and answer once and preserved completed work. Only the matching v1 Captain hint carried over. A dismissed job also resumed.
- With the default CLI catalog, both replies were refused before any provider call. The manifest, replay and hints stayed byte-identical. Six bundled intents changed.
- The separately installed CLI and embedded SDK both resolved Playbook 21.0.0 and Cligent 0.41.0. Each continued the other's session and restored an interrupted nested review without repeating the decision commit. Job hints, copied large replay and assets and refusal by the previous reader passed [[release-61](../packages/release.md#release-61)].
- On that candidate set, seven suite files yielded 242 distinct passes after targeted corrections, including all 116 names from the original report. The anonymous-project test needed the harness's Git identity variables removed. The scripted reviewer now matches the role heading across both prompt versions. Its question and Drop tests passed on the candidate and on Playbook 20.0.0 with Cligent 0.40.0.

The 2026-12-14 review added the following upgrade checks on the same runtime versions, using IDE `fbbcc681` for the core checks.

- In `settled.json` the CLI continued an idle chat with fixed definitions. With the default catalog it refused chat and a new `/code` request in an idle session, chat after a completed `/inspect` job and `--retry-uncertain` after an interruption.
- In `ide-upgrade.json` the IDE advanced its managed global built-ins at startup. The core refused a chat turn and answers to two waiting questions with `invalid_config` naming all six changed intents before opening the runtime [[core-service-92](../packages/core-service.md#core-service-92)]. All CLI and IDE refusals left the manifest, replay and hints byte-identical with zero provider calls.
- Both questions remained parked. In the Dashboard data the linked intent moved from Interrupted to Finished and the standalone question left attention. These are core observations. The browser display, the relay journey and both dispatch journeys were untested on either set in this repeat.

Further checks at IDE `b44e0ce3` on the same runtime versions distinguish Restore from message submission.

- In `ide-upgrade.json` the scripted coder wrote a file on 20 and exited before returning. On 21, Restore used the attempted configuration and relayed Playbook's catalog refusal as `invalid_request` [[core-service-82](../packages/core-service.md#core-service-82)]. Both the first-turn and later-turn cases stayed uncertain with no new turn or provider call. The manifest, replay, any hints and the file were byte-identical. Neither case had an abandonment in progress.
- After refusal, the core still selected the recovery session and the intent read Working. The Dashboard selector found no current conversation for that same reading. Creating another conversation returned the intent to Up next. Finishing a different intent automatically dispatched the original request again [[core-service-94](../packages/core-service.md#core-service-94)]. In the other case, editing the queue entry first sent only the revised request. The scripted Captain called no player on either new session.
- On 2026-12-14 the revised [coordinated upgrade instructions](../../docs/storage.md#coordinated-writer-upgrades) passed re-inspection against [[release-61](../packages/release.md#release-61)]. They cover session-wide refusal in both hosts, checking Up next after refused recovery, stopping and snapshotting before upgrading all synced writers and the separate account-wide stop for incompatible claim layouts.

### Dashboard follow-up independent of adoption

On Playbook 20, `currentSessionOf` in `packages/ui/src/lib/sessions.ts` skips an interrupted conversation that still carries a recovery boundary when `continuable` is false [[core-service-93](../packages/core-service.md#core-service-93)].
When no other conversation is live or can continue, `ProjectGroup` shows an idle Now band [[dashboard-28](../packages/dashboard.md#dashboard-28)].
Start calls `stageDispatch` in `packages/ui/src/state/store.ts`, which then stages the intent on Captain home so that sending creates a new conversation [[run-view-86](../packages/run-view.md#run-view-86)].
If none is live but an older conversation can continue, Now shows the most recent such conversation and Start stages the queued intent there.
In both cases Now omits Drop for the interrupted intent.
Match the core's `currentSession` predicate in `packages/core/src/session.ts`, including `session.continuable || session.recovery` and the ownership checks.
Add a Now-band integration test with and without an older continuable conversation, verifying that Now shows the interrupted conversation and Drop for its open intent [[dashboard-41](../packages/dashboard.md#dashboard-41)].

On Playbook 20.0.0 and Cligent 0.40.0 alone, changing the coder's configured instruction made its conversation cease to be current (`settings-drift.json`).
The ledger then accepted Done on an unanswered intent and left its question parked.
A linked failure stayed Interrupted but lost its parked status and cause.
Standalone questions and failures left attention, which tracks the current conversation [[dashboard-1](../packages/dashboard.md#dashboard-1)].

Fix the ledger's restriction of parked conditions to the current conversation for linked intents.
Derive each open intent's questions and failures from its own attributed reports [[dashboard-10](../packages/dashboard.md#dashboard-10)].
Test that an unresolved question prevents Finished and Done, and that a parked failure keeps its cause and survives a later turn until resolved.
Check the standalone cases separately in the browser.

### Original integration coverage

The original integration runs reported 116 distinct passes per dependency set.
Of these, 31 test names cited [[core-service-77](../packages/core-service.md#core-service-77)] or [[core-service-84](../packages/core-service.md#core-service-84)].
That count did not establish coverage of every job-hint case.
The core now distinguishes the shell's ending from investigation and follows a retried run's destination when the trace omits its previous state.

The review added eight integration cases that passed on the candidate and skip on Playbook 20.
They exercise nested calls, retry, adoption, the first player after Restore and v1 hint selection on an active candidate checkpoint.
Changing only the sidecar isolates its session and digest checks from migration of an active 20.0.0 snapshot.
On both runtime sets the queue test drove two failed runs through core commands and verified that retrying one left the other blocking advancement [[core-service-95](../packages/core-service.md#core-service-95)].

### Paired audit method

Build in a separate copy using the supplied `sublang-playbook-21.0.0.tgz` for both the installed CLI and the IDE's embedded SDK.
Keep setup, paired checks and evidence outside Git, retaining the redacted report beyond scratch cleanup.
Follow [[release-60](../packages/release.md#release-60)] and run every case in [[release-61](../packages/release.md#release-61)]:

- Record the digest, IDE revision and exact versions resolved by both hosts, including Cligent 0.41.0.
- Exercise both directions of handoff, interrupted-call recovery and nonempty job hints on host-written data.
- Use pristine published 20.0.0 for forward migration and refusal on disposable copies of real 21-written sessions.
- Check the upgrade instructions and report each pass, failure or unrun case with its reason and evidence location.

### Shell SDK supply

Separate production installs of each shell passed [[app-shell-47](../packages/app-shell.md#app-shell-47)] and [[server-shell-25](../packages/server-shell.md#server-shell-25)] on macOS arm64 with both runtime sets above.
The desktop used Electron as Node and the server used Node.
The candidate installs again omitted the incompatible compiler.
The adapters loaded Claude SDK 0.3.325, Codex SDK 0.177.3 and OpenCode SDK 1.18.33.
Cligent's bundled executable paths ran Claude Code 2.1.325 and Codex 0.177.3.
OpenCode's external mode exercised the SDK without the operator's managed CLI.

The installed Codex SDK and CLI matched the registry's 0.177.3 packages byte for byte.
The lock now reproduces that pair and its platform packages instead of 0.166.0, replacing the `--no-save` install.
The local Cligent 0.40.0 edits changed delegation guidance and its Claude and Codex call sites.
The candidate's published Cligent 0.41.0 supplies the same guidance for explicit and inherited models.
It replaces the patch at the coordinated floor change under [DR-262](../decisions/262-qualify-playbook-21-before-adoption.md).

### Run presentation

The UI built and 230 tests passed on each runtime set above, including replay of the existing traces and the English and Chinese cases in [[run-view-192](../packages/run-view.md#run-view-192)].
Exchanges sharing a call UUID kept separate lines in one round.
Only the exchange with the accepted review outcome showed the evaluated revision.
An opened pull request showed its short published revision when supplied.
A refusal and all three check diagnoses showed none.

### Long-session memory follow-up

The isolated server retained replay after settlement.
The reported 12 GB heap requirement remains unexplained.

To reproduce at `501a0db6` (macOS arm64, Node 25.8.0, locked Playbook 20.0.0 and Cligent 0.40.0):

1. In a clean copy run `startServer` on loopback port 0 with `node --expose-gc --max-old-space-size=1024`, a fresh scratch home and Git project per series, and a separate subscribed WebSocket client.
2. Submit 64 numbered chat turns to one session. Use the real Captain with `fakeAdapterImports` returning 32 ASCII text deltas per turn, one small tool result and a fixed short acknowledgement. Clear the fake's `stats.runs` after each turn.
3. Wait for the expected turn count, inactive and non-live, then check the shared lease. Sample `heapUsed` every 5 ms and at open, release and send. At turn 1 and every eighth settlement collect three times on separate event-loop ticks. Request `history.get`, drain the socket, then reopen the same home in a fresh process and submit turn 65.

All sizes are MiB.
Replay measures the serialized records in `Store.records` at turn 64.
Heap readings follow collection except the sampled high.

| Bytes per delta | Replay | Heap at turns 1 / 32 / 64 | Sampled high | RSS at 64 | Heap on cold open / after turn 65 |
| --- | --- | --- | --- | --- | --- |
| 16 | 1.75 | 49.15 / 52.58 / 54.66 | 151.97 | 293.28 | 45.87 / 51.03 |
| 4096 | 9.71 | 49.24 / 56.57 / 62.70 | 166.09 | 659.48 | 53.84 / 58.26 |

- All 130 settlements left the lease idle [[core-service-91](../packages/core-service.md#core-service-91)]. Weak references to the live entries, controllers and hosts cleared at each collection checkpoint.
- Both histories returned 837 visible records out of 3,206. Removing only that session's `Store.records` entry in the disposable processes after the history read freed 3.63 and 11.60 MiB of heap respectively. RSS stayed high.
- In fresh servers, validate each fixed 65-turn history 32 times through `sessionStoreFor(id).validate(id)`. On the larger history the first result held heap at 65.47 MiB, falling to 53.51 after release. The 32nd fell from 64.25 to 52.28. The extra copy was transient.

Profile V8 and native allocations separately with representative long player runs and multiple indexed sessions.
Assess loading older replay on demand in `Store.readSession` while preserving history, replacement detection and the ledger's hidden control records.
The measurements do not justify dropping records at settlement.

### Crash recovery follow-up

An abrupt exit alone left both leases on disk but did not strand the session on either runtime set.
The incident report included no owner record, so the original cause remains open.

To reproduce at `1e8d8ca3` on macOS arm64 with Node 25.8.0, use the two isolated builds above:

1. Start a child with `startServer` on loopback port 0, a fresh home and Git project. Redirect the candidate's `_internal.entryPaths.parent` in every process to a private scratch directory before loading the host. A scratch home alone does not isolate account-wide claims.
2. Register the project, create a session and submit a chat turn over WebSocket. In the fake Claude adapter's first effect, confirm both owner records name the child's PID and machine identity, then call `process.exit(73)` without closing the server. Wait for exit.
3. Restart on the same home and machine identity without moving either lease. List the session, send `session.restore`, wait for settlement and submit another chat turn.

Both servers retired the home owner at startup and listed the interrupted turn as uncertain.
Restore retired the session owner and left one turn, then the next chat settled at two turns with the lease idle.
Both retired records preserved their original tokens.

Separate controls on both builds distinguished the owners:

| Owner | Observation |
| --- | --- |
| Spex home `.lease/owner.json` | A live child or a foreign machine identity blocked the whole home [[storage-26](../packages/storage.md#storage-26)]. |
| Playbook session `sessions/.<id>.lock/owner.json` | A second writer received `CaptainSessionLeaseActiveError` while the child lived. Substituting a live parent PID after exit simulated PID reuse and reported `active`. A foreign identity or truncated JSON reported `unknown`. Each substitution left the home available, withheld Restore and refused new input without changing the owner [[core-service-32](../packages/core-service.md#core-service-32)]. |
| Session publication | Exiting just before opening the staged `owner.json` left an empty `.<id>.lock.stage.<token>` that allowed acquisition. With the owner missing from the canonical directory in a disposable fixture, Playbook refused acquisition with “lease directory is incomplete or malformed”. |
| Git directory's `playbook-effect-claims/active` and the candidate's account-wide `.playbook-repository-entry-v2/scopes` | Acquire each separately with Playbook's repository coordinator. A live holder made the contender wait until cancellation. Malformed owner JSON refused entry. After abrupt exit with the original record intact, a new process acquired and released the claim with a fresh token. |

On recurrence, capture the refusing path and error, owner shape, machine match, PID probe result and any retirement conflict before intervention.
Take a reproducible session or claim failure to Playbook and a home failure to Spex.
Age alone cannot establish that a writer has died, so preserve live and unverifiable owners and the retirement records.

### Resuming dismissed jobs

On both Playbook 20.0.0 and the 21.0.0 candidate, park a job on a question, dismiss it, queue a second intent and resume the job.
Before the fix the ledger lost the question because the adopted run started in its saved state without a transition.
The second intent could start automatically or by dispatch, attention omitted the question and the answer could become the work title.
The same fold lost an adopted failure.

The fold now records the park the Captain confirms on resume under the new leaf run's id [[core-service-107](../packages/core-service.md#core-service-107)].
On both sets, tests independent of job hints verified attention and answer titles [[core-service-49](../packages/core-service.md#core-service-49)], dispatch refusal during a question, the hold on automatic advancement [[core-service-94](../packages/core-service.md#core-service-94)] and retry after a failure.

### Delivery

Set a scratch `SPEX_HOME` for every check and build only in clean copies.
Leave the live server on port 8137, its build, local exclusions and personal skills untouched.
Use signed-in agents for live checks, report key-only checks as unrun and remove scratch directories.
Verify changed inputs with the affected suites, spec lint, dependency and pre-push checks.
Keep the single installation required by [DR-167](../decisions/167-the-compiler-shares-the-apps-engine.md) and commit only published dependencies.
After independent review, deliver one pull request with auto-merge under [[release-29](../packages/release.md#release-29)] and the artifact policy [[release-58](../packages/release.md#release-58)].

### Handoff for publication

1. The corrected pack passed the paired audit above. Repeat it if the candidate digest changes. Before publication, ask Playbook to update its refusal message and 21.0.0 release and preparation notes. A changed catalog prevents continuation of the entire session, even after a job finishes. Further work requires a new session.
2. After Playbook 21.0.0 is published, have slc adopt its definitions and refresh its pipeline pins. Set `SLC_VERSION` to the published compiler version and check `npm view "@sublang/slc@$SLC_VERSION" peerDependencies dependencies --json`. Its required Playbook peer must admit 21.0.0 and its Cligent dependency must admit 0.41.0.
3. Update [DR-241](../decisions/241-reviewable-builtin-gears.md) and [DR-237](../decisions/237-published-agent-runtime-floors.md) first. Move the core to Cligent `^0.41.0`, the root, core and both shells to Playbook `^21.0.0`, and both shells to a caret on that verified slc release. Keep their three SDK declarations. Remove the old adapter and readiness paths.
4. At adoption, decide whether and how to present Playbook's advertised `investigate:<n>` and `close-delivered` actions separately from Drop, which invokes only `give-up` [[core-service-98](../packages/core-service.md#core-service-98)]. Remove the Playbook 20 hold in `docs/storage.md` and keep the session guidance.
   - Add a **Breaking** entry under `[Unreleased]` in `CHANGELOG.md` before shipping. Tell users to restore interrupted turns, answer questions and finish or drop parked work on 20 before upgrading. Conversations with the changed built-ins require a new session on 21.
   - For managed built-in upgrades, explain the change and offer a new conversation without suggesting users change settings back. Preserve that option for reversible settings changes.
   - Walk through a refused Restore in the browser. Check the blocked composer and available recovery and Drop controls. Switch conversations and inspect Up next. With a live provider in a disposable project, finish a different intent and check whether the automatically resent request repeats the interrupted call's recorded project change. Before shipping, decide whether to hold automatic advancement after a refused Restore.
5. In a clean copy regenerate the lock with `npm install --package-lock-only --ignore-scripts`, run `npm ci` and stage the installed built-ins with `node packages/core/scripts/stage-builtins.mjs`. Recapture machine graphs, parked failures and the scripted browser failure. Run `npm run test:dependencies`, `npm run prepush` and `npm run test:affected`. Verify the job-hint tests run on the published set and repeat the paired audit with the registry CLI and embedded SDK.
   - Update both proposal matchers in `packages/core/src/testing/develop-run.ts` for the new DECIDE prompts. Script DEV's required IR and implementation phases in place of the direct commit, check call counts and run both journeys in `e2e/tests/dispatch.spec.ts`.
   - Verify the shared question script in `e2e/tests/relay.spec.ts` as well as the core question and Drop tests.
6. The approved IDE release follows the verified Playbook and slc releases. Follow the [coordinated writer upgrade](../../docs/storage.md#coordinated-writer-upgrades), including the account-wide stop for earlier development hosts. This work creates no tags and publishes nothing.
