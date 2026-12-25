<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-275: Records in the Reader's Git Repository

## Status

Accepted (2026-12-24); revised (2026-12-25).
Amends [DR-008](008-native-shell-bridge.md), [DR-057](057-space-surface.md), [DR-064](064-honest-remote-failure.md), [DR-103](103-the-home-and-its-groups.md), [DR-125](125-your-own-groups-path-sources-live-in-its-clone.md), [DR-135](135-a-welcome-page-before-the-first-project.md), [DR-168](168-independent-package-registry.md), [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-188](188-registry-sign-in-opens-the-browser.md), [DR-194](194-saved-work-is-a-choice-not-setup-debt.md), [DR-195](195-read-saved-conversations-before-locating-files.md), [DR-209](209-a-project-row-with-one-menu.md), [DR-213](213-public-github-code-opens-over-https.md), [DR-214](214-project-navigation-and-contextual-recovery.md), [DR-225](225-bounded-surfaces-and-attached-records.md), [DR-226](226-project-names-align-with-their-actions.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-271](271-playbooks-come-from-the-registry.md).

## Context

- The IDE synced personal records through a Space, a service at spex.sublang.ai that created repositories at gitlab.com and brokered credentials for them.
- gitlab.com does not serve readers in China, and the service exists only to reach it.
- The sync itself is plain Git: it saves, fetches, compares whole units, applies and pushes, and already works with any remote.
- A session continues only on the computer that made it ([DR-134](134-execution-ownership.md)), so what reaches another computer is a record to read.
- Git hosts differ in size limits and sign-in, and some serve only HTTPS with a token.

## Decision

**The reader names one Git repository, and the IDE keeps every record in it.**
The Space, its accounts, its instances and its placements leave the IDE.

### One repository, one branch each

- The global records are on branch `spex`, and each synced project is on `project/<slug>`, its slug taken from the project's name in any script.
  A project on a branch of its own is fetched, opened and stopped without the others, and two computers working on different projects never contend for one push.
- `~/.spex` itself is never a Git repository: it also holds credentials, leases and caches.
- The repository's address is a setting of one computer, held in Git configuration alone and never written to a tracked file.
- The IDE writes only those branches, one per push, and never forces one.

### The reader's own Git access

- The computer's own Git credentials and SSH command reach the repository, and Spex stores none.
- The IDE refuses an unprotected transport, an address holding a credential, a registered project's code repository and a repository anyone can read without signing in.
  Code and records stay apart whichever comes first: a project whose code the connected repository holds is neither added nor synced.
  A failed anonymous read is never reported as proof that a repository is private.
- A commit Spex makes carries the reader's own Git identity, or a neutral one where Git has none. An intent carries no author; one an earlier Spex recorded stays as captured.
- It asks before using a repository that holds someone else's branches, and says that everyone with access to the repository can read every conversation.

### Records elsewhere, work here

- A session or intent stays for life on the computer that made it, and every other computer reads it.
- Records stand in one project on a computer: a branch whose records are here already is synced with that project, not opened as another nor synced with another.
- A fresh session never takes over, or writes to, a session another computer owns.

### What syncs, and when

- A project's first sync is the reader's act and shows the branch it will use; until then the project is on this computer only.
- Afterwards the IDE syncs quietly at start, after a turn settles and after the reader saves settings in it.
  Another computer receives the change at its own next sync.
  A quiet sync applies no deletion made in the repository, makes no choice and repeats no failure; it leaves a mark for the reader.
- A branch the host no longer holds is not created again unless the reader asks.
- Records started separately on two computers are combined only when the reader asks; a computer holding nothing of the reader's takes the repository's records without a question.
- A file reads as shared only where the project's branch, as last read, holds it as it is here.
- A unit holding a file over 50 MB stays on this computer and is listed, since one such commit would block every later push at a host with that limit.

### Considered and declined

- A repository per project: the reader would create and authorize one for each.
- One branch for everything: every sync of any project would contend with every other, and no project could be opened alone.
- Detecting a copied `~/.spex` and giving it a new identity: a restored backup looks the same, and a new identity would freeze every session on the reader's only computer.
- Moving a session between computers: it needs a lease no offline computer can honour.
- An index file of projects: the branch list is one already.

## Consequences

- Readers create an empty private repository themselves, at any host that speaks Git, and set up Git access to it once.
- Records already on a computer need no conversion; each clone sends them to the new repository.
  Repositories the Space made stay with their owners, unread and unwritten by the IDE.
- An older home's Space remotes, placement files and instances are left as they are and ignored.
- `space` in `spex.yaml` is read, ignored and never written.
- The settings file syncs as one unit: where two computers each save any setting between their syncs, the reader keeps one computer's file whole, and the other's changes stand in the history alone.
- While a choice, a deletion, separate histories or a failure waits on the global records, the settings neither leave this computer nor reach it, and the row on Records says so.
- A computer left open and idle receives nothing until its next start, finished turn, saved settings or Sync.
- History only grows, so a heavily used repository can reach its host's size limit.
- Sign-in to a package registry is unaffected.
