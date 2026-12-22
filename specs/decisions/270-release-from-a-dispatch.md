<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-270: Release from a Dispatch

## Status

Accepted (2026-12-22) on the owner's request.
Amends [DR-040](040-source-only-app-releases.md), [DR-086](086-tests-in-tiers.md), [DR-087](087-beta-app-releases.md), [DR-089](089-every-fresh-user-scenario-walked-for-real.md), [DR-184](184-native-desktop-tag-packages.md), [DR-185](185-the-suites-a-change-reaches.md), [DR-199](199-release-gated-full-validation.md), [DR-219](219-developer-id-macos-downloads.md), [DR-220](220-tags-own-release-versions.md), [DR-255](255-two-repositories-spex-and-spex-ide.md).

## Context

The owner asked that merging require minimal checks, that releasing run the full checks on the exact code released, and that a tag exist only once they pass.
A pushed tag started the release, so a failed check left a tag naming a commit that was never released.
Pull requests also waited for Windows suites and browser journeys that full validation repeats.
Journeys joined pull requests on 2026-12-18, after pull requests #39 and #40 had merged five broken ones whose fix took about three hours at release time.

## Decision

- A pull request runs the build, the type, catalog and spec gates, the script tests and the affected workspace suites, on Linux with Node 22 alone; documentation alone runs the spec lint.
- Full validation repeats every pull-request check and adds the other platforms and Node 24, the browser journeys and native browser acceptance; an audit compares the two and fails where a pull-request check is missing.
- An app release, regular or beta, starts only by dispatching the release workflow on `main` with its tag; no workflow starts from a pushed tag.
- Full validation and both native packages check the dispatched commit; only after all pass does the workflow create the tag there and then the GitHub release.
- The installers are built once, and the publishing job accepts only files whose hashes the packaging jobs recorded.
- A tag is never moved; re-running the failed jobs finishes a partly published release.
- A dispatch on another branch rehearses the release without a tag or publication, and `build-only` diagnoses the native packages alone.

## Consequences

- A broken journey or a Windows-only regression can reach `main` and surface only in full validation, as #39 and #40 did; we accept that for faster merges, and a maintainer can dispatch full validation on a risky branch before merging.
- A release takes the head of `main` at its dispatch, so a beta no longer ships from another branch.
- A fix found by a release's checks merges first, and a new dispatch reuses the same version, since no tag was created.
- An `app-v*` tag pushed on a commit from before this decision still starts that commit's own release workflow; only a tag ruleset on GitHub can prevent it.
- The tag is created by the workflow and is not signed; its commit's signature is verified before the checks start.
