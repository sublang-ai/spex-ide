<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-274: The Skills in Agents' Folders Are Shown

## Status

Accepted (2026-12-24).
Amends [DR-105](105-playbook-17-5-0-adoption.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md).
Amended by [DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md).

## Context

- The IDE manages agents a person already has, and those agents load skills from folders of their own.
- Spex places the skills of packages in those folders ([DR-174](174-what-a-package-provides-is-placed.md)), and a person or a skill's own installer puts others there.
- The app showed only what packages provide, so a skill a person had stored for an agent was visible nowhere, and some records said that skills reach agents only from packages.
- Cligent publishes, for each adapter, one user and one project folder in which a skill can be installed [[1]].

## Decision

The app shows the skills stored in the agents' skill folders, whoever put them there.

- **Cligent's folders alone.** The core reads the folders Cligent publishes for the adapters the app runs: the user's under the home, and a project's under its working folder.
- **Names, not contents.** A skill is a folder directly inside one of them that holds a `SKILL.md`, shown by the folder's name. No file's content is read, and no skill is said to be Spex's or the person's.
- **What was not read is said.** A folder that is missing, empty or unreadable, an entry that could not be looked at, and a bound that was reached each read as what they are.
- **A project's read stays in its working folder.** The user's folders follow links, as installers leave them.
- **Read when asked.** One disclosure in Settings and one at the foot of a project's Packages tab ([DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md)) read as they open and on Refresh, and keep nothing once closed.
- **Information only.** The list decides nothing: no run and no action waits on it, and the app installs, edits and removes no skill through it.

### Limits

- A skill in another folder a runtime reads, such as Codex's own folder under its home, is not shown, nor is one deeper than a skill folder's immediate children.
- Showing more waits for Cligent to publish the known local skill locations for inspection. The IDE keeps no table of its own.
- An agent may load skills from elsewhere, skip some of those listed, or use a different copy with the same name, and the list says so.

### Declined

- **Telling Spex's skills from the person's.** It needs Spex's record of what it placed, and a third answer wherever that record is missing or damaged, to add a mark the package rows make unnecessary.
- **Reading a skill's declared name and description.** It needs a parser and bounds for files anyone may have written, and the stored name already identifies the folder.

## Consequences

- One skill placed for several agents shows in each folder that holds it.
- The folders are those of the computer that runs Spex, also in a browser on another one.
- [DR-105](105-playbook-17-5-0-adoption.md) and [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md) speak of the skills Spex supplies, and [DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md) places the project's skill folders on its Packages tab.

## References

[1]: https://github.com/sublang-ai/cligent/blob/v0.41.0/specs/packages/skills.md#skills-11 "Cligent skills-11: native skill folders"
