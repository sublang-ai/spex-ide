<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-150: Review a Guard in the Spec View

## Status

Implemented on `feat/guard-review-2` (2026-12-25), which started at `3c7c91ab`.

## Intent

Make reviewing a guard, and handing its commands to a terminal and its requests to an agent, easier in the spec view, under [DR-273](../decisions/273-the-spec-view-helps-review-a-guard.md).
The core runs no guard command, stores nothing new and gains no protocol command.

## Deliverables

- [x] The guard item's block gathers the review material, the commands with their folder, and the requests.
- [x] An unguarded behavior item offers the draft request, and an item an approval records names the guards that depend on it.
- [x] Each item an approval covers opens its source in the reader, and the text in the block says it is a preview.
- [x] A guard whose guard item has no row in the outline shows in a notice.
- [x] The guide, the changelog, both catalogs and the specs say so.
- [ ] One independently reviewed pull request merges on green.

## Tasks

1. **Review a guard and copy what comes next in the spec view.** The records, spec items, view, tests, catalogs, guide and changelog are one change, in one commit.

## Verification

- `npm run build -w packages/core`, then `node packages/core/scripts/run-tests.cjs '(guards|specs)'`.
- In `packages/ui` under Node 22: `npx vitest run` and `npx tsc --noEmit`.
- `npm run i18n:check` in `packages/core` and `packages/ui`.
- `npm exec --offline -- spex lint`, `node scripts/release-spec-references.mjs` and `npm run prepush`.
- The guard journey of `e2e/tests/specs.spec.ts`.
