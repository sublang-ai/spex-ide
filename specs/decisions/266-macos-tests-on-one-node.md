<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-266: macOS Tests on One Node Version

## Status

Accepted (2026-12-18); revised (2026-12-23).
Amends [DR-199](199-release-gated-full-validation.md), [DR-229](229-the-cores-suite-in-four-parts.md).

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

## Decision

Full validation runs workspace tests on Node 22 on Linux, macOS and Windows, and adds Node 24 only on Linux.
Each Linux and macOS row keeps the four core parts and one job for the remaining suites and gates ([DR-229](229-the-cores-suite-in-four-parts.md)).
Windows keeps its single job and existing subset.

Node 22 is the oldest supported major ([DR-079](079-the-core-speaks-the-homes-language.md)) and runs the native packaging tools.
Choosing Node 24 alone would leave the workspace suites untested on macOS at that floor.

## Consequences

The full test matrix shrinks from 21 jobs to 16, including five macOS jobs instead of ten.
With journeys, desktop browser acceptance and packaging unchanged, App Release requests ten macOS jobs in total.
These can still queue, and a cancelled validation job still blocks publication ([DR-199](199-release-gated-full-validation.md)).

The shipped Mac app runs its core on Electron’s Node 24 ([DR-081](081-the-app-supplies-the-compiler.md)).
On macOS, full validation exercises the core on that Node major only through desktop browser acceptance in Electron: the browser journeys run the server shell on Node 26, which meets the compiler's floor ([DR-081](081-the-app-supplies-the-compiler.md)).
We accept that a regression specific to the combination of macOS and Node 24 can escape the workspace suites.

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/50304951553/attempts/1 "App Release manual validation, first attempt"
[2]: https://github.com/sublang-ai/spex-ide/actions/runs/50317222432/attempts/1 "App Release for app-v0.9.0-beta.31, first attempt"
[3]: https://docs.github.com/en/actions/reference/limits "GitHub Actions limits for hosted runners"
