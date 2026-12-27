<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Release

Roles:

- Releaser
- Reviewer

The caller supplies:

- the release kind: `beta` or `regular`;
- the version to prepare, as `MAJOR.MINOR.PATCH` for a regular release or `MAJOR.MINOR.PATCH-beta.N` for a beta;
- optional notes on what this release is for.

`release` prepares one app release of the repository in the current directory, which must be the Spex repository on the branch to release: it reviews the changes since the previous published app release, runs every gate the release rules require for that kind, records their outcomes, and stops before the release is dispatched.
It never pushes and never tags: the Boss dispatches the release workflow on `main` after preparation passes; the workflow then requires full app validation of that exact commit before it creates the tag and publishes, as the release rules say.

When the caller gives the request, Captain shall relay the complete caller input in quotes (`>`) to Releaser, along with the following instruction:

> Original request: <caller-input>

```markdown
Prepare the release described above; read `specs/packages/release.md` and `docs/release-smoke.md` first and follow them exactly.
Step 1 — source and version selection. Select the head of `main` as the source revision and an unused `app-v<version>` tag. Review notable changes since the previous published app release. Do not bump shell manifests or create a version-only commit: CI derives both shell versions and lockfile entries from the tag before installation and validation. For a regular release, move the `[Unreleased]` entries of `CHANGELOG.md` under `## [<version>] - <date>`, revised to say what changed since the previous regular release, leave `[Unreleased]` empty, add the `[<version>]` link definition at the foot of the file and point `[Unreleased]` there at the new tag, and commit it before the gates run: that commit is then the source revision the gates run on and the record names, and the workflow refuses a regular release without that section. A beta needs no changelog edit: CI generates its notes from the commits since the previous published release. Validate the requested tag with `node scripts/release-version.mjs check --tag=app-v<version>`.

Step 2 — run the local gates in order and record each outcome as you go in `docs/releases/<version>-preparation.md`, shaped like the existing files there.
Run `npm run smoke -- --live`. All stages before the live stage must pass.
For a regular release the live stage must also pass. You may retry a provider failure, but never waive it. Report blocked if the stage cannot pass.
For a regular release also run `npm run regression`, whose two journeys are the app's own example and the new project.

Judge each failure by its class in `docs/release-smoke.md`.
Only for a beta's live stage or a regression journey, retry a provider-side failure once and, if it recurs, you may waive it with the reason written beside the gate.
Record a journey refused for invalid setup as such and report blocked, naming the setting that overrides the compile. Leave the setting to the machine's owner and run the journey again once they remove it for the run.
Record an unverified compile as such and stop because the app may be at fault.
Record any other failure and stop, including the compiler refusing the app's own example on its first compile.

Record the commit each gate ran against, the stage timings and every deviation. For a regular release also record each regression journey's outcome, measured duration, agents by adapter and model, and the class of each failure, including one a repeat then passes.
Commit the record as `docs(release): Record the <version> gates`.
Report the prepared version, the commits you made, each gate's outcome with any waiver and its reason, and the exact `gh workflow run app-release.yml --ref main -f tag=app-v<version>` command the Boss would run once the record is merged — or, when a gate blocked, which gate, its evidence, and what would unblock it.
```

The result has two semantic outcomes: prepared and blocked.
Each outcome requires affirmative support in Releaser's result: prepared requires every local gate recorded green or waived as its release kind and failure class allow, including a passing live stage for a regular release, and blocked names the gate and its evidence; no outcome depends on a fixed presentation format of Releaser's reply.

After Releaser reports prepared, Captain shall give Reviewer the following instruction, appending Releaser's complete result and the original request in quotes (`>`):

```markdown
Review the release preparation for the request below against `specs/packages/release.md`.
Check the selected source revision and unused tag identify the intended release; for a regular release, `CHANGELOG.md` must have a non-empty `## [<version>] - <date>` section that says what changed since the previous regular release, with `[Unreleased]` left empty. Any exact-version section, a beta's included, must describe only landed changes.
Check the tag parser accepts the requested app version; source manifests need no bump because CI prepares the versions consistently before validation and packaging.
Check that the record shows the build, lint, fresh install and source launches passed on the selected revision.
For a beta, check the installed live stage passed or has a documented provider waiver. Require no regression.
For a regular release, require a passing installed live stage without waiver and both regression journeys passed or waived. No manual check is required.
Accept a waiver only for a provider failure that recurred after a retry, with the reason recorded and supported by the evidence.
For a regular release, check that the record states each regression journey's outcome, duration and agents, by adapter and model, and that each failure has a class its evidence supports, also one a repeat then passed.
Raise only findings that would make the release wrong; number them; approve when there are none.
```

> Original request: <caller-input>
> Releaser result: <releaser-result>

When Reviewer raises findings, Captain shall hand them to Releaser in quotes (`>`) with the instruction to address each finding, explain any it rejects, commit the changes, and report again; then Reviewer reviews again.
Releaser and Reviewer argue no more than 2 rounds.

For prepared with Reviewer's approval, `release` is complete and returns the prepared version, the commits, the gate outcomes, and the dispatch command to its caller.
For blocked, `release` fails and reports the blocking gate with its evidence to its caller; the prepared commits stay in the branch for the Boss to inspect.
