<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-199: Full Validation Gates Publication

## Status

Accepted (2026-11-02); revised (2026-12-18).
Amends [DR-040](040-source-only-app-releases.md), [DR-086](086-tests-in-tiers.md), [DR-087](087-beta-app-releases.md), [DR-145](145-merge-on-green.md), [DR-185](185-the-suites-a-change-reaches.md).
Amended by [DR-220](220-tags-own-release-versions.md), [DR-228](228-ci-keeps-its-downloads.md), [DR-229](229-the-cores-suite-in-four-parts.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-255](255-two-repositories-spex-and-spex-ide.md), [DR-266](266-macos-tests-on-one-node.md), [DR-270](270-release-from-a-dispatch.md), [DR-277](277-two-live-journeys-gate-a-regular-release.md).

## Context

- The owner wants fast local and pull-request checks and full validation of the exact release commit without repeat runs on `main` or a nightly schedule.

## Decision

Protect `main` behind one `checks` result covering the affected Linux suites ([DR-185](185-the-suites-a-change-reaches.md)).
Before publication or adoption of a breaking CLI prerelease, full validation runs workspace tests on Linux, macOS and Windows, plus all journey shards and native browser acceptance on Linux and macOS.
A cache seed on `main` runs no validation.

## Consequences

- Browser regressions and those specific to Windows, macOS or Node 24 can reach `main` ([DR-270](270-release-from-a-dispatch.md)).
  Full validation checks them before publication.
- Local affected tests continue to omit journeys and native browser acceptance.
- Full validation leaves the local preparation gates to [DR-277](277-two-live-journeys-gate-a-regular-release.md).
