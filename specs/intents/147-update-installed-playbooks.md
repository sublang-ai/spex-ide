<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-147: Update Installed Playbooks and Sign In Without Waiting

## Status

Planned on `registry-playbook-gaps` (2026-12-22), which started at `8142a806`, the head of pull request 49, since merged.
The decision in `130452c0` and its review fixes through `1246c193` are in scope.
All four tasks are complete; the independent review and the pull request are pending.
No issue is related, and no release follows.

## Intent

Close the three gaps the move to registry playbooks left, under [DR-271](../decisions/271-playbooks-come-from-the-registry.md): no way to update installed packages, a new home's sign-in that waits for its playbooks, and an empty project tab that gives no cause.
The first matters most.
Take the simplest fix for each, delete what it makes unnecessary, and change nothing beyond the three.

## Deliverables

- [x] Task 1: an installed release runs whole in the running app, in every conversation opened after its installation.
- [x] Task 2: one Update beside "Add…" brings an environment's packages to their newest allowed releases and says what moved, and the conditional Update buttons and what served them are gone.
- [x] Task 3: signing in waits for no registry, and an untouched home joins its account without a choice whenever its playbooks arrive.
- [x] Task 4: a project's empty Playbooks tab leads to the Playbooks surface.
- [ ] After implementation, one independently reviewed pull request merges on green into `sublang-ai/spex-ide` → `main`.

## Obligations

| Obligation | Where it is met |
| --- | --- |
| Start from `8142a806`, not from `main` | The branch's base, met |
| A plain way to newer releases of installed packages, first in importance | Tasks 1 and 2 |
| Sign-in not held up by playbooks | Task 3 |
| An untouched home joins without choosing between package lists | Task 3 |
| A project's empty tab says why or leads there | Task 4 |
| Simplest fixes, unneeded code deleted, nothing beyond the three | Every task, checked over the whole change in task 4 |
| Test files and journeys run by name, never the whole core suite or `npm run test:affected` | Verification below |
| No tool or session footer | Every commit and the pull request |
| Pull request into `main`, merged on green | Delivery below |

## Tasks

Each task is one commit that builds and passes the checks it reaches.
It carries its tests, any spec correction the work proves necessary, and its results here.

1. **Run an installed release whole.**
   - Load each registry module in the core's one loader through `importFreshArtifact` of `@sublang/playbook/artifact-environment`, so configuration and sessions share it [[environments-9](../packages/environments.md#environments-9)].
     Treat a `file:` URL as its path, since sessions name modules that way, and leave the location a session records unchanged.
   - Keep one import for each module path and time of last change, as today: every call makes new module objects.
   - Reopen a session held idle since its creation when the installation of a playbook it holds changed [[core-service-92](../packages/core-service.md#core-service-92)].
   - Cover the update case of [[environments-23](../packages/environments.md#environments-23)] and the idle session of [[core-service-77](../packages/core-service.md#core-service-77)] through a real core.
     The fixture package needs a registry module that imports files beside it, in two releases whose files all differ; the present fixtures hold one file.
   - Results (2026-12-22):
     - The importer's root is the file system's root, not the package: it already leaves bare imports and `node_modules` to the app's one engine, and no search for a package folder is needed.
     - Every installation writes the whole tree anew, so a release that changes only an imported file is noticed by the registry module's time of last change, and so is an unrelated package's update, which costs a fresh import and a reopened unused session.
     - The case in `playbook-replacement.integration.test.ts` runs the real `inspect` in four releases, one keeping the registry module's bytes and one changing the intent.
       It failed on a new session with the former import and on the unused session without the comparison of installed modules.
     - `importFreshArtifact` fails on `.cjs` siblings under Node 22.19.0 and loads them under 22.24, 24.24 and 25.8.
       The failure reaches no known package: the seven are ES modules, and the app packages what slc compiles as one ES module.
2. **Offer one Update.**
   - Put Update before "Add…" in the heading the Packages tab and the Playbooks surface share, with its condition, tooltip, wait and result line [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)] [[playbook-library-122](../packages/playbook-library.md#playbook-library-122)].
     "Add…" keeps the right edge, where its popover opens.
   - Compare versions and sources before and after the act for the result line, reading the state the act's end leaves.
   - Delete the three conditional buttons, `errorUpdates` from the protocol and the state, and the core's `updates` and `directsToUpdate()` [[environments-14](../packages/environments.md#environments-14)].
     The protocol version stays 36: no release carried the field.
   - Correct the comments, translator notes and both catalogs that place Update beside a chip or a failure.
   - Cover [[playbook-library-94](../packages/playbook-library.md#playbook-library-94)] and [[playbook-library-123](../packages/playbook-library.md#playbook-library-123)], with an update to a newer release in the surface's journey, and the heading at 320 px in `fit.spec.ts` in both languages.
   - Update `docs/getting-started.md` and the Unreleased changelog.
   - Results (2026-12-22):
     - Update asks the core to wait for its own operation, and the interface sets that command no time limit, so the reply is the act's end.
     - A refusal the state already reports shows once; any other shows on its own line, even beside a standing failure.
     - The journey updates `sublang/pr` from 1.0.0 to 1.0.1 against a stand-in registry, then reads "Up to date".
     - The Packages tab's fit check waited on Update to know that "spex.yaml changed" was up; it now waits on that chip.
3. **Let sign-in go on.**
   - After a clone moves, give its environment the new address first and start its one operation without waiting, for every caller of `afterMove` alike [[environments-60](../packages/environments.md#environments-60)] [[space-4](../packages/space.md#space-4)].
     Today the config reload starts a settle at the new address before the environment has moved there, and that settle's failure is lost.
     This order is not tried yet; if it does not hold, say so here and keep the item true another way.
   - Let the bootstrap check accept a file equal to the Space's own at that path, every bootstrap path being present [[space-59](../packages/space.md#space-59)].
   - Cover the two cases a move adds to [[environments-25](../packages/environments.md#environments-25)].
   - Cover the held registry of [[space-83](../packages/space.md#space-83)] with no wait for the environments to settle, which the present join tests make first, and also with the answers released between Save and Apply.
   - Note the unblocked sign-in in the Unreleased changelog.
   - Results (2026-12-22):
     - The order holds: the core's handler of a move starts each environment's operation first, and no longer settles every clone after the config reload.
       The separate hook that awaited the installation is gone.
     - Three cases beyond the plan needed a fix once nothing waited.
       A pick writes `space` before its clone moves, or that write would end the move's operation with nothing installed.
       An operation begun before a project moved places skills in the working folder paired at the new address.
       A session or authoring session a join has applied is the Space's own copy, as [[space-59](../packages/space.md#space-59)] now says.
     - Without the changed bootstrap check, the lock landing between Save and Apply asked for a choice; with the former wait, sign-in did not end while the registry held its answers.
4. **Lead from the empty project tab, and verify the whole.**
   - Give "No playbooks yet" on the project's tab the act “Open Playbooks”, reading no further state [[playbook-library-1](../packages/playbook-library.md#playbook-library-1)].
   - Extend the journey of [[playbook-library-133](../packages/playbook-library.md#playbook-library-133)] with a project whose tab leads to the surface.
   - Read the whole change for code, messages and tests the three fixes left unused, and delete them.
   - Run every check below at the final implementation and check each deliverable.
   - Results (2026-12-22):
     - The act carries keyboard focus to the surface, as the reset band's does; the tab leaves with its button.
     - Reading the whole change found no code or message without a use beyond an unused test reply and a harness branch, both deleted, and three comments that no longer held.
     - [[space-60](../packages/space.md#space-60)], [[storage-38](../packages/storage.md#storage-38)] and [DR-103](../decisions/103-the-home-and-its-groups.md) still placed a moved clone's skills in the move's own step, and [[space-32](../packages/space.md#space-32)] and DR-103 still described the former bootstrap check; all now follow task 3.

## Verification

Use Node 22.19 or later and locked dependencies (`npm ci`) in a checkout free of unrelated edits.
Run what each task reaches during it, and all of it in task 4.
Never run the whole core suite or `npm run test:affected`; the pull request's checks run the full suites.
On `1246c193` with Node 25.8.0, `npm run prepush` and every test command below passed before any task, so a new failure points at the change.

- **Text and build.**
  From the root:

  ```sh
  npm run prepush
  git diff --check "$(git merge-base origin/main HEAD)"
  git grep -nE 'errorUpdates|directsToUpdate' -- packages apps e2e docs
  ```

  `prepush` covers conflicts, spec lint, catalogs, types and every build.
  After task 2 the last command finds nothing.
- **Core.**
  After the build, from `packages/core`:

  ```sh
  node scripts/run-tests.cjs '^(config|session|environment\.integration|config-freshness\.integration|playbook-replacement\.integration|clone-moves\.integration|space-personal\.integration|space-instance\.integration|space-host\.integration)\.test\.js$'
  LC_ALL=C LANG=C node --test --import=@sublang/spex/testing/exit-guard \
    --import=./scripts/no-public-registry.mjs --test-timeout=1200000 --test-concurrency=2 \
    --test-name-pattern='^(environments-(9|23|25|60|62)|core-service-77)' \
    dist/environments.integration.test.js dist/environments-instances.integration.test.js \
    dist/core.integration.test.js
  ```

  Add any other file that comes to hold one of the cases above.
  Verify that:
  - after an Update in one process, a new session, a reopened one and one created but unused each run the new release's registry module and every file it imports, a running turn ends on the old one, and a release that changes a playbook's intent opens new sessions without a restart;
  - with the registry holding its answers, sign-in completes and the records folder has moved;
  - an untouched home joins without a choice at each moment its lock can arrive, and a home with authored settings or packages is still asked;
  - a moved clone's failure is reported at its new address, and a missing skill is placed again.
- **Interface.**
  From the root:

  ```sh
  npm test -w packages/ui -- src/components/packages-tab.test.tsx \
    src/components/playbooks-surface.test.tsx src/components/playbooks-tab.test.tsx \
    src/components/authoring-workspace.test.tsx src/app.test.tsx src/localization.test.tsx
  ```

  Verify one Update in every state that offers it and none while the reset stands or nothing is requested, its two results, its single refusal, and the link from the empty project tab.
- **Browser.**
  With Playwright Chromium installed, from the root:

  ```sh
  npm run e2e -- tests/registry-unreachable.spec.ts tests/playbooks-surface.spec.ts \
    tests/known-package.spec.ts tests/playbook-reset.spec.ts tests/independent-registry.spec.ts \
    tests/library.spec.ts tests/fit.spec.ts tests/popovers.spec.ts --project=chromium
  ```

  Verify an installed default playbook updated from the Playbooks surface, the project's tab leading to the surface while the registry is down, and the heading whole at 320 px in both languages.

### Delivery after implementation

Fetch `origin/main` first.
Compare the full candidate with its merge base using `git diff origin/main...HEAD` and `git log origin/main..HEAD`, including the decision commits and whatever of `8142a806` `main` then lacks.
Require a clean independent review of that full scope and passing evidence for every check above at the final evaluated revision.
Open one pull request to `sublang-ai/spex-ide` on `main` with no attribution footer in its description, and merge it once the required checks pass.
