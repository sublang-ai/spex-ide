<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-151: Merge Project Playbooks and Packages

## Status

Implemented on `merge-project-playbooks-packages` (2026-12-27), starting at `305fe1c1`.
The decision in `8303d072` and review fixes `41cbc85c` and `25689179` are part of the delivery.
Task 1 merged the project views in `5d90c184`. Task 2 updated the journeys and reader guidance and verified the full change.
Independent review and pull request delivery remain pending.

## Intent

Let readers see what installing a package lets their project run and who plays each role, while keeping Specs and Overview together and writing a playbook easy to reach.
Follow [DR-280](../decisions/280-a-projects-packages-and-playbooks-share-one-tab.md) by moving the existing controls and removing the separate project Playbooks tab.
Keep their effects and scope, with no new setting, protocol message or stored state.

## Deliverables

- [x] Decision and specs through `25689179` settle the name, position, grouping, authoring and destinations, including English and Simplified Chinese wording.
- [x] Task 1 gives each project one Packages tab (规约包) after Specs and Overview, with each playbook shown once and project changes confined to that project.
- [x] Task 1 preserves authoring and redirects the former tabs’ links, notices, hints and remembered selections in both languages.
- [x] Task 2 brings the journeys, guide and changelog into agreement and verifies the full change.
- [ ] After implementation, a clean independent review and passing checks cover the final candidate, delivered in one pull request to `sublang-ai/spex-ide` on `main`, merged on green.

## Tasks

Each task is one commit with its tests and any necessary spec corrections.
Keep `packages/core/assets/builtins/` and `skills/` untouched and out of all commits.

1. **Merge the project views and their navigation.**
   Reuse the package tree and playbook cards for project packages, dependencies, roles and overrides [[playbook-library-1](../packages/playbook-library.md#playbook-library-1)] [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].
   Preserve the registry and account, skill folders, example, package operations, failure handling and the rail’s global Playbooks, Records and Settings.
   Update the strip, keyboard order, remembered tabs, draft return and explicit destinations together [[run-view-58](../packages/run-view.md#run-view-58)] [[playbook-library-52](../packages/playbook-library.md#playbook-library-52)].
   Include scope-correct guidance [[playbook-library-33](../packages/playbook-library.md#playbook-library-33)], the affected English and Chinese catalogs and glossary, and focused UI and core tests.
2. **Update browser journeys and reader guidance, then verify the candidate.**
   Migrate the project-tab helper and its callers, including the compiled example and live journey selectors.
   Cover the merged view, destinations, accessibility and fit [[playbook-library-41](../packages/playbook-library.md#playbook-library-41)] [[playbook-library-94](../packages/playbook-library.md#playbook-library-94)] [[run-view-105](../packages/run-view.md#run-view-105)].
   Update `docs/getting-started.md` and the unreleased changelog [[release-4](../packages/release.md#release-4)].
   Check every deliverable against the full diff and record the results for review.

## Verification

Run from the repository root with the locked dependencies and Playwright Chromium installed.
Task 1 runs the build checks and the focused core and UI tests.
Task 2 verifies all checks below on the final inputs.
Leave the full suites to CI.

- Run `npm run prepush` for spec lint, catalog checks, builds and type checks [[release-35](../packages/release.md#release-35)].
- Run the affected core and UI tests and the following browser journeys, including any new or renamed cases by their final names.

```sh
node packages/core/scripts/run-tests.cjs '^(compile|applets\.integration)\.test\.js$'
npm test -w packages/ui -- app.test.tsx localization.test.tsx packages-tab playbooks-tab playbooks-surface applet-tab authoring-workspace binding-editor composer-focus default-intents registration-defaults skill-folders
npm run e2e -- '(^|/)(applets|authoring|independent-registry|keyboard|known-package|library|media-inspect|playbook-creation|playbooks-surface|provides|publish|registry-unreachable|sidebar)\.spec\.ts$'
npm run e2e -- '(^|/)(a11y|approvals|fit|language|live-start|media|popovers)\.spec\.ts$' -g 'on any surface|authoring approval|authoring and settings|at 320px the (new-task|heading)|Chinese Dashboard|release-71:|media-15: authoring|playbook-library-41:'
```

- Verify one card per playbook, including a shared id under its project package, “Same as global”, writes to the owning config alone, and package repair and skill folders with invalid playbook configuration.
- Verify both old tab selections, the Specs shortcut, slash-menu focus, empty-list recovery, ordinary draft return, applet and “Its package” links over an open draft, and Add revealing its card in either reply order.
- Check English and Chinese tab order, labels and fit at 320 px, and that rail destinations remain global.

### Delivery after implementation

Compare `git diff origin/main...HEAD` and `git log origin/main..HEAD` with the planned scope, including the decision and both fixes.
Run `git diff --check origin/main...HEAD` and confirm neither excluded folder appears in the diff.
Require clean independent review of the entire change and passing evidence for the final revision before merging the single pull request.
