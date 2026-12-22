<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-144: Supervise Long Runs

## Status

Planned on `fix-long-run-supervision` (2026-12-21).
The branch started at `0f5e3877`.
The decisions in `f1044b7e` and their review fixes through `17ac7857` are in scope.
Tasks 1–4 complete. Independent review of the full change and delivery are pending.

## Intent

Let the Boss see who is working, follow a quiet handoff and answer a pending question after changing a player’s adapter in Settings.
Implement [DR-268](../decisions/268-a-session-keeps-its-players-adapters.md) and [DR-269](../decisions/269-work-and-waits-during-a-turn.md) with minimal changes.
If a remaining fix needs another decision or belongs upstream, report it and deliver the independent fixes.

## Deliverables

- [x] Task 1 keeps earlier sessions continuable on their original player adapters while new sessions use the new selection.
- [x] Task 2 explains the difference without blocking work and shows the settings each player will use.
- [x] Task 3 establishes the live call evidence and investigates both reported delays, recording measured findings, any IDE fix and any upstream dependency.
- [x] Task 4 shows active players, confirmed Captain work and timed waits, and verifies the complete change.
- [ ] After implementation, one independently reviewed pull request merges on green into `sublang-ai/spex-ide` → `main`.

## Tasks

Each numbered task is one commit.
Keep the affected spec items and tests in sync in that commit, update English and Simplified Chinese catalogs with changed messages, and record results here.

1. **Resolve player settings once in core.**
   Apply [[core-service-168](../packages/core-service.md#core-service-168)] to listing, first send, continuation and tuning validation, including role bindings.
   Preserve the other refusal cases in [[core-service-92](../packages/core-service.md#core-service-92)].
   Publish retained selections on listings and changes [[core-service-32](../packages/core-service.md#core-service-32)] [[core-service-34](../packages/core-service.md#core-service-34)].
   Replace the adapter refusal expectation in [[core-service-101](../packages/core-service.md#core-service-101)] and exercise [[core-service-170](../packages/core-service.md#core-service-170)].
2. **Explain retained adapters in the run view.**
   Use the reported defaults in the chip and editor and show one notice even before the player has a lane [[run-view-212](../packages/run-view.md#run-view-212)].
   Cover answering a parked question, focus, draft, model reports and removal of the notice [[run-view-213](../packages/run-view.md#run-view-213)] [[run-view-152](../packages/run-view.md#run-view-152)].
3. **Trace the handoffs and report live activity.**
   Measure the intervals below before optimizing and fix any demonstrated IDE bottleneck within scope.
   Report the evidence and ownership of work inside Playbook or Cligent, leaving their internals to those projects ([DR-003](../decisions/003-runtime-reuse.md)).
   Publish the current turn’s call evidence without exposing hidden records or charging gaps to agents [[core-service-169](../packages/core-service.md#core-service-169)] [[core-service-171](../packages/core-service.md#core-service-171)].
4. **Show calls and waits consistently.**
   Trace the incorrect label through live delivery and replay, correcting any lost player activity.
   Align the thread, state chip and composer [[run-view-37](../packages/run-view.md#run-view-37)] [[run-view-59](../packages/run-view.md#run-view-59)] [[run-view-53](../packages/run-view.md#run-view-53)].
   Exercise [[run-view-214](../packages/run-view.md#run-view-214)] and run all verification below against the final implementation.

## Verification

Use Node 22.19 or later and the locked dependencies (`npm ci` in a fresh checkout) isolated from unrelated edits.
Run only reached checks during each task and all of these checks in task 4.
Keep the file and name filters below aligned with the affected cases as they are added.
Leave full suites to CI.

- From the root run `npm exec --offline -- spex lint` after spec changes and `git diff --check "$(git merge-base origin/main HEAD)"`.
  Run `npm run prepush` for the final build, catalog, type, conflict and spec checks.
- For tasks 1 and 3, build with `npm run build -w packages/core` before testing, unless already built on the same inputs.
  Run the focused core tests from `packages/core`.

  ```sh
  LC_ALL=C LANG=C node --test --import=@sublang/spex/testing/exit-guard \
    --test-timeout=1200000 --test-concurrency=1 \
    --test-name-pattern='^(CORE-22:|core-service-(35|77|101|103|116|160|161|170|171):|first message refreshes|end-to-end turn produces|DR-032: a shared lane)' \
    dist/core.integration.test.js dist/session.test.js
  ```

  Verify an old session answers after restart, a new one uses the new provider, clearing an override restores distinct binding defaults and unrelated structural drift still refuses.
  Check hidden call boundaries, abort and restart without disclosing hidden traffic or increasing completed time during waits.
- For tasks 2 and 4, use the matching core build and run the focused UI tests from the root.

  ```sh
  npm test -w packages/ui -- src/components/run-view.test.tsx \
    src/components/step-calls.test.tsx src/lib/labels.test.ts src/state/reducer.test.ts \
    src/components/model-options.test.tsx src/components/dashboard-surface.test.tsx \
    -t 'RUN-(19|20|21|22|37|38|39|40)|run-view-(8/38|14:|133|138|143|152|190|191|194|213|214)|stateLabel|a Claude conversation|role and conversation|an inherited On|summary activity|a live turn with nothing to answer|holds queued messages through|stored mid-turn history|Captain conversation between turns|recorded position stands the run'
  ```

  Confirm the new cases ran, including the notice, an untraced prompt, nested parallel calls and an hour of silence with one player still working.
  Use a controlled clock for the three-minute wait after routing and the six-minute, 24-second wait from child step entry across reconnect.
- After the root build, run `npm run e2e -- tests/session.spec.ts --project=chromium --grep 'run-view-98:'` with Playwright Chromium installed.
  Verify the disabled composer reads “Working…” during the turn and accepts a follow-up after settlement [[run-view-98](../packages/run-view.md#run-view-98)] [[run-view-53](../packages/run-view.md#run-view-53)].
- For task 3 and final verification, drive the real shell with scripted providers in a scratch project through routing and a child playbook’s first call.
  Compare stored timestamps from routing finish to engagement and from child entry to first player call with elapsed time in the IDE’s record and checkpoint callbacks.
  Record the fixture, replay size, timings and remaining unaccounted time here, repeating the same input after any fix.
  Distinguish measured waits from suspected causes and report a failure to reproduce either delay.

### Task 1 results

Core now resolves the original player and role defaults from the first recorded context before applying conversation tuning.
Listings and state updates report the difference even before the first call.
The scripted providers confirmed that an answer after restart resumed the parked run on Claude, a new session used Codex, and clearing conversation tuning restored both role defaults.
Restoring the adapter removed the difference and applied current defaults.
An unreadable first context and independent changes to instructions, permissions, the Captain adapter or role assignments each refused opening before a provider call.

In an isolated checkout with Node 22.24.0 and the locked dependencies, the core build and all 31 focused tests above passed, including all seven new `core-service-170` cases.
Spec lint reported only the existing `core-service-41` warning and the merge-base whitespace check passed.

### Task 2 results

The run view shows one notice beside the composer, including players with no lane yet.
The chip and editor read the retained adapter, its defaults and the roles that override them.
The reviewer kept its Claude model report when Settings switched to Codex.
Resetting the effort returned it to the session default.
The notice preserved focus and the draft, survived reopening and let the Boss answer the pending question in the same session.
Restoring the adapter removed the notice without changing the transcript.

With the matching core build in the isolated Node 22.24.0 checkout, all 68 focused UI tests passed, including both `run-view-213` cases and the model editor checks.
The English and Simplified Chinese catalogs, UI type check and merge-base whitespace check passed.
Spec lint reported only the existing `core-service-41` warning.

### Task 3 results

Session listings and broadcasts now give the live turn, whether a Captain call is open and the time of the latest call boundary.
They share the completed-time calculation, so a hidden routing call can end without revealing its records or charging the next wait to the Captain.
The reading clears at finish or abort and stays absent for historical or incomplete streams.
The isolated Node 22.24.0 core build and all 32 focused tests passed, including the held routing call, gap, abort and restart in `core-service-171`.

To repeat the timing check, run the core command above on `dist/core.integration.test.js` alone with the filter `^core-service-77: the nested coder resumes across a reply and a retry$`.
Use the first `parkedRun` in its scratch Git project, where the scripted Captain selects dev and the analyst dispatches CODE.
At the first question, count the replay bytes and compare these stored timestamps:

- First hidden `captain_finished` to the dev `engage` event.
- CODE's `session.started` trace to the first `player_prompt` following its `player.call.started` trace.

Use a temporary Node import to time the IDE's `onStoredRecord` and `onCheckpoint` callbacks and Playbook's replay append and read, repository entry, worktree binding, claim acquisition, observation and ledger write.
Clip the spans to each interval and subtract their union to find the unattributed time.
Repeat with 128 text deltas (`i + "x".repeat(16384)` for indices 0–127) on the first routing response.
The original fixture before the change took 16 and 648 ms, including 1.68 and 9.37 ms in IDE callbacks.
The following measurements use the task 3 build, in milliseconds rounded independently.

| Replay bytes | Interval | Elapsed | IDE records | Playbook replay | Playbook repository | Unattributed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 184,557 | Routing to engagement | 11 | 1.19 | 8.72 | 0 | 1.09 |
| 184,557 | Child entry to prompt | 437 | 5.77 | 62.19 | 252.63 | 116.42 |
| 2,313,215 | Routing to engagement | 11 | 0.91 | 8.99 | 0 | 1.10 |
| 2,313,215 | Child entry to prompt | 461 | 8.02 | 68.59 | 274.53 | 109.86 |

No checkpoint overlapped either interval. Playbook reported the child call starting 5 ms before Cligent recorded the prompt in both runs.
Neither the three-minute nor the six-minute, 24-second delay reproduced.
Repository preparation took the largest measured share of the child handoff here. The timings establish no IDE bottleneck and do not explain the reported delays.
No performance change was justified. Identifying the operation in a slow run may require Playbook or Cligent timing from that run.

### Task 4 results

The thread used to name the Captain whenever it saw no open player. It also hid untraced prompts whenever a traced call was open.
The thread and dashboard now use the same evidence, matching each traced call to its prompt once and showing other running players separately.
The Captain needs a confirmed call. Otherwise the thread shows the current step when known and times the wait. The busy composer says “Working…”.

The controlled clock and recorded dev → decide run showed a three-minute routing wait and a six-minute, 24-second child wait across a history reload.
Both parallel players appeared, then the reviewer alone kept ticking through an hour of silence and a second reload.
An untraced player retained its own role and clock alongside a traced call. Finish, abort and loss of liveness cleared the reading.
The fixtures reproduce the display conditions. They do not establish which operation delayed the reported run.

With the same isolated Node 22.24.0 installation, all 32 focused core tests and 97 focused UI tests passed.
This includes the adapter change with a question pending across restart, distinct defaults after clearing an override, retained refusals, the notice and the new session's provider.
The core build, prepush, spec lint and merge-base whitespace check passed.
Lint retained the existing `core-service-41` warning and Vite warned about chunks over 500 kB.

The final real-shell runs below use the task 3 fixture and timing procedure, in milliseconds.
Neither delay reproduced. Checkpoints again fell outside the intervals. The child call started 6 and 5 ms before its prompt respectively.

| Replay bytes | Interval | Elapsed | IDE records | Playbook replay | Playbook repository | Unattributed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 184,557 | Routing to engagement | 10 | 1.16 | 7.16 | 0 | 1.68 |
| 184,557 | Child entry to prompt | 408 | 6.44 | 65.95 | 228.11 | 107.50 |
| 2,313,215 | Routing to engagement | 16 | 1.69 | 11.40 | 0 | 2.91 |
| 2,313,215 | Child entry to prompt | 415 | 5.45 | 65.90 | 235.52 | 108.13 |

### PR #46 verification

The focused UI filter now includes `run-view-14`. All 98 selected tests passed, including the check that opaque records preserve the wait start.
Repeating the task 3 fixture with 184,557 replay bytes took 11 ms from routing to engagement and 506 ms from child entry to prompt, with 1.96 and 117.95 ms unattributed.
With 2,313,215 bytes the same intervals took 17 and 480 ms, with 2.33 and 116.73 ms unattributed.
Neither reported delay reproduced. No checkpoint overlapped either interval.

For R1 the new `core-service-171` fixture reproduced a stale Captain call at a repeated turn start.
The repaired reading is idle at that start, active only during the fresh call and waiting from its finish.
Completed spans survive and interrupted Captain and player prompts add no time.
Repeating the task 3 measurements after this correction gave the following times in milliseconds.
Neither reported delay reproduced and no checkpoint overlapped either interval.

| Replay bytes | Interval | Elapsed | IDE records | Playbook replay | Playbook repository | Unattributed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 184,557 | Routing to engagement | 18 | 1.19 | 14.36 | 0 | 2.45 |
| 184,557 | Child entry to prompt | 488 | 7.17 | 76.10 | 290.17 | 114.57 |
| 2,313,215 | Routing to engagement | 12 | 1.17 | 9.60 | 0 | 1.23 |
| 2,313,215 | Child entry to prompt | 516 | 8.30 | 96.89 | 288.62 | 122.19 |

The focused Chromium journey reproduced the outdated composer expectation at `1358dcac`.
With the scripted journey and both live project cycles aligned to “Working…”, the scripted journey passed through settlement and follow-up.
The live project journey passed type checking and discovery only.
Repeating the task 3 fixture after this repair gave routing and child intervals of 11 and 481 ms for 184,557 replay bytes (1.49 and 112.89 ms unattributed), and 14 and 501 ms for 2,313,215 bytes (1.82 and 140.35 ms unattributed).
No checkpoint overlapped either interval and neither reported delay reproduced.

### Delivery after implementation

Compare the full candidate with the merge base of `origin/main` using `git diff origin/main...HEAD` and `git log origin/main..HEAD`, including the authorized starting scope and both decision commits.
Require a clean independent review of that full scope and passing evidence for every required check at the final evaluated revision.
Recheck changed inputs after fixes.
Open one PR to `sublang-ai/spex-ide` on `main` with the timing findings and any upstream dependency, without closing an issue.
Keep commits and PR text free of AI footers, session links and session IDs, with commit credits only as prescribed by [[git-4](../packages/git.md#git-4)].
Merge is authorized once green.
