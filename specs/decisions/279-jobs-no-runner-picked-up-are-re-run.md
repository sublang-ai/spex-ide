<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-279: Jobs No Runner Picked Up Are Re-run

## Status

Accepted (2026-12-27).
Amends [DR-266](266-macos-tests-on-one-node.md).

## Context

- GitHub cancels a macOS job that no hosted runner picks up, after 15 to 50 minutes in the runs so far.
- Two beta releases needed five and three attempts, each started by hand, though no test failed [[1]] [[2]].
- On 2026-12-27 full validation asked for only two macOS runners: one started after five minutes and the other was cancelled unstarted after 15 [[3]].
- Asked for alone, that job was cancelled unstarted again, and on the third attempt a runner picked it up within seconds [[3]], so asking for fewer runners at once does not prevent a cancellation ([DR-266](266-macos-tests-on-one-node.md)) and asking again has got a runner in every case so far.
- GitHub records such a job as cancelled with no step, and annotates it `The job was not acquired by Runner of type hosted even after multiple attempts` [[3]].
- The other jobs that did not pass were validation's verdict, `checks`, which failed only because of it, and the later jobs, which were skipped.
- Events caused by a workflow's own token start no other workflow, a dispatch excepted [[4]], so a re-run started with it is not relied on to announce its completion to another workflow.

## Decision

**A release run whose only failures are jobs no runner picked up, and their validation's verdict on them, is re-run automatically, up to five attempts in all.**

- The last job of a release run that did not pass asks a workflow of its own, on `main`, to re-run the run's failed jobs, so each attempt asks for the next itself.
- That workflow re-runs them only where at least one job was cancelled before a runner picked it up and every other job that did not pass and was not skipped is the failed verdict of the validation such a job belongs to.
- A job counts as not picked up only where it ran no step and GitHub's annotation says no runner acquired it.
- A job that ran and failed, timed out, or was cancelled by a person or a newer run is never re-run automatically, so the suites stay deterministic ([DR-145](145-merge-on-green.md)).
- A run is not re-run once a newer release run of the same branch exists, so an older dispatch never publishes over or after a newer one unattended.
- Five attempts are what the 2026-12-24 beta took by hand [[1]]; further ones are started by hand.
- The workflow has permission to re-run Actions and to read the repository and its checks, nothing else, runs no code of the release's branch, and re-runs release runs alone.
- Full validation dispatched by itself is re-run by hand, the chain belonging to the release workflow.

## Consequences

- Within five attempts a release needs nobody to watch for a cancelled macOS job; the 2026-12-24 beta needed all five [[1]].
- Each re-run can wait another 15 to 50 minutes for a runner.
- A re-run repeats the jobs that did not pass and those that depend on them, and reuses the jobs that passed and the built installers.
- If GitHub changes the annotation's wording, nothing is re-run automatically and re-running by hand remains.
- The workflow cannot run before it is on `main`, so only a release after that first exercises it.
- A rehearsal on another branch is re-run the same way.

## References

[1]: https://github.com/sublang-ai/spex-ide/actions/runs/51597292282 "App Release for app-v0.9.0-beta.32"
[2]: https://github.com/sublang-ai/spex-ide/actions/runs/51747345862 "App Release for app-v0.9.0-beta.33"
[3]: https://github.com/sublang-ai/spex-ide/actions/runs/52041634896 "Full validation in three stages, a layout declined"
[4]: https://docs.github.com/en/actions/concepts/security/github_token "GitHub Actions: GITHUB_TOKEN"
