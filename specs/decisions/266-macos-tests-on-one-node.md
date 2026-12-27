<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-266: macOS Tests on One Node Version

## Status

Accepted (2026-12-18); revised (2026-12-27).
Amends [DR-185](185-the-suites-a-change-reaches.md), [DR-199](199-release-gated-full-validation.md), [DR-229](229-the-cores-suite-in-four-parts.md), [DR-265](265-ci-job-time-limits.md).
Amended by [DR-279](279-jobs-no-runner-picked-up-are-re-run.md).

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
In later attempts one of three jobs asked for at once [[5]], and one asked for alone [[4]], were also cancelled unstarted after 15 minutes.

On 2026-12-27 full validation asking for four macOS runners at once had the fourth job cancelled unstarted after 15 minutes while the other three ran [[6]].
Full validation asking for two at once then had one cancelled unstarted; asked for alone, that job was cancelled unstarted again, and on the third attempt a runner picked it up within seconds [[7]].
Three macOS jobs of these two runs started five minutes after being asked for [[6]] [[7]].

## Decision

Full validation runs workspace tests on Node 22 on Linux, macOS and Windows, and adds Node 24 only on Linux.
Each Linux row keeps the four core parts and one job for the remaining suites and gates ([DR-229](229-the-cores-suite-in-four-parts.md)).
The macOS row runs as two jobs, each taking half of the core's files, the second after the remaining suites and gates.
The browser journeys run in two shards on macOS and three on Linux.
Native browser acceptance starts when the journey jobs have ended, whatever their result.
A release dispatch so asks for at most five macOS runners at once: two test jobs, two journey shards and the Mac package.
Windows keeps its single job and existing subset.

Node 22 is the oldest supported major ([DR-079](079-the-core-speaks-the-homes-language.md)) and runs the native packaging tools.
Choosing Node 24 alone would leave the workspace suites untested on macOS at that floor.

One macOS job for the whole core, or one for all journeys, was declined: the unsplit macOS rows ran 66 and 70 minutes ([DR-229](229-the-cores-suite-in-four-parts.md)) and a journey shard has taken 19 ([DR-265](265-ci-job-time-limits.md)), so either would come near its job's time limit.

Running validation in stages, to ask for at most three macOS runners at once, was declined: asking for fewer did not prevent a cancellation [[7]], and a stage that loses a job holds back the later ones, where the unstaged run finished four of its five macOS jobs in 36 minutes [[6]].

## Consequences

The full test matrix has 13 jobs, two of them on macOS.
A macOS test job took 17 minutes and a macOS journey shard 22 [[6]], where the longest macOS job of the 2026-12-25 release took 15 [[5]].
Fewer macOS jobs mean fewer runners to be picked up: six in a release, where there were ten.
A macOS job can still be cancelled unstarted, and a cancelled validation job still blocks publication ([DR-199](199-release-gated-full-validation.md)); a release run whose only failures are such jobs and the verdict on them is then re-run automatically ([DR-279](279-jobs-no-runner-picked-up-are-re-run.md)).
Native browser acceptance runs again when a journey job is re-run.
Seeding the caches after a lock change asks for two more macOS runners, and a rehearsal or another repository's run for more, so a release dispatched while one runs exceeds five.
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
[7]: https://github.com/sublang-ai/spex-ide/actions/runs/52041634896 "Full validation in three stages, a layout declined"
