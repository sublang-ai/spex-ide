<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# release: Release Workflow

## Intent

This spec defines release workflow rules for the project.

## External Behavior

### Versioning

#### release-1

The project shall follow Semantic Versioning [[1]]: `MAJOR.MINOR.PATCH` where MAJOR indicates breaking changes, MINOR indicates new features, and PATCH indicates bug fixes.

### Changelog

#### release-3

All notable changes to a release channel shall be documented in that channel's `CHANGELOG.md` at the repository root following the Keep a Changelog [[2]] format ([DR-040](../decisions/040-source-only-app-releases.md)).

#### release-4

When developing a release's changes, the developer/agent shall document notable changes in the channel's `[Unreleased]` section, from which a regular release takes its section [[release-21](#release-21)].

#### release-5

When assembling release notes, the release workflow shall take them from a non-empty exact-version changelog section, which a regular release requires, or else from the commits since the release's predecessor, and end them with links to the source commit and the comparison range from that predecessor, without using `[Unreleased]` or treating draft releases and unpublished tags as release boundaries ([DR-220](../decisions/220-tags-own-release-versions.md), [DR-278](../decisions/278-a-regular-release-publishes-its-changelog-section.md)):

- the predecessor is the most recently published same-channel ancestor release, and for a regular release the most recently published regular one, so its range spans the betas between;
- a regular release without that section is refused before validation and packaging start;
- where `spex-ide` has published no release that can be the predecessor, the app releases published from `spex` supply it;
- without a predecessor the notes carry no comparison link, and generated notes identify the first release on that channel's history;
- with no new source commits generated notes explicitly report the empty range;
- generated summaries omit source branch names from GitHub merge subjects;
- a beta's exact-version section is optional, and existing historical sections remain unchanged.

#### release-6

Changelog entries shall be grouped under these headings (in order): `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.

### Release Process

#### release-8

When a release is dispatched [[release-19](#release-19)], the release workflow shall prepare the requested tag's version [[release-16](#release-16)], validate and build that prepared tree once [[release-18](#release-18)], verify the actual distributable's version against the tag, and publish only that verified artifact with the prepared notes [[release-5](#release-5)]:

- native app metadata and the archived app manifest must match the tag, with the packaged compiler gate reporting the latter version;
- the job that verified an artifact records its SHA-256, and the publishing job refuses a file with another hash.

#### release-11

When the release workflow completes publishing, it shall create a GitHub release with the prepared notes [[release-5](#release-5)] and the channel's title ([DR-056](../decisions/056-release-naming.md)):

- App: `Spex App vMAJOR.MINOR.PATCH`; a beta ([DR-087](../decisions/087-beta-app-releases.md)): `Spex App vMAJOR.MINOR.PATCH-beta.N`, created as a pre-release.
- An app release's notes point their repository-relative links at the tagged tree, so a record cited from the changelog opens from the release page.

#### release-56

When preparing an app release or candidate, the workflow shall require the artifact policy to verify the dispatched source commit [[git-8](git.md#git-8)] and reject prohibited AI attribution [[git-7](git.md#git-7)] in the exact notes before native packaging or publication [[release-8](#release-8)].

#### release-18

When a release is dispatched, its release workflow shall require a successful reusable CI invocation with `full: true` and its `app` channel on the dispatched commit with only deterministic release-version metadata preparation [[release-16](#release-16)] before creating a tag or release [[release-34](#release-34)] [[release-44](#release-44)] ([DR-199](../decisions/199-release-gated-full-validation.md), [DR-270](../decisions/270-release-from-a-dispatch.md)):

- the tag and publication depend directly on that invocation; failed, cancelled or skipped validation permits neither;
- no prior CI run, local result or reduced pull-request result substitutes for that invocation;
- downstream release jobs retain package builds and validation but do not repeat the test suites that invocation completed.
- New release workflows contain no beta.26 exception or merge-parent/PR-status requirement; that historical tag retains its recorded waiver and workflow ([DR-220](../decisions/220-tags-own-release-versions.md)).

#### release-19

When a maintainer dispatches the app release workflow on `main` with an unreleased `app-vMAJOR.MINOR.PATCH` or `app-vMAJOR.MINOR.PATCH-beta.N` tag, the workflow shall release the dispatched commit with source instructions for both shells and the native desktop downloads [[release-39](#release-39)], marking a numbered beta as a prerelease and refusing any other prerelease identifier ([DR-270](../decisions/270-release-from-a-dispatch.md)):

- every job uses the dispatched commit, whatever lands on `main` meanwhile;
- no other event starts it, and a pushed tag starts no workflow;
- release runs on `main` proceed one at a time, a newer one never cancelling one in progress.

#### release-63

When full validation [[release-18](#release-18)] and both native packages [[release-39](#release-39)] have passed in a release run, the release workflow shall create the release tag at the dispatched commit and then the GitHub release, never moving an existing tag ([DR-270](../decisions/270-release-from-a-dispatch.md)):

- a failed check leaves no tag, and a refused tag publishes nothing;
- a tag already at that commit is kept, so re-running the failed jobs finishes a partial release;
- a tag at another commit stops the run;
- without the tag, an existing release or draft for it stops the run before the tag is created.

#### release-39

When a dispatched app release passes the CI, prepared-version, notes and build/test gates [[release-18](#release-18)] [[release-8](#release-8)], the app release workflow shall publish a macOS Apple Silicon DMG and a Windows x64 per-user NSIS installer only after both native packaging jobs succeed ([DR-184](../decisions/184-native-desktop-tag-packages.md)):

- each job prepares the tag version, installs the dispatched tree's locked dependencies, builds it on the target OS and uploads its verified versioned download, failing on a missing file;
- packaging commands do not publish; only the publishing job has release-write permission;
- the publishing job requires both downloads to match the SHA-256 hashes their packaging jobs recorded [[release-8](#release-8)] before attaching both and their checksum file to the same release;
- a failed or missing platform build prevents release publication;
- the Mac job supplies private signing inputs from CI secrets only to the Mac path, removes them even on failure, requires the signed/notarized distribution command and its verification report [[app-shell-45](app-shell.md#app-shell-45)], and uploads public verification receipts beside the compiler check ([DR-219](../decisions/219-developer-id-macos-downloads.md)).

#### release-48

When a maintainer dispatches the release workflow on a branch other than `main` with a valid unused candidate tag, the workflow shall run the same version preparation, full channel validation and artifact checks as a release, retaining the verified artifacts and creating neither a tag nor a release ([DR-270](../decisions/270-release-from-a-dispatch.md)):

- native packaging may run in parallel with full validation, but publication still requires both;
- an explicit app `build-only` dispatch, on `main` too, diagnoses the native jobs with reusable validation skipped, checking real SLC module-scope loading on each native platform before packaging and making the tag and publication ineligible even if package jobs succeed;
- Windows full app validation includes the generated-module-scope regression alongside native storage checks.

#### release-77

When an attempt below the fifth of an app release run ends with a job that failed or was cancelled, the run itself not having been cancelled, the release workflow's last job shall ask the re-run workflow on the default branch to re-run that run, holding permission to write Actions alone ([DR-279](../decisions/279-jobs-no-runner-picked-up-are-re-run.md)).

#### release-79

When asked to re-run an app release run, the re-run workflow shall re-run the run's failed jobs if and only if all of the following hold, holding permission to write Actions and to read checks and contents alone ([DR-279](../decisions/279-jobs-no-runner-picked-up-are-re-run.md)):

- the run is of the app release workflow;
- the run is still at the attempt that asked, once that attempt has completed, the workflow waiting up to four minutes for that and failing otherwise;
- that attempt is below the fifth;
- no newer run of the app release workflow exists on the same branch;
- at least one job was cancelled with no step run and an annotation saying that no runner acquired it;
- every other job that neither passed nor was skipped is the failed `checks` verdict of the validation an unacquired job belongs to [[release-44](#release-44)].

### Package Hygiene

#### release-41

Before installing app-release build dependencies, the release workflow shall require one checksum-locked public npm registry installation each of Cligent and Playbook, refusing local file, vendor, Git or other source dependencies for those runtimes in the app manifests and lockfile ([DR-184](../decisions/184-native-desktop-tag-packages.md)).

### Pre-release Checklist

#### release-15

When preparing a release, the developer/agent shall select as the intended source revision the head of `main`, or for a regular release the commit that adds its changelog section to that head [[release-21](#release-21)], with full channel validation required after the release is dispatched and before its tag is created [[release-18](#release-18)], without requiring a version-only PR, merge commit or prior full run for that revision ([DR-220](../decisions/220-tags-own-release-versions.md), [DR-270](../decisions/270-release-from-a-dispatch.md), [DR-278](../decisions/278-a-regular-release-publishes-its-changelog-section.md)).

#### release-16

When preparing any release job that installs, validates or builds source, the release tooling shall take the version solely from a valid channel tag and set only the selected workspace manifests' and corresponding lockfile entries' versions before installation, consistently across reusable CI and packaging jobs ([DR-220](../decisions/220-tags-own-release-versions.md)):

- app tags prepare `apps/desktop` and `apps/server`;
- source versions remain development defaults; no dependency resolution, lifecycle hooks, source commits or write-back occurs;
- malformed tags, channel mismatches and incomplete workspace metadata fail before preparation writes;
- an existing GitHub release, including a draft, blocks publication without overwriting it;
- a target tag that already exists must resolve to the checked-out source revision before notes are assembled.

#### release-20

When preparing a release, the developer/agent shall run the automated smoke (`npm run smoke`) ([DR-086](../decisions/086-tests-in-tiers.md)) and require the build, spec lint, fresh install and source launches of both GUI shells to pass:

- the fresh install clones the committed tree into a scratch directory, installs it with `npm ci` on an empty npm cache, and launches both shells by the README's own commands on a scratch Spex home: `npm run start:server`, given only the home and an ephemeral port, is walked over its printed token URL — the page served, the config seeded at the global records repository's `config/playbook.config.yaml` and valid with every template playbook, the default playbooks installed from the registry and the `/code` artifacts served, the readiness of the Captain's and each bound player's adapter reported, the compiler check naming the installed compiler, the Academy example seeded and its tree parsed — and stopped by SIGTERM; `npm start` renders the desktop in acceptance mode, its home storing English so the render's clicks by name hold on any system, and exits clean; and on a POSIX host the desktop, interrupted while it runs, releases its home [[app-shell-39](app-shell.md#app-shell-39)];
- the smoke refuses a working tree with uncommitted changes outside the release records under `docs/releases/` unless `--allow-dirty` is given: the build and the lint read the working tree while the fresh install clones the committed one, and a release's record is written while its gates run;
- the smoke re-runs neither the unit and integration suites nor the browser journeys: the release's full channel validation supplies that evidence before publication [[release-18](#release-18)];
- with `--live` ([DR-089](../decisions/089-every-fresh-user-scenario-walked-for-real.md)), a `live` stage follows the fresh install: the live desktop smoke [[release-22](#release-22)], its driver taken from the fresh install's clone and run inside it on the machine's signed-in agents and a scratch Spex home;
- a stage's scratch tree is removed on success and kept, its path printed, on failure or interrupt — under `--live`, the fresh install's tree passes to the `live` stage, which makes the app's scratch home, user data and project inside it, and the `live` stage's outcome decides;
- `--from=<stage>` resumes at a stage only after every earlier stage has passed on the current inputs, and under `--live` only at a stage up to the fresh install, whose clone the `live` stage needs;
- `--dry-run` names the stages a run would take, in order, and runs none.

#### release-21

When preparing a regular app release, the developer/agent shall require no manual check and allow dispatch only after the release's changelog section, the `[Unreleased]` entries under `## [X.Y.Z] - YYYY-MM-DD` committed before the gates run, is on `main` [[release-5](#release-5)], the smoke passes [[release-20](#release-20)], including a successful live stage [[release-22](#release-22)], and each regression journey passes or receives a permitted waiver [[release-25](#release-25)] ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md), [DR-278](../decisions/278-a-regular-release-publishes-its-changelog-section.md)).

#### release-22

When preparing an app release, the developer/agent shall run the live desktop smoke in the fresh install as the smoke's `live` stage (`npm run smoke -- --live`) [[release-20](#release-20)] and record its outcome ([DR-020](../decisions/020-desktop-live-smoke.md), [DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

- a pass requires valid seeded config, the Academy example, a session dispatching a real player on a signed-in agent, provider output from that player, the Boss's abort stopping that turn [[core-service-6](core-service.md#core-service-6)], release of its runtime [[core-service-91](core-service.md#core-service-91)] with the session reported continuable without recovery [[core-service-34](core-service.md#core-service-34)], then exit status 143 within the driver's 35-second wait after `SIGTERM` and retirement of the scratch home's root lease [[app-shell-39](app-shell.md#app-shell-39)], followed by successful restoration of the native module for Node;
- a provider refusal, quota or outage permits a retry, with a waiver allowed only for a beta and only with the reason recorded;
- any other failure blocks the release;
- `npm run smoke:desktop` runs the same smoke from the developer tree during development and is not this gate.

#### release-25

When preparing a regular app release, the developer/agent shall run the regression (`npm run regression`) — two live browser journeys on the machine's signed-in agents ([DR-089](../decisions/089-every-fresh-user-scenario-walked-for-real.md), [DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)): the app's own example source pasted, compiled for real, registered on the Add form's prefill and run to a settled turn with two players engaged; and a project created from the palette with specs scaffolded, developed through a `/decide` intent and a `/code` intent queued behind it with the queue handing off between them; in both, a player's question answered through the Captain — and record its outcome with the release, each failure judged by its class:

- each journey's agents are those of its starting config [[release-66](#release-66)]: the example compiles with the app's own compiler on the compile player [[release-76](#release-76)], its Captain and the players of its playbook running on `claude`, and the new project runs on the agents seeded for the machine's sign-ins;
- the record states each journey's measured duration and the agents it ran with, as its report lists them [[release-67](#release-67)], and the class of each failure, also one a repeat then passes;
- a provider-side failure — a refusal, a quota, an outage — may be retried or waived with the reason recorded, the suite itself retrying none;
- any other failure blocks the release until its cause is removed and the journey passes, the bundled compiler refusing the app's own example on its first compile among them, the relay then letting the agent change the source.

#### release-26

When preparing a beta app release (`app-vMAJOR.MINOR.PATCH-beta.N`) ([DR-087](../decisions/087-beta-app-releases.md)), the developer/agent shall select the intended revision [[release-15](#release-15)], run the smoke with its live stage [[release-20](#release-20)] [[release-22](#release-22)], and dispatch without the regression [[release-25](#release-25)].

- The historical beta.26 preparation record retains its authorized reused evidence; this does not change future releases' gates.

#### release-27

When a beta app release is dispatched on `main` ([DR-087](../decisions/087-beta-app-releases.md)), the app release workflow shall prepare both shells with that pre-release version [[release-16](#release-16)], require full app validation [[release-18](#release-18)] and create a GitHub pre-release titled by [[release-11](#release-11)], with prepared notes [[release-5](#release-5)] under a line identifying the beta and its base version, without asserting unrecorded smoke results or requiring a beta changelog edit ([DR-220](../decisions/220-tags-own-release-versions.md)).

### Live Journeys

#### release-65

When a developer/agent runs one of the live journeys' two commands on the machine's signed-in agents, the journey suite shall run exactly the journeys that command names ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

| Command | Journeys |
| --- | --- |
| `npm run regression` | those marked for the regression: the app's own example and the new project [[release-25](#release-25)] |
| `npm run e2e:live` | every live journey |

- A live journey without the mark is no part of the regression.
- Without either command, the suite runs the hermetic journeys and no live one.

#### release-66

When a live browser journey starts, the journey suite shall start the app from the config the core seeds on a first run [[core-service-3](core-service.md#core-service-3)], keeping no config of its own ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

- a journey that compiles no playbook starts from the seed for the machine's sign-ins;
- a journey that compiles one starts from the seed for Claude alone with one player added, the compile player, on Codex's `gpt-6-astra` at `xhigh` and bound to no role.

#### release-67

When a live browser journey ends, passed or failed, the journey suite shall attach to its report the agents the journey ran with — the Captain, every player of its config and each authoring session's agent — each with its adapter, the model its settings name and, where the conversation's record holds one, the model its runtime reported [[core-service-115](core-service.md#core-service-115)] ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

- being listed claims no call: that players engaged is what the journeys assert;
- the model reported for an authoring session's agent is that of its conversation, never evidence of what compiled;
- the transcripts at each player's question and each settled turn are attached beside the list, save that a turn handing off to a queued one is attached once finished.

#### release-73

When a live browser journey starts, the journey suite shall start the app on the environment it was launched in, so the machine's sign-ins and settings serve, except for these ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

- the Spex home and the XDG data home are the journey's own and name no former store or library, so the one-time import moves nothing of the developer's [[core-service-64](core-service.md#core-service-64)];
- the variables that replace the app's compiler or its Node.js, or configure the compiler — `SPEX_SLC`, `SPEX_NODE` and every `SLC_*` — are not passed on from that environment, while what the app itself applies to a run from the machine's settings [[core-service-155](core-service.md#core-service-155)] stands.

#### release-76

When a live browser journey observes the outcome of a compile [[playbook-library-57](playbook-library.md#playbook-library-57)], passed or failed, the journey suite shall refuse the compile, naming what compiled, unless the core's published progress [[core-service-96](core-service.md#core-service-96)] shows that it ran on the app's own compiler [[playbook-library-83](playbook-library.md#playbook-library-83)] and the compile player [[release-66](#release-66)] ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)):

| What the progress shows | What the refusal calls it |
| --- | --- |
| Another compiler, or an agent from the environment | An invalid setup: the machine's settings override the compile, neither the app's failure nor the provider's |
| Nothing for a compile that passed, or anything else | An unverified compile, which may be the app's fault |

- the refusal comes before the compile is judged, accepted or captured, and is never a provider-side failure;
- the compiler's own output is attached where a failed compile ends the journey;
- a compile that failed before a compiler started keeps its own diagnostic [[playbook-library-58](playbook-library.md#playbook-library-58)].

### Merging into Main

#### release-58

When a pull request opens, reopens, receives a new head, is edited or closes, the artifact policy shall check current PR titles, descriptions and introduced commits from the trusted default branch without rerunning CI:

- Reject AI credit and agent-session material in PR text [[git-7](git.md#git-7)], except that a description may carry AI attribution footers ([DR-145](../decisions/145-merge-on-green.md)), and check each introduced commit's permitted attribution [[git-4](git.md#git-4)] [[git-7](git.md#git-7)].
- Refresh the shared status for affected heads of `main` pull requests, including heads left by moves, closures or retargets, and use a PR-specific status for other bases.
- Retain the repository’s native signed-commit rule for branch pushes.

#### release-57

When a GitHub release is published or edited, or a maintainer requests an audit on the default branch, the artifact policy shall check the current published title and notes for prohibited AI attribution [[release-56](#release-56)] and report any failure on its workflow run.

#### release-69

When accepting a change to chat authoring — its prompt ([DR-058](../decisions/058-chat-assisted-playbook-authoring.md)), its compile and register directives [[playbook-library-57](playbook-library.md#playbook-library-57)] [[playbook-library-61](playbook-library.md#playbook-library-61)], the relay of a failed compile [[playbook-library-58](playbook-library.md#playbook-library-58)] or the switch of its agent [[playbook-library-55](playbook-library.md#playbook-library-55)] — the developer/agent shall run the live journey that authors a playbook in chat (`npm run e2e:live -- --grep playbook-library-78`) and record its result in the change's pull request ([DR-277](../decisions/277-two-live-journeys-gate-a-regular-release.md)).

#### release-29

When a pull request into `main` is ready, the maintainer shall ask for a merge on green, and the repository shall merge it with a merge commit once its CI `checks` result and trusted `artifact-policy` [[release-58](#release-58)] status succeed on the pull request's head [[release-44](#release-44)], requiring no re-run for a later move of `main` ([DR-145](../decisions/145-merge-on-green.md), [DR-199](../decisions/199-release-gated-full-validation.md)):

- `checks` and `artifact-policy` are the required statuses, with the branch not required to be up to date;
- a base branch is never deleted while a pull request still targets it;
- a conflicting pull request merges only once the branch merges `main` and its checks pass again on that head;
- where the repository can hold no protection, `npm run merge-on-green -- <number>` waits for the head's newest CI run and successful `checks` and `artifact-policy` results, rereads the current title and body for policy compliance, and merges naming the head it checked.
- After the other checks succeed, a missing policy status receives up to ten one-minute retries, a reported pending status remains in the usual check polling, and a failed policy status blocks the merge.

#### release-30

When a push reaches a pull request's branch, the CI workflow shall cancel the run of the head that push supersedes and run the new head once, while preserving explicitly requested and release validation runs ([DR-145](../decisions/145-merge-on-green.md), [DR-199](../decisions/199-release-gated-full-validation.md)).

#### release-34

When CI classifies a run for a pull request into `main` or for full app validation, it shall execute the applicable validation plan:

- A pull request into `main` runs only the installed CLI’s spec lint if it changes at least one path and every changed path is under `docs/` or `specs/` or is a `.md` file outside all workspaces ([DR-255](../decisions/255-two-repositories-spex-and-spex-ide.md)).
- Other pull requests into `main` run the build, type, catalog and spec gates, the script tests and the selected IDE workspace suites on Linux with Node 22 alone ([DR-270](../decisions/270-release-from-a-dispatch.md)).
  - Shared configuration or unknown source paths select all workspaces.
  - Other changes select affected dependents using committed, working-tree and renamed paths [[release-43](#release-43)].
  - The Windows checks, browser journeys and native browser acceptance are not selected.
- Full app validation repeats every check any pull request runs, selecting all workspaces, and runs the browser journeys and native browser acceptance on both Linux and macOS in addition to exactly these test rows ([DR-266](../decisions/266-macos-tests-on-one-node.md)):
  - Linux on Node 22 and Linux on Node 24 each run the gates, the script tests and all workspace suites in four jobs for the core and one for the remaining suites and gates ([DR-229](../decisions/229-the-cores-suite-in-four-parts.md)).
  - macOS on Node 22 runs the same in two jobs, each taking half of the core's files, the second after the gates, the script tests and the remaining suites.
  - Windows on Node 22 runs the UI, core platform and Git cancellation checks in one job.
  - The journeys run in three shards on Linux and two on macOS; each journey job runs on Node 26, which meets the compiler's floor ([DR-081](../decisions/081-the-app-supplies-the-compiler.md)), and before its shard runs the core's test of the installed compiler through the compile job, set to fail there where it would skip.
  - Native browser acceptance starts once every journey job has ended, whatever its result, so validation asks for at most four macOS runners at once.
- Selected Linux suites requiring Git LFS run with Git LFS installed.
- Failed classification or a missing selected result prevents merge through `checks` [[release-44](#release-44)].

#### release-44

When a CI invocation reaches its final result, its `checks` job shall evaluate the selected plan even after a dependency fails or is skipped, succeeding only when classification and every selected job succeeded and every unselected job was skipped [[release-34](#release-34)], with any failure, cancellation, missing result or unexpected skip blocking success and no stand-in job impersonating a suite ([DR-199](../decisions/199-release-gated-full-validation.md)).

#### release-62

In every invocation of `.github/workflows/ci.yml`, each job shall set `timeout-minutes` to cancel the job after the following time on a runner, counted separately for each matrix row ([DR-265](../decisions/265-ci-job-time-limits.md)):

| Job | Time limit |
| --- | --- |
| `changes` | 10 minutes |
| `test` | 90 minutes |
| `journeys` | 60 minutes |
| `desktop-browser` | 30 minutes |
| `checks` | 10 minutes |

#### release-35

Before pushing IDE changes, the maintainer shall run the repository’s prepush checks, which reject conflict markers and run the build, spec lint, catalogs, type checks and the selected IDE checks.

#### release-43

When the developer/agent runs `npm run test:affected`, the repository shall execute the same changed-path selection used for pull requests [[release-34](#release-34)] on the local platform, running the installed CLI’s spec lint for documentation alone and otherwise script tests followed by the selected workspace suites, with untracked files included and no implicit journeys or native browser acceptance ([DR-199](../decisions/199-release-gated-full-validation.md)).

#### release-31

A suite shall be deterministic by construction ([DR-145](../decisions/145-merge-on-green.md)):

- an order it reads from Git's listings or from a directory listing is sorted on both sides of the comparison, or read from the source whose order its subject promises;
- a step is bounded by the event the behavior names, never by wall-clock time;
- a tool's calls are asserted by where they went, never by their exact count;
- a scripted fault outlasts every call that may consume it before the call under test.

#### release-32

When a developer runs `npm run test:linux`, the command shall run the chosen IDE suites on a copy of the working tree in the Linux environment with the CI runners’ Node and Git versions and the packages required by those suites.

#### release-51

When the core's test suite runs through its runner, the runner shall report every result its test files produce and fail by name whatever does not finish, forcing no file's exit ([DR-253](../decisions/253-a-test-file-that-outlives-its-tests-fails-by-name.md)):

- a test still running at the runner's per-test timeout fails by its name;
- a file whose process still runs 60 seconds after its tests finished is ended and fails by its name, with the kinds of resource holding it open, on every supported Node version.

### CI Downloads

#### release-49

When a step of a CI or release workflow runs `npm ci`, its job shall first restore Electron's and dugite's Git archives from Actions caches keyed by the runner's platform and each package's locked version, fetching an archive from its GitHub release only on a miss ([DR-228](../decisions/228-ci-keeps-its-downloads.md)):

- Electron's archive is restored to the default download cache that Electron's installer and the app packager both read, neither naming another, so packaging reuses that archive once the checksums it still fetches from the release validate it, and downloads the archive again otherwise;
- a successful job saves what a miss fetched under that key;
- npm's package cache is saved only by a job that installs, so no job saves it empty under an install's key.

#### release-50

When the cache seed is triggered by a push to `main` changing the lockfile or the cache tooling, or by an explicit request, it shall install the dependencies and fetch Electron on Linux, macOS and Windows, saving npm's package cache and the archives [[release-49](#release-49)] under `main` for pull requests and releases to restore, while running no build, suite or check ([DR-228](../decisions/228-ci-keeps-its-downloads.md)):

- a request on any ref other than `main` fails before any platform installs, naming `main`, and saves nothing;
- on each platform the install and Electron's fetch run as jobs of their own, so a failed download fails only its own job: the install's success saves npm's package cache and dugite's archive, which the install verified, and the fetch's success saves Electron's archive, which its installer verified ([DR-230](../decisions/230-the-seed-keeps-what-it-verified.md));
- the install and the fetch each try up to three times, waiting longer before each retry, and before an install's next try dugite's cache keeps only an archive matching the locked dugite's checksum, read from a copy of that release installed apart from the project without its scripts because npm may roll the whole install back once any package's script fails, so a download cut short is fetched afresh while an archive restored or fetched intact survives a failure elsewhere; the copy is retried before each try and the cache checked just before each retry, so a copy installed only then still guards it; without that copy the project's dugite gives the checksum, and with neither the cache is kept as it is and the run warns ([DR-230](../decisions/230-the-seed-keeps-what-it-verified.md)).

### Shared Runtime Dependencies

#### release-37

When a root build, continuous integration or pre-push validation checks the app installation, the dependency gate shall reject it unless its lock and installed tree satisfy the shared-runtime contract ([DR-167](../decisions/167-the-compiler-shares-the-apps-engine.md)):

- the lock and physical tree each hold exactly one installed package for each of `@sublang/playbook`, `@sublang/cligent` and `xstate`, with installed versions and dependency declarations matching the lock;
- the core, both shells and the browser journeys declare and resolve the same registry release of `@sublang/spex`, with matching locked version and integrity at every resolved path; the compiler and Playbook may have their own Spex releases;
- the compiler declares Playbook as a required peer satisfied by that installed engine, and npm's dependency validation accepts the declared ranges under strict peer checking;
- resolving the shared packages from each shell, the core, the compiler and Playbook reaches the same respective physical installations;
- violations name the package and conflicting locations or declarations and exit unsuccessfully, including duplicates whose versions and ABI declarations agree.

### Shared Session Compatibility

#### release-60

When qualifying Playbook 21.0.0 for a shared store, the maintainer shall report compatibility only for a verified pair of installed CLI and embedded IDE writers ([DR-262](../decisions/262-qualify-playbook-21-before-adoption.md)):

- The record identifies the candidate by digest, both installed Playbook versions, the Cligent version each resolves, the IDE source revision and the previous registry release used for comparison.
- The record identifies the hosts, observed result and retained evidence for each direction of handoff, recovery, job hints and coordinated upgrade, excluding credentials and provider tokens.
- A pass requires every case to run successfully and every supported writer to be compatible.
- Session evidence comes from stores written by the hosts under test, with any synthetic probes recorded separately as optional diagnostics.
- An earlier writer excluded by the documented upgrade runs only on disposable copies.
- The upgrade instructions tell users to resolve outstanding work on 20.0.0 and start new sessions on 21.0.0 when the recorded catalog changes, including the CLI defaults and the IDE's global playbooks. This applies even to idle conversations. They warn users to check the queue for interrupted work after a refused Restore before starting another intent.
- They cover stopping all writers and snapshotting the shared home before the first new write, upgrading every synced device and replacing incompatible repository-entry layouts across the OS account together.

### CLI Adoption

#### release-53

When the app adopts a CLI release, the adoption pull request shall update its range, integrity-locked installation and numbered spec references to the release tag, verifying each cited item at that tag, subject to the release channel ([DR-255](../decisions/255-two-repositories-spex-and-spex-ide.md)):

- A stable app release locks a stable CLI version.
- A beta app release may lock a prerelease.

## Verification

### Shared Runtime Dependency Coverage

#### release-38

When the dependency integration suite checks the installed app and isolated installation fixtures, the suite shall verify the gate's acceptance and refusal cases [[release-37](#release-37)]:

- the clean locked application passes from both shells, the core and compiler;
- a duplicate shared package, a stale installed version or declaration, a missing or incompatible Playbook peer, and a compiler resolving another engine each fail;
- duplicates with the same version and ABI still fail;
- different install paths for the same locked Spex version and integrity pass, as do Spex copies private to the compiler or Playbook; conflicting versions or integrity values among the core, shells or browser journeys, a non-registry source or missing integrity fail.

### Shared Session Compatibility Coverage

#### release-61

Where the installed CLI and a separately built IDE core use the same packed Playbook 21.0.0 and Cligent 0.41.0, the integration audit shall verify the recorded pair and each compatibility case on isolated stores [[release-60](#release-60)]:

| Case | Required observation |
| --- | --- |
| CLI to IDE and IDE to CLI | Each creates and settles a session, the other opens and extends it after lease release, and the creator reads the extension with the same identity and ordered replay. |
| Interrupted call in each direction | The other host restores the saved call and continues from its recorded progress without repeating completed effects. |
| Private hints in each direction | Nonempty v2 hints for the Captain and a player under its root UUID survive handoff at the matching checkpoint. The same job resumes the player across nested calls, a new job with the same player starts fresh, and neither token enters portable history. |
| Published 20.0.0 to 21.0.0 with unchanged definitions, module locations and working directory | A settled session continues with its identity and replay intact. A dismissed job can be adopted and continued without repeating completed work. Only the matching Captain hint carries over from v1, never an unscoped player hint. |
| Waiting job under the same conditions | The player receives the saved task and the answer once, without repeating completed work. Only the matching v1 Captain hint is reused. |
| Published 20.0.0 CLI default catalog, after settlement and while waiting for a reply | The 21.0.0 CLI refuses continuation before any provider call, even after a job finishes, leaving the manifest, replay and private hints byte-for-byte unchanged. |
| IDE conversation with global 20.0.0 playbooks, both settled chat and a job waiting for a reply | After the 21.0.0 definitions replace them, the core refuses submission with `invalid_config` naming the changed intents. No provider runs and the manifest, replay and private hints remain byte-for-byte unchanged. |
| IDE Restore after interrupting a 20.0.0 player with global playbooks since replaced and no pending abandonment | On 21.0.0 the core relays Playbook's catalog refusal as `invalid_request`. The session remains uncertain. No turn or provider call starts. The manifest, replay, any private hints and the player's file changes remain byte-for-byte unchanged. |
| Published 20.0.0 resuming a copy of a session settled by 21.0.0 with nonempty v2 hints | The old host refuses the snapshot before consuming hints. The manifest, replay, blobs, assets and hint sidecar remain byte-for-byte unchanged. |
| Upgrade instructions | Check the IDE guide for both hosts' changed catalogs, the risk of automatic resubmission after a refused Restore, the stop, snapshot and upgrade order for shared writers and the separate account-wide stop for hosts using incompatible claim layouts. |

### Release Workflow

#### release-40

When the repository-system audit reads the app release workflow and desktop packaging commands, the test suite shall assert the dispatch-only trigger, one uncancelled run at a time per branch, full app validation prerequisite [[release-18](#release-18)], native macOS and Windows jobs installing and building the dispatched tree, versioned artifact names and missing-file failures, non-publishing package commands and the final release's dependency on both builds, refusal of a missing download or one whose hash its packaging job did not record [[release-8](#release-8)], the checksum file and exclusive release-write permission [[release-39](#release-39)] [[release-19](#release-19)].

#### release-42

When the dependency audit runs over isolated lockfile and manifest fixtures, the test suite shall verify that app releases accept checksum-locked public registry runtimes and refuse local archives, Git sources, alternate hosts, absent checksums and local manifest overrides before installation [[release-41](#release-41)].

#### release-28

When the release-notes integration suite runs the actual notes command over isolated Git histories and published-release records, the suite shall verify exact-version curated notes with pinned repository links, same-channel published ancestor commit ranges, exclusion of drafts/unpublished tags/unrelated branches and stale `[Unreleased]` text, refusal of a regular release without its section, a regular release's comparison range from the preceding regular release across the betas between, the source and comparison links after curated notes, a regular release without a predecessor, a predecessor taken from `spex`, a beta's own section, empty ranges, first releases, notes prepared before the tag exists or with the tag at the same revision and rejection of a tag naming another revision [[release-5](#release-5)] [[release-16](#release-16)], as well as channel titles, beta identity and download/source instructions [[release-11](#release-11)] [[release-27](#release-27)].

#### release-68

When the Reviewer audits an app release's preparation record, the audit shall verify the local gates for its release kind:

- both kinds name the selected revision [[release-15](#release-15)] and show the build, lint, fresh install and source launches passed [[release-20](#release-20)];
- a regular release's selected revision holds its non-empty changelog section, with `[Unreleased]` holding no entry [[release-21](#release-21)];
- a regular release shows the installed live smoke passed without waiver [[release-22](#release-22)] and both regression journeys passed or received permitted waivers [[release-25](#release-25)], with no manual gate [[release-21](#release-21)];
- for each regression journey the record gives the outcome, duration, adapters and models, classifies every failure from its evidence even after a successful retry, and gives a provider-side reason for any waiver [[release-25](#release-25)];
- a beta requires the smoke on the selected revision without a regression gate [[release-26](#release-26)] and shows the installed live stage passed or a provider-side failure was waived with its reason recorded [[release-22](#release-22)].

### CLI Adoption Coverage

#### release-55

When the app release suite checks an adoption against manifest, lock and tagged-spec fixtures, it shall verify the following outcomes:

- The declared CLI range admits the integrity-locked version, and every numbered CLI item reference names that version’s tag and an item present there [[release-53](#release-53)].
- A reference to another tag or an absent item fails the check [[release-53](#release-53)].
- A stable app release accepts a stable CLI and refuses a prerelease, while a beta app release may lock either [[release-53](#release-53)].

### Live Journey Coverage

#### release-70

When the hermetic journeys boot what each live journey starts from on a new home, for a machine signed in to Claude and Codex, the test suite shall assert that the core reads the config as valid with these agents [[release-66](#release-66)]:

| Start | On Codex | On `claude` |
| --- | --- | --- |
| without a compile | `dev.reviewer` | the Captain and every other player |
| with a compile | the compile player, with `gpt-6-astra` at `xhigh`, bound to no role | the Captain and every other player, `dev.reviewer` among them |

#### release-71

When a hermetic journey has opened an authoring session and run the real Captain shell to a finished turn on substitute agents, the test suite shall assert that the list a live journey attaches holds exactly the Captain, every player of the config and the authoring session's agent, each with its adapter, its configured model, and the model its runtime reported or that none is recorded, a player no call engaged among them [[release-67](#release-67)].

#### release-72

When the repository-system audit lists, running none, the journeys the regression, the whole live lane and the hermetic lane select, it shall verify that the regression holds exactly the app's own example and the new project, that the live lane holds the chat-authored journey as well, and that the hermetic lane holds none of the three [[release-65](#release-65)].

#### release-74

When a hermetic journey starts the app as a live journey does, on substitute agents and a machine whose data home holds a former playbook library and whose launching environment names another compiler, another Node.js and another compile agent, compiles an authoring session's source on the compile player, another on the Captain and a third once the machine's settings name a compile agent, and closes the app, the test suite shall assert that every compiler process the app asked for is its own compiler, not on that Node.js, the first source's on the compile player's block alone, and that the former library stands unchanged [[release-73](#release-73)], and that the check a live journey makes of what compiled lets the first stand, refuses the second as unverified and the third as an invalid setup, each failed as it is and by the agent named, and where no compiler is published lets a failure stand and refuses a pass as unverified [[release-76](#release-76)].

#### release-75

When the pull request of a change to chat authoring is reviewed, the review shall assert that it records the result of the live journey that authors a playbook in chat, run on that change [[release-69](#release-69)].

### Merge Gate

#### release-33

When the repository-system audit reads the workflows and drives isolated Git fixtures, it shall verify the following:

- Documentation-only changes run the installed CLI’s spec lint, source changes select the affected IDE workspaces and unknown paths select all [[release-34](#release-34)] [[release-43](#release-43)].
- The generated full test matrix contains exactly four core parts and one job for the rest on each of Linux with Node 22 and Linux with Node 24, two macOS jobs on Node 22, one with half of the core's files and one with the rest and the other half, and one Windows job on Node 22 [[release-34](#release-34)].
- For documentation alone, an empty selection, each workspace and all workspaces, a pull request runs its checks on Linux with Node 22 alone and selects no Windows check, journey or native browser acceptance [[release-34](#release-34)].
- Full validation contains every check each of those pull requests runs, compared by runner system, Node version and command, so a check added to pull requests alone or dropped from full validation fails the audit [[release-34](#release-34)].
- No other workflow runs checks on the `pull_request` event [[release-34](#release-34)].
- Full validation selects three journey shards on Linux, two on macOS and native browser acceptance on both, which waits for the journeys and runs whatever their result, each journey job on Node 26 running the installed compiler's test on the built core, required to run, before its shard [[release-34](#release-34)].
- Counting the macOS test rows, the macOS journey shards and the Mac package, a release dispatch asks for five macOS runners at once, native browser acceptance waiting for the journeys [[release-34](#release-34)].
- The `checks` job waits for selected journeys and rejects a failed, cancelled, missing or skipped result, accepting only a skipped result for unselected journeys [[release-44](#release-44)].
- A push cancels only the superseded pull-request run [[release-30](#release-30)].
- Every CI job declares its specified time limit [[release-62](#release-62)].
- Merging requires successful CI and artifact-policy results, and the merge-on-green script checks the current PR text [[release-44](#release-44)] [[release-29](#release-29)].
- The pre-push check runs the local gates [[release-35](#release-35)] and `npm run test:linux` points to the parity script configured for the CI runners’ Node and Git versions [[release-32](#release-32)].
- The core suite reports resource leaks [[release-51](#release-51)].
- The workflows reuse archives keyed by platform and version and seed the caches [[release-49](#release-49)] [[release-50](#release-50)].

#### release-45

When the repository-system audit reads the app release workflow and its reusable validation dependency, the suite shall verify that it invokes full validation with its channel on the dispatched commit with identical metadata preparation [[release-16](#release-16)], without a mutable-ref override or conditional bypass, and that the tag and publication depend on successful validation, with no prior-run polling or downstream repetition of the completed suites [[release-18](#release-18)], and the artifact policy gates native packaging on verification of the source commit and the same notes that publication consumes [[release-56](#release-56)].

#### release-46

When release metadata and artifact checks run over isolated fixtures and native app archives, the suite shall verify idempotent shell manifest and lock preparation, unchanged dependencies, invalid-tag and incomplete-metadata refusal, and refusal of existing releases [[release-16](#release-16)], together with matching native and archived app versions [[release-8](#release-8)].

#### release-47

When workflow audits inspect branch verification, the suite shall assert an explicit dispatch input, shared packaging/artifact validation, and a tag and release reachable only from a dispatch on `main` without `build-only` [[release-48](#release-48)] [[release-19](#release-19)].

#### release-64

When the repository-system audit runs the release workflow's own tag step against recorded tags and releases, the suite shall verify each case of the tag's creation, together with the step's place after both checks and before the GitHub release [[release-63](#release-63)]:

| Tag | Release or draft | Outcome |
| --- | --- | --- |
| absent | none | the tag is created at the dispatched commit |
| at that commit | any | the run resumes with the tag unchanged |
| at another commit | any | refused, with the tag unchanged |
| absent | exists | refused, with no tag |
| refused by GitHub | none | refused, with no tag |

- No workflow in the repository starts from a pushed tag [[release-19](#release-19)].

#### release-78

When the repository-system audit runs the re-run workflow's decision over recorded job shapes and its command against a stand-in `gh`, the suite shall verify each case, a re-run being asked for exactly where the outcome says so [[release-79](#release-79)]:

| Jobs that neither passed nor were skipped | Attempt | Outcome |
| --- | --- | --- |
| jobs no runner acquired, with or without the failed verdict of their own validation | first to fourth | re-run |
| the same | fifth | not re-run |
| also a job that failed, timed out, has another conclusion or has none | first | not re-run |
| also a job cancelled after a step ran, or unstarted with another annotation or none | first | not re-run |
| also a verdict that timed out or was cancelled | first | not re-run |
| an unacquired package and the failed verdict of a validation whose own jobs were all acquired | first | not re-run |
| the failed verdict alone | first | not re-run |

- The command re-runs nothing for a run of another workflow or one already at another attempt, nor where the branch has a newer release run, waits for a run in progress to complete, and fails where it does not in four minutes, within its job's time limit [[release-79](#release-79)].
- The command reads every page of the attempt's jobs, asks for the annotations of unstarted cancelled jobs alone, states its decision and reason, and fails on malformed input or a failed call [[release-79](#release-79)].
- The release run's last job waits for every other job, runs after a failure or a cancelled job but not after the run's cancellation, caps attempts at the command's number, dispatches the re-run workflow on the default branch with its run and attempt, and holds exactly its permission [[release-77](#release-77)].
- The re-run workflow starts only by a dispatch naming a run and an attempt, its job holds exactly its permissions [[release-79](#release-79)], and no event or input value enters a shell line of either workflow [[release-77](#release-77)] [[release-79](#release-79)].

#### release-59

When the repository-system audit reads the artifact workflow, it shall verify that PR metadata events run on the trusted default branch independently of ordinary CI [[release-58](#release-58)], a description may carry an AI attribution footer that its title may not [[release-58](#release-58)], and release publication, edits and maintainer dispatch use the release audit [[release-57](#release-57)].

## References

[1]: https://semver.org/spec/v2.0.0.html "Semantic Versioning 2.0.0"
[2]: https://keepachangelog.com/en/1.1.0/ "Keep a Changelog 1.1.0"
