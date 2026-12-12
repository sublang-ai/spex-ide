<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-261: Guards in the Spec View

## Status

Accepted (2026-12-10); revised (2026-12-11).

## Context

- A guard checks one behavior item, its rule, by formal verification: a guard is a folder `guards/<id>/` named for a test item, the guard item, which cites the rule [[1]].
- The spec view showed a guarded rule as any other item, and a guard's cases, model, proofs, binding and approval could be read only from the command line or the files.
- The CLI's library reads all of it without running anything, as plain values [[2]].
- `spex verify` writes each guard's check record `guards/<guard>/checked.json`, a committed file holding digests of the model it checked and proved, with the versions that checked it, and of the code the guard passed on; the library compares its parts with the guard as it stands [[3]].

## Decision

### What is shown, and from where

- The core reads the project's guards with the CLI library's `readGuards` when it reads the spec tree, and sends them with the tree, so the outline and the guards are of one moment and one refresh.
- The view shows what the files say: which items are rules and guard items, each guard's cases and steps, its files, how its inputs stand against its approval record, and how it stands against its check record.
- The view shows what the committed check record holds of the guard as it stands, beside the approval standing, and runs no check: the record is as true as the project's commits.
- A project with no guard shows nothing of this.
- Citations stay plain: the guard relationship is its own data and its own rows, no class of citation.

### A guard's standing

A guard has one of four standings, from the library's approval state and problems, each with one phrase and one tone of the status palette ([DR-010](010-interface-craft.md) §8):

| Standing | Phrase | Tone |
| --- | --- | --- |
| its inputs match the approval record | approved | neutral ink |
| an input changed, was added or is gone | changed since approval | amber |
| no approval record | not approved | amber |
| a part cannot be read | cannot be read | red |

- No new hue is taken: a guard is told by a shield glyph and its words, the standing by the status tones ([DR-026](026-data-graphics-craft.md) §2).
- Amber is right for the middle two: they wait for a person to review and run `spex approve`.

### A guard's check

The check record's model and code parts, each `same`, `changed` or `none` against the guard as it stands, give one phrase and one tone of the status palette:

| model | code | Check | Tone |
| --- | --- | --- | --- |
| `same` | `same` | checked | emerald |
| `same` | `changed` | code changed since check | amber |
| `same` | `none` | model checked only | amber |
| `changed` | any | model changed since check | amber |
| `none` | `none` | not checked | muted |
| `none` | `same` or `changed` | model not checked | amber |

- A guard the library does not read whole shows no check.
- Emerald, the palette's good tone, is for the one case where the record holds of model and code alike; amber wherever a run of `spex verify` would bring the record in step; muted where no run has recorded anything.
- A record that cannot be read counts as none and says why.
- The check stands beside the standing, never in its place: the chip's word and tone report the person's approval, and the check joins its accessible name, the `guarded by` entry and a `last check` row of the guard item's block, which names the versions and the command `spex verify` the reader copies.

### Where it stands

- **On the row.** A rule's row and a guard item's row carry one chip, a shield and a word, `Guarded` on the rule and `Guard` on the guard item, or the standing's short words where the guard is not approved. It is the one at-a-glance mark, so below 28rem it keeps its glyph and gives up its word ([DR-041](041-chrome-that-fits.md)).
- **With the citations.** The relationship is a citation with a role, so it stands in the citation block: `guarded by` on the rule, with each guard's standing and its counts of cases, and `guards` on the guard item, each entry a jump.
- **On the guard item.** The guard's detail stands once, under the guard item, which already holds the cases in plain words: the approval, each case with its steps, the model, the proofs, the binding and the kept faults. A rule leads there in one jump.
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
- A check reads `checked` only where the committed record matches the files as they stand: an edit to the rule, the model or the code shows at the next read, before any run.
- A record committed without a run, or edited by hand, reads as it says: the view runs nothing to confirm it.
- The Academy example holds no guard, so a first project shows none until one is drafted.
- The app needs a CLI release that exports `readGuards`.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0-beta.2/specs/packages/guards.md#guards-2 "Spex guards-2"
[2]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0-beta.2/specs/packages/guards.md#guards-73 "Spex guards-73"
[3]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0-beta.2/specs/packages/guards.md#guards-75 "Spex guards-75"
