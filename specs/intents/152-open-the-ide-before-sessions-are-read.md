<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-152: Open the IDE Before Sessions Are Read

## Status

Implemented on `prompt-ide-startup` (2026-12-27), starting at `4b577626`.
The decision in `7c296a85` and its review fixes in `cfc2d71f` are part of the delivery.
Task 1 shares unleased Playbook reads and reuses unchanged assessments.
Task 2 serves the home during the initial scan. Protocol 39 reports which projects are still being read and withholds their ledger entries.
Task 3 keeps both shells usable during the scan and reconciles cached tabs when each session returns or its removal is confirmed.
Independent review and delivery remain pending.

## Intent

Make the served and desktop IDE usable while a large home's sessions are being read, show what is known and reuse unchanged readings under [DR-281](../decisions/281-the-ide-opens-before-its-sessions-are-read.md).
Keep the installed Playbook version, session files and existing validation, recovery and ownership guarantees.

## Deliverables

- [x] Decision and specs through `cfc2d71f` cover progressive opening and the review corrections for partial ledgers, composition inputs and UI deadlines.
- [x] Task 1 keeps expensive reads off the core thread and avoids repeated work on unchanged listings.
- [x] Task 2 serves each session when ready, protecting dependent operations and the ledger during startup.
- [x] Task 3 presents partial readings truthfully in both shells and verifies the complete change.
- [ ] After implementation, clean independent review and passing checks cover the final candidate, delivered through one pull request to `sublang-ai/spex-ide` on `main`, merged on green.

## Tasks

Each task is one commit with its affected tests, any necessary spec corrections and progress here.
Keep `packages/core/assets/builtins/` and `skills/` untouched and out of every commit.
Use only scratch homes, never the running IDE's `~/.spex`.

1. **Share the work of reading and checking sessions.**
   Use one worker for the unleased Playbook reads, including quiet sync, with failure and shutdown handling [[core-service-188](../packages/core-service.md#core-service-188)].
   Reuse complete continuation and retained-adapter assessments, including refusals, while their inputs stand [[core-service-159](../packages/core-service.md#core-service-159)].
   Test concurrent reads and changes to installed modules as well as configuration, preserving fresh validation on admission [[core-service-73](../packages/core-service.md#core-service-73)].
2. **Serve the home while sessions load.**
   Integrate the initial reads with watched changes, complete required restores before publication and prioritize the sessions an operation needs [[core-service-185](../packages/core-service.md#core-service-185)] [[core-service-187](../packages/core-service.md#core-service-187)].
   Preserve migrations, interrupted apply repair, damage and format handling, leases, takeover protection and sync.
   Publish protocol 39, including per-project reading status and the partial ledger [[core-service-186](../packages/core-service.md#core-service-186)] [[core-service-49](../packages/core-service.md#core-service-49)].
   Exercise races and update fixtures that need a complete listing to await it.
3. **Use the partial readings in both shells and verify the candidate.**
   Keep navigation and ready conversations usable, reconcile reconnects without losing work or moving focus, and observe dependent requests without false timeouts [[run-view-123](../packages/run-view.md#run-view-123)] [[run-view-215](../packages/run-view.md#run-view-215)].
   Cover Dashboard, Overview, Sources, delivery cards, End run and Records folder tasks, including the English and Simplified Chinese catalogs.
   Add the served journey and packaged desktop coverage, then verify every deliverable and local check below.

## Verification

Run from the repository root with the locked dependencies installed, using Bash or zsh and Playwright Chromium for the journey.
Run affected checks with each task and all the following checks on the final inputs.
Include new or renamed cases by their final names, confirming the selected cases execute.
Leave full suites to CI.

- Run `npm exec --offline -- spex lint` after spec edits and `npm run prepush` for the final builds, catalogs, lint and type checks [[release-35](../packages/release.md#release-35)].
- Build with `npm run build -w packages/core` if the full build above has not already covered the same inputs, then run the focused session, ledger and sync checks.

```sh
(
  cd packages/core || exit 1
  unset SPEX_TEST_SHARD
  node scripts/run-tests.cjs '^(session-scans|(session-reading|session-takeover|recovery-ownership|records-quiet|shutdown|bounded-home-import)\.integration)\.test\.js$' &&
  LC_ALL=C LANG=C node --test --test-timeout=1200000 --test-concurrency=2 \
    --import=@sublang/spex/testing/exit-guard --import=./scripts/no-public-registry.mjs \
    --test-name-pattern='core-service-(32|54|60|77|84|86|117|124|160|161|189|190)\b|queue advance: .*(dispatch|restart|admission)' \
    dist/{core.integration,config-freshness.integration,cli-continuation.integration,session,ledger,queue-advance}.test.js
)
```

- Count repeated work for unchanged and concurrent listings, structural refusal, retained adapters and module removal and restoration [[core-service-160](../packages/core-service.md#core-service-160)].
- Hold validation on a populated scratch home and exercise the opening, admission, dispatch, restore, replacement, worker loss and stop cases [[core-service-189](../packages/core-service.md#core-service-189)] [[core-service-190](../packages/core-service.md#core-service-190)].
  Check that quiet sync includes the delayed clone once eligible and that ordinary reads leave session files byte-identical.
- Exercise the partial and complete states in both languages, including no false empty state, refusal, verdict, Queue, dispatch or removal.

```sh
npm test -w packages/ui -- app.test.tsx components/run-view.test.tsx components/dashboard-surface.test.tsx \
  components/forge-item-row.test.tsx components/records-surface.test.tsx localization.test.tsx session-start-timeout \
  -t 'DR-281|run-view-(70|94|115|123|124|131|196|202)|dashboard-(8|19|37|42)|forge-work-lists|space-(46|122)|announces|a launch|reply bound|observation bound|reading sessions'
```

- Run `npm run e2e -- session-reading.spec.ts` with two projects and one validation held, switching projects and opening a ready conversation before release, then observing arrival without a focus change [[run-view-217](../packages/run-view.md#run-view-217)].
- Run `node scripts/session-reading-acceptance.mjs /path/to/Spex.app/Contents/MacOS/Spex` against the candidate's packaged macOS arm64 app.
  The test launches with a fake adapter, `SPEX_ACCEPTANCE` unset, `SPEX_SMOKE_USERDATA` pointing at a fresh profile containing a populated `spex-home`, and `SPEX_SMOKE_HANDSHAKE` pointing at a fresh file path.
  Verify navigation while the packaged worker is reading and the arrival of saved conversations [[app-shell-16](../packages/app-shell.md#app-shell-16)].
- Check `git diff --check origin/main...HEAD`, inspect `git diff origin/main...HEAD` and `git log origin/main..HEAD` for the full authorized scope, both decision commits, unchanged Playbook version and absence of both excluded folders.
