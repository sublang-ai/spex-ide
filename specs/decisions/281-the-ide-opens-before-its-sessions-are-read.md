<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-281: The IDE Opens Before Its Sessions Are Read

## Status

Accepted (2026-12-27).
Amends [DR-010](010-interface-craft.md), [DR-029](029-session-history-home.md), [DR-035](035-intent-ledger.md), [DR-036](036-file-state-store.md), [DR-181](181-owned-session-start-wait.md).

## Context

On a home with 152 sessions the core took 59 seconds to listen, 51 of them opening the session stores.
Both shells waited, and the desktop showed no window.
Playbook's validation of a single session can occupy the desktop's main thread for seconds.
Repeating the listing with unchanged files spent another 3.4 seconds checking continuation.

## Decision

- Open the home under its existing lease, migration and interrupted-apply rules.
  Find session names by clone and let both shells use the core while it reads their contents.
  Run the expensive Playbook reads on one worker, including those the quiet sync at start would otherwise run on the core's thread ([DR-275](275-records-in-the-readers-git-repository.md)).
- Serve each session as soon as Playbook's reading, any required restore completion and the continuation assessment are in hand ([DR-045](045-unified-session-storage.md), [DR-254](254-sessions-are-a-manifest-and-a-replay-log.md)).
  Tell the reader which projects are still being read.
  A late arrival adds to the sidebar without choosing a tab for the reader.
- Give priority to what an operation needs.
  A named conversation can open before its neighbours.
  A decision about a whole clone waits for that clone, including which files a sync may send.
  Starting work still checks who holds the project and whose work a new session might take over.
- Apply [DR-181](181-owned-session-start-wait.md) to requests that depend on an unread session.
  The interface sends each once and waits without a UI deadline for the reply, refusal or disconnect, with no automatic resend.
- Withhold a project's ledger until its sessions are accounted for.
  A dispatch whose conversation has yet to appear could otherwise look released and run twice.
- Reuse the reading in memory while its inputs stand, including the structure of a session refused before the continuation check reaches Playbook.
  Admission still checks the session afresh.

## Consequences

The list grows as sessions arrive.
Empty states and totals wait for the evidence they describe.
Reading only on demand would leave some projects' queues undecided indefinitely.
A saved index would add another file and still require validation in the new core.
The session files and the adopted Playbook release stay as they are.
