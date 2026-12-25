<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-276: Agents for This Computer

## Status

Accepted (2026-12-25).
Amends [DR-004](004-config-and-persistence.md), [DR-019](019-inline-agent-configuration.md), [DR-032](032-session-players.md), [DR-067](067-tuning-for-one-conversation.md), [DR-103](103-the-home-and-its-groups.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-204](204-workshop-agents-in-one-pass.md).

## Context

- The owner asked for global settings that sync across devices, while a computer or a project may differ, as in mature tools such as VS Code.
- The global settings file syncs with the global records ([DR-275](275-records-in-the-readers-git-repository.md)), and a project's own file chooses the player each role uses there ([DR-103](103-the-home-and-its-groups.md)).
- Nothing lets one computer differ, though what it is signed in to forces it to: it must change the agents of every computer to run its own.
- VS Code syncs user settings, keeps machine settings out of the sync [[1]], and lets a narrower scope stand over a wider one [[2]].

## Decision

**A computer may run an agent differently from the global settings, for itself alone.**

- The Captain and any player may have an agent block for this computer, kept among the home's preferences, which never sync.
- It stands whole in place of that agent's global block, wherever this computer runs the agent or shows what it runs.
- A role's own tuning is not applied where the agent that plays it is set here, the Captain standing in for a missing player included.
  Nothing set on another computer can then make an agent set here invalid.
- A conversation's own tuning stands above both ([DR-067](067-tuning-for-one-conversation.md)).
- Of the global settings, only agents may differ on one computer, since only they depend on what it is signed in to.
- A project differs by the player each role uses, and never names a model.
  What an agent runs on is then set in one place on each computer, and a project that needs another model gives the role to a player of its own.

### Editing

- An editor of what the computers share shows and saves what they share, whatever this computer sets: a role's editor keeps its tuning in sight, and says that this computer does not use it.
- Wherever an agent's default is edited, the reader chooses the scope first, all computers or this one, and then sees and edits that scope's own values.
- An agent with a block here opens at this computer's scope, and its row in Settings says that it differs here.
- "Same as global" removes the block, also while the settings are invalid.
- A block here meets the rules of a global one: a save that breaks them is refused, and a stored block that no longer meets them makes the settings invalid with its cause.
- The agent cards, the third-party repair and the credential-based seed change the global settings alone, and leave an agent set here as it is.
  The cards' warnings still judge what this computer runs, and send the reader to such an agent's own editor.

### Considered and declined

- Keeping agents out of the sync, as VS Code does machine settings: every computer would then be set up by hand.
- Merging single fields over the global block, as Playbook's launch overlays do: a change on another computer could then make this one's agent invalid.
- A file of its own: the preferences already hold what this home alone knows, a conversation's tuning among it.
- A switch that turns settings sync off on one computer: it would follow no later change, for the sake of one agent.
- Fields marked as not synced inside the shared file: the sync takes that file whole.
- Ignore lists and named profiles: no need has shown itself.

## Consequences

- An agent set here follows no later global change until it is set back, a tightened permission or a changed instruction among them.
- Every role an agent set here plays runs alike on this computer, a role pinned to a stronger model among them.
- Setting an agent here to another adapter leaves earlier conversations as a change of the global one does ([DR-268](268-a-session-keeps-its-players-adapters.md)).
- Deleting a player here takes its block along; where another computer deleted it, the block has no effect until the player returns.
- Where the preferences cannot be read, their loss is reported on Records and the global agents run until the file is repaired, an agent set here for tighter permissions among them.
- This computer means this home: a copied home carries its blocks along, and in the browser it is the computer that serves the page.
- The agent cards, the repair and the seed answer to this computer's credentials yet change every computer; that stands as it was.
- The Playbook command line reads neither the synced global settings nor these blocks, since it opens a config of its own under the home; that predates this record and is left to one of its own.

## References

[1]: https://code.visualstudio.com/docs/configure/settings-sync "Settings Sync, Visual Studio Code"
[2]: https://code.visualstudio.com/docs/configure/settings "User and workspace settings, Visual Studio Code"
