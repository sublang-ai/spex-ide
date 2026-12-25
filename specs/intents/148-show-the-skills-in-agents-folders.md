<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-148: Show the Skills in Agents' Folders

## Status

Implemented on `feat/skill-folders` (2026-12-24), which started at `91320ca4`.

## Intent

Show a skill stored in an agent's skill folder in the IDE, under [DR-274](../decisions/274-the-skills-in-agents-folders-are-shown.md), with the smallest design that does so.
An earlier attempt, `feat/skills-inventory`, is not continued.

## Deliverables

- [x] The core answers one read-only command with the skill folders of the user or of a project.
- [x] Settings and a project's Packages tab each show them in one disclosure.
- [x] No message or record in force says that skills reach agents only from packages.
- [ ] One reviewed pull request merges on green into `main`.

## Tasks

1. Answer `skills.get` in the core [[core-service-174](../packages/core-service.md#core-service-174)] [[core-service-175](../packages/core-service.md#core-service-175)] [[core-service-176](../packages/core-service.md#core-service-176)], and correct the wording of the refusal of a configured `skills` list.
2. Show the disclosure in both places [[settings-76](../packages/settings.md#settings-76)] [[playbook-library-135](../packages/playbook-library.md#playbook-library-135)], list the projects again when a paired folder changes, and update the guide and the changelog.

## Verification

- Core, after `npm run build -w packages/core`: `node packages/core/scripts/run-tests.cjs '^(skills\.integration|protocol|config|core\.integration)\.test\.js$'`.
- Interface: the suite of `packages/ui` under Node 22, `tsc --noEmit` and both catalog checks.
- Journeys: `library.spec.ts` and `settings.spec.ts`.
- `npm run prepush`, spec lint and `node scripts/release-spec-references.mjs`.
