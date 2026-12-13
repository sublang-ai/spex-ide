<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-124: Skills Reach Every Agent

## Status

Accepted (2026-10-19), revised (2026-12-13).
Amends [DR-104](104-spec-package-format-and-client-environments.md).
Amended by [DR-130](130-playbook-17-11-0-cligent-0-36-0-slc-0-19-0-adoption.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md).

## Context

- The owner directed that skills reach agents through the spec packages environments install.
- Exporting only to Claude Code’s folders misses agents with other discovery paths.
- Cligent's DR-036 names the project-level and user-level folders each agent reads and leaves persistent installation to the host [[1]].
- Supported agents differ in where they discover a project's skills and in which user-level folders they read, with Codex reading `.agents/skills` from the working directory up to its repository's root and OpenCode up to its worktree's root, both reading it in the user's home, and OpenCode also reading `.claude/skills` [[2]] [[3]].
- A player of the 2026-10-11 workshop followed a playbook skill written for a person's own agent, and Codex invokes a skill whose description matches without being asked [[2]].
- An export deletes and rewrites each mirrored skill folder, so a run starting meanwhile can find a skill missing or half-written.
- The table drops an agent whose home folder is absent, and with it the project-level export.

## Decision

The app checks the installed library’s native skill folder table against Cligent's native-skill support for every adapter the embedded runtime supports at adoption.
Other library entries do not extend the IDE's adapter set.

## Consequences

- Captain control and compiler calls turn native skill discovery off where their agent offers the switch ([DR-130](130-playbook-17-11-0-cligent-0-36-0-slc-0-19-0-adoption.md)), and agents without that switch keep reading the exports.
- A changed skill is absent from an agent folder for the moment between two renames, since Node's file system API offers no atomic exchange of two folders.
- Where a person links `.agents/skills` to `.claude/skills`, the playbook skills stand in both discovery locations, and the link is the person's choice while Spex keeps Claude Code's skills whole.

## References

[1]: https://github.com/sublang-ai/cligent/blob/v0.34.0/specs/decisions/036-cross-agent-skill-installation.md "Cligent DR-036: Cross-agent skill installation"
[2]: https://learn.chatgpt.com/docs/build-skills "Codex skills"
[3]: https://opencode.ai/docs/skills/ "OpenCode Agent Skills"
