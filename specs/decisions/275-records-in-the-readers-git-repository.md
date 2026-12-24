<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-275: Records in the Reader's Git Repository

## Status

Accepted (2026-12-24).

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

- The computer's own Git credentials reach the repository, and Spex stores none.
- The IDE refuses plain HTTP, an address holding a credential, a registered project's code repository and a repository anyone can read without signing in.
  A failed anonymous read is never reported as proof that a repository is private.
- It asks before using a repository that holds someone else's branches, and says that everyone with access to the repository can read every conversation.

### Records elsewhere, work here

- A session or intent stays for life on the computer that made it, and every other computer reads it.
- A fresh session never takes over, or writes to, a session another computer owns.

### What syncs, and when

- A project's first sync is the reader's act and shows the branch it will use; until then the project is on this computer only.
- Afterwards the IDE syncs quietly at start and after a turn settles.
  A quiet sync applies no deletion, makes no choice and repeats no failure; it leaves a mark for the reader.
- A branch the host no longer holds is not created again unless the reader asks.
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
- History only grows, so a heavily used repository can reach its host's size limit.
- Sign-in to a package registry is unaffected.
