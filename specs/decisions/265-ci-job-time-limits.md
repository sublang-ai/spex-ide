<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-265: CI Job Time Limits

## Status

Accepted (2026-12-18).
Amended by [DR-266](266-macos-tests-on-one-node.md).

## Context

On pull request #40, core shard 1/4 hung in `Tests the change reaches` and ran for 104 minutes before cancellation, while its three siblings finished in under seven minutes [[1]].
CI left every job at GitHub’s six-hour default [[2]].

The hour-long macOS test runs in [DR-185](185-the-suites-a-change-reaches.md) predate the split of the core suite into four shards ([DR-229](229-the-cores-suite-in-four-parts.md)).
The sample covers pull requests and full validation in `spex` from sharding on 2026-11-09 to the repository split on 2026-12-06, then in `spex-ide` through 2026-12-18.
It measures each successful CI job or matrix row from runner start to completion, even when another job failed.

| Job | Longest observed time on a runner |
| --- | --- |
| `changes` without the documentation-only step | Under a minute [[3]] |
| `checks` | Under a minute [[3]] |
| `test` | 29 min 2 s in `spex` [[4]] and 19 min 38 s in `spex-ide` [[5]] |
| `journeys` | 19 min 15 s [[3]] |
| `desktop-browser` | 4 min 40 s [[6]] |

For documentation alone, `changes` took about 2 to 19 minutes in `spex`, where it also built and tested the CLI [[7]] and the longest run included proof checks [[8]].
No sampled `spex-ide` job ran the documentation-only step, which installs dependencies and lints the specs.
The 10-minute allowance for `changes` is an estimate for that lighter workload.

## Decision

Every CI job declares one time limit across pull requests, manual runs and release validation, with headroom for its slowest normal run.
Each matrix row gets the job’s full allowance from its own start on a runner.
Reaching the limit cancels the job [[2]].

## Consequences

The existing `checks` gate blocks validation after a timeout ([DR-199](199-release-gated-full-validation.md)).
The limits for `test`, `journeys`, `desktop-browser` and `checks` allow at least three times their longest observed durations, and one and a half times for `test` and twice for `journeys` those projected for the larger macOS jobs of [DR-266](266-macos-tests-on-one-node.md).
The same `test` limit applies to every platform, so a stalled Linux shard can hold up a pull request for 90 minutes.
Within a suite, events still bound individual steps ([DR-145](145-merge-on-green.md)).

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/50242992789/attempts/1 "Spex IDE pull request #40, first CI attempt"
[2]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes "GitHub Actions job time limits"
[3]: https://github.com/sublang-ai/spex/actions/runs/45742890087/attempts/1 "Spex CI classification, verdict and macOS journey shard 1"
[4]: https://github.com/sublang-ai/spex/actions/runs/46390485249/job/141779472274 "Spex macOS core shard 2/4 on Node 22"
[5]: https://github.com/sublang-ai/spex-ide/actions/runs/50265343525/job/155034368553 "Spex IDE macOS core shard 2/4 on Node 24"
[6]: https://github.com/sublang-ai/spex/actions/runs/47608423027/job/145952362241 "Spex macOS desktop browser acceptance"
[7]: https://github.com/sublang-ai/spex/actions/runs/44996952915/job/137129939464 "Spex documentation-only job in 1 min 58 s"
[8]: https://github.com/sublang-ai/spex/actions/runs/47629594967/job/146018812455 "Spex documentation-only job with proof checks in 18 min 51 s"
