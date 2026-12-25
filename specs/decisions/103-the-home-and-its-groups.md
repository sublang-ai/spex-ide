<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-103: The Home and Its Records Repositories

## Status

Accepted (2026-10-04); revised (2026-12-24).
Amends [DR-006](006-projects-and-forge.md), [DR-035](035-intent-ledger.md), [DR-036](036-file-state-store.md), [DR-045](045-unified-session-storage.md), [DR-057](057-space-surface.md), [DR-058](058-chat-assisted-playbook-authoring.md), [DR-064](064-honest-remote-failure.md), [DR-077](077-up-next-is-a-committed-queue.md), [DR-080](080-the-config-directory-is-named-config.md).
Amended by [DR-108](108-the-root-lease-names-the-machine.md), [DR-111](111-the-core-coordinates-as-git-does.md), [DR-113](113-a-projects-environment-lives-in-its-working-folder.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-134](134-execution-ownership.md), [DR-144](144-bounded-session-storage.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-176](176-global-playbooks-and-a-placed-playbook-runs.md), [DR-213](213-public-github-code-opens-over-https.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-271](271-playbooks-come-from-the-registry.md), [DR-275](275-records-in-the-readers-git-repository.md), [DR-276](276-agents-for-this-computer.md).

## Context

- Until this decision the home, Spex's folder `~/.spex` or `SPEX_HOME`, was one Git repository, so every session and intent of every project shared one history.
- The code a person works on is not always theirs: it may be on another host, or one they cannot push to, and they still keep their records.
- Playbook runs a playbook: a workflow whose roles are played by agents you name, the players, under a Captain that talks with you. It writes every session, one conversation, as files in one sessions folder, and marks with a lease which process may write it.
- Spec packages are decided by [DR-104](104-spec-package-format-and-client-environments.md); this decision only places their files.
- Where records go when they leave the computer is decided by [DR-275](275-records-in-the-readers-git-repository.md).

## Decision

### Principle

Every project, and the home's global settings, keep what is not code in a repository of their own on this computer.
What is not code is its sessions, the conversations with agents; its intents, instructions to run; the global spec packages; and the settings naming which player plays each role.
These are its records, and they live on the `spex` branch of a spex repository named `<name>-spex`: one per project, and the **global records repository** for the home's personal sessions, global configuration and global environment.
A project's code lives in any Git repository you choose, and Spex pushes nothing to it.

### Concepts

| Concept | Meaning |
| --- | --- |
| Working folder | A folder on this device where a project's sessions run, usually a clone of its code, which may be any Git repository. |
| Project | A working folder and a spex repository. Add a working folder, and Spex finds or makes its spex repository. |
| Global records repository | The spex repository holding the home's personal sessions outside any project, its global configuration and its global environment. |
| Personal records folder | The folder under `workspace/` holding every spex repository, named after your user name on this computer. |

- Spex works offline and with no account. Add a working folder and work.
- The personal records folder's name is lowercase kebab-case, since a folder whose name ends `-spex` reads as a clone and `home.yaml` refuses other names.

### What lives where

```text
~/.spex/
  workspace/<own>/                          the personal records folder
    <own>-spex/                             the global records repository
      spex.yaml, spex.lock                  the global environment (DR-104)
      config/playbook.config.yaml           its playbooks, which player each role uses, and what each player runs on
      sessions/                             the sessions outside any project, as Playbook writes them
    <name>-spex/                            a project's records
      project.json                          the remote of the code
      intents/<id>.json                     one file per intent, with <id>.assets/ beside it when it has attachments
      sessions/                             the sessions, as Playbook writes them
  home.yaml                                 the device id, and each working folder with its spex repository
  store/, cache/                            spec package bytes and caches (DR-104)
  local/                                    preferences, credentials, migration receipts
```

- A project's `spex.yaml` and `spex.lock` live at its working folder's root ([DR-113](113-a-projects-environment-lives-in-its-working-folder.md)).
- Every file whose layout Spex defines is JSON or YAML with a `format` field, the version of that layout. A reader refuses one it does not know and never guesses.
- Spex writes into a working folder only the skills an agent reads from there, listed in the working folder's `.git/info/exclude` so Git ignores them. Spex commits nothing with the code.
- An intent is one instruction to run: its text and attachments, when it was written, where it came from, and, once run, the session and turn that ran it, or that it was dropped. A project's intents form a set. Adding one never conflicts with anything. They have no order of their own: the next to run is the oldest one queued, and you may run any of them directly.
- The agents' own session ids and the lease beside a session stay on the device.
- `local/` never leaves the device; its credentials have owner-only permissions.
- A unit is a session, an intent with its attachments, `spex.yaml` with `spex.lock`, `config/playbook.config.yaml`, or `project.json`. A unit is taken whole from one side.

### Which settings apply

- A session runs with the global records repository's `config/playbook.config.yaml`, the project's own added on top, and the session's tuning last. The project's file names the playbooks it enables and which player each role uses, by name, and never a model. The global file says what each player runs on, unless this computer sets that agent for itself ([DR-276](276-agents-for-this-computer.md)). A role whose player the global roster lacks runs on the Captain's agent ([DR-176](176-global-playbooks-and-a-placed-playbook-runs.md)).
- You can read a session wherever its spex repository is; it continues only on the runtime it is assigned to ([DR-134](134-execution-ownership.md)).

### Projects on this device

- Adding a working folder: Spex creates its spex repository in the personal records folder, named after the working folder; `home.yaml` pairs the two.
- Two working folders paired with one spex repository are one project, checked out twice; each runs its own sessions and uses the spec packages its environment installs ([DR-104](104-spec-package-format-and-client-environments.md)).
- Removing a project from this device forgets its working folder and deletes its spex repository's clone. Removal refuses while anything in the clone is only on this computer, unless you confirm.

### Migration

- The settings file and the sessions that match no project move into the global records repository. Each project's intents and sessions move into a spex repository of their own there.
- It runs once, under the lease, with old writers stopped, and leaves a receipt:
  1. The entries of `projects.json`, with their paths from `local/project-paths.json`, become the working folders in `home.yaml`.
  2. Each project's intent log is replayed once into one file per intent.
  3. Each project's intents and sessions move into its spex repository as a new `spex` branch with no history from the old home, with the working folder's remote written to `project.json`.
  4. `prefs.json` moves under `local/`; `playbooks/<id>/` stays until the spec packages of [DR-104](104-spec-package-format-and-client-environments.md) replace them.
  5. The old remote is kept aside, unchanged.

### Amended decisions

- [DR-036](036-file-state-store.md) and [DR-045](045-unified-session-storage.md): `projects.json`, `intents/<projectId>.jsonl`, `prefs.json` and `local/project-paths.json` give way to the layout above, and every sync runs on the `spex` branch of one spex repository. File state, leases, Playbook's session store and taking a changed unit whole from one side stand. Queue-order and link validation go with ranks and links.
- [DR-035](035-intent-ledger.md) and [DR-077](077-up-next-is-a-committed-queue.md): each intent is kept on its own in its project's records, with no rank and no link to another intent; the next to run is the oldest one queued. Capture, delivery, verdicts and the rule that no state is stored for an intent stand.
- [DR-058](058-chat-assisted-playbook-authoring.md): the draft store gives way to authoring sessions in a project.
- [DR-006](006-projects-and-forge.md): a project's code is any Git repository; its records live in a spex repository, cloned under the home. The forge binding stands.
- [DR-080](080-the-config-directory-is-named-config.md): `config/playbook.config.yaml` keeps its name and moves into the global records repository, synced with it.

### Considered and declined

- Records on a `spex` branch inside the code repository: records would need push rights to the code, so work on code you do not own could not keep its records, and every clone of the code would carry them.
- Records inside the working folder, as a `.spex/`: Spex's files in the working folder, at the mercy of `git clean`.
- The code as a Git submodule of the spex repository: a submodule pins a commit and puts the code inside the clone; `project.json` names the remote and nothing else.
- One clone holding the records of many projects: its records would sync and be read all or nothing.
- Spec packages for this device alone, beside the global records repository's: a second personal place for skills, and nobody could say which one holds yours.
- A folder per intent: a folder for what is mostly one short instruction. A file, with attachments beside it when there are any, is Playbook's own pattern for a session.
- Intents as a log of actions with ranks and links: a log needs replaying, and one file per device to avoid conflicts; a set of files needs neither.

## Consequences

- `storage` specifies `workspace/` and the units; `projects` the working folders and their spex repositories; `dashboard` and `core-service` intents as files and one session store and one sync at a time per spex repository; `settings` the global file and the project's.
- Two devices adding intents to one project add two files, with no conflict; editing the same intent on both is one choice between the two versions.
