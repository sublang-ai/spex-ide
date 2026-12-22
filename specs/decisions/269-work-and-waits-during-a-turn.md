<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-269: Work and Waits During a Turn

## Status

Accepted (2026-12-21).
Amends [DR-070](070-agent-active-time.md), [DR-160](160-the-captain-dispatches-in-plain-sight.md).

## Context

A turn can spend minutes between routing and engagement or between entering a child playbook and calling its first player.
Silence in the thread cannot distinguish a hidden Captain call from host work.

## Decision

- Amend [DR-160](160-the-captain-dispatches-in-plain-sight.md) in the thread's account of work.
  Show the open player calls across all runs, including concurrent calls and calls without a trace.
  Attribute work to the Captain only on evidence of an open Captain call.
- Amend [DR-070](070-agent-active-time.md) in the Captain's live indicator.
  The core can report whether a Captain call is open and when the interval began using the same records that establish completed spans.
  Hidden records stay off the session channel ([DR-003](003-runtime-reuse.md)).
- Between calls show the current playbook and step where known and a ticking wait.
  Name an operation only while the host reports it in progress.
  Without that evidence the reader sees how long the run has gone without a new call, with no guess about the cause.

## Consequences

The duration between calls belongs to no agent ([DR-071](071-active-time-follows-held-calls.md)).
Record timestamps locate a gap.
Attributing it to a particular host operation requires timing that operation, with Playbook or Cligent supplying evidence for work inside their boundaries.
