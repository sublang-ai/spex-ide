<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Publishing an app release

After [release preparation](../release-smoke.md), dispatch the `App Release`
workflow on `main` with an unused tag. It releases the head of `main` at that
moment. No manifest bump or version-only PR is needed.

Pushing a tag starts nothing, except on a commit from before
[DR-270](../../specs/decisions/270-release-from-a-dispatch.md), whose own
workflow still publishes from an `app-v*` tag. Never push one by hand.

| Tag | Published output |
| --- | --- |
| `app-vX.Y.Z` | Mac arm64 DMG and Windows x64 installer |
| `app-vX.Y.Z-beta.N` (`N >= 1`) | Same downloads, GitHub pre-release |

For example, substituting a real unused version:

```sh
gh workflow run app-release.yml --ref main -f tag=app-vX.Y.Z-beta.N
```

The run works on that one commit throughout:

1. It checks the tag's form, that the version is unreleased and any existing
   tag names this commit, the notes, the commit's attribution and signature,
   and the registry-locked runtimes.
2. It runs full app validation while both native runners build, sign and
   check the installers. The run asks for five macOS runners at once,
   GitHub's limit for them, and native browser acceptance starts after the
   journeys.
3. Only after all pass, it checks the installers against their recorded
   hashes, creates the tag and publishes the GitHub release with them.

After a merge that changes the lock file, let the cache seed on `main` finish
before dispatching: it asks for two more macOS runners.

GitHub cancels a macOS job that no runner picked up ("not acquired"), after
a wait of 15 to 50 minutes in the runs so far. When that is a release run's
only failure, its failed jobs are re-run automatically, up to five attempts in
all, unless a newer release run of the same branch exists. After that, or for
full validation dispatched by itself, use **Re-run failed jobs**. A re-run
reuses the jobs that passed and the built installers. Native browser acceptance
runs again if a journey job does.

A failed check leaves no tag: merge the fix and dispatch the same version
again. If the publishing job fails after creating the tag, use **Re-run failed
jobs** on that run. It keeps the tag and publishes the same installers.
Afterwards, delete any draft the failed attempt left. The workflow never moves
a tag.

CI prepares the desktop and server workspace versions and their lockfile entries before
installation, validation and packaging. It never writes those changes back to
Git or resolves new dependencies. Full app validation gates the tag and
publication. Mac downloads require signing and notarization; both native builds
and packaged strict compiler checks must pass.

A regular release publishes its `## [X.Y.Z] - YYYY-MM-DD` changelog section, made
from `[Unreleased]` and committed before the local gates run. The first job
refuses a regular tag without it. A beta needs no section: CI generates its notes
from the commits since the previous published release, unless its exact version has
a section. All notes end with source and comparison links, a regular release's
comparison starting at the previous regular release. Stale `[Unreleased]` text,
drafts and unpublished tags are not release notes or release boundaries. Historical
changelogs stay intact.

The first app release in `sublang-ai/spex-ide` takes its predecessor from
the published app releases in `sublang-ai/spex`.

`npm run merge-on-green -- <number>` polls for up to ten minutes if `artifact-policy` has yet to appear after the other checks finish successfully. It continues polling a reported pending result and stops on a failed policy result.

### Adopting a CLI release

Update the host dependency ranges, the npm lockfile, and the external spec
references to the exact CLI tag in one pull request. CI checks the files and
item headings at that tag. When adopting a breaking prerelease, run full app CI
on the final PR branch head with `ci.yml`, `full=true` and `channel=app`.
Merge the adoption after full validation. Record that exact head so the
producer can verify it when promoting the same CLI source to stable.

The archived app version and native product metadata must
match the tag; CI publishes the exact inspected archive/downloads. Existing
GitHub releases (including drafts) and registry lookup errors stop
the run before the checks start or before the tag is created.

To reproduce version preparation locally, use a scratch checkout:

```sh
node scripts/release-version.mjs prepare --tag=app-vX.Y.Z-beta.N
npm ci
npm run build
```

Source manifests retain development defaults. The helper's `check` command only
validates tag syntax/channel, while `verify` checks prepared manifest/lock versions.
The local gates remain in [the release checklist](../release-smoke.md).

## Local verification (2026-11-03)

- Focused tag preparation, notes, workflow and Mac distribution regression suites:
  45 tests passed. Spec lint: zero errors, one pre-existing core-service warning.
- A real isolated CLI tarball prepared as `cli-v5.0.999` contained the matching
  manifest and its extracted executable returned `spex 5.0.999`. No version was
  published. The snapshot reused the installed locked local dependencies.
- Actual offline `npm ci` accepted both channel preparations in a dependency-free
  workspace fixture; this was not a fresh whole-repository dependency install.
- The updated hook ran on the existing signed beta.26 Mac App: 222 declarations
  came from its physical dependency tree, valid strict compilation and registry
  loading passed, and invalid types and a mismatched expected version failed.
  The native plist, archived manifest and existing notarized DMG receipt/hash
  matched. This was a check of an existing artifact, not a new signed build.
- Windows metadata paths were checked with fixtures and workflow audits; no new
  Windows native build or real APP UI acceptance was run in this change.
- No tag, GitHub Actions release run, merge, npm publication or Apple submission
  was performed for this local verification.

## Rehearsal without publication

Dispatch `app-release.yml` on a branch other than `main`, with an unused tag.
Version preparation, full validation, native signing and notarization, and the
artifact checks use the release's own jobs. The checked installers remain
available as Actions artifacts. The job that creates the tag and the release
runs only for `main`.

To run full validation alone, dispatch `ci.yml` on any branch.

A rehearsal or `build-only` run of a regular tag needs that version's changelog
section too; before it exists, use a beta tag.

For targeted native-package repair, a dispatch on any branch may set
`build-only: true`. This runs the native generated-module-scope regression before packaging,
skips reusable CI for that diagnostic run and leaves
the tag and publication job ineligible. It is package evidence only; every
other dispatch requires full validation.
