<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Developing Spex IDE

## Repository

| Path | Purpose |
| --- | --- |
| [`specs/`](../specs) | Source of truth for this repository; start at the [spec map](../specs/map.md) |
| [`packages/core`](../packages/core), [`packages/ui`](../packages/ui) | Headless service and protocol-only web UI |
| [`apps/desktop`](../apps/desktop) | Electron shell, specified in [app-shell](../specs/packages/app-shell.md) |
| [`apps/server`](../apps/server) | Server shell for remote browser access, specified in [server-shell](../specs/packages/server-shell.md) |
| [`e2e`](../e2e) | Browser journeys over the served interface |
| [`demo/`](../demo) | Academy example and spec-package case study |

The `spex` command line and its library, `@sublang/spex`, are developed
in the [spex repository](https://github.com/sublang-ai/spex) and
installed here from npm at the version `package-lock.json` records
([DR-255](../specs/decisions/255-two-repositories-spex-and-spex-ide.md)).

## Build and test

Run `npm ci` and `npm run build`. `npm run test:affected` then runs
the suites reached by your changes, including untracked files. Run
`npm run prepush` before pushing for build, type, catalog and spec checks.
Pull requests run the same selection on Linux with Node 22 only. Full
validation repeats those checks and adds Linux with Node 24, macOS and
Windows, the browser journeys and native browser acceptance. It runs
before every app release and on request: for a change that may break
another platform or the browser journeys, dispatch the `CI` workflow on
the branch before merging. There are no nightly checks or duplicate runs
after merging.
For a focused browser investigation, `npm run e2e` drives the served UI in
Chromium (after a one-time `npx playwright install chromium`). Maintainers use the
[release smoke checklist](release-smoke.md).

`npm run e2e:live` runs every live journey, on this machine's signed-in
agents: real model calls that may take hours. `npm run regression` runs
the two of them a regular release requires. Before either, read the
warning at the top of the [release smoke checklist](release-smoke.md).
List what a command selects with `-- --list`; choose one journey with
`-- --grep <item>`.

A change to chat authoring (its prompt, its compile and register
directives, the relay of a failed compile or the switch of its agent) is
accepted with a run of the journey that authors a playbook in chat. No
release runs it, so record the result in the change's pull request, where
its review checks for it:

```bash
npm run build
npm run e2e:live -- --grep playbook-library-78
```

After editing specs, run `npm exec --offline -- spex lint` from the
repository root.

## Try a local CLI change

With dependencies installed in both checkouts, run these commands from
`spex-ide`. The example assumes the CLI checkout is at `../spex`. It packs
your working tree, then gives the temporary package the CLI version selected
by the IDE's `npm ci` so that its workspaces use your changes.

```sh
stage=$(mktemp -d)
cli_version=$(cd packages/core && node -p "require('@sublang/spex/package.json').version")
(cd ../spex && npm run build && npm pack --silent --pack-destination "$stage")
tar -xzf "$stage"/*.tgz -C "$stage"
(cd "$stage/package" && npm pkg set "version=$cli_version" && npm pack --silent --pack-destination "$stage")
npm install --no-save "$stage/sublang-spex-$cli_version.tgz"
npm run check:dependencies
```

`--no-save` keeps the manifests and lockfile intact while npm reads the
locked dependency tree. Run `npm ci` in the IDE checkout to restore the
published CLI.
