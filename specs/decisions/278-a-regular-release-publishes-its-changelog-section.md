<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-278: A Regular Release Publishes Its Changelog Section

## Status

Accepted (2026-12-27).
Amends [DR-087](087-beta-app-releases.md), [DR-220](220-tags-own-release-versions.md).

## Context

- A release's notes came from an exact-version changelog section if one existed, and otherwise from the commits since the most recently published ancestor release, betas included.
- A regular 0.9.0 would so have published the 48 commit subjects since `0.9.0-beta.33` and nothing of the changes since 0.8.0, its breaking ones among them.
- `[Unreleased]` had grown to 1,196 lines over 33 betas, and no release read it.
- Keep a Changelog [[1]], which the changelog follows ([DR-040](040-source-only-app-releases.md)), gives each version its own dated section and holds that a log of commits is no changelog.
- [DR-087](087-beta-app-releases.md) already keeps the changelog a record of regular releases, a beta's notes folding into the section of the regular release that follows.
- [DR-220](220-tags-own-release-versions.md) avoided a pull request made only to release; a regular release already merges its preparation record before dispatch.

## Decision

**A regular release publishes its own changelog section, and its dispatch is refused without one.**

- The section is `## [X.Y.Z] - YYYY-MM-DD`: the `[Unreleased]` entries, revised to say what changed since the preceding regular release, with `[Unreleased]` left empty and the link definitions at the changelog's foot brought up to date.
- It is committed on the head of `main` before the local gates run, which run on that commit, and merges with the preparation record, so no pull request exists for it alone.
- The release workflow refuses a regular tag without the section in its first job, before validation or packaging.
- A beta needs no changelog edit: its notes are the commits since the most recently published ancestor release, unless its exact version has a section.
- Every release's notes end with the source commit and, where the release has a predecessor, a comparison link; a regular release's range starts at the preceding regular release, so it spans the betas between.
- The first regular release from `spex-ide` takes the last regular app release published from `spex` as its predecessor, as the first beta took the last release ([DR-255](255-two-repositories-spex-and-spex-ide.md)).
- Versions still come from the tag alone ([DR-220](220-tags-own-release-versions.md)).

### Considered and declined

- Generating a regular release's notes from the commits since the preceding regular release: 0.9.0 lies 2,360 commits after 0.8.0, and a commit subject names no upgrade step.
- Publishing `[Unreleased]` as it stands: nothing empties it after the release, so the next release would publish it again.

## Consequences

- A regular tag typed where a beta was meant is refused within the first minute, unless that version already has a section.
- A regular release prepared without its section stops before any runner validates or packages it.
- The first regular release under this decision condenses the present `[Unreleased]` into `[0.9.0]`.
- `CHANGELOG.md` again says what each regular release contains.

## References

[1]: https://keepachangelog.com/en/1.1.0/ "Keep a Changelog 1.1.0"
