<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-268: A Session Keeps Its Players’ Adapters

## Status

Accepted (2026-12-21).
Amends [DR-051](051-runtime-held-for-a-turn.md), [DR-067](067-tuning-for-one-conversation.md).

## Context

Changing the reviewer from Claude to Codex prevented the Boss from answering a question in a delivery already underway.
Reopening on that new adapter would change the identity of a player whose conversation the session retains ([DR-032](032-session-players.md)).
Even a model or effort both adapters accept may mean different things to them.

## Decision

- Amend [DR-051](051-runtime-held-for-a-turn.md) at continuation.
  A session keeps each player's adapter from creation, even before the first message and across release and restart.
  New sessions take the current selection.
- Amend [DR-067](067-tuning-for-one-conversation.md) at inheritance.
  While the selection differs, the player's model and other adapter-specific defaults, including each role's overrides, come from the session's first recorded execution context.
  This stable baseline lets the Boss clear a conversation override without inheriting that override back from a later call.
  The session's own tuning still wins.
  Matching adapters use current defaults again.
- Keep the current instruction and permission checks.
  Retaining old permissions could silently undo a restriction.
  Changes to the roster or playbooks keep their existing admission rules.
- The Captain routes every Boss message ([DR-085](085-boss-talks-through-captain.md)).
  Keeping its old adapter would send every subsequent message to a provider the Boss replaced, so a Captain adapter change still requires restoring the previous selection or starting a new session.
- The same effective settings govern continuation, tuning and the agent controls.
  A quiet notice names the difference even for a player with no lane yet.

## Consequences

A player adapter edit alone leaves the question, its answer path and the delivery intact.
The old session still needs the old provider to work.
An unavailable provider fails visibly without switching the session or rewriting shared settings.
