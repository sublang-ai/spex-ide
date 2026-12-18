<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-199: Full Validation Gates Publication

## Status

Accepted (2026-11-02).
Amends [DR-040](040-source-only-app-releases.md), [DR-086](086-tests-in-tiers.md), [DR-087](087-beta-app-releases.md), [DR-145](145-merge-on-green.md), [DR-185](185-the-suites-a-change-reaches.md).
Amended by [DR-220](220-tags-own-release-versions.md), [DR-228](228-ci-keeps-its-downloads.md), [DR-229](229-the-cores-suite-in-four-parts.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-255](255-two-repositories-spex-and-spex-ide.md), [DR-266](266-macos-tests-on-one-node.md).

## Context

- The owner directed that CI and local checks be faster, nightly runs removed, and broad validation kept at release.
- Every code change still runs all browser journeys and native browser acceptance despite affected-workspace selection, and a merge repeats the full matrix on `main` before a nightly repeats it again.
- The selected workspace suites already provide direct behavior coverage; exhaustive per-behavior journey ownership would add a fragile second dependency model.
- Release workflows currently poll for a successful CI run before publishing, so removing automatic `main` CI requires an explicit replacement at the exact release commit.

## Decision

Protect `main` behind one `checks` result with affected Linux and Windows suites.
Before publication or adoption of a breaking CLI prerelease, full validation runs workspace tests on Linux, macOS and Windows, plus journeys and native acceptance.
A cache seed on `main` runs no validation.

## Consequences

- Pull requests and local runs avoid unrelated whole-application acceptance work; no per-pull-request waiver is needed.
- Cross-feature and deferred platform regressions may reach `main`; full validation catches them before publication, rather than promising a nightly detection deadline.
- Workspace selection is a conservative testing scope, not proof that omitted journeys cannot reveal a regression.
- Smoke, live smoke, manual and live-regression release requirements keep their existing scopes.
