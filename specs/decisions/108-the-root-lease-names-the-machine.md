<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-108: The Root Lease Names the Machine

## Status

Accepted (2026-09-30); revised (2026-12-25).
Amends [DR-036](036-file-state-store.md), [DR-045](045-unified-session-storage.md), [DR-103](103-the-home-and-its-groups.md).

## Context

The root lease of [DR-036](036-file-state-store.md) — `.lock/owner.json` then, `.lease/owner.json` since [DR-103](103-the-home-and-its-groups.md) — records the core's PID and `os.hostname()` and reclaims a dead owner only when the recorded host equals the current one.
On 2026-09-28 `npm start` refused the home: the lock named a dead PID on `Minion.local` while `os.hostname()` answered `Mac.lan`, because macOS follows the name the network assigns.
The operator moved the directory aside by hand.

The same rule governs Playbook's session leases and repository claims, which the core shares with the standalone CLI; a fix one writer adopts alone makes the other's leases foreign.
Playbook therefore publishes one machine identity per user and machine under its XDG state directory, carried in the owner's `hostname` field, and reads an untagged value as a legacy host name [[1]].
The core consumes that identity for its own lease and keeps no copy of the file's rules.

Reading the root lease again found three defects the host name does not explain:

- the reclaim path removes its token-specific retired directory at once, so a reclaimer that read old owner O, delayed past another reclaimer that retired O and published N, moves N into the now-free retired path and deletes it — two writers;
- the process probe reads every error but `EPERM` as death, where only `ESRCH` proves it;
- the storage Git tool's reservation refuses every existing `.lease/`, a dead owner's included, instead of reclaiming by the core's rule.

Playbook's leases keep every retired directory permanently, nonempty, and re-read the moved owner's token; a delayed reclaimer targeting an occupied retired path fails closed.
POSIX `rename` replaces an empty directory, so only a nonempty retired directory protects a successor, and a publication that only renames its stage into place would silently replace an empty `.lease/`.

Considered and declined:

- an operating-system advisory lock: Node and Electron expose no `flock`, so each shell would carry a native addon beside `better-sqlite3`, and a local lock says nothing about a lease from another machine;
- a heartbeat with a deadline: a paused live core outlives its deadline and writes on after a contender takes over;
- a process start time beside the PID: Node has no portable probe for it, and Playbook's owner records reject unknown keys; a reused PID today yields a refusal, never a second writer, so it waits;
- injecting a Spex-only identity into Playbook's store: a lease the CLI wrote would read as foreign to the core and vice versa.

## Decision

- Amends [DR-036](036-file-state-store.md): the root lease's owner names its machine by Playbook's machine identity rather than by the operating system's host name, and its retirement keeps a permanent record; one core per state root and the same-host design otherwise stand.
- Amends [DR-045](045-unified-session-storage.md): the storage Git tool takes the same lease by the same rules and recovers a dead owner of this machine.
- Amends [DR-103](103-the-home-and-its-groups.md): beside the home's `.lease/`, whose path stands, the lease stages at `.lease.stage.<token>/` and keeps each retirement at `.lease.retired/<token>/`; a `.lock/` of the former layout is read by the same rule before the migration.
- **The core takes this machine's identity from Playbook's facade** once, at its asynchronous start, and hands it to the store; a storage Git command resolves it the same way before reserving the home.
  While the identity is unavailable — its file unreadable, malformed, or unsafe — the core refuses to serve and a mutating storage command refuses to run, each naming the file and the reason; neither publishes `os.hostname()` in its place.
- **One root-lease rule for every home writer**, the core and the storage Git tool alike, in one shared implementation:
  the owner record keeps its shape and its `hostname` field carries the identity; a reader takes the exact tag as an identity compared with its own, an untagged value as a legacy host name compared with the current `os.hostname()`, and a value that begins like the tag but fails its form as unverifiable;
  only `ESRCH` proves an owner dead; a malformed or tokenless owner, an `owner.json` not this user's, a tagged owner whose `owner.json` others may read — every writer naming its machine publishes it private, while an untagged record an older core wrote with the default mode is read as it is — an empty active directory, an owner on another machine, a live owner, and an owner whose probe fails otherwise all refuse, naming the lock path and the reason — a failed probe or file operation by its error code — and calling a tagged value a machine identity, never a host name.
- **Retirement is permanent and exact**: a dead owner and a normal release alike move the active `.lease/` to `.lease.retired/<token>/`, keep its `owner.json`, re-read the moved owner and confirm its token before finishing; an occupied retired target or a changed token fails closed without deleting anything.
  The `.lease.retired/` parent is created private and validated before use; nothing prunes it.
- **Publication never replaces**: before renaming its populated stage `.lease.stage.<token>/` to `.lease/`, a writer inspects the target without following links and renames only on a definite `ENOENT`; a contender that loses the race — its rename failing with `EEXIST` or `ENOTEMPTY` — re-evaluates the winner by the rule above, and any other staging or rename failure refuses at once, never read as a race.
- **A storage Git command recovers a verifiably dead local owner** by that same rule instead of refusing every existing lease.
- **The former layout's `.lock/`** is read by the same rule before [DR-103](103-the-home-and-its-groups.md)'s migration: a live owner, another machine's, or one the rule cannot verify keeps the core out; a dead owner of this machine is left for the migration.
- **The desktop has one shutdown** for `SIGINT`, `SIGTERM` and quits.
  Both Quit and closing the last window ask about active turns while the window can still stay open [[2]].
  Shutdown commits at `will-quit`, after the windows close [[3]], so cancelling the confirmation or refusing to leave a draft keeps both window and core.
  A signal bypasses both checks and the first signal fixes the exit status, 130 or 143 respectively.
  No later signal or quit hurries shutdown because one `Ctrl+C` can reach the app through several launchers.
- **The app exits when the core stops or the 30-second shutdown timer fires**, whichever happens first.
  The timer needs the app's event loop to run, so synchronous startup work can delay it even after the app handles a signal.
- **The POSIX source runner waits independently** and sends `SIGKILL` to the launch process group if the stage still runs 35 seconds after forwarding the signal, so Node ABI restoration can proceed.
- **Windows gets no such promise from the source runner**: it can only end the app there, so the lease is recovered at the next start.
- **Coordinated upgrade**: every writer sharing the home — the CLI and every Spex shell — stops before the first new writer runs, after the home snapshot of [DR-144](144-bounded-session-storage.md); an old binary reads a tagged owner as foreign and refuses takeover, and a legacy record whose host name has since changed still needs its lock directory moved aside by hand.

## Consequences

- A renamed machine reclaims its own dead root lease, and the CLI and the core take each other's dead sessions over again once both are upgraded.
- The home gains `.lease.retired/<token>/` directories, one per core start and per storage command, outside every clone and so never committed; a reader never sees a second writer behind a delayed reclaimer.
- The core's refusal messages change wording, so the English and Chinese catalogs gain entries; the storage command's refusal keeps its `stop the Spex core` opening.
- On POSIX, `Ctrl+C` in `npm start` lets the core retire the lease if shutdown completes.
  A second interrupt cannot speed it up.
- The active-turn dialog can delay signal handling and synchronous startup can delay the app's timer.
  In either case the runner may kill the app first.
- If the app ends with the lease still held, including on a Windows interrupt, the next start on this machine reclaims it.
- Two developer Spex homes on one machine share one identity and keep separate leases.

## References

[1]: https://github.com/sublang-ai/playbook/blob/main/specs/decisions/087-leases-name-the-machine.md "Playbook DR-087: Leases name the machine"
[2]: https://github.com/electron/electron/blob/v44.0.0/docs/api/browser-window.md#event-close "Electron 44.0.0 BrowserWindow close event"
[3]: https://github.com/electron/electron/blob/v44.0.0/docs/api/app.md#appquit "Electron 44.0.0 app.quit"
