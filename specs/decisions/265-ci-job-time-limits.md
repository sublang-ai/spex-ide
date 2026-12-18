<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-265: CI Job Time Limits

## Status

Accepted (2026-12-18).

## Context

On pull request #40, core shard 1/4 hung in `Tests the change reaches` and ran for 104 minutes before cancellation, while its three siblings finished in under seven minutes [[1]].
CI left every job at GitHub’s six-hour default [[2]].
The macOS test job has taken about an hour ([DR-185](185-the-suites-a-change-reaches.md)), while the classification job that every suite waits for usually takes seconds.

## Decision

Every CI job declares one time limit across pull requests, manual runs and release validation, with headroom for its slowest normal run.
Each matrix row gets the job’s full allowance from its own start on a runner.
Reaching the limit cancels the job [[2]].

## Consequences

The existing `checks` gate blocks validation after a timeout ([DR-199](199-release-gated-full-validation.md)).
Faster test shards share the allowance needed by the slowest platform.
Within a suite, events still bound individual steps ([DR-145](145-merge-on-green.md)).

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/50242992789/attempts/1 "Spex IDE pull request #40, first CI attempt"
[2]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes "GitHub Actions job time limits"
