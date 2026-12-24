<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-148: Show the Skills in Agents' Folders

## Status

Planned on `feat/skills-inventory` (2026-12-24), which started at `23f9cbfe`.
Tasks 1 to 3 are complete; the independent review and the pull request are pending.
No issue is related, and no release follows.

## Intent

Show a person the skills that stand in their agents' folders, their own as well as those Spex placed, under [DR-274](../decisions/274-the-skills-in-agents-folders-are-shown.md).
Stop the app from saying that skills reach agents only from packages.
The app reads the folders and changes none of them.

## Deliverables

- [x] Task 1: DR-274 is accepted, the records it amends say what is in force, and the spec items state the behavior.
- [x] Task 2: the core answers `skills.get` with the inventory, and its refusal of a `skills` list no longer says that packages are the only source.
- [x] Task 3: Settings lists each adapter's user-level skills and a project's Packages tab the person's own, in English and Simplified Chinese.
- [ ] After implementation, one independently reviewed pull request merges on green into `sublang-ai/spex-ide` → `main`.

## Tasks

Each task is one commit that builds and passes the checks it reaches.
It carries its tests, any spec correction the work proves necessary, and its results here.

1. **State the records and the items.**
   - Accept DR-274, and rewrite DR-105, DR-125, DR-172, DR-176 and DR-205 where it narrows or adds to them.
   - Add the core's items [[core-service-172](../packages/core-service.md#core-service-172)] [[core-service-173](../packages/core-service.md#core-service-173)], the agent cards' [[settings-76](../packages/settings.md#settings-76)] [[settings-77](../packages/settings.md#settings-77)] and the Packages tab's [[playbook-library-135](../packages/playbook-library.md#playbook-library-135)] [[playbook-library-136](../packages/playbook-library.md#playbook-library-136)].
   - Reword the Skills row of [[core-service-16](../packages/core-service.md#core-service-16)], and give each card its skills in [[settings-5](../packages/settings.md#settings-5)].
   - Results (2026-12-24):
     - An entry not read also says whose it is, so that the Packages tab lists no unreadable skill Spex placed as the person's own.
     - The localization package needs no item of its own: its present items hold for every new text.
2. **Read the folders in the core.**
   - Add `skills.get` with an optional project to the protocol, its results and the service, over one module that reads the folders [[core-service-172](../packages/core-service.md#core-service-172)].
     An added command leaves the protocol version as it is [[core-service-12](../packages/core-service.md#core-service-12)].
   - Take the folder table and the reading of what Spex placed from the installed library, and the package of a placed skill from the environment's state, without the use that may start an installation.
   - Reword the refusal of a `skills` list to say that Spex passes no skill list to a run and that agents load skills from their own folders, with its comments, its translator's note, both core catalogs and the tests that quote it.
   - Cover [[core-service-173](../packages/core-service.md#core-service-173)] through a real core in `packages/core/src/skills.integration.test.ts`.
   - Results (2026-12-24):
     - The package of a placed skill is read from `spex.yaml` and `spex.lock` alone, by the names `environment.get` derives from them; that command's whole state reads more than the item allows in a project, such as Git and the folders of path sources.
     - What Spex placed is taken from the library only after the folder's manifest is checked, because the library follows a link to the manifest and looks at every name in it.
     - `packages/core/src/skills.test.ts` covers the cases beyond [[core-service-173](../packages/core-service.md#core-service-173)], and `skills.integration.test.ts` also covers a skill the global environment placed.
     - After an independent check, a hostile `SKILL.md` no longer holds the core. Its front matter is parsed only up to 16 KiB and without the parser's check for repeated keys, whose cost grew with the square of the keys, and a stated name is cut as a description is.
     - The bound and that check alone were not enough: a front matter of two kilobytes whose keys are maps within maps took the parser a minute, as it wrote each such key out as text. The reader now takes the front matter as a map, which writes no key out.
     - The core gives its other work a turn between entries, and requests for the same folders share the read under way. They share it only in the same language, since the core words the causes.
     - A record of what Spex placed is taken only up to 64 KiB. The library compares its names with one another in one call, so one of 256 KiB held the core for a second and a half.
     - After a further check, a request that arrives during a read no longer joins it but shares one further read that starts after it, so no reply is older than its request. A core that stops ends the read under way at its next turn and starts no other.
3. **List the skills where a person looks.**
   - Read the inventory into the interface's state, and close each agent card and entry with its skills [[settings-76](../packages/settings.md#settings-76)].
   - List the person's own skills beneath a project's packages, adding no heading [[playbook-library-135](../packages/playbook-library.md#playbook-library-135)].
   - Cover [[settings-77](../packages/settings.md#settings-77)] and [[playbook-library-136](../packages/playbook-library.md#playbook-library-136)] in the component tests of the two surfaces.
   - Fill both interface catalogs, and give the glossary its word for a skill.
   - Update `docs/getting-started.md` and the Unreleased changelog.
   - Run every check below at the final implementation and check each deliverable.
   - Results (2026-12-24):
     - The interface suite passes, 1481 tests, among them each clause of [[settings-77](../packages/settings.md#settings-77)] and [[playbook-library-136](../packages/playbook-library.md#playbook-library-136)].
     - The four journey files below pass, 21 journeys, on Node 25.5.0: the authoring journeys refuse a Node below 25.5.
     - The count beside "Your own skills" is of the skills listed, an entry not read included. A folder not read adds nothing, so a list of such folders alone reads 0.
     - The store reads each inventory at most once at a time, and once more after a read that anything asked for meanwhile. What each read brings is shown until the next, as neither can be older than what stands.
     - A change of the interface language reads each inventory again, one still being read included, since the core words its causes [[localization-11](../packages/localization.md#localization-11)]. It does so even where the page's other reads fail or are overtaken.
     - `packages/ui/src/state/skill-reads.test.ts` covers these reads in the store.

## Verification

Use Node 22.19 or later and locked dependencies (`npm ci`) in a checkout free of unrelated edits.
Run what each task reaches during it, and all of it in task 3.
The pull request's checks run the full suites.

- **Text and build.**
  From the root:

  ```sh
  npm run prepush
  node scripts/release-spec-references.mjs
  git diff --check "$(git merge-base origin/main HEAD)"
  git grep -n 'skills reach agents from' -- packages apps e2e
  ```

  `prepush` covers conflicts, spec lint, catalogs, types and every build.
  The lint reports no error and one known warning, on [[core-service-41](../packages/core-service.md#core-service-41)].
  After task 2 the last command finds nothing.
- **Core.**
  After the build, from `packages/core`:

  ```sh
  node scripts/run-tests.cjs '^(config|protocol|skills|skills\.integration|core\.integration)\.test\.js$'
  ```

  Verify that the inventory tells the person's skills from those Spex placed, that nothing outside a project's working folder is read, that no file changes, that other requests are answered during a read of many entries, and that a `skills` list is still refused with its entry named.
- **Interface.**
  From the root:

  ```sh
  npm test -w packages/ui -- src/components/agent-cards.test.tsx \
    src/components/agent-cards-recheck.test.tsx src/components/settings-surface.test.tsx \
    src/components/packages-tab.test.tsx src/localization.test.tsx src/app.test.tsx \
    src/state/skill-reads.test.ts
  ```

  Verify the shut list with its count and path on every card, ready or not, the marks and causes within it, the person's own skills alone beneath a project's packages, and one read at a time.
- **Browser.**
  With Playwright Chromium installed and Node 25.5 or later, which the authoring journeys need, from the root:

  ```sh
  npm run e2e -- tests/settings.spec.ts tests/library.spec.ts tests/fit.spec.ts \
    tests/a11y.spec.ts --project=chromium
  ```

  Verify that both surfaces still fit and that the Packages tab keeps its one heading.

### Delivery after implementation

Fetch `origin/main` first.
Compare the full candidate with its merge base using `git diff origin/main...HEAD` and `git log origin/main..HEAD`.
Require a clean independent review of that full scope and passing evidence for every check above at the final evaluated revision.
Open one pull request to `sublang-ai/spex-ide` on `main`, and merge it once the required checks pass.
