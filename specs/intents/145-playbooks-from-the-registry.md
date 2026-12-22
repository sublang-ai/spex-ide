<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-145: Playbooks from the Registry

## Status

Planned on `rsi/base-registry-playbooks` (2026-12-22), which started at `d98b49a9`.
The decision in `f63adbad`, its review fixes through `4d44f594` and its correction as [DR-271](../decisions/271-playbooks-come-from-the-registry.md) are in scope.
All nine tasks and the merge of `main` through `252c1f54` are complete.
The seven packages are published at 1.0.0.
Work stays local: no push or pull request.
No issue is related.

## Intent

Install BRANCH, CODE, DECIDE, DEV, INSPECT, PR and REVIEW from the registry as the ordinary packages `sublang/<id>`, and remove the shipped `sublang/playbooks`, under [DR-271](../decisions/271-playbooks-come-from-the-registry.md).
Take the simplest route, delete rather than add, and add nothing beyond the request.
Leave Captain as it is, and every dependency at the version `main` has.

## Deliverables

- [x] A new home requests the seven and installs them from the registry. They are then listed, updated, removed and added again as any package is (tasks 5 and 8).
- [x] The build neither stages nor ships `sublang/playbooks`, the code that existed only for it is gone, and no playbook is installed from `@sublang/playbook` (tasks 5 and 8).
- [x] The seven run once installed, under one compatibility rule for every module (tasks 1 and 5).
- [x] An existing home moves to the seven with its role bindings and other packages intact, ending no conversation in use (task 6).
- [x] With the registry unreachable, the IDE opens, says what is missing and installs once the registry answers (tasks 2, 4 and 7).
- [x] This repository no longer requests `sublang/playbooks`, and another project's failure says to remove it (tasks 7 and 9).
- [x] Hermetic suites use the stand-in registry and never contact the real one (task 3, kept by every later task).

## Tasks

Each task is one commit that builds and passes the tests it reaches.
It carries its tests, its English and Simplified Chinese catalog entries, any spec correction the work proves necessary, and its results below.

`main` was taken in before task 4 as a merge commit of its own, whose results are below.

1. **Use one compatibility rule.**
   Delete `spexRegistryContract` from the loader and from the entry Spex writes around slc's output, with the exemption for shipped modules.
   Refuse an unsupported artifact schema with the typed fault and its new guidance before the generic entry check, which now rejects it without guidance [[playbook-library-33](../packages/playbook-library.md#playbook-library-33)] [[playbook-library-14](../packages/playbook-library.md#playbook-library-14)] [[playbook-library-91](../packages/playbook-library.md#playbook-library-91)].
   This comes first because the current rule refuses the new packages.
2. **Report resolution and installation failures separately.**
   Keep each until its own kind of operation succeeds [[environments-14](../packages/environments.md#environments-14)].
   Show both above the rows, with Update beside a failed resolution [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)] [[playbook-library-94](../packages/playbook-library.md#playbook-library-94)] [[playbook-library-122](../packages/playbook-library.md#playbook-library-122)].
   Settle in the spec that a resolution failure also ends when a synced lock already answers the current requests, since nothing is then left to resolve here.
3. **Serve the test suites' playbooks from a stand-in.**
   Add one test-support helper that publishes the seven names as fixture packages, or packs the real seven from the installed Playbook for the suites [DR-271](../decisions/271-playbooks-come-from-the-registry.md) names.
   Find the real files through Playbook's `<id>/registry` exports, whose names outlast its file layout.
   Move the core, server, desktop and journey harnesses onto it while the seed still stands. Homes that only need playbooks to exist have them installed before the core starts, and child processes get no route to the public registry.
4. **Admit clients before installing.**
   Collect the store, admit clients, then resolve and install every environment side by side [[environments-52](../packages/environments.md#environments-52)] [[environments-60](../packages/environments.md#environments-60)] [[environments-53](../packages/environments.md#environments-53)].
   Stopping the core ends a request the registry is holding, because the client sets no time limit and shutdown is bounded [[server-shell-12](../packages/server-shell.md#server-shell-12)].
   Keep from the draft the split between preparing and installing, the ended requests, the start that announces only what it changed, the store tests and their settling helper.
   Drop its upgrade of the shipped package after admission: until task 5 deletes that upgrade, it finishes before clients are admitted, as on `main`.
5. **Request the seven and delete the seed.**
   A new home and a reset use one list of requests [[environments-11](../packages/environments.md#environments-11)] [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)] [[playbook-library-130](../packages/playbook-library.md#playbook-library-130)].
   Delete the staging script and its build steps, the shipped package's offline serving, upgrades and catalog command, and their tests. Remove the ignored `packages/core/assets/builtins/` from the checkout too, since the core's package carries `assets/`.
   Recognize an untouched new home by its requests alone, before and after it resolves a lock [[space-59](../packages/space.md#space-59)] [[space-83](../packages/space.md#space-83)].
   Cover the fresh-home and removal cases of [[environments-23](../packages/environments.md#environments-23)], [[playbook-library-37](../packages/playbook-library.md#playbook-library-37)] and [[playbook-library-44](../packages/playbook-library.md#playbook-library-44)] for all seven, and move the affected journeys [[playbook-library-41](../packages/playbook-library.md#playbook-library-41)] [[playbook-library-123](../packages/playbook-library.md#playbook-library-123)] [[run-view-193](../packages/run-view.md#run-view-193)].
6. **Move an existing home.**
   Beside a current lock, replace the request for `sublang/playbooks` before a start admits clients and at the start of Update [[environments-102](../packages/environments.md#environments-102)].
   Follow the deleted upgrade: resolve the added requests alone, put their entries in the standing lock, check public names, and write both files together.
   Ask the registry for the seven side by side, since one request at a time exceeds the ten seconds, and fetch their files into the store before writing.
   Let the tests shorten the limit.
   On Update, where only a kept package prevents that, give the resolver the replaced requests and no kept releases; at a start, report the package by name.
   Without a current lock, replace the request in what the resolver is given and write both files on success [[environments-99](../packages/environments.md#environments-99)].
   Refuse to continue a conversation whose recorded module the move removed, before its runtime opens, and direct the reader to a new session [[core-service-92](../packages/core-service.md#core-service-92)] [[core-service-77](../packages/core-service.md#core-service-77)].
   Cover the move cases of [[environments-23](../packages/environments.md#environments-23)].
7. **Say what is missing and keep trying.**
   Repeat an unreachable attempt every 30 seconds [[environments-101](../packages/environments.md#environments-101)].
   It serves environments with no lock or missing files, and never the move.
   Say that the registry does not hold `sublang/playbooks` and what to do about it, for a resolution and for an installation that leaves it out, naming a package that requires it [[environments-14](../packages/environments.md#environments-14)].
   Add to the state whether a failed installation directs to Update, set it for a withdrawn release too, and show the one Update there [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)] [[playbook-library-94](../packages/playbook-library.md#playbook-library-94)].
   Refuse a session by naming the running installation or its failure [[core-service-2](../packages/core-service.md#core-service-2)].
   Keep the seeded role entries of packages not installed yet from reading as invalid with a Remove act, and state that case in [[playbook-library-2](../packages/playbook-library.md#playbook-library-2)].
   Cover the unreachable, held, missing-package and project cases of [[environments-23](../packages/environments.md#environments-23)] and the journey [[playbook-library-133](../packages/playbook-library.md#playbook-library-133)].
8. **Show the seven as ordinary packages.**
   Remove the built-in source, label and "Update to" control from the protocol and interface [[playbook-library-1](../packages/playbook-library.md#playbook-library-1)] [[playbook-library-29](../packages/playbook-library.md#playbook-library-29)] [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
   Rename the reset to “Reset to default playbooks” there and in the one explanation of the core, which then says “default playbooks”, as the merged specs already read [[playbook-library-122](../packages/playbook-library.md#playbook-library-122)] [[environments-9](../packages/environments.md#environments-9)] [[environments-62](../packages/environments.md#environments-62)].
   Give the `/review` hint by package name [[playbook-library-89](../packages/playbook-library.md#playbook-library-89)] [[playbook-library-90](../packages/playbook-library.md#playbook-library-90)].
   Add the intent and outcome words of `sublang/branch` 1.0.0, which differ from Playbook 21.0.0's, beside the existing ones [[localization-4](../packages/localization.md#localization-4)] [[localization-9](../packages/localization.md#localization-9)].
   Read them from the published package, and compare the other six packages' intents with the catalogs too.
9. **Align the guides and smokes, then verify everything.**
   Correct the guides, storage notes and unreleased changelog entries that describe shipped or offline playbooks.
   Make the fresh-install and live smokes and the inspection acceptance wait for the installed playbooks [[release-20](../packages/release.md#release-20)] [[release-22](../packages/release.md#release-22)].
   Confirm that the published 1.0.0 packages arrive within the move's ten seconds, and load and run on the installed Playbook, which fixture packages and Playbook's own copies cannot show.
   Remove this repository's request last, with the installed CLI's `spex remove sublang/playbooks`, and commit `spex.yaml` and `spex.lock` requesting nothing.
   It comes last because it also uninstalls the copy a session in this checkout may be running, whose next message is then refused.
   Run all of Verification on the final implementation and check each deliverable.

## Verification

Use Node 22.19 or later with the locked dependencies and a matching `better-sqlite3` build.
Run by name the test files and journeys that cover the change: each task its own, and task 9 those below on the inputs of the final commit.
Never run the whole core suite here, nor `npm run test:affected`, which selects all of it.
CI runs the full suites on the pull request, and what they find is fixed there.
Run the commands from the repository root in one shell, after `base=$(git merge-base origin/main HEAD)`.
The core, server, desktop and journey suites and the source-launch checks load `packages/core/scripts/no-public-registry.mjs`, which refuses any request to the real registry in the test process and in the Node processes that inherit its environment.

- **Specs and build:** `npm exec --offline -- spex lint`, `git diff --check "$base"` and `npm run prepush`, which also checks types and catalogs.
  Lint reports 0 errors and only the existing `core-service-41` warning.
- **Core:** run these and any other file a later task names as covering its change. A change of shared test support alone brings in no further file.

  ```sh
  (cd packages/core
   files='artifacts|compile|compile-module-scope\.integration|config|environment\.integration|environments\.integration'
   files="$files|environments-instances\.integration|migrate-environment\.integration|playbook-replacement\.integration|session|space-host\.integration"
   files="$files|space-instance\.integration|store-removal\.integration"
   node scripts/run-tests.cjs "^($files)\.test\.js$")
  ```

  Confirm that every case of `environments-23`, `space-83`, `core-service-77`, `playbook-library-91` and `playbook-library-130` ran.
- **Interface:** `npm test -w packages/ui -- $(cd packages/ui && git diff --relative --name-only --diff-filter=d "$base" -- 'src/*.test.ts' 'src/*.test.tsx')`.
- **Shells:** `npm run build`, then with `node --import=./packages/core/scripts/no-public-registry.mjs --test` the files `apps/server/dist/server.integration.test.js`, `scripts/source-launch.integration.test.mjs`, `scripts/smoke.test.mjs` and `scripts/ci-workflow.test.mjs`.
- **Journeys:** with Playwright's Chromium installed, run these and any other hermetic journey file the work adds or changes:

  ```sh
  npm run e2e -- tests/first-run.spec.ts tests/registry-unreachable.spec.ts \
    tests/library.spec.ts tests/playbooks-surface.spec.ts tests/playbook-reset.spec.ts \
    tests/dispatch.spec.ts tests/fit.spec.ts tests/sidebar.spec.ts tests/publish.spec.ts \
    tests/media-inspect.spec.ts tests/independent-registry.spec.ts tests/known-package.spec.ts \
    tests/provides.spec.ts tests/playbook-creation.spec.ts tests/personal-space.spec.ts tests/space-fit.spec.ts
  ```

- **Nothing left of the seed:** `test ! -e packages/core/assets/builtins` passes after the build, and this prints nothing:

  ```sh
  git grep -nE 'spexRegistryContract|REGISTRY_CONTRACT|stage-builtins|assets/builtins|builtinPackage|library\.builtins|builtinUpdate|eset to built-in' -- \
    . ':!specs/intents' ':!docs/releases'
  ```

  Read `git grep -n 'sublang/playbooks'` and confirm that every match serves the move or its guidance, tells its history or is a test's project request, and that `spex.yaml` and `spex.lock` have none.
- **Smokes and live journeys:** those that need the real registry or signed-in agents belong to the app release, not to a task above.
- **Dependencies unchanged:** `git diff "$base" -- package-lock.json '*package.json'` shows only the core's two script edits and the guard in the two shells' test scripts.

### Task 1 results

The artifact schema a module advertises now alone decides whether it runs, and an unsupported one is refused with the new guidance in English and Chinese.
The marker, its check and the exemption for shipped modules are gone, and modules compiled earlier still load because their extra export is ignored.
`playbook-library-91` compiles a module through the stub compiler and loads it beside two others that export only a registry entry.

On Node 25.8.0, with the matching build and a guard refusing the real registry:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- `node scripts/run-tests.cjs` in `packages/core` passed all 90 tests of `config`, `config-edit`, `compile`, `session` and `artifacts`, and all 306 integration tests of `core`, `environments`, `environment`, `recovery-ownership`, `storage-git`, `authoring` and `compile-module-scope`.
- The two `playbook-creation` journeys passed.
- The guard logged no request to the real registry.

### Task 2 results

The state reports a failed resolution apart from a failed installation, and each ends only when its own kind succeeds.
A failed resolution also ends once `spex.lock` answers the current requests after either file changed, even when no operation runs, because a synced lock may need nothing installed.
A failed publication would have replaced or cleared the installation's failure, so it is now reported on its own too, for as long as before.
The Packages tab and the Playbooks surface show the failures above the rows, with the one Update beside a failed resolution unless the "spex.yaml changed" chip carries it.

On Node 25.8.0, with the matching build and a guard refusing the real registry:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- `npm test -w packages/ui` passed all 1,437 tests.
- `node scripts/run-tests.cjs` in `packages/core` passed all 121 integration tests of `environments`, `environment`, `environments-instances`, `registry`, `registry-space-isolation`, `migrate-environment`, `projects`, `authoring`, `storage-placements` and `config-freshness`, with no request to the real registry.
- The nine journeys of `known-package`, `playbook-reset`, `playbooks-surface`, `independent-registry`, `publish` and `provides` passed. The guard refused 19 requests their cores made to the real registry, which task 3 ends.

### Task 3 results

The suites and journeys that need playbooks now install the seven as separate packages from a stand-in registry before their core starts.
Fixture packages serve the suites that only need playbooks to exist.
The real seven, packed from the installed Playbook, serve the suites that run them and every journey home.
The stand-in stays open until the core stops, because a resolution asks for the index of every requested name, locked ones included.
A preinstalled home starts with no bundled package, since a core otherwise adds the seed's request to it.

These still start on the seed, because they test it, and move with task 5:

- in `environments.integration`, the cases of `environments-23` on a fresh home, removal, reset, checksums, another lock's files and the command table;
- `environments-instances`, `environment.integration`, the tests of the built-in packages and their artifacts, the pending bootstrap of `migrate-environment` and the starter homes of the Space harness;
- the config-seed tests of `core.integration`, the journey `playbook-reset` and the live journeys.

On Node 25.8.0, with the matching build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- `npm run test -w packages/core` ran 1,135 tests: 1,112 passed, 12 were skipped and 11 failed. All 11 failed because `git-lfs` is not installed here, so they are left to CI.
- `npm test -w apps/server` passed all 15 tests.
- `scripts/ci-workflow.test.mjs`, `scripts/source-launch.integration.test.mjs` and `scripts/smoke.test.mjs` passed all 32 tests.
- The desktop suite passed its 26 tests outside `compiler-runtime`, which could not finish because its download of Electron's binary stalls here. That file is left to CI.
- `npm run e2e` passed 140 journeys and skipped `playbook-library-87`, which needs compiled output kept from a live run.

### Results of the merge of `main`

`main` brought `@sublang/spex` 8.0.0, releases by dispatch as its DR-270, and one plain explanation of the global reset on every surface.
The merge keeps its workflow conditions with this branch's registry guard, its `cli-v8.0.0` links, and its explanation, which reads “default playbooks” in the specs and still “built-in” in the code until task 8.
It keeps this branch's removal of the shipped package from the decisions and items both sides changed.
The comments that cited this decision as DR-270 now cite DR-271.
The dependency versions are `main`'s.

On Node 25.8.0, with the matching build, the draft of task 4 set aside and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- `node scripts/release-spec-references.mjs` and `node scripts/dependency-closure.mjs --registry-only` passed at 8.0.0.
- `npm test -w packages/ui` passed all 1,441 tests, and `node --test scripts/*.test.mjs` all 139.
- In `packages/core`, `scripts/run-tests.cjs` ran the 39 test files that use the library, its stand-in registry or the default playbooks: of 768 tests 761 passed and 6 for Windows were skipped. `space-118` passed its time limit while the machine was loaded, and passed with its whole file when run again alone.
- `npm test -w apps/server` passed all 15 tests, and the desktop suite its 26 outside `compiler-runtime`, which is left to CI.
- The 21 journeys of `first-run`, `library`, `playbooks-surface`, `playbook-reset`, `publish`, `independent-registry`, `known-package`, `provides` and `playbook-creation` passed.

### Task 4 results

The core now makes the global environment, collects the store and admits clients, and then resolves and installs every environment side by side.
A registry that holds its answer delays neither the start nor another environment, and a stop ends the request, writing nothing.
A start announces an environment again only where it changed it.
The upgrade of the shipped package, which task 5 deletes, still finishes before clients are admitted, after the store is collected.

On Node 25.8.0, with the matching build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- With every installation at start delayed by 2.5 seconds, to expose a test that relies on it, `packages/core` passed 1,113 tests outside `space-lfs` and skipped 12. The 11 failures of `space-lfs` are those of task 3, for want of `git-lfs`, and are left to CI.
- On the final build, `environments`, `store-removal`, `shutdown` and `platform` passed all 71 integration tests.
- With installation delayed, a probe found a fresh home's packages not yet installed when clients were admitted, and an upgraded home's already installed.
- `npm test -w apps/server` passed all 15 tests, the desktop suite its 26 outside `compiler-runtime`, which is left to CI, and the `source-launch`, `smoke` and `ci-workflow` tests all 33.
- The 21 journeys of `first-run`, `library`, `playbooks-surface`, `playbook-reset`, `dispatch`, `known-package`, `provides` and `personal-space` passed.

### Task 5 results

A new home and a reset now request the seven at `^1.0.0` from the public registry, through one list.
The start writes the requests, admits clients, and then resolves and installs them.
A reset resolves before it writes, so one the registry does not answer changes nothing.
The staging script, the shipped package, its offline serving, its upgrades and its catalog command are gone, with their tests.
A home that still requests `sublang/playbooks` is no longer upgraded, and task 6 moves it.
An untouched new home still joins the account's global records without a choice, before and after its lock is resolved. A lock that answers other requests asks for one.
`playbook-library-37` and `playbook-library-44` now read all seven from their installed packages.
The state field for the shipped package's update and the remaining "built-in" words leave with task 8.

As the owner asked during this task, the Verification section now names the files to run, and the full suites are left to CI.

On Node 25.8.0, with the final build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- In `packages/core`, `scripts/run-tests.cjs` passed all 216 tests of `artifacts`, `applets.integration`, `config`, `environment.integration`, `environments.integration`, `environments-instances.integration`, `migrate-environment.integration`, `session`, `space-host.integration`, `space-instance.integration` and `store-removal.integration`, and the 9 cases of `core-service-63`, `-66`, `-136` and `-138` passed.
- `npm test -w packages/ui` passed all 74 tests of `playbooks-surface` and `packages-tab`.
- The server's integration tests and `scripts/smoke.test.mjs` passed all 16 tests.
- The 24 journeys of `first-run`, `library`, `playbooks-surface`, `playbook-reset`, `dispatch`, `sidebar`, `publish`, `independent-registry`, `known-package`, `provides` and `playbook-creation` passed.
- The changed live journeys were only type-checked and `scripts/install-smoke.mjs` only syntax-checked, because both need the real registry or a signed-in agent.

### Task 6 results

A home that requests `sublang/playbooks` beside a current lock now gets the seven before its next start admits clients, or at Update.
They are resolved alone, side by side, and their files are in the store before `spex.yaml` and `spex.lock` are written together.
Every other package keeps the release or commit its lock names, even one since yanked or whose Git no longer answers.
A start waits ten seconds at most and writes nothing later.
A replacement that fails changes neither file and is reported, unless either file was edited meanwhile. The installed package keeps running and so do its conversations.
Without a current lock, the next resolution makes the same replacement.
A conversation whose recorded module left with the old package is refused before its runtime opens, and its reader is directed to a new session.
The case of `environments-23` that no repeated attempt makes this move is covered with task 7, which adds that attempt.

On Node 25.8.0, with the final build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- In `packages/core`, `scripts/run-tests.cjs` passed all 152 tests of `artifacts`, `cli-continuation.integration`, `config-freshness.integration`, `environment.integration`, `environments.integration`, `environments-instances.integration`, `migrate-environment.integration`, `playbook-replacement.integration`, `registry.integration`, `session` and `space-host.integration`, and all 40 of `shutdown.integration` and `space-instance.integration`. The 10 cases of `core.integration` named for `core-service-77` or `-92` passed.
- The server's integration tests and `scripts/smoke.test.mjs` passed all 16 tests.
- The 15 journeys of `first-run`, `playbooks-surface`, `known-package`, `playbook-reset`, `dispatch` and `continue` passed.

### Task 7 results

A home whose registry cannot be reached opens, lists its packages as not installed, and says that Spex keeps trying.
Every 30 seconds Spex asks again for what is missing, a lock or the files a lock names, until the packages are installed or an attempt fails for another reason.
An answer that breaks off and a sign-in that cannot be renewed count as unreachable, while a registry that answers with an error does not.
The repeated attempt never replaces `sublang/playbooks`, which completes the coverage task 6 left open.
Where the registry does not hold that package, a project is told to remove it from `spex.yaml` or to change the package that requires it, and the global environment to choose Update.
Update stands beside that failure and beside a withdrawn release's.
A session that finds no playbook is refused with the running installation or its failure.
A written entry whose package is still to be installed no longer lists as failing with a Remove act.

On Node 25.8.0, with the final build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- In `packages/core`, `scripts/run-tests.cjs` passed all 207 tests of `artifacts`, `config`, `config-freshness.integration`, `environment.integration`, `environments.integration`, `environments-instances.integration`, `migrate-environment.integration`, `playbook-replacement.integration`, `registry.integration`, `registry-space-isolation.integration`, `session`, `shutdown.integration` and `space-host.integration`. The 13 cases of `core.integration` named for `core-service-2` or `-77` passed.
- `npm test -w packages/ui` passed all 74 tests of `packages-tab` and `playbooks-surface`.
- The server's integration tests and `scripts/smoke.test.mjs` passed all 16 tests.
- The 17 journeys of `registry-unreachable`, `first-run`, `playbooks-surface`, `known-package`, `playbook-reset`, `independent-registry` and `library` passed.

### Task 8 results

The seven now read as any other package: from the registry, with their version and Remove.
The built-in source, its label, “Update to” and the state field behind it are gone from the protocol and the interface.
The reset reads “Reset to default playbooks” on its button, in the explanation every surface gives and in its failure, in English and Chinese.
The `/review` hint goes by the packages `sublang/code` and `sublang/decide`.

The published 1.0.0 packages were read from the registry, their checksums matching its index, and compared with Playbook 21.0.0 and the tables.
Two intents differ, those of `sublang/branch` and `sublang/dev`, and both are added beside the existing ones.
BRANCH's call now returns `newBranch` or `continueBranch`, whose words are added to the table and to `run-view-188`.
The other packages' intents, player steps and outcomes match the tables.

The unreleased changelog entries still name the old reset and state field, and task 9 corrects them.

On Node 25.8.0, with the final build and the guard loaded:

- `npm run prepush` passed, and lint reported only the existing `core-service-41` warning.
- `npm test -w packages/ui` passed all 375 tests of `packages-tab`, `playbooks-surface`, `playbooks-tab`, `default-intents`, `authoring-workspace`, `captain-home`, `step-calls`, `applet-tab`, `registration-defaults` and `settings-surface`.
- In `packages/core`, `scripts/run-tests.cjs` passed all 100 tests of `config`, `environment.integration`, `environments.integration`, `playbook-replacement.integration` and `registry.integration`.
- The 23 journeys of `playbook-reset`, `library`, `playbooks-surface`, `known-package`, `registry-unreachable`, `first-run`, `dispatch`, `language` and `provides` passed.

### Task 9 results

The guides, the storage notes and the unreleased changelog describe the seven registry packages, the move and what a project does about `sublang/playbooks`.
The entries on the shipped copy, its staging and its update notice are gone.
The fresh-install smoke waits for all seven, the live smoke for `/code`, the live new-project journey for the playbooks it runs and the inspection acceptance for `/inspect`.
The acceptance no longer asks for Playbook's own INSPECT module, which the IDE does not run.
The configuration tests name an invented package where they named `sublang/playbooks`.

The published 1.0.0 packages were confirmed with real cores on scratch homes, asking https://spex.sublang.ai:

- Three homes running an installed `sublang/playbooks` were admitted after 4.21, 3.11 and 3.13 seconds, already holding, locking and running the seven at 1.0.0 with every role bound. The bound is ten seconds.
- The new home that was timed was admitted after 0.17 seconds. Each of four had the seven installed within 16 seconds, and the one checked for artifacts missed none.
- With substitute agents, each of the seven started and ran on the installed Playbook 21.0.0. REVIEW, CODE, DECIDE, BRANCH and INSPECT finished successfully. PR ran its script steps and ended with its checks failed, as a stand-in `gh` without the pull request requires. DEV called BRANCH, CODE with its REVIEW, and PR, and reported PR's failure.

`npm exec --offline -- spex remove sublang/playbooks` left `spex.yaml` and `spex.lock` requesting nothing, and removed the installed copy and its skills from this checkout.

On Node 25.8.0, with the final build and the guard loaded, all of Verification ran and every deliverable was checked:

- `npm run prepush`, `git diff --check` against the merge base and lint passed, with only the existing `core-service-41` warning.
- In `packages/core`, all 259 tests of the 13 named files passed, and by name the 13 `core-service-2` and `core-service-77` cases of `core.integration` and the nine remaining `core-service-77` and `space-83` cases of `space-code-join.integration`, `cli-continuation.integration`, `ledger` and `media.integration`.
- All 321 tests of the seven changed interface files passed.
- All 46 server, source-launch, smoke and workflow tests passed without `FORCE_COLOR`, which this shell sets: two workflow tests read the runner's plain output and fail on colour codes.
- All 50 journeys of the named files and `language` passed.
- The built tree has no `assets/builtins`, the search for the seed's names prints nothing, every `sublang/playbooks` match serves the move, its guidance, its history or a test's request, and only the named `package.json` scripts differ.
- `scripts/install-smoke.mjs` passed every stage against the real registry, on a clone of task 9's commit `4dd92349` and a scratch user home.

The live smoke, the live journeys and the inspection acceptance need signed-in agents and run with the app release.

### Review results

The review of the whole scope at `4dd92349` found nothing that blocks delivery.
Its fix corrects the records above and says in the storage notes and the changelog that a start keeps the version of every other package, while Update may raise it.
`builtin: false` stays in the configuration test's stand-in: the installed `@sublang/spex` 8.0.0 requires that field of a module location, and the core does not compile without it.

Two of the new waits were tried against the real registry, on scratch homes:

- The live new-project journey, cut off after its wait, passed.
- The live smoke passed its wait, dispatched `/code` and saw live output, then failed at its abort step with "no live session". The turn's own cleanup had released the session before the script asked for it. The script's abort step and that cleanup are as on `main`, so this is left to the app release.
