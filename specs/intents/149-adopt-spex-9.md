<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-149: Adopt @sublang/spex 9.0.0

## Status

Implemented on `build/spex-9.0.0` (2026-12-24), which started at `1a4d7159`.

## Intent

The released library no longer writes or removes anything through a link that leads out of a project, and the app installs into a project's folder by itself.
It also makes the app and the command line, which share files and sign-ins, wait for each other, but only where each runs it.
Move the app to it with what the release forces and what would otherwise be shown or run wrongly, and nothing else.

## Deliverables

- [x] Every pin, locked entry, fixture and spec reference names `@sublang/spex` 9.0.0.
- [x] The app reads what the release changed: a version it cannot tell, a name the project's lock keeps, and a link that leads out of the project.
- [ ] One independently reviewed pull request merges on green into `sublang-ai/spex-ide` → `main`.

## Tasks

1. **Adopt the release.**
   - Move the pins, the lock, the guard fixture and the references under `specs/`.
   - Leave an unknown version off the wire, at protocol 38 [[core-service-12](../packages/core-service.md#core-service-12)].
   - Keep a name the project's lock provides the project's, its files missing or not compiled, its row and its session agreeing [[environments-9](../packages/environments.md#environments-9)] [[playbook-library-1](../packages/playbook-library.md#playbook-library-1)].
   - Offer no Remove while an installation may still place the playbook [[playbook-library-2](../packages/playbook-library.md#playbook-library-2)].
   - Refuse a change to a file another Spex process holds as busy, in the library's words [[storage-14](../packages/storage.md#storage-14)].
   - Name each link a placement left alone [[environments-14](../packages/environments.md#environments-14)] [[playbook-library-92](../packages/playbook-library.md#playbook-library-92)].

## Verification

Use Node 22 and locked dependencies.

- `npm run check:dependencies`, `node scripts/release-spec-references.mjs` and `npm exec --offline -- spex lint`.
- The core and interface suites, `tsc --noEmit` and both catalogs.
- `npm run prepush`.
