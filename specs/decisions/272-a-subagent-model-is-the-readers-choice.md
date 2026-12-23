<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-272: A Subagent Model Is the Reader's Choice

## Status

Accepted (2026-12-23).
Amends [DR-019](019-inline-agent-configuration.md), [DR-093](093-a-players-subagent-model.md), [DR-095](095-a-subagents-effort-and-the-agents-own-model.md), [DR-154](154-the-seed-follows-playbooks-rule.md), [DR-205](205-agent-cards-read-alike.md), [DR-237](237-published-agent-runtime-floors.md).

## Context

- Cligent tells an agent to delegate, sets its subagents' model and registers its subagent definitions only when a call carries a subagent model.
- Spex supplied one where the reader had chosen none: a pinned model in a new home's config and in a new player's draft, and "Same as agent" for every untuned Claude agent.
- The delegation instruction tells the agent that its caller identified the subagent model as cheaper, which is untrue of a model the reader never chose.
- A pinned version goes stale at every model release.
- The implicit "Same as agent" ran every untuned Claude agent's subagents on its main model, while an untuned Codex or OpenCode agent received nothing, and no record gave a reason for the difference.
- The owner decided that the delegation instruction goes to an agent with the subagent model the reader chose, and is omitted on every adapter where the reader chose nothing.

## Decision

- Spex supplies no subagent model the reader did not choose.
  The seeded config, a new player's draft and the readiness entry's default selection carry the primary model alone, whatever Playbook's seed or Cligent's defaults hold.
- With neither a subagent model nor a subagent effort chosen, a call carries neither, on every adapter.
- A chosen subagent model is carried as chosen, and a chosen "Same as agent" is stored and carried as `inherit`.
- A subagent effort chosen alone requests the agent's own model, on every adapter that serves a subagent model.
- `false` remains the explicit Off: it clears a value inherited from a player or from the configuration, and an effort beside it is refused.
- An editor reads an unset choice as "Agent chooses" and offers "Same as agent" as a choice of its own, alike on every adapter that serves a subagent model.
- Clearing a third-party service's official subagent pin writes the "Same as agent" its confirmation promises.
- No stored value is rewritten for this decision: a pin in a config the reader edited stands, and a session keeps what it recorded.

### Considered and declined

- **Keeping the pinned default and updating it with each release.** The agent would still be told of a choice the reader never made.
- **"Same as agent" as the default on every adapter.** It spends the instruction's tokens on every call to ask for a delegation nobody requested.

## Consequences

- An agent whose reader chose nothing receives no delegation instruction, and the call spends no tokens on one.
- A new home or a new player no longer delegates to a cheaper model until the reader picks one.
- On Claude the subagent definitions go with the setting, so an untuned agent's subagents run at the agent's own effort until the reader sets a subagent model or effort.
- After an upgrade, a standing Claude agent with neither a subagent model nor a subagent effort stops receiving the instruction; choosing "Same as agent" restores it.
- Until the Playbook release that applies the same rule is adopted, Playbook 21's launcher still resolves an unset Claude subagent model to `inherit`, so the `playbook` CLI, on the shared config or continuing a session the app created, still sends the delegation instruction the app omits.
- Until then the seed the app writes also keeps that Playbook's template comments, which say the launcher fills primary and child models and that a Claude agent without a child pin delegates by default; they describe the CLI's behavior, not the app's.
- A session's recorded settings hold an Off as an omission, so where a session keeps a player's earlier adapter ([DR-268](268-a-session-keeps-its-players-adapters.md)) a former Off reads as no choice, and a subagent effort set there alone requests the agent's own model.
- An untouched seed that held pins loses them at its next reseed ([DR-156](156-an-untouched-seed-follows-the-credentials.md)).
- Inside the app only the words of the subagent-model field show the change, so the changelog states it.
