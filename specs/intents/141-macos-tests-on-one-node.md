<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-141: Run macOS Workspace Tests on Node 22 Only

## Status

Planned on `single-node-macos-tests` (2026-12-18).
The decision landed on this branch in `c3c7b4bf` with review corrections in `c6a9c6f9`.
Task 1, independent review of the full change and pull-request delivery are pending.

## Intent

Reduce the demand for macOS runners that blocked App Release by halving the full matrix’s macOS test jobs.
Keep both Node versions on Linux and accept the gap in macOS workspace coverage on Node 24 under [DR-266](../decisions/266-macos-tests-on-one-node.md).

## Deliverables

- [x] Record the decision and coverage tradeoff in [DR-266](../decisions/266-macos-tests-on-one-node.md), align [DR-199](../decisions/199-release-gated-full-validation.md), [DR-229](../decisions/229-the-cores-suite-in-four-parts.md) and the map, and specify the matrix [[release-34](../packages/release.md#release-34)] and its audit [[release-33](../packages/release.md#release-33)].
- [ ] Task 1 generates the 16 full test jobs and checks the exact rows and parts in the workflow audit.
- [ ] Task 1 preserves pull-request selection, Windows checks, journeys, desktop browser acceptance, packaging, job time limits and the final `checks` gate.

## Tasks

1. Remove only the macOS Node 24 row from the full branch of `testMatrix` in `scripts/ci-verdict.mjs` and the corresponding expectation in `scripts/ci-workflow.test.mjs`.
   Verify the result and record the evidence and completion here in the same commit.
   The decision and release items above already specify the target behavior.

## Verification

### Task 1

From the repository root on Node 22 with `FORCE_COLOR` unset, run the following checks on the candidate.

- Run `npm run prepush` for spec lint, build, catalogs and type checks [[release-35](../packages/release.md#release-35)].
- Run `npm run test:affected -- --base origin/main` and confirm the script suite passes, including the full matrix and unchanged pull-request cases in the workflow audit.
- Run `CI_FULL=true CI_AFFECTED=all node scripts/ci-verdict.mjs --matrix` and inspect the 16 entries.
  Linux on Node 22, Linux on Node 24 and macOS on Node 22 must each have `rest` and `core 1/4` through `core 4/4`, with just one Windows Node 22 `all` entry.
- Run `git diff --check --merge-base origin/main` and inspect `git diff --merge-base origin/main -- scripts .github/workflows`.
  Confirm the only script changes remove that row and its expectation, with no workflow edits.
  The five macOS tests plus three journey shards, one desktop browser job and one package build bring App Release from 15 macOS jobs to 10.

### Review and delivery after task 1

Obtain a clean independent review of the entire diff from the merge base with `origin/main` (initially `9b3af2e6`) through the final candidate, including `c3c7b4bf` and `c6a9c6f9`.
Confirm passing evidence for every required check on the final evaluated revision.
Open a pull request to `sublang-ai/spex-ide` targeting `main` and merge with a merge commit once `checks` and `artifact-policy` pass on the reviewed head [[release-29](../packages/release.md#release-29)].
