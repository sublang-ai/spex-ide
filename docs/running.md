<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Run Spex IDE from source

The desktop app and the server shell both run from a checkout. The
launch behavior is specified in
[app-shell](../specs/packages/app-shell.md) and
[server-shell](../specs/packages/server-shell.md).

## What you need

- Git and Node.js 22.19 or later.
- To rebuild the `better-sqlite3` native module for Electron, a C/C++
  toolchain: the Xcode Command Line Tools on macOS; Python 3, `make` and
  `g++` on Linux. Native Windows uses bundled Node SQLite and skips that
  rebuild.
- A filesystem with private POSIX permissions or supported private
  Windows ACLs, for the Spex home.
- To compile playbooks, Node.js 25.5 or later: the server shell's own
  Node or a `node` on `PATH`; for the desktop, a `node` on `PATH`, since
  the Node inside its Electron is older. `SPEX_NODE` names another.

## Desktop

```sh
git clone https://github.com/sublang-ai/spex-ide.git
cd spex-ide
npm ci
npm start
```

`npm ci` fetches the packages and the first `npm start` fetches the
Electron binary, so the first run needs the network. `npm start` builds
the workspaces, rebuilds the native module for Electron from source, and
launches the desktop app.

To run a published version, follow **Run from source** on its release
page, which checks out the release's tag. The commands above follow
current `main`; release tags keep their tagged behavior. In particular,
`app-v0.9.0-beta.16` predates the current Space address default, so
check the Space's address before signing in. Existing homes keep their
saved addresses.

## Coding agents

Real playbook runs need a ready coding-agent adapter: Claude Code signed
in (run `claude` once in a terminal, or set `ANTHROPIC_API_KEY`) or Codex
signed in (`codex`, or `OPENAI_API_KEY`); the SDKs in the checkout do
not sign you in. **Settings → Agents** shows each adapter's readiness and
what it still needs. Compiling playbooks needs only a ready adapter,
since the compiler is installed in the checkout.

The Claude, Codex and OpenCode SDKs are pinned by `package-lock.json` to
the releases Cligent tests; `npm ci` restores them, and is the app's own
repair when one is missing.

## First run

A fresh home shows a welcome page. Choose **Add a local project** to
select an existing Git repository, or expand **Create a new project…**
in that flow to make one with a `specs/` scaffold. **Open the Academy
example** opens the included sample project. Once a project is selected,
describe your goal to the Captain; type `/` in the task field to see the
playbooks that run there and their descriptions, such as `/decide`,
`/code` and `/review`.

- Project creation and coding workflows make Git commits, so configure
  `user.name` and `user.email` first.
- The issue and PR panels and the Dashboard's Sources on a GitHub remote
  need `gh auth login`.
- Config and sessions live in the Spex home — `~/.spex`, or `SPEX_HOME` —
  in spex repositories under `workspace/`: each project's records in its
  own, and your global config at
  `workspace/<you>/<you>-spex/config/playbook.config.yaml`
  ([storage](storage.md)).
- Before upgrading a home that several hosts share, stop every desktop,
  server and Playbook CLI using it, snapshot the home, and upgrade them
  together. [Converting earlier sessions](storage.md#converting-earlier-sessions)
  brings back conversations an earlier release saved.

[Start using Spex](getting-started.md) continues from here.

## Server shell

To use Spex from another machine, run the server shell instead. It
serves the interface and the core on one port behind a token in the URL,
binds loopback by default, and prints an SSH tunnel line; a public bind
needs `--tls-cert`/`--tls-key`
([server-shell-1](../specs/packages/server-shell.md#server-shell-1),
[server-shell-2](../specs/packages/server-shell.md#server-shell-2)).

```sh
npm run start:server     # prints http://127.0.0.1:8137/?token=...
```

Options take the `--name=value` or `--name value` form after `--`:

| Option | Meaning |
| --- | --- |
| `--host` | the address to bind, loopback by default |
| `--port` | the port, 8137 by default |
| `--token`, or `SPEX_TOKEN` | the token the URL carries |
| `--data-dir`, or `SPEX_HOME` | the Spex home |
| `--tls-cert`, `--tls-key` | the certificate and key a public bind needs |
| `--insecure` | see [server-shell-2](../specs/packages/server-shell.md#server-shell-2) |

For example, `npm run start:server -- --port=0` takes a free port.

The [`spex` command line](https://github.com/sublang-ai/spex) needs no
server. It adds, installs and publishes spec packages on a folder's own
files, which the server reads at its next use when the folder is one of
its projects.
