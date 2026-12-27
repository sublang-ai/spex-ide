<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-266: macOS Tests on One Node Version

## Status

Accepted (2026-12-18); revised (2026-12-27).
Amends [DR-185](185-the-suites-a-change-reaches.md), [DR-199](199-release-gated-full-validation.md), [DR-229](229-the-cores-suite-in-four-parts.md), [DR-265](265-ci-job-time-limits.md).

## Context

On 2026-12-18 two App Release runs at the same commit each requested 15 macOS jobs [[1]] [[2]].
Five test parts on each of Node 22 and 24 competed with three journey shards, desktop browser acceptance and packaging.
GitHub Free allows up to five concurrent macOS jobs on standard hosted runners [[3]].

| First attempt | Peak concurrent macOS jobs | Jobs cancelled without a runner | Time from job creation |
| --- | ---: | --- | --- |
| Manual validation [[1]] | 5 | Two core parts | 41–42 minutes |
| Tag `app-v0.9.0-beta.31` [[2]] | 4 | Three test parts and desktop browser acceptance | 39–49 minutes |

No test failed.
The cancellations caused `checks` to fail in both attempts and blocked publication of the tag.

On 2026-12-24 and 2026-12-25 two beta releases, each asking for ten macOS jobs, needed five and three attempts and took 113 and 78 minutes, though no test failed [[4]] [[5]].
In their first attempts three and seven of the ten macOS jobs got a runner within about half an hour, and the rest were cancelled unstarted.
On 2026-12-27 full validation asking for four macOS runners had the fourth cancelled unstarted after 15 minutes while the other three ran [[6]].
Over these three runs at most three macOS jobs ran at once.
In later attempts one of three jobs asked for at once [[5]], and one asked for alone [[4]], were also cancelled unstarted after 15 minutes.

## Decision

Full validation runs workspace tests on Node 22 on Linux, macOS and Windows, and adds Node 24 only on Linux.
Each Linux row keeps the four core parts and one job for the remaining suites and gates ([DR-229](229-the-cores-suite-in-four-parts.md)).
The macOS row runs as two jobs, each taking half of the core's files, the second after the remaining suites and gates.
The browser journeys run in two shards on macOS and three on Linux.
Full validation runs in three stages, each starting when the one before has passed: the workspace tests, then the browser journeys, then native browser acceptance.
A release dispatch so asks for at most three macOS runners at once: the Mac package beside, in turn, the two test jobs, the two journey shards and native browser acceptance.
Asking for fewer at once lowers the chance of a cancellation and does not remove it: of four asked for at once the fourth was cancelled unstarted [[6]], and so was one asked for alone [[4]].
Windows keeps its single job and existing subset.

Node 22 is the oldest supported major ([DR-079](079-the-core-speaks-the-homes-language.md)) and runs the native packaging tools.
Choosing Node 24 alone would leave the workspace suites untested on macOS at that floor.

One macOS job for the whole core, or one for all journeys, was declined: the unsplit macOS rows ran 66 and 70 minutes ([DR-229](229-the-cores-suite-in-four-parts.md)) and a journey shard has taken 19 ([DR-265](265-ci-job-time-limits.md)), so either would come near its job's time limit.

## Consequences

The full test matrix has 13 jobs, two of them on macOS.
A macOS test job took 17 minutes and a macOS journey shard 22 [[6]], where the longest macOS job of the 2026-12-25 release took 15 [[5]].
Staging lengthens a run that gets its runners at once: about 55 minutes on macOS, where the unstaged run took 36 with one shard cancelled [[6]]; the stages take 17, 22 and 3 minutes with a wait of about 5 for each later stage's runner.
A stage that fails or is cancelled skips the later ones, and re-running the failed jobs resumes from it.
Each stage asks for its runners anew, so a cancellation in one holds back the stages after it until then.
A test failing on any platform leaves the journeys unrun, so a journey it would have failed shows only in the next run.
A macOS job can still be cancelled unstarted, and a cancelled validation job still blocks publication ([DR-199](199-release-gated-full-validation.md)); re-running the failed jobs remains the remedy.
Seeding the caches after a lock change asks for two more macOS runners, and a rehearsal or another repository's run for more, so a release dispatched while one runs exceeds three.
The time limits stay ([DR-265](265-ci-job-time-limits.md)): scaled from the slowest runs it records, a macOS test job could take about 60 minutes of its 90 and a macOS journey shard 28 of its 60, where the smaller jobs had three times their slowest.

The shipped Mac app runs its core on Electron’s Node 24 ([DR-081](081-the-app-supplies-the-compiler.md)).
On macOS, full validation exercises the core on that Node major only through desktop browser acceptance in Electron: the browser journeys run the server shell on Node 26, which meets the compiler's floor ([DR-081](081-the-app-supplies-the-compiler.md)).
We accept that a regression specific to the combination of macOS and Node 24 can escape the workspace suites.

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/50304951553/attempts/1 "App Release manual validation, first attempt"
[2]: https://github.com/sublang-ai/spex-ide/actions/runs/50317222432/attempts/1 "App Release for app-v0.9.0-beta.31, first attempt"
[3]: https://docs.github.com/en/actions/reference/limits "GitHub Actions limits for hosted runners"
[4]: https://github.com/sublang-ai/spex-ide/actions/runs/51597292282 "App Release for app-v0.9.0-beta.32"
[5]: https://github.com/sublang-ai/spex-ide/actions/runs/51747345862 "App Release for app-v0.9.0-beta.33"
[6]: https://github.com/sublang-ai/spex-ide/actions/runs/52036853763/attempts/1 "Full validation of the two-job macOS layout, first attempt"
