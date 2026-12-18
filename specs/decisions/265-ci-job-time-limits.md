<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-265: CI Job Time Limits

## Status

Accepted (2026-12-18).

## Context

On pull request #40, core shard 1/4 hung in `Tests the change reaches` and ran for 104 minutes before cancellation, while its three siblings finished in under seven minutes [[1]].
CI left every job at GitHub’s six-hour default [[2]].

The hour-long macOS test runs in [DR-185](185-the-suites-a-change-reaches.md) predate the split of the core suite into four shards ([DR-229](229-the-cores-suite-in-four-parts.md)).
The sample includes successful jobs after sharding, even when another job in the same run failed.

| Job | Longest observed time on a runner |
| --- | --- |
| `changes` and `checks` | Under a minute each [[3]] |
| `test` | 29 min 2 s in `spex` [[4]] and 19 min 38 s in `spex-ide` [[5]] |
| `journeys` | 19 min 15 s [[3]] |
| `desktop-browser` | 4 min 40 s [[6]] |

## Decision

Every CI job declares one time limit across pull requests, manual runs and release validation, with headroom for its slowest normal run.
Each matrix row gets the job’s full allowance from its own start on a runner.
Reaching the limit cancels the job [[2]].

## Consequences

The existing `checks` gate blocks validation after a timeout ([DR-199](199-release-gated-full-validation.md)).
The initial limits allow at least three times the longest observed duration for each job.
A stalled Linux test shard can therefore hold up a pull request for the same 90 minutes as a macOS shard.
Within a suite, events still bound individual steps ([DR-145](145-merge-on-green.md)).

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/50242992789/attempts/1 "Spex IDE pull request #40, first CI attempt"
[2]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes "GitHub Actions job time limits"
[3]: https://github.com/sublang-ai/spex/actions/runs/45742890087/attempts/1 "Spex CI classification, verdict and macOS journey shard 1"
[4]: https://github.com/sublang-ai/spex/actions/runs/46390485249/job/141779472274 "Spex macOS core shard 2/4 on Node 22"
[5]: https://github.com/sublang-ai/spex-ide/actions/runs/50265343525/job/155034368553 "Spex IDE macOS core shard 2/4 on Node 24"
[6]: https://github.com/sublang-ai/spex/actions/runs/47608423027/job/145952362241 "Spex macOS desktop browser acceptance"
