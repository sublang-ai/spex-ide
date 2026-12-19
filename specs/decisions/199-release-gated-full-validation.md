<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-199: Full Validation Gates Publication

## Status

Accepted (2026-11-02); revised (2026-12-18).
Amends [DR-040](040-source-only-app-releases.md), [DR-086](086-tests-in-tiers.md), [DR-087](087-beta-app-releases.md), [DR-145](145-merge-on-green.md), [DR-185](185-the-suites-a-change-reaches.md).
Amended by [DR-220](220-tags-own-release-versions.md), [DR-228](228-ci-keeps-its-downloads.md), [DR-229](229-the-cores-suite-in-four-parts.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-255](255-two-repositories-spex-and-spex-ide.md), [DR-266](266-macos-tests-on-one-node.md).

## Context

- The owner wants fast local and pull-request checks and full validation of the exact release commit without repeat runs on `main` or a nightly schedule.
- On 2026-12-18, pull requests #39 and #40 merged with five broken Chromium journeys. App Release run 50265343525 first exposed a button-padding defect and an outdated journey. The fix in #42 cost about three hours at release time.
- The server stages a copy of the UI without declaring a workspace dependency on it. A UI-only change therefore selects the UI alone, even though the journeys exercise it.
- The three Linux shards start together and take about seven to ten minutes. macOS runners can spend much longer in the queue.

## Decision

Protect `main` behind one `checks` result covering the affected Linux and Windows suites and the selected browser journeys.
On pull requests with changes beyond documentation, select browser journeys when the affected workspaces ([DR-185](185-the-suites-a-change-reaches.md)) include the UI, the server, the core the page drives or `e2e`.
Run all three selected shards in parallel on `ubuntu-latest` alone.
The `checks` result waits for every selected shard and requires each to pass.
Other pull requests skip journeys without waiting for them.
Before publication or adoption of a breaking CLI prerelease, full validation runs workspace tests on Linux, macOS and Windows, plus all journey shards and native browser acceptance on Linux and macOS.
A cache seed on `main` runs no validation.

## Consequences

- Selecting the entire journey suite by workspace avoids maintaining a second dependency graph for individual journeys.
- macOS-specific and native browser regressions can still reach `main`. Full validation checks both before publication.
- Local affected tests continue to omit journeys and native browser acceptance.
- Smoke, live smoke, manual and live-regression release requirements keep their existing scopes.
