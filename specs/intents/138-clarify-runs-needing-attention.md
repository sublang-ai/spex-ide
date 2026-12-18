<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-138: Clarify Runs Needing Attention

## Status

All ten tasks implemented (2026-12-14) on `clarify-runs-needing-attention`.
The design is recorded in `00dfc7cd`, `ec33befe` and `174e7875`.
The second independent review left three points. Their fixes await re-review.

## Intent

Help a first-time reader understand what interrupted a run, what each action does and which work still needs attention under [DR-263](../decisions/263-controls-for-a-parked-run.md) and [DR-264](../decisions/264-what-needs-attention.md).
Keep Start in the interrupted conversation so staging another intent cannot cause work to be sent again.
Keep dependencies unchanged and leave pull request creation outside this run.

## Deliverables

- [x] The four remaining review corrections applied before implementation.
- [x] Now and Start agree with the core on the current conversation.
- [x] A run's controls, interruption and contribution to the attention count agree through recovery, refusal and restart.
- [x] The session and Dashboard share clear, accessible actions and explanations in English and Simplified Chinese.
- [x] Affected integration tests and browser journeys demonstrate the result.

## Tasks

1. **Finish the spec review.** Match the four remaining corrections from review findings 8, 10 and 11 to `174e7875` and apply them before changing code. Check the affected package items, decisions and map together and run spec lint.
2. **Keep the interrupted conversation current.** Align the UI selector with [[core-service-93](../packages/core-service.md#core-service-93)] and show the interrupted state in Now. Test ownership, selection with and without an older conversation, and Start staging without a new session or turn in [[dashboard-23](../packages/dashboard.md#dashboard-23)] and [[run-view-93](../packages/run-view.md#run-view-93)].
3. **Bind controls to the parked run.** Carry the run identity through the protocol, settlement and stored reading, revalidate recovery and ending targets on admission and record control kinds when turns start. Cover older readings, stale targets and reopening in [[storage-28](../packages/storage.md#storage-28)] and [[core-service-99](../packages/core-service.md#core-service-99)].
4. **Expose the shell's investigation.** Publish, persist and execute the separately advertised diagnosis through [[core-service-98](../packages/core-service.md#core-service-98)]. Exercise the real shell, pre-start refusal, failed turns, restart and question parks in [[core-service-166](../packages/core-service.md#core-service-166)] and [[core-service-120](../packages/core-service.md#core-service-120)]. Extend the stored reading test [[storage-28](../packages/storage.md#storage-28)] for investigation.
5. **Keep parked work attached to its intent.** Derive linked interruptions from the intent's own turns even after its session ceases to be current [[dashboard-10](../packages/dashboard.md#dashboard-10)]. Use the recorded park for the targeted close under [[core-service-46](../packages/core-service.md#core-service-46)]. Test that unanswered questions block Done, failures retain their causes and only a successful ending permits the linked verdict, even without cached controls [[core-service-104](../packages/core-service.md#core-service-104)].
6. **Supply the context for attention cards.** Derive the question relay or failure facts, playbook, onset and bounded title in [[core-service-49](../packages/core-service.md#core-service-49)]. Keep the opening work through replies and control turns. Verify linked and standalone entries, missing evidence and replay in [[core-service-164](../packages/core-service.md#core-service-164)].
7. **Count recovery as work.** Connect accepted recovery to the shared ledger and its notifications through settlement and release. Verify counts, other interruptions, repeat failures, blocked closes and restart in [[core-service-165](../packages/core-service.md#core-service-165)] and [[dashboard-17](../packages/dashboard.md#dashboard-17)].
8. **Explain failure and ending.** Name the failed step, simplify the shared cause catalogue and remove “Report it”. Share End run, its retained-work explanation and inline confirmation across the session, working line and Now, keeping independent verdicts distinct. Cover the catalogue and both kinds of park in [[run-view-148](../packages/run-view.md#run-view-148)], [[run-view-115](../packages/run-view.md#run-view-115)] and [[dashboard-23](../packages/dashboard.md#dashboard-23)].
9. **Make the session controls usable.** Build the shared action row and connect recovery choices, investigation and ending to the session notice. Exercise disabled and busy states, cancellation, keyboard focus, refusal and narrow layouts in [[run-view-131](../packages/run-view.md#run-view-131)], [[run-view-206](../packages/run-view.md#run-view-206)], [[run-view-149](../packages/run-view.md#run-view-149)] and [[run-view-165](../packages/run-view.md#run-view-165)].
10. **Connect the Dashboard cards.** Show the summary, identity and age, reuse the controls and apply the session's access and focus rules. Use the same ledger reading for Running and the attention count. Verify linked and standalone flows from the cards through the conversation, including retry and repeat failure, in [[dashboard-15](../packages/dashboard.md#dashboard-15)], [[dashboard-16](../packages/dashboard.md#dashboard-16)] and [[dashboard-68](../packages/dashboard.md#dashboard-68)].

## Verification

For each task, update the affected specs before changing code and include the corresponding tests in the same commit.
Update both PO catalogs with each UI change under [DR-078](../decisions/078-the-interface-speaks-the-readers-language.md).
Use the repository's affected checks [[release-43](../packages/release.md#release-43)] and explicitly select the changed browser journeys under [DR-039](../decisions/039-browser-acceptance-journeys.md), including the 320px cases in both languages.
Record the checks and results as each task lands, reusing results for unchanged inputs.

- Task 1. `npm run test:affected -- --base 57d6974d` selected only spec lint, which passed with the existing `core-service-41` warning.
- Task 2. The four Dashboard and Overview cases failed before the selector fix and passed through Restore and explicit Send afterward. UI type checking and both catalogs passed.
  `npm run test:affected -- --base 28ae9801` selected the UI workspace. Of 147 prerequisite script tests, 144 passed initially and the other three passed with loopback access and plain output.
  The selected UI suite passed 1,314 of 1,319 tests locally. The five Playbook catalog failures passed in isolation with the lockfile-verified 20.0.0 archive. The installed files differed from that archive despite reporting the same version.
- Task 3. The real shell kept the traced run identity across a restart and refused stale recovery and ending targets despite matching cached controls. Each accepted control left its hidden marker at its own turn's start.
  In an isolated lockfile install, the two affected script tests, 1,319 UI, 15 server and 29 desktop tests passed. Unchanged prerequisite results carry forward.
  The core suite passed 1,053 cases and skipped 20. All 11 failures passed with Git LFS available on the test path. The separately run storage reopening case also passed.
- Task 4. The locked Playbook 20.0.0 shell advertised only `give-up`. The core omitted investigation and refused it before a turn.
  A separate copy of the locally installed shell, which differs from the locked archive, advertised `investigate:1`. The real-shell test verified restart, stale requests, diagnosis and model refusal with the original failure and queue intact.
  On the locked install, 130 selected core tests, 1,121 related UI tests, 15 server tests, 29 desktop tests and both affected script tests passed.
- Task 5. Switching conversations preserved the linked question and failure cause. The real shell ended the recorded run without cached controls. Stale targets, refused or failed endings and remaining parks left the intent open.
  Two queue cases caught a guard that blocked independent verdicts during handoff. Both passed after narrowing it to the intent being ended.
  On the locked install, 135 distinct selected core tests, 1,121 related UI tests, 15 server tests, 29 desktop tests, both affected script tests and both core catalogs passed.
- Task 6. Linked and standalone entries kept the Captain's relay or the failed run's own facts through replay. The tests covered missing evidence, Unicode limits, nested adoption and work titles across answers, retries and endings.
  The locked install passed 143 selected core tests, 1,121 related UI tests, 15 server tests, 29 desktop tests and both affected script tests.
  The locked shell offered no investigation. Both control tests also passed with the locally installed shell, which offered investigation and retained the opening title through restart.
- Task 7. Linked and standalone retries left attention from acceptance through release. Subscriber notifications and the desktop count agreed at both boundaries. A blocked close kept the intent open, and a cut-off retry restored the original failure on restart and through explicit Restore.
  Two store cases exposed a second run inheriting the first run's failure time in a shared turn. Both passed after the fold attributed each failure and its runtime errors to the run.
  The locked install passed 124 selected core tests, including six persisted-store cases and six real recovery cases. Both control tests also passed with the locally installed shell advertising investigation. The client, shell and script checks from task 6 had unchanged inputs.
- Task 8. The session names the failed step and cause. The notice, working line and Now explain what End run keeps and confirm it inline. Drop remains a separate verdict where no run is parked.
  A delayed ledger update exposed focus returning to a disappearing control. The regression case passed after a successful close handed focus to the outcome or composer. Start still focuses the staged draft while Restore blocks sending.
  On the locked install, the affected UI checks passed across 39 test files, along with both catalogs, the UI build and the journey type check. All 12 selected Chromium journeys passed, including real linked question and failure endings, both languages at 320 pixels and both theme accessibility scans.
- Task 9. The session offers the advertised recovery choices and investigation alongside End run. Keyboard and refusal cases covered the exact control and run identity, busy states, staged work and the two confirmations. A short-window journey caught a list closing on pointer down and moving End run before release. Dismissing on click fixed both languages.
  On the locked install, 1,255 related UI tests passed, along with both catalogs, the UI build, journey type checking and 14 distinct Chromium journeys. The final sizing check kept two buttons side by side at 320 pixels in both languages.
  Seven of those journeys also passed with the locally installed Playbook, including the read-only diagnosis the locked shell does not advertise. A stray file alone can leave a call retryable on that shell, so the journeys check the residual path separately and exercise abandonment over an undone deletion on both shells.
- Task 10. Interrupted cards lead with the Captain's question or the failure cause and keep the work title, project, known command and age visible. They share the session's controls and access rules. The ledger moves a retry into Running and restores the card at the new onset after a second failure.
  The affected workspaces were the UI and browser journeys. On the locked install, 611 related UI tests passed across 13 files, along with both catalogs, the UI build, journey type checking and 18 distinct Chromium journeys. These covered linked and standalone work, refusal, focus, both languages at 320 pixels, the Dashboard fit sweeps and both accessibility themes.
  Eight of the journeys also passed with the locally installed Playbook. Its four retry journeys exercised Investigate and showed the diagnosis in the conversation while the failure stayed in attention.
- Review fixes. A failed reply retains the waiting run's controls, and Restore keeps each run's original failure evidence. Start hands focus to the draft once. The cards preserve attachment titles and literal question text, name their controls in context and distinguish abandonment from a verdict in both languages.
  In an isolated lockfile install, 52 ledger tests and nine core integration tests passed. Two investigation checks reported skips because the locked shell lacks the action. Both catalogs, the UI build, journey type checking, 397 UI tests and 18 Chromium journeys passed.
  Five core tests and five Chromium journeys passed separately with the locally installed shell that advertises Investigate. After extending the control target to cover a stopped run under a later error, both builds, seven ledger tests, 40 UI tests and six Chromium journeys passed.
- Second review. A stopped follow-up preserves the finished entry and its own run identity. The Dashboard and the session require confirmation before ending it. Investigation refusals apply on all shells, and the card checks each command and target exactly once.
  On the lockfile install, 19 ledger and close tests, 302 distinct UI tests and four Chromium journeys passed, along with core compilation, UI type checking and bundling.
