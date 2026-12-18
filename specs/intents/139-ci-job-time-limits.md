<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-139: CI Job Time Limits

## Status

Task 1 complete on `ci-job-timeouts` (2026-12-18).
The decision and its review corrections are in `24e9435c`, `20f43d1c` and `f4527fc5`.
Independent review and pull-request delivery are pending.

## Intent

Bound hangs like the stalled core shard on pull request #40 while allowing slow normal runs to finish, as decided in [DR-265](../decisions/265-ci-job-time-limits.md).
Preserve all other workflow behavior.

## Deliverables

- [x] Record the limits alongside the pull-request checks [[release-62](../packages/release.md#release-62)] and require coverage in the merge gate audit [[release-33](../packages/release.md#release-33)].
- [x] Apply the specified limit to every CI job in every invocation.
- [x] Make the workflow audit detect any missing or incorrect job limit.

## Tasks

1. Add the job-level `timeout-minutes` values from [[release-62](../packages/release.md#release-62)] to `.github/workflows/ci.yml`.
   Extend `scripts/ci-workflow.test.mjs` to compare the complete set of job names and limits with the specified table, including any job added without a limit.
   Verify both changes together and record the results here.

## Verification

Task 1 passed on Node 22.24.0.

- `npm run prepush` passed spec lint, build, catalog and type checks [[release-35](../packages/release.md#release-35)].
- `npm run test:affected -- --base origin/main` ran the script suite and passed all 148 tests, including the new workflow audit.
- The audit failed before the limits were added and rejected a wrong value, a missing limit and an extra job without a limit in isolated copies.
- `git diff --check --merge-base origin/main` passed and `git diff --merge-base origin/main -- .github/workflows` showed exactly one added limit per job matching [[release-62](../packages/release.md#release-62)] and no other workflow changes.

### Review and delivery after task 1

Obtain a clean independent review of the entire change from the merge base with `main` (initially `d5d5b12e`) through the final candidate, including the decision and both corrections.
Confirm passing verification evidence for that revision.
Open a pull request to `sublang-ai/spex-ide` targeting `main` and merge once `checks` and `artifact-policy` pass on the reviewed head [[release-29](../packages/release.md#release-29)].
