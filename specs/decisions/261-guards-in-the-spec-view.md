<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-261: Guards in the Spec View

## Status

Accepted (2026-12-10); revised (2026-12-26).
Amended by [DR-273](273-the-spec-view-helps-review-a-guard.md).

## Context

- A guard checks one behavior item, its rule, by formal verification: a guard is a folder `guards/<id>/` named for a test item, the guard item, which cites the rule [[1]].
- The spec view showed a guarded rule as any other item, and a guard's cases, model, proofs, binding and approval could be read only from the command line or the files.
- The CLI's library reads all of it without running anything, as plain values [[2]].
- `spex verify` writes each guard's check record `guards/<guard>/checked.json`, a committed format 2 file holding digests of the model it checked and proved, with the versions that checked it, the code the guard passed on and the kept faults' inputs, which the library compares with the guard as it stands [[3]].

## Decision

### What is shown, and from where

- The core reads the project's guards with the CLI library's `readGuards` when it reads the spec tree, and sends them with the tree, so the outline and the guards are of one moment and one refresh.
- The view shows what the files say: which items are rules and guard items, each guard's cases and steps, its files, how its inputs stand against its approval record, and how it stands against its check record.
- The view shows what the committed check record holds of the guard as it stands, beside the approval standing, and runs no check: the record is as true as the project's commits.
- A project with no guard shows nothing of this but the request an unguarded behavior item offers ([DR-273](273-the-spec-view-helps-review-a-guard.md)).
- Citations stay plain: the guard relationship is its own data and its own rows, no class of citation.

### A guard's standing

A guard has one of four standings, from the library's approval state and problems, each with one phrase and one tone of the status palette ([DR-010](010-interface-craft.md) §8):

| Standing | Phrase | Tone |
| --- | --- | --- |
| its inputs match the approval record | approved | neutral ink |
| an input changed, was added or is gone | changed since approval | amber |
| no approval record | not approved | amber |
| a part cannot be read | cannot be read | red |

- The shield identifies the role and the status tone carries the standing ([DR-026](026-data-graphics-craft.md) §2).
- Amber is right for the middle two: they wait for a person to review and run `spex approve`.

### A guard's check

The check record’s model, code and faults parts determine the phrase and tone in that order [[spec-view-79](../packages/spec-view.md#spec-view-79)].

- A guard the library does not read whole shows no check.
- Emerald means that all three parts match, muted means no model or code check was recorded, and amber calls for another `spex verify`.
- A record that cannot be read counts as none and says why.
- The check stands beside the standing, never in its place: the chip's word and tone report the person's approval, and the check joins its accessible name, the `guarded by` entry and a `check record` row of the guard item's block, which names the versions.

### Where it stands

- **On the row.** A rule and its guard item each carry one chip with the same shield, outlined on the rule and solid on the guard item.
  The two roles stay distinct when they share the standing's words and when the words give way below 28rem ([DR-041](041-chrome-that-fits.md)).
- **Following the pair.** The chip leads to the other item without opening its own row.
  With one partner in the tree the chip jumps directly, with several it offers a menu, and with none it is a plain mark.
  The usual return reveals the row without changing its expansion, so a reader can follow a pair and come back to a closed row [[spec-view-6](../packages/spec-view.md#spec-view-6)].
- **With the citations.** The citation block shows `guarded by` on the rule, with each guard's standing and its counts of cases, and `guards` on the guard item, linking to each partner in the tree.
- **On the guard item.** The guard's detail stands once, under the guard item, which already holds the cases in plain words: the approval and what it covers, the check record, each case with its steps, the model, the proofs, the binding and the kept faults.
- **In the package row.** A package holding a rule or a guard item counts its guards after the citation rollup, in the tone of the worst standing among them.
- **As a lens.** One control narrows the outline to rules and guard items, as the search narrows it, since finding what is guarded is the first question a reader has.
- A side panel, a separate Guards tab and a mark in the graph were declined: details stay at hand on the item ([DR-009](009-at-hand-interaction.md), [DR-026](026-data-graphics-craft.md)), and the graph draws packages, not items.

### Reading a guard's files

- A file of a guard opens in place of the view as plain text, behind Back, as a record does.
- The core serves it by a request of its own, confined to the project's `guards/` folder and read-only; `specs.read` keeps to `specs/`.
- The view edits no file of a guard: a guard changes through the agent and `spex approve`.

### What waits for a person

- Where a guard is changed since approval or not approved, the guard item shows what changed and the command `spex approve <guard>`, which the reader copies.
- A problem is shown in the library's own words, which are the command line's.

## Consequences

- Editing a guarded rule in the view shows its guard as changed at the next read.
- A check reads `checked` only where the committed record matches the files as they stand, so an edit to the rule, the model, the code or a kept fault shows at the next read, before any run.
- A record committed without a run, or edited by hand, reads as it says: the view runs nothing to confirm it.
- The Academy example holds no guard, so a first project shows none until one is drafted.
- The app needs a CLI release that exports `readGuards`.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-2 "Spex guards-2"
[2]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-73 "Spex guards-73"
[3]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-75 "Spex guards-75"
