<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-273: The Spec View Helps Review a Guard

## Status

Accepted (2026-12-24).
Amends [DR-261](261-guards-in-the-spec-view.md).

## Context

- The spec view shows a project's guards, and a person approves and checks them in a terminal ([DR-261](261-guards-in-the-spec-view.md)).
- The released command line already serves the whole process. `spex approve` prints a review and writes the approval record in the same run [[1]], and `spex verify` writes, replaces or removes the check record [[2]].
- What costs effort is around those commands: gathering what an approval covers, finding the folder and the commands, and telling an agent which guard or rule is meant.

## Decision

The spec view helps a person review a guard and hands commands to a terminal and requests to an agent, as text to copy.
It runs no command, stores nothing, and asks the core for nothing it did not already serve.

### Review

- The guard item's block gathers what a review reads, ahead of the commands: each item the approval covers, with what changed, was added or is gone since the last approval; each case in its own words beside its steps; and the binding's review note.
- An item's text in the block is a preview and says so. It is the outline's reading, and the library, whose reading an approval records, can end the item elsewhere, as at a heading inside a comment or a deeper item's heading [[6]].
- The source is what an approval records, so every item the approval covers opens it in the plain-text reader, at the path and heading line the library gives. The outline's parser does not copy the library's item boundaries, which would then have to be kept the same.
- The block says what an approval covers and that it records the files as they are when it runs, since they may differ from what was read.
- An item that an approval covers and records names the guards whose approvals an edit would make stale, apart from the guards that check it.

### Commands

- The block holds `spex verify <guard>` and `spex verify` always, and `spex approve <guard>` where an approval is due, with the working folder they are run in.
- It says what each may write, asks the person to review and commit it, and offers the view's one refresh.
- The row of the check record is named `check record`: a record that matches does not establish that the latest run passed.

### Requests

- Four requests are offered as text to copy: suggest rules to guard, draft a guard for a rule, resume a guard, and explain a check's result the person pastes.
- The view fills no composer, chooses no playbook or conversation and sends nothing.
- Running a check is not a request: of the default playbooks, INSPECT leaves the repository unchanged [[3]] and CODE ends its work in a commit [[4]], so neither can leave a changed check record for the person to review.
- A behavior item that no guard checks, in either language of the scaffold, offers the draft request behind one quiet control, which is all a project without guards sees.

### Other limits

- A guard whose guard item has no row in the outline, whatever the library found, is named in a notice that scrolls with the outline, with the library's problem or the item's source.
- A guard is removed by hand, and the guide says what to delete and what stays.
- The guard skills run in the agent's own environment. The latest `guard` skill needs Spex CLI 10.0.0 there [[5]], which the IDE does not supply.

### Checks in the IDE

Running a check inside the IDE is reconsidered on evidence that people repeatedly have difficulty reaching the right folder, running checks and bringing the results back, not because a command could sit behind a button.

## Consequences

- The person moves between the view and a terminal, and refreshes the view after a command.
- What was read and what `spex approve` records can differ where a file changes in between. The command's own review is the last word.
- An older command line or skill in the agent's or the person's environment behaves as its release does; the view does not check it.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-16 "Spex guards-16"
[2]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-76 "Spex guards-76"
[3]: https://github.com/sublang-ai/playbook/blob/v21.0.0/reference/sdlc/inspect.md "Playbook INSPECT source"
[4]: https://github.com/sublang-ai/playbook/blob/v21.0.0/reference/sdlc/code.md "Playbook CODE source"
[5]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/CHANGELOG.md "Spex CLI 10.0.0 changelog"
[6]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/lint.md#lint-10 "Spex lint-10"
