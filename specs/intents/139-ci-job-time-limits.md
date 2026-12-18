<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-139: CI Job Time Limits

## Status

Planned on `ci-job-timeouts` (2026-12-18).
The decision and its review corrections are in `24e9435c`, `20f43d1c` and `f4527fc5`.
Task 1 is pending.

## Intent

Bound hangs like the stalled core shard on pull request #40 while allowing slow normal runs to finish, as decided in [DR-265](../decisions/265-ci-job-time-limits.md).
Preserve all other workflow behavior.

## Deliverables

- [x] Record the limits alongside the pull-request checks [[release-62](../packages/release.md#release-62)] and require coverage in the merge gate audit [[release-33](../packages/release.md#release-33)].
- [ ] Apply the specified limit to every CI job in every invocation.
- [ ] Make the workflow audit detect any missing or incorrect job limit.

## Tasks

1. Add the job-level `timeout-minutes` values from [[release-62](../packages/release.md#release-62)] to `.github/workflows/ci.yml`.
   Extend `scripts/ci-workflow.test.mjs` to compare the complete set of job names and limits with the specified table, including any job added without a limit.
   Verify both changes together and record the results here.

## Verification

For task 1, use Node 22 as in pull-request CI.

- Run `npm run prepush` for spec lint, build, catalog and type checks [[release-35](../packages/release.md#release-35)].
- Run `npm run test:affected -- --base origin/main` and confirm the script suite runs and passes the new workflow audit.
- Run `git diff --check --merge-base origin/main` and inspect `git diff --merge-base origin/main -- .github/workflows` for exactly one added limit per job matching [[release-62](../packages/release.md#release-62)] and no other workflow changes.

### Review and delivery after task 1

Obtain a clean independent review of the entire change from the merge base with `main` (initially `d5d5b12e`) through the final candidate, including the decision and both corrections.
Confirm passing verification evidence for that revision.
Open a pull request to `sublang-ai/spex-ide` targeting `main` and merge once `checks` and `artifact-policy` pass on the reviewed head [[release-29](../packages/release.md#release-29)].
