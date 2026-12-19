<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-142: Run Linux Browser Journeys on Affected Pull Requests

## Status

Task 1 complete on `affected-pr-linux-journeys` (2026-12-18).
The decision passed review at `c395e4fb`.
Independent review of the full change and pull-request delivery are pending.

## Intent

Catch regressions like the five Chromium failures first seen in App Release run `50265343525` before merge, without making unrelated changes wait for browsers or putting pull requests in the macOS queue.

## Deliverables

- [x] Record the selection and its rationale in [DR-199](../decisions/199-release-gated-full-validation.md), reconcile [DR-185](../decisions/185-the-suites-a-change-reaches.md), [DR-255](../decisions/255-two-repositories-spex-and-spex-ide.md) and the map, and specify the plan [[release-34](../packages/release.md#release-34)] and audit [[release-33](../packages/release.md#release-33)] in `c395e4fb`.
- [x] Task 1 runs all three Linux journey shards in parallel on qualifying pull requests. Other pull requests skip journeys without waiting.
- [x] Task 1 makes the existing `checks` result enforce the selected journeys [[release-44](../packages/release.md#release-44)] and verifies both selection and verdict.
- [x] Task 1 preserves the full validation and release matrices, full-only native acceptance and local affected-test behavior [[release-43](../packages/release.md#release-43)].

## Tasks

1. Share one journey platform selection between matrix generation and the verdict in `scripts/ci-verdict.mjs`, using the existing affected workspaces.
   Wire it into the existing journey job in `.github/workflows/ci.yml` and extend `scripts/ci-workflow.test.mjs` in the same commit.
   The decision commit already covers the spec changes.
   Record completion and verification here.

## Verification

### Task 1

Verified from the repository root on Node 22.24.0 with `FORCE_COLOR` unset.

- The focused `release-33` tests in `scripts/ci-workflow.test.mjs` first exposed the missing UI journey matrix and the verdict expecting a skip. All five passed after the change.
- `npm run prepush` passed the conflict, lint, build, catalog and type checks [[release-35](../packages/release.md#release-35)] with the existing `core-service-41` and bundle size warnings.
- `node scripts/affected-tests.mjs --base origin/main --github-output` reported `docs-only=false` and an empty selection for this branch.
- `npm run test:affected -- --base origin/main` passed all 149 script tests. The audit exercised the real matrix and verdict commands and checked the workflow wiring.
  - Each of `packages/ui`, `apps/server`, `packages/core` and `e2e` alone, a mixed selection containing one and `all` select shards 1–3 in parallel on `ubuntu-latest` only.
  - Documentation alone, an empty selection, desktop alone and near matches such as `packages/ui-extra` queue no journey runner. Non-full manual and push invocations also skip journeys. No pull request selects native acceptance.
  - `checks` waits for selected journeys and rejects failure, cancellation, a missing result or an unexpected skip. Only a skipped result passes for unselected journeys.
  - Full validation and releases retain all 16 workspace test rows. Linux and macOS each retain all three journey shards and native acceptance.
- `git diff --check --merge-base origin/main` passed. Inspection of `git diff --merge-base origin/main` found only the decision, this record and the three task files.

### Review and delivery after task 1

Obtain a clean independent review of the entire change from the merge base with `origin/main` (initially `54f55de9`) through the final candidate, including `c395e4fb`.
Confirm passing evidence for every required check on the final evaluated revision.
Open a pull request to `sublang-ai/spex-ide` targeting `main` and merge with a merge commit once `checks` and `artifact-policy` pass on the reviewed head [[release-29](../packages/release.md#release-29)].
