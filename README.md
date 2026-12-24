<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Spex IDE

[![CI](https://github.com/sublang-ai/spex-ide/actions/workflows/ci.yml/badge.svg)](https://github.com/sublang-ai/spex-ide/actions/workflows/ci.yml)

*Specs are the source.*

Spex IDE is a desktop and browser app for building software from specs
with AI coding agents. You state what the system should do as structured
specs, playbooks run several agents that build and review against those
specs, and one Dashboard follows the work by what you intend.

| When programming moves from code to specs | Spex IDE gives you |
| --- | --- |
| Long, flat spec text hides ambiguity and inconsistency | **Structured specs**: itemized statements in spec packages that cite one another |
| Workflows written as prose drift on long tasks | **A natural-language compiler** that turns a workflow into a state machine agents act within |
| One agent's work is often defective | **Playbooks** in which agents on different models check each other before delivery |
| Supervising several agents scatters attention | **A Dashboard** organized around intents, not chats |

The command line, `spex`, is in the
[spex repository](https://github.com/sublang-ai/spex).

## Get started

**1. Get the app.** Download the macOS (Apple silicon) DMG or the Windows
(x64) installer from [Releases](https://github.com/sublang-ai/spex-ide/releases).
Releases before 2026-12-06 are in the
[earlier release archive](https://github.com/sublang-ai/spex/releases).

Or run from source, with Git and Node.js 22.19 or later:

```sh
git clone https://github.com/sublang-ai/spex-ide.git
cd spex-ide
npm ci
npm start                # the desktop app
npm run start:server     # or the browser app, at the URL it prints
```

Compiling playbooks needs Node.js 25.5 or later: the browser app's own
Node or a `node` on `PATH`, and for the desktop app a `node` on `PATH`,
since the Node inside its Electron is older
([what you need](docs/running.md#what-you-need)).

**2. Sign in a coding agent.** Run `claude` (Claude Code) or `codex`
(Codex) once in a terminal, or set `ANTHROPIC_API_KEY` or
`OPENAI_API_KEY`. **Settings → Agents** shows whether each is ready.

**3. Open a project and say what you want.** Choose **Add a local
project** for a Git repository of yours, or **Open the Academy example**.
Describe your goal to the Captain, or type `/` to pick a playbook such
as `/decide`, `/code` or `/review`.

[Start using Spex](docs/getting-started.md) continues with packages,
publishing and reading your work on your other computers.

## Documentation

| For | Read |
| --- | --- |
| A first project, spec packages, publishing | [Start using Spex](docs/getting-started.md) |
| Keeping conversations and settings in a private Git repository, across computers | [Keep your records in a Git repository](docs/records.md) |
| Build tools, agent sign-in and compile prerequisites, the server shell and its options | [Run Spex IDE from source](docs/running.md) |
| Attachments, browser setup and `/inspect` | [Files and browser tools](docs/files-and-browser-tools.md) |
| Tool permissions and workflow questions | [Approvals and human decisions](docs/approvals.md) |
| What the Spex home, `~/.spex`, holds | [The `~/.spex` catalog](docs/storage.md) |
| The `spex` command line, guards and installable skills | [spex](https://github.com/sublang-ai/spex#readme) |
| Every behavior, as specified | [`specs/`](specs/map.md) |
| What changed | [Changelog](CHANGELOG.md) |

## Development

`npm ci`, `npm run build`, then `npm run test:affected` runs the suites
your changes reach. [Developing Spex IDE](docs/development.md) describes
the repository, the checks, and how to try a local change to the CLI.

Contributions are welcome through
[issues](https://github.com/sublang-ai/spex-ide/issues),
[pull requests](https://github.com/sublang-ai/spex-ide/pulls) and
[Discord](https://discord.gg/XxTPjNqy9g).

## License

[Apache-2.0](LICENSE)
