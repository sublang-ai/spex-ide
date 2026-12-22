<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-146: Adopt @sublang/spex 8.0.0 and Explain the Global Reset

## Status

Implementation is complete on `adopt-spex-8-and-explain-format-1-home` (2026-12-22).
The branch started at `d98b49a9`.
The decision in `b7a38bf6` and its review fixes through `7e27c141` are in scope.
Tasks 1 and 2 are complete.
The branch includes `main` through `a6d443d1`, and every check below passed again on that merge.
Independent review and delivery are pending.

## Intent

Move the app to the released CLI library, and let a reader whose global playbooks an earlier version set up see why none are offered and how to restore them.
Implement [DR-255](../decisions/255-two-repositories-spex-and-spex-ide.md) and [DR-267](../decisions/267-adopting-spec-package-format-3.md) with small changes, leaving what the reset does unchanged [[playbook-library-129](../packages/playbook-library.md#playbook-library-129)].

## Deliverables

- [x] Task 1 has every pin, locked entry, name and spec reference of the app at `@sublang/spex` 8.0.0, with current behavior kept where the library changed.
- [x] Task 2 gives the plain explanation on Playbooks and on every other surface, with a way to Playbooks, in English and Simplified Chinese.
- [ ] After implementation, one independently reviewed pull request merges on green into `sublang-ai/spex-ide` → `main`.

## Tasks

Each numbered task is one commit.
Keep the affected spec items and tests in sync in that commit and record results here.

1. **Adopt the released library.**
   - Pin `8.0.0` in the core, both shells and `e2e`, and regenerate their entries in `package-lock.json` from the registry [[release-53](../packages/release.md#release-53)].
   - In the same commit, move every `cli-v8.0.0-beta.4` link under `specs/` to `cli-v8.0.0`, since the reference check reads the tag from the lock and finds each cited item there.
     The records of the beta's own adoption keep their wording.
   - Update the version in the guard fixture and in the existing Unreleased changelog entry.
   - Report no placement for a spec the library calls `pending`, which keeps the protocol and interface as they are [[environments-14](../packages/environments.md#environments-14)].
   - Keep naming `spex.yaml` in the refusal of an earlier project's requests, whose cause no longer names the file [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
   - Move test expectations that quote the library's earlier wording.
   - Result: of the cited library items, those that changed between the two tags still support the app's text, so no app item needed a new requirement.
2. **Explain the reset where its effect shows.**
   - Phrase the explanation once in the core and give it as the session refusal, the global environment's error and the valid global config state's `globalReset` [[environments-9](../packages/environments.md#environments-9)] [[environments-14](../packages/environments.md#environments-14)].
   - Show the band with “Open Playbooks” on every surface but Playbooks [[playbook-library-132](../packages/playbook-library.md#playbook-library-132)].
   - On Playbooks, show the explanation in place of the refusal and the separate warning, and have it describe the reset button [[playbook-library-122](../packages/playbook-library.md#playbook-library-122)].
   - Update the core and interface catalogs, removing messages no longer used; the Chinese explanation quotes the button's label “重置为内置规程”.
   - Exercise [[environments-62](../packages/environments.md#environments-62)] and [[playbook-library-130](../packages/playbook-library.md#playbook-library-130)], say in the changelog what the reader now sees, and run all verification below against the final implementation.
   - Result: the core tests cover the three places in both languages, and the browser journey opens on the band and ends with no surface showing it.

## Verification

Use Node 22.19 or later and locked dependencies (`npm ci`) in a checkout isolated from unrelated edits.
Run the checks each task reaches during it, and all of them in task 2.
Leave the other affected Linux suites to the pull request's checks, and the other platforms and the remaining browser journeys to full validation before the next app release ([DR-270](../decisions/270-release-from-a-dispatch.md)).

- **Pins and references.**
  From the root run the following; the last command lists only this record and the one of the beta's adoption.

  ```sh
  node scripts/dependency-closure.mjs --registry-only
  node scripts/release-spec-references.mjs
  npm exec --offline -- spex lint
  git diff --check "$(git merge-base origin/main HEAD)"
  git grep -l '8\.0\.0-beta\.4'
  ```

- **Build.**
  `npm run prepush` checks conflicts, specs, catalogs, types and every workspace's build.
- **Core.**
  After the build, from `packages/core`:

  ```sh
  LC_ALL=C LANG=C node --test --import=@sublang/spex/testing/exit-guard \
    --test-timeout=1200000 --test-concurrency=1 \
    --test-name-pattern='^(environments-(14: environment.get marks|23: an offline home|38, environments-5|51, storage-25)|playbook-library-130|core-service-111|specs\.get carries)' \
    dist/environments.integration.test.js dist/environments-instances.integration.test.js \
    dist/migrate-environment.integration.test.js dist/guards.integration.test.js \
    dist/library-words.test.js
  ```

  Verify that a global `spex.yaml` in format 1 or retaining `select`, and a format 1 global lock, each give the same explanation in all three places, that Chinese gives its translation, and that `globalReset` goes once a reset succeeds.
  Verify that newer, malformed and stale global inputs and every project refusal keep their own wording and offer no reset.
- **Interface.**
  From the root:

  ```sh
  npm test -w packages/ui -- src/app.test.tsx src/localization.test.tsx \
    src/components/playbooks-surface.test.tsx src/components/packages-tab.test.tsx
  ```

  Verify the band with and without a project and with the sidebar collapsed, its absence on Playbooks and without `globalReset`, and the button's description.
- **Browser.**
  With Playwright Chromium installed, run `npm run e2e -- tests/playbook-reset.spec.ts --project=chromium`.
  Verify that a home in format 1 opens on the band, “Open Playbooks” leads to the explanation and the reset, the reset restores the built-in playbooks, no surface then shows the band, and a playbook runs.

### Delivery after implementation

Fetch `origin/main` first.
Compare the full candidate with the merge base of `origin/main` using `git diff origin/main...HEAD` and `git log origin/main..HEAD`, including the decision commits.
Require a clean independent review of that full scope and passing evidence for every check above at the final evaluated revision.
Open one pull request to `sublang-ai/spex-ide` on `main` with no attribution footer in its description, and merge it once the required checks pass.
