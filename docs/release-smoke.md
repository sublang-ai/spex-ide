<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Release Smoke Checklist

What to run before dispatching a release, by tier
([DR-086](../specs/decisions/086-tests-in-tiers.md),
[DR-089](../specs/decisions/089-every-fresh-user-scenario-walked-for-real.md),
[DR-277](../specs/decisions/277-two-live-journeys-gate-a-regular-release.md)).
Full automated validation belongs to the release workflow: dispatching it
runs the channel's full CI on that exact commit before the tag is created
(release-18, [DR-199](../specs/decisions/199-release-gated-full-validation.md),
[DR-270](../specs/decisions/270-release-from-a-dispatch.md)).
App validation includes the platform matrix, browser journeys and native
browser acceptance.
Nothing below repeats those suites, and a prior full run is not required
before dispatching.

> **Warning: the smokes and the manual rows can delete a former playbook
> library.** Do not run `npm run smoke`, `npm run smoke:desktop` or
> section 4's `npm start` as written if `env` in your Claude Code user
> settings (`settings.json` in `~/.claude` or `CLAUDE_CONFIG_DIR`) sets
> `XDG_DATA_HOME` and that folder, or `~/.local/share` for an empty
> value, holds `spex/playbooks`. The app applies the setting over the
> scratch data home it is given, moves the library into the scratch Spex
> home, and the library is deleted with it. Remove the variable from the
> settings for the run; emptying it does not help.

| Tag | Smoke | Live smoke | Regression | Manual rows |
| --- | --- | --- | --- | --- |
| `app-vX.Y.Z` | `npm run smoke -- --live` | its `live` stage | two live journeys (section 3) | both (section 4) |
| `app-vX.Y.Z-beta.N` | `npm run smoke -- --live` | its `live` stage | no | no |

An app release runs the smoke and the live smoke as one command: the live
smoke is the smoke's last stage, run inside the fresh install (section
2).

## 1. The smoke — every release candidate

```bash
npm run smoke
```

Three stages, fail-fast, each named: `build` → `lint` (the spec lint) →
`fresh-install`. No sign-in is involved; budget about ten
minutes, most of it `npm ci` on an empty cache. Run it on a clean tree:
the build and the lint read the working tree while the
fresh install clones `HEAD`, so the smoke refuses uncommitted changes
unless `--allow-dirty` is given. The release records under
`docs/releases/` are exempt: no stage reads them, and a release's record
is written while its gates run (section 6).

The fresh install (`scripts/install-smoke.mjs`) is a new user following
the README on this machine:

- It clones the committed tree — `HEAD`, not the working tree — into a
  scratch directory, and installs it with `npm ci` on an empty npm
  cache.
- `npm run start:server` runs as the README runs it, with only
  `SPEX_HOME` set to a scratch home and, beyond the README, an ephemeral
  port (`--port=0`) so it never meets a server already on 8137. It is
  walked over its printed token URL — the default loopback host with a
  generated token: the page served, the socket's hello, the config
  seeded in your global records repository under the home and valid, the
  default playbooks installed from the registry with the `/code`
  artifacts served, readiness for the Captain's and each bound player's
  adapter (this machine's sign-ins; none is asserted ready and no agent
  is called), the compiler check naming the clone's own `@sublang/slc`, the
  Academy example seeded and parsed. SIGTERM then exits it 0 with the
  port closed.
- `npm start` builds, rebuilds the native module for Electron, renders
  the desktop in acceptance mode on scratch user data — opening
  Playbooks, Settings and the Dashboard by their English names, the
  scratch home storing English as its language so the names hold on any
  system — writes a screenshot, and restores the module, all inside the
  clone: the developer tree's native module is never flipped.
- On macOS and Linux, a second `npm start`, on a scratch home of its
  own, gets `SIGINT` in its process group once the app's core is up, as a
  terminal's `Ctrl+C` delivers it: it returns 130 with the home's lease
  released and the module restored. On Linux npm is told to use `bash`
  as its script shell for it: a `dash` there would die of the signal
  itself and hide the command's status. The app is then run alone and
  sent one `SIGINT`, since the command returns 130 whatever the app
  itself returned: the app exits 130, its home released too. Both add
  under a minute.

- `--from=<stage>` resumes at a stage only after every earlier stage has
  passed on the current inputs; record the earlier results with the
  resumed run.
- `--keep` keeps the fresh install's scratch directory, screenshot
  included; a failure always keeps it and prints its path.
- The fresh install needs the network (the npm registry, the package
  registry at `spex.sublang.ai`, and Electron's binary unless Electron's
  own download cache holds it) and a display: on a headless Linux, run
  `xvfb-run -a npm run smoke`.

## 2. The live smoke — every app release candidate

```bash
npm run smoke -- --live
```

The smoke with its `live` stage (release-20, release-22,
[DR-089](../specs/decisions/089-every-fresh-user-scenario-walked-for-real.md)):
after the install, the live desktop smoke runs from the fresh
install's clone and inside it — the app as a new user installed it —
on this machine's signed-in agents and a scratch Spex home. It boots
the real desktop app and walks the critical path over the app's own
socket: seeded config valid → `/code` installed from the registry →
Academy seeds and parses → session starts → a minimal `/code` turn
dispatches → the coder emits text, thinking or tool activity
(initialization alone does not count) → abort → released session →
clean teardown, with the clone's native
module flipped to Electron and restored by the driver. Needs a locally
signed-in Claude adapter; budget ~5–8 minutes beyond the smoke's own.

- The stage takes over the fresh install's scratch directory, and the
  app's scratch profile — its home, user data and XDG homes, and the
  Academy project it ran in — is made inside it: removed when the stage
  passes, kept with its path printed when it fails or is interrupted,
  kept always with `--keep`. An interrupt (Ctrl-C, or SIGTERM to the
  smoke) stops the app and restores the clone's native module first.
- A live run resumes only up to the fresh install
  (`--from=fresh-install`), whose clone the stage needs.
- `npm run smoke -- --live --dry-run` names the stages without running
  any.

`npm run smoke:desktop` runs the same driver from the developer tree,
for development; it is not the gate. Its scratch profile goes under the
system's temp directory, removed after a pass and kept, its path
printed, after a failure or an interrupt. After a successful build,
`SPEX_SMOKE_BUILD_READY=1 npm run smoke:desktop` reuses it while its
build inputs remain unchanged; ABI setup and restoration still run.
`SPEX_SMOKE_MANUAL=1` enables the scratch profile's abort notification
and keeps the settled session open for inspection (section 4). Press
Enter to finish; after five minutes the check fails and cleans up. No
extra agent turn runs.

Judge a failure by section 7.

The separate `npm run test:inspect-host` feature check exercises native
screenshots, picked images, and Claude tool denial/one-time approval from
a fresh installed checkout and app profile. It uses an empty owned browser
cache by default. Where cold installation is already covered separately,
`SPEX_INSPECT_BROWSER_CACHE_SOURCE=/absolute/existing/cache` explicitly
copies only the installed managed Playwright's required Chromium revisions
into the check's new owned cache. It refuses missing or incomplete matching
revisions and records their versions, executable and file-tree hashes with
`freshBrowserCache: false`; the existing cache is never used for installation
or modified. Root cache links and prior host dependency-validation markers
are excluded, while vendor-relative framework links and modes are preserved.
The app still performs its real UI preparation and separate Browser save.
This source-checkout option does not replace the independently empty-cache
source and packaged host checks in CI and is not evidence of a local cold
installation. Keep failed attempts and classify their cause before any retry;
never repeat completed provider cases merely to change cache conditions.
Native perception is verified from the same working invocation's visible
text and successful terminal, independent of optional provider summaries;
the random visual token uses only letters and digits to avoid punctuation
typography deciding an image-transport check.

## 3. The regression — regular app releases

```bash
npm run build          # the journeys import the built core and server
npm run regression
```

Two of the browser journeys' live lane, those marked `@regression`: the
served shell on a scratch home, this machine's real adapters and Captain,
assertions through the page (release-25). Each starts from the config the
app itself seeds (release-66).

1. The app's own example (playbook-library-86): the text the
   Prefill places is used as the source, compiled for real from the
   workspace's Compile, added on the Add tab, and
   run by its command — `/workflow` unless the agent
   proposed another: the turn settles without failure, two players
   engaged and a commit in the repository. Its first compile is the one
   judged, by the core's own record of it: the relay of a failure lets
   the agent change the source and compile again, so the journey stops
   there with the first one's output attached. It
   compiles on the `compiler` player, bound to `gpt-6-astra` at effort
   `xhigh`; its Captain and the playbook's players run on `claude`.
2. A new project (dashboard-63, run-view-150): created from the
   palette with specs scaffolded, then developed through a `/decide`
   intent started from the Dashboard and a `/code` intent queued behind
   it. Each settles after its review, the queue hands off without
   confirmation, the repository's tests pass with a commit from each
   cycle, and History lists both intents. Its agents are the ones a
   first run seeds for this machine's sign-ins: with Claude and Codex
   both signed in, the reviewer runs on Codex.

In both, a question a player asks is answered through the
Captain with one neutral reply, and the transcripts at the question are
attached.

Needs Claude and Codex signed in, and Node.js 25.5 or later on `PATH`:
a journey runs with this machine's sign-ins and settings, but leaves out
the `SPEX_NODE`, `SPEX_SLC` and `SLC_*` of the shell it is started from,
and keeps its home and data home to itself, so a former playbook library
is not imported into it (release-73). Variables that Claude Code's user
settings set still reach each run, as in the app; where they name
another compiler or compile agent, a journey refuses each compile whose
outcome it observes, passed or failed, as an invalid setup and says what
compiled. It refuses as unverified any other that is not shown to be the
app's own (release-76). The regression takes real model calls and may
take hours; each journey attaches the Captain's and the players'
transcripts, the agents it ran with, and a failed compile the compiler's
output, which tells a provider-side cause in the compile's agent from the compiler refusing
the source. "adapters and models" lists the Captain, every player of the
journey's config and the authoring session's agent, each with its
adapter, its configured model and the model its runtime reported, `null`
where none is recorded. It does not say who was called, and the model
reported for the authoring agent is its conversation's, not the
compile's. `npx playwright show-report` in `e2e` opens the report, with
each journey's duration and attachments, after a pass or a failure; the
next run of the journeys, a `--list` included, replaces it. Judge a
failure by section 7; the suite itself retries none.

The live lane also holds the chat-authored playbook's journey, which
gates no release: it runs when a change to chat authoring is accepted
([Developing Spex](development.md#build-and-test), release-69).

Once a fixture is committed, the hermetic journeys run the example as
the real `slc` compiled it (playbook-library-87); until then that
journey skips. The first journey above captures it: set
`SPEX_E2E_CAPTURE_COMPILED` to the fixture's directory for the run, as
`e2e/fixtures/compiled/README.md` says, whenever the playbook engine
changes generation or the example's text changes, and commit what it
writes.

## 4. The manual rows — regular app releases

What no automation sees (release-21). Both must succeed and need a Mac;
neither is ever waived (section 7). Note the time they take.

| Step | Expect |
| --- | --- |
| The notification and the badge: `SPEX_SMOKE_MANUAL=1 npm run smoke:desktop`, which holds the app open after its aborted turn | A native notification names the project and the aborted turn (app-shell-3); the dock badge shows the Dashboard's attention count, and none shows at zero (app-shell-4). |
| `Ctrl+C` in `npm start` on a scratch home, by the commands below | The app quits without a confirmation, the command returns 130 after the Node restore, and the scratch home holds no `.lease`, only `.lease.retired/<token>/` ([DR-108](../specs/decisions/108-the-root-lease-names-the-machine.md)). |

Both run beside a Spex already open. For the second, in one terminal:

```bash
S=$(mktemp -d)
SPEX_SMOKE_HANDSHAKE="$S/handshake.json" SPEX_SMOKE_USERDATA="$S" XDG_DATA_HOME="$S/data" npm start
# press Ctrl+C here once the window shows, then:
echo $?; ls -A "$S/spex-home" "$S/spex-home/.lease.retired"
```

`SPEX_HOME` alone would not do: the app would share the open Spex's
user data, find its single-instance lock taken and quit. The two smoke
variables together move the user data, and the home with it, to `$S`
(app-shell-24). The data home keeps a former playbook library out of the
scratch home, save in the case the warning at the top names.

## 5. Beta app releases

A beta ships for early trial without the regression
([DR-087](../specs/decisions/087-beta-app-releases.md)).

- Name the tag `app-vX.Y.Z-beta.N`, `N` counting from 1 within one version; the
  workflow refuses any other pre-release identifier.
- The release workflow prepares both shell versions and their lockfile entries
  from the tag. No version-only source change or PR is required.
- Before dispatching: `npm run smoke -- --live`, the smoke with the live
  smoke as its last stage. The release workflow then requires full app
  validation before it creates the tag. No regression, no manual rows.
- Notes use an optional exact-version section or generated commits since the
  previous published same-channel ancestor, never stale `[Unreleased]` text.
- The GitHub release is a pre-release titled `Spex App vX.Y.Z-beta.N`.
  Notes do not infer local smoke outcomes from the beta version alone.

## 6. Record

Record each run — date, commit, stage timings, deviations, any waiver
and its reason — in `docs/releases/<version>-preparation.md`, shaped like
the existing files there, as the release playbook
([`playbooks/release.md`](../playbooks/release.md)) does; the smoke's
clean-tree check exempts that directory, so a gate re-run needs no
`--allow-dirty` over the record. A regular release's record also states
each regression journey's measured duration, the time the manual rows
took, the class of each failure of either, also one a repeat then passes,
and the agents each journey ran with, from the report's "adapters and
models" attachment (release-21, release-25).

## 7. When a gate fails

The failure's class decides what follows, by release-21, release-22 and
release-25
([DR-089](../specs/decisions/089-every-fresh-user-scenario-walked-for-real.md)):

| Failure | The live smoke or a regression journey | A manual row |
| --- | --- | --- |
| Provider-side: a refusal, a quota, an outage | Run it again, or waive it with the reason recorded | Run it again until it succeeds |
| A journey's invalid setup: the machine's settings override the compile, neither the app's failure nor the provider's | Record it as that and report which setting overrides the compile. The person whose machine it is takes it out for the run; then run the journey again | Does not occur |
| A journey's unverified compile, which may be the app's fault | Record it as that and stop | Does not occur |
| Any other, the bundled compiler refusing the app's own example on its first compile included | Stop | Stop |

- The release playbook retries once before a waiver.
- Nothing else is waived: neither manual row ever is, nor a failure in
  another stage of the smoke, which is always a stop.
- A stop blocks the release until the cause is removed and the gate
  passes. If removing it changed the source, that is a new revision to
  release (release-15): start again at section 1. Otherwise run the
  failed gate again and go on.

## 8. Native downloads

Dispatch the `App Release` workflow on `main` with `app-vX.Y.Z` or
`app-vX.Y.Z-beta.N` only after the preparation gates above pass. The tag
supplies both shell versions; source manifests may still carry development
defaults. See [Publishing an app release](releases/publishing.md).
The workflow validates the version and notes, then runs full app validation
and builds on macOS and Windows native runners, all at the dispatched commit.
Only after all succeed does it create the tag and publish one release:

- `Spex-<version>-mac-arm64.dmg` — macOS Apple Silicon.
- `Spex-<version>-win-x64.exe` — Windows x64 per-user NSIS installer.
- `SHA256SUMS` — both downloads' SHA-256 hashes.

Packaging commands use `--publish never`; only the final workflow job
creates the tag and publishes. A failed check, a failed build or a download that
differs from the one checked prevents both.
Mac downloads require Developer ID signing, Accepted Apple notarization and
stapled tickets. Windows downloads remain unsigned; notes disclose this. Agent authentication remains the user's own setup.
