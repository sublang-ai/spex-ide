<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-176: Global Playbooks, and a Placed Playbook Runs

## Status

Accepted (2026-11-02); revised (2026-12-24).
Amends [DR-032](032-session-players.md), [DR-058](058-chat-assisted-playbook-authoring.md), [DR-069](069-key-phrases-not-sentences.md), [DR-103](103-the-home-and-its-groups.md), [DR-104](104-spec-package-format-and-client-environments.md), [DR-105](105-playbook-17-5-0-adoption.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-174](174-what-a-package-provides-is-placed.md).
Amended by [DR-218](218-write-a-playbook-before-publishing.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-271](271-playbooks-come-from-the-registry.md), [DR-274](274-the-skills-in-agents-folders-are-shown.md), [DR-276](276-agents-for-this-computer.md), [DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md).

## Context

- Showing global actions on a project page made it hard to tell which changes applied to the project alone.
- An entry does one thing: it binds a player per role.
  The runtime runs a playbook only with an entry, so "enabled" meant "has players somewhere", and Enable asked a question the defaults already answer.
- A playbook meant for every project of yours had to be created inside one of them, and no project was the right one.
- "built in" marked seven rows and the one package the Packages tab would not remove, and every new project's `spex.yaml` requested that package again; the owner asked why the built-ins are not simply global playbooks added at install.
- The owner asked for the fewest concepts, and for the word `npm -g` uses.

## Decision

The app’s global Playbooks surface owns the global environment. Placed playbooks run in the scope where their request lives. Project and global authoring write to their respective package folders.

### A page's acts match its scope

- Settings holds what exists: the agents with their credentials, and your players with their default agent and model.
  Where an agent is set for this computer, the editor of a role it plays offers the player alone ([DR-276](276-agents-for-this-computer.md)).
- Playbooks returns to the rail as the global page: the playbooks of your global packages, which run in every project of yours, on every device your records reach.
  It adds and removes a package, creates a playbook, and maps roles to players.
- The project's Packages tab lists what runs in that project, with project playbooks beneath their packages and the remaining playbooks under "Global playbooks" ([DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md)).
  The tab manages only project packages and project bindings.
  Global packages and bindings are managed on the global page.
- The rail reads Dashboard, Projects, Playbooks, Records, Settings; a remembered Playbooks surface opens the global page.

### "Global" is the word

- Global is the word, on every surface, for what applies to every project of yours: the global page, the "Global playbooks" heading, a global package, a global playbook.
  It replaces "Personal" and "every project of yours" wherever a package's or a playbook's reach is named; the specs say the global environment and the global config where they speak of that reach, and the global records repository where they speak of the place.
- The Chinese glossary gains 全局 for Global.
- The command line is unchanged: it reads the folder it runs in and no home, as [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md) decided, and its `-g` stays later.

### A placed playbook runs

- A playbook an environment places runs wherever that environment reaches: the project's in that project, the global in every project of yours.
  Enable and Disable retire as acts and as words: the switch is the package — Add gives a playbook, Remove takes it.
- Where no entry binds a playbook's roles, each role is played by the player `dev.⟨role⟩`, read as ⟨role⟩ ([DR-155](155-players-named-delegated-and-recovered.md)) — the rule Enable applied, now applied by default.
  Two playbooks naming one role share one player by default, which is the sharing the id decides ([DR-032](032-session-players.md)).
- The default is composed when a session's config is, from the two files and the two locks, and written nowhere: the command line places packages without the core, the global config syncs between devices, and a rule computed from the files holds on every device and after every removal.
  The launcher receives the default entries and players as it receives `from`: the third exception to the core's parity with it, the files themselves unchanged.
- A player a binding names — by default or in a written entry — and your roster lacks plays on the Captain's agent and model, and Settings lists it as a player to set up; a session is never refused for it.
- A written entry stands above the default: the project's entry in that project, else the global one.
  A written entry whose package is gone stands aside with a note, and blocks no session; it leaves the config when the row is removed.
- When both environments place the same playbook id, the session uses the project's entry if present and otherwise the global entry.
  The card appears once beneath its project package ([DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md)).
  A name the project's lock provides is the project's even while its compiled files are not here, missing or never compiled, so the global package's playbook of that name stays out of the session.
- One command, two playbooks: one runs — the project's over the global, a written entry over a default, else the first package by name — and the other's row reads that it stands aside, naming the package that runs.

### Roles map to players on the page of their scope

- A role line reads "⟨role⟩: ⟨player⟩, its mark, its agent and model, ✎"; roles one player plays are one line, "coder, reviewer: …", and no badge says so.
  That a player also plays in another playbook is said in the editor, where a change to it matters, not on the row.
- On the global page ✎ edits the global entry, writing it where only the default stood: the player per role and its tuning.
- On the project's Packages tab, ✎ edits the project's entry.
  For every playbook placed globally, including one also placed by the project ([DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md)), ✎ offers "Same as global", the default, or a player for this project.
  The first override writes the project's entry with the global players for the other roles.
  "Same as global" restores the global player and removes the entry once no role differs.
  A role whose project player differs from the global one carries a dot.
  A project's entry names players by name alone, so what a player runs on is set in one place; tuning stays in your players.

### The default playbooks are global packages added at install

- The default playbooks are global packages: requested in the global environment once, when the home is made, and in no project's `spex.yaml` ([DR-271](271-playbooks-come-from-the-registry.md)).
  A project that requested their former package keeps that request until the reader removes it.
- They are packages among the rest: their rows name them with their versions as every row does, and each can be updated, removed and added again.
  Removed, one is not requested again.
- Nothing marks a playbook, a package or a source as built in.

### Authoring starts where its playbook will live

- "New playbook" on the project tab makes the package under development in the project's `spex-packages/<org>/<pkg>/`; on the global page, in the global environment's folder, the authoring session kept with the global records.
  No destination is asked.
- The authoring workspace's last tab reads Add: command, intent and a player per derived role, prefilled as today, and one act, "Add", which requests the package by path from the page's environment and writes the players as its entry; the playbook then runs there.
  The agent's proposal card reads "Proposed /⟨command⟩" with "Open Add".
  "Enable for" and "Personal (every project of yours)" retire.

## Consequences

- One accepted loss: a project's playbook has no personal off switch.
- The global page is available before the first project.
- A home seeded before this change reads the same: its default playbooks' entries are written entries, above the default; the one visible change is that a project package's playbook nobody enabled now runs, with its default players.
- A continued session whose playbook's package was removed reports the playbook gone, as it does today.
