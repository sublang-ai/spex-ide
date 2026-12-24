<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-274: The Skills in Agents' Folders Are Shown

## Status

Accepted (2026-12-24).
Amends [DR-105](105-playbook-17-5-0-adoption.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-205](205-agent-cards-read-alike.md).

## Context

- The `@sublang/spex` library's table names, for each agent, one user-level and one project-level skill folder, which agents may share [[1]].
- Skills reach those folders two ways: Spex places the public skills of installed packages, and those it generates for their playbooks and specs, there ([DR-124](124-skills-reach-every-agent.md), [DR-174](174-what-a-package-provides-is-placed.md)), and a person puts others there, by a skill's own installer or by hand.
- A working player keeps its runtime's own skill discovery ([DR-130](130-playbook-17-11-0-cligent-0-36-0-slc-0-19-0-adoption.md)), so a player's run can load both kinds.
- The app showed only the first kind. Each list of skills it drew was of what the packages in the lock provide, with whether each was placed, and none was of what a folder holds. A person's own skill was named in one case alone: where its name keeps a package's skill out of the folder.
- The app's own words went further: the core refused a `skills` list in a configuration by saying that skills reach agents from the packages `spex.yaml` adds, [DR-105](105-playbook-17-5-0-adoption.md) had it that skills come from environments, and [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md) that they reach agents only through environments.
- So the app took the skills Spex places for the skills an agent can use. A person saw their own skills in the app only in that one case, and a proposed design for guards asked for the guard skills to be published as a package although the person's agents could already have them.

## Decision

The app shows the skills that stand in the agents' skill folders, whoever put them there, as an inventory of those folders.

- The core reads, for each agent of the library's table, the user-level skill folder and, for a project, the project-level folders under its working folder, each folder once for the agents that share it.
- A skill is a folder there that holds a `SKILL.md`. It is given by the folder's name, with the name and the description its `SKILL.md` states, and by whose it is: managed by Spex, where the library takes the folder as one it placed [[3]]; the person's own, where the library does not and the folder's record of what Spex placed was read whole or is absent; or not established, with the cause, where that record cannot be relied on. The lists name no package, since the Packages tab and Playbooks say what each package provides.
- A project's folders are read within the working folder alone, the files that say what Spex placed among them: an entry that a link leads out of it is listed by name as not read. A user-level entry may be a link, as installers leave them.
- A `SKILL.md` is read as inert text, a regular file within a bound of size. An entry that cannot be read is listed by its name with the cause, and a folder that cannot be read is said so, the rest of the inventory standing.
- The core reads the folders when asked and keeps nothing between reads ([DR-111](111-the-core-coordinates-as-git-does.md)).
- In Settings, the card or entry of each adapter lists the skills of the user-level folder the table gives it, with that folder's path, closed until opened, whether or not the agent is ready.
- A project's Packages tab lists, beneath its packages, the skills in the working folder's agent folders other than those marked managed by Spex, under the name of each folder. Each is marked as the person's own or not established.
- The package rows keep saying what a package provides and whether Spex placed it. The inventory says what a folder holds now, and the two can differ, as where a person put a folder of their own in a placed skill's place.
- Each list says what it is: the skills in that folder. It says that a run may load more or fewer skills, or a different copy with the same name.
- The app changes only the skills it manages [[2]]: it installs, edits and removes none that is established as the person's own.
- No surface, message or record says that skills reach agents only from packages. Spex supplies skills by placing a package's, and an agent may also load what the person put in its folders.
- An action that needs a skill names it in its request and leaves the finding to the player's runtime. It neither requires a package nor tests for the skill first.

### Declined

- **A statement of what a run will load.** The runtime decides that from its own settings, trust rules and working directory, and may read folders the table does not name. The inventory says what stands in the folders and that a run may differ.
- **Cards for agents the app does not run.** The table names more agents than the app has adapters ([DR-124](124-skills-reach-every-agent.md)). Their folders are shared with an adapter that has a card.
- **Installing, updating or removing a person's own skills.** A skill's own installer does that, and Spex leaves a person's folders alone [[2]].
- **Skills in the composer's `/` menu.** A command starts a playbook. A skill is used by a player, on the request's word or the agent's own choice.
- **A skill list passed to a player's run.** As in [DR-105](105-playbook-17-5-0-adoption.md): the runtime handles discovery.
- **A map of skills and their steps.** That is more than an inventory of folders.

## Consequences

- A list can differ from what a run loads, and says so.
- A list is read from the folders of the computer that runs Spex, and a browser on another computer shows those.
- [DR-205](205-agent-cards-read-alike.md) has the skills on an agent's card, and [DR-172](172-surfaces-a-fresh-user-reads.md) and [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md) have the person's own skills in the project's agent folders on the Packages tab. [DR-105](105-playbook-17-5-0-adoption.md) keeps its refusal of a `skills` list, and it and [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md) say of the skills Spex supplies alone that they come from environments. The core's message for that refusal and the core service's row on skills in its comparison with the launcher say no more than that. The core service, settings and playbook library packages hold the items.
- The app needs no CLI, Cligent or Playbook work: the folder table and the library's reading of which folders Spex placed are in the library it imports.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-16 "Spex environments-16"
[2]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-76 "Spex environments-76"
[3]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-78 "Spex environments-78"
