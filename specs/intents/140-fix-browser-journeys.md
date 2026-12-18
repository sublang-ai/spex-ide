<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-140: Fix Five Release-Blocking Browser Journeys

## Status

Task 1 complete on `fix-browser-journeys` (2026-12-18).
Independent review and pull-request delivery remain pending.

## Intent

Resolve the five Linux Chromium failures in App Release run `50265343525` at `d5d5b12e`.
Use the existing attention and parked-run decisions [DR-264](../decisions/264-what-needs-attention.md) and [DR-263](../decisions/263-controls-for-a-parked-run.md) with the adopted Playbook runtime [DR-262](../decisions/262-qualify-playbook-21-before-adoption.md).
Limit changes to these failures.

## Deliverables

- [x] All five cases reproduced before editing, with evidence and correction locations below.
- [x] Both English Retry cases at `e2e/tests/dashboard-attention.spec.ts:133` pass for standalone and linked work, including label fit, settlement and a second failure [[dashboard-68](../packages/dashboard.md#dashboard-68)].
- [x] At `e2e/tests/ownership.spec.ts:23`, another runtime's queue row and session identify where they run without local Start, continuation or attention [[dashboard-67](../packages/dashboard.md#dashboard-67)] [[run-view-33](../packages/run-view.md#run-view-33)].
- [x] The English repository-evidence case at `e2e/tests/recover.spec.ts:494` verifies the advertised choices, fit, abandonment confirmation and one named recovery [[run-view-149](../packages/run-view.md#run-view-149)].
- [x] The English player-failure case at `e2e/tests/recover.spec.ts:578` verifies the shared action row, earlier-step choices and one resume [[run-view-165](../packages/run-view.md#run-view-165)].
- [x] The final candidate passes the focused checks and the full local Chromium suite, including Simplified Chinese coverage.

## Tasks

1. Complete all five cases and their verification in one commit.
   Reproduce the failures together, then make the smallest corrections to the product or journeys with their regression coverage.
   Compare the English `labelsFit` result with Simplified Chinese and check actual fit under [DR-041](../decisions/041-chrome-that-fits.md).
   Check ownership under [DR-134](../decisions/134-execution-ownership.md), including the queue [[dashboard-29](../packages/dashboard.md#dashboard-29)], ledger [[dashboard-10](../packages/dashboard.md#dashboard-10)] and attention [[dashboard-54](../packages/dashboard.md#dashboard-54)].
   Check both parks against the run's own state [DR-061](../decisions/061-run-state-from-frames.md) and failure notice [DR-075](../decisions/075-a-failure-says-what-and-what-now.md).
   Preserve required assertions and update affected package verification items and the map in this task if their coverage or summaries change.
   If requirements conflict, stop and refer the specific conflict to DECIDE.

## Verification

### Task 1

Run the hermetic Chromium journeys [DR-039](../decisions/039-browser-acceptance-journeys.md) from the repository root with `SPEX_E2E_LIVE` unset and a compiler-compatible Node version (CI uses Node 24).
Before any fix, run `npm ci`, `npm run build` and `npx playwright install chromium` (on Linux use `npx playwright install --with-deps chromium`).
Confirm the server build staged `packages/ui/dist` in `apps/server/ui-dist` with `diff -qr packages/ui/dist apps/server/ui-dist`.
Run all three files together, retaining the failing assertions and traces for comparison.
If a case passes on the host, reproduce it locally under Linux Chromium before deciding what to change.

```sh
npm run e2e -- tests/dashboard-attention.spec.ts tests/ownership.spec.ts tests/recover.spec.ts
```

On the corrected inputs, run `npm run prepush` to rebuild and check specs, catalogs and types [[release-35](../packages/release.md#release-35)].
Repeat the staging comparison and the three-file run, checking all five cases and their available Simplified Chinese variants.
Run `npm run test:affected -- --base origin/main` [[release-43](../packages/release.md#release-43)] and `git diff --check --merge-base origin/main`.
Run `npm run e2e` locally without filters or sharding because pull-request checks omit journeys.
Record commands, outcomes and suite totals against the evaluated inputs, repeating affected checks after any further edits.

### Task 1 results

Before edits at `758716dd`, the three-file run failed only ownership on macOS (Node 25.8.0) and all five reported cases on local Ubuntu 24.04 ARM64 (Node 24.24.0).
The offline guest used the locked packages with `npm ci --offline --ignore-scripts --no-audit --no-fund` and `npm rebuild --offline better-sqlite3 esbuild` because the desktop Git download was unavailable.

- **Four product failures.** Both Dashboard retries failed during investigation and both parked-run journeys failed their busy-label check. In Linux Chromium with DejaVu Sans, the padded “Investigating…” button needed 96.16px at its natural width and wrapped to 32px inside 30px. The Chinese label fit. Wider buttons broke the first pair at 320px. Removing horizontal padding in `packages/ui/src/components/ParkedActions.tsx` reduced the natural width to 92.16px while preserving the 96px boxes.
- **One journey failure.** The ownership trace showed Start staging in the interrupted session as required [[run-view-86](../packages/run-view.md#run-view-86)]. The journey now checks that draft and disabled Send, then the history notice after reassignment. A real core submission from a fresh local session verifies the ownership refusal and zero turns [[core-service-47](../packages/core-service.md#core-service-47)].
- **Verification.** Build and staging comparison passed and all 23 focused journeys passed on each platform. Prepush passed with the existing `core-service-41` lint warning. With forced color disabled so the runner checks could parse their output, all 148 script and 1,420 UI tests passed. The merge-base whitespace check passed.
- **Full suite.** The first run passed 138, skipped one and failed during scratch-directory cleanup in `fit.spec.ts:1655` (`ENOTEMPTY`). On unchanged inputs with a fresh `TMPDIR` and separate output, the unfiltered rerun passed 139 with zero failures. Both runs skipped the compiled example because its captured fixture is absent [[playbook-library-87](../packages/playbook-library.md#playbook-library-87)].

### Review and delivery after task 1

Obtain a clean independent review of the entire `git diff origin/main...HEAD` from the merge base through the final candidate, including any authorized work present at branch creation.
Confirm passing evidence for every required check at that revision.
Open a pull request to `sublang-ai/spex-ide` targeting `main` and merge once `checks` and `artifact-policy` pass on the reviewed head [[release-29](../packages/release.md#release-29)].
