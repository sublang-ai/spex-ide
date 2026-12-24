<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-273: Guards Managed Where They Are Read

## Status

Proposed (2026-12-24).
Amends [DR-051](051-runtime-held-for-a-turn.md), [DR-074](074-a-parked-run-survives.md), [DR-261](261-guards-in-the-spec-view.md).

## Context

- [DR-261](261-guards-in-the-spec-view.md) shows a project's guards in the spec view and stops there: the reader copies `spex approve <guard>` and `spex verify` to a terminal, and the view runs no check and edits no file of a guard.
- A person does seven things with rules and guards: review, explore, create, approve, check, debug and remove. The view serves the first two.
- Three facts stand about a guard, each from its own source: the approval a person recorded [[1]], the check record a run writes for the person to commit with the code [[2]], and what the last run found, which a run prints [[3]] and a later CLI release also leaves as data in a folder outside the project.
- In the CLI's division of the work a person approves the words and a guard's removal, an agent drafts and approves only on the person's express word [[4]], and Spex alone judges, a check calling no language model [[5]].
- The skills that draft and keep guards ship outside the app, and the app places a skill for players only from an installed package ([DR-124](124-skills-reach-every-agent.md), [DR-174](174-what-a-package-provides-is-placed.md)).
- One turn works in a project at a time ([DR-051](051-runtime-held-for-a-turn.md)), and Playbook holds a call that kept a baseline of the repository where something else changed it between that call's exchanges [[9]].

## Decision

A person starts each of the seven in the spec view: at the rule or the guard item it concerns, or, where it concerns all the project's guards, in one panel of that view.

### One means for each kind of act

| Act | Means |
| --- | --- |
| Read: review and explore | the CLI library's `readGuards`, with the tree, as [DR-261](261-guards-in-the-spec-view.md) has it |
| What Spex settles by rule: check, record an approval, find the tools | the core runs the CLI |
| Work given to players: draft, resume, propose, replay, fix code | a request, which the person sends |
| Remove a guard | the core deletes one folder |

- The view decides nothing about a guard: each standing, result and problem is the CLI's, the view phrases it, and the one comparison the view makes is of two values the CLI gives, taken whole.
- An approval is recorded only where the words, the steps and the last approval are as the reader showed them, and a guard is removed only where its folder is as the confirmation showed it: each act carries a token, and a difference refuses it, as a spec save is refused [[spec-view-47](../packages/spec-view.md#spec-view-47)].
- Nothing starts by itself: no check, approval, removal or request follows a save, a turn or a read.
- No Guards tab, side panel or graph mark is added ([DR-009](009-at-hand-interaction.md)).

### Three facts, kept apart

| Fact | Source | Row of the guard's block |
| --- | --- | --- |
| Approval | `guards/<guard>/approval.json` | `approval` |
| Check record | `guards/<guard>/checked.json` | `check record`, until now `last check` |
| Last run | the report the last check left on the computer that runs Spex | `last run` |

- The `last run` row gives the result as the CLI spells it, or that the guard could not be checked, whether the guard passes, each reason or cause in the CLI's words, the age of the report, and that it is kept on that computer and not committed.
- The CLI gives the digests of what a run rested on, in its report, and of the same files as they stand, with the guard. The view compares the two whole and reads no digest.
- Equal values say that the files the CLI digests match now. They promise nothing of the tools or of any other file.

| The last run | Row |
| --- | --- |
| rested on the files as they stand, and passes | emerald |
| rested on them, and found `Violated on the code`, `Code differs from the model`, `Rule broken on the model` or `Case failed` | red |
| rested on them, and does not pass for any other cause | amber |
| rested on files that differ now | muted, `before a change` |
| cannot be compared, a value being missing | muted, `not compared` |

- An approval is among what a run rests on. A run from before an approval, where its values can be compared, therefore reads `before a change`, with its finding still shown.
- Only a run of the first three rows takes part in the chip, the count, the lens or a request.
- The chip gains two states. It reads the first that holds:

| Chip | Holds where | Tone |
| --- | --- | --- |
| `Guard broken` | as before | red |
| `Check failed` | the last run is of the second row | red |
| `Guard changed` | as before | amber |
| `Not approved` | as before | amber |
| `Not passing` | the last run gave a result and is of the third row | amber |
| `Guarded`, `Guard` | as before | as before |

- The chip's accessible name gives the approval, the check record and the last run, each by itself.
- A rule's `guarded by` entry gives each guard's last run after its check, where a chip state comes of it.
- A package's count of guards takes the tone of the first chip state among them [[spec-view-73](../packages/spec-view.md#spec-view-73)].
- The lens `Guarded only` [[spec-view-72](../packages/spec-view.md#spec-view-72)] is joined by `Needing action`: the guards whose chip reads neither `Guarded` nor `Guard`. Pressing one releases the other.
- A `Guards` control stands in the filter row, and in the view of a project with no spec to list. It opens a panel attached beneath it ([DR-211](211-a-panel-carries-its-own-way-out.md)) holding `Check all`, `Suggest rules`, `Checking tools`, the check that runs or last ended, and each guard folder whose guard item the tree does not hold, with its problems in the library's words and `Remove guard`.
- The acts on one guard stand on its guard item, one jump from its rule.

### Creating

- An expanded behavior item of the project's own packages that no guard names offers `Add guard`.
- `Suggest rules` asks for the rules most worth guarding, in a project with or without specs.
- Both are requests to players. A drafted guard arrives not approved, and the view shows it so at its next read.
- A rule is a behavior item: it is written, changed and removed as any item is, in the editor or by `/decide`, and the view shows what that does to its guards at the next read.

### Approving

- `Review` on the `approval` row opens a reader in place of the view, behind Back, as a guard's file opens [[spec-view-71](../packages/spec-view.md#spec-view-71)].
- The reader holds the CLI's review of that guard in three parts:

| Part | Holds |
| --- | --- |
| `Approved inputs` | the guard item with its cases, the rule and each item either cites directly, as `Changes` since the last approval, with the earlier wording where the project's history holds it and a note where it does not, or as `All inputs`, each whole |
| `Interpretation` | each case's steps under its words |
| `Evidence` | the guard's model, proofs, binding and kept faults, each opening in the reader |

- It says that the approval records the words of the first part alone, that a proof speaks of the model, and that a check validates the behavior the binding exercises.
- `Approve` stands in the reader alone, takes no focus when the reader opens and has no shortcut. It records the approval of that one guard only where the first two parts and the last approval are as shown; otherwise the reader shows the review anew and says that it changed.
- Where the approval already holds these words, or the CLI finds that the guard cannot be approved, the reader says so, with the CLI's cause, and offers no `Approve`.
- For a guard changed since its approval, the reader says that the approved words changed and that the model and the proofs may still follow the earlier ones, and offers `Resume guard` beside `Approve`: the person approves where the model still fits and resumes where it does not.
- A recorded approval returns to the guard item, names the file left to commit and offers `Check`. A failed one stays in the reader with its cause.
- There is no approval from a row, of several guards at once, by a player, or as part of a check.

### Checking

- `Check` on a guard's block checks that guard, `Check all` in the panel checks every guard, and `Full check` in the guard's menu checks it with nothing taken from the check record, for where that record is in doubt.
- The core runs `spex verify` for it with an output folder of its own, never with `--revise` and with no agent named, so a check calls no model.
- The control says what a check does: it runs the project's code and tests on a copy [[7]], may fetch the model checker once [[8]], replaces the guards' last runs, and may write or remove their check records in the project [[6]]. It asks no confirmation ([DR-010](010-interface-craft.md) §4).
- A check replies at once and is state from then on, sent to every client: the guards chosen, since when, and the CLI's latest progress line as written, which names the guard and the step ([DR-010](010-interface-craft.md) §5).
- While a check runs, the block of each guard in it and the panel show that line, or `waiting` for a guard not reached, with `Stop` where `Check` stood. An act the check refuses is shown unavailable and names the check.
- `Stop` asks the run and the programs it started to end, and the check stands until the run has ended.
- The view shows whichever reports remain, and no report of one run as the result of another. A guard whose part of the folder a run renewed without leaving its report has no last run.
- A check that the CLI refuses, or that ends without a guard's report for any cause but `Stop`, shows what the CLI wrote where the check was started, with `Check` to try again.
- A report that cannot be read is shown as that, with its cause.
- The ended check stays in the panel until the next one: how it ended, and how many guards pass and how many do not.
- While a check runs, and after it ends until the Specs tab is shown, that tab carries a mark. A check raises no attention entry ([DR-066](066-every-summons-has-a-door.md)).
- `Checking tools` shows what the CLI says of Java, the model checker and the proof system, as written, and adds that a tool set up while Spex runs may be found only once Spex is started again [[app-shell-12](../packages/app-shell.md#app-shell-12)]. It is no gate: a check runs without it and says itself what it could not find.

### Reading a result

- The `last run` row unfolds to what the report holds: the causes that left the checks short or kept the guard from being checked, the steps at which the code and the model differ with what each gave, the cases that did not go as stated, each kept fault's outcome, the forbidden cases reproduced, which parts the run took from the check record, and what the run did to that record, with the file left to commit.
- `Report` opens the guard's printed report and the run's other files in the reader, as inert text that can be copied ([DR-240](240-a-script-step-shows-what-it-ran.md)). The view takes no fact from that text.
- No result prescribes its repair. A red row offers `Resume guard`, and for `Violated on the code` it offers `Fix code` first; the person chooses.
- Nothing a run wrote reaches a player. A request names the guard, the rule and the result's name, and the person adds what they choose.

### Removing

- `Remove guard` in the guard's menu asks once, in place, naming the folder `guards/<guard>/`, the files in it that Git cannot give back, and what stays: the binding, and the guard item, which reads as an ordinary test item and which a new guard can take up ([DR-010](010-interface-craft.md) §4).
- The core removes only that folder: a real folder directly under the project's `guards/`, other than `bindings`, following no link.
- It refuses where the folder, its files or what Git holds of them are not as the confirmation showed them, and the person confirms again.
- It commits nothing, and names the removal left to commit.
- Further cleanup is a separate edit: the guard item in the editor, the binding and its probes by a player.

### Requests to players

| Action | Stands | Sentence |
| --- | --- | --- |
| `Add guard` | on an unguarded rule | `/guards Draft a guard for <rule>` |
| `Suggest rules` | in the panel | `/guards Suggest rules to guard` |
| `Resume guard` | in every guard's menu, and on a red row | `/guards Resume <guard>`, and from a red row `The last check found "<result>".` after it |
| `Replay defects` | in every guard's menu | `/guards Replay <guard> on past defects` |
| `Fix code` | on a red row of `Violated on the code` | `/code Fix the code to keep <rule>. Guard <guard> found "Violated on the code".` |

- An action opens the project's start tab with its sentence in the composer, under the command the project's playbooks give the playbook. The person edits it and sends it, which starts a new conversation [[run-view-26](../packages/run-view.md#run-view-26)].
- It fills only a composer that holds no text, attachment or staged intent. Otherwise it leaves the composer as it is and copies the sentence for the person to paste, saying so.
- No intent is queued.
- A new conversation is the rule because a conversation keeps the playbooks it began with ([DR-051](051-runtime-held-for-a-turn.md)), and a command for a playbook outside the run a conversation is engaged in ends that run [[10]].
- Only an item ID of the spec tree or a guard's name that the library gave, each of the form of one, enters a request or a CLI argument.
- The playbook `guards` comes from the registry package `sublang/guards`, a global package like the default playbooks ([DR-271](271-playbooks-come-from-the-registry.md)), and the package it requires brings the skills `guard`, `guard-candidates` and `guard-history`. It is not a default.
- Where the project's playbooks do not hold an action's playbook, `guards` or `code`, the action says so in place and leads to the Playbooks surface, where a global package is added ([DR-176](176-global-playbooks-and-a-placed-playbook-runs.md)). It composes nothing.
- The playbook has one role, bound and tuned as any role is. It proposes and replays leaving the repository unchanged, and drafts and resumes by commits. It never records an approval, it ends a draft with the approval left to the person, and it stops and says so where a skill it needs is not placed.
- A player finds the `spex` command as the skills say. The app puts none on a player's path.

### The core's part

| Operation | Does |
| --- | --- |
| review | runs the CLI's review of one guard and replies with it and its token |
| approve | runs `spex approve` for one guard under that token |
| check, stop | starts or ends the project's one check |
| remove | replies with what a removal loses, then removes the folder under that reply's token |
| tools | runs the CLI's look at the tools and replies with its lines |
| output | reads one file of a guard's run, confined to this project's output folder |

- The CLI is the installed `@sublang/spex` entry on the shell's own executable, as the scaffold is run ([DR-096](096-the-app-supplies-the-scaffold.md)). The library call stays `readGuards` alone [[spec-view-74](../packages/spec-view.md#spec-view-74)].
- The output folder is one per project under the home's `local/`, which never leaves the device [[storage-1](../packages/storage.md#storage-1)]. The CLI renews a guard's part of it at each run, so the folder holds each guard's last run and no history.
- The tree's read carries each guard's last run beside its entry.
- When a guard's report is left, and when a check, an approval or a removal ends, the core tells every client, and a client that shows the project's specs reads the tree again.
- While a check, an approval or a removal runs, the core starts no session, no turn and no other of the three in the project, and neither rebinds nor removes the project.
- It starts none of the three while a session of the project is live or another host holds one, the condition that refuses a second session [[core-service-4](../packages/core-service.md#core-service-4)]. The playbook configuration plays no part in it.
- Each refusal names what stands in the way and, for a check, its `Stop`. A queued intent started meanwhile is refused so when it is sent, and its standing does not change ([DR-077](077-up-next-is-a-committed-queue.md)).
- One run writes the output folder at a time: the core ends its check when it stops, and starts none while a run that an earlier core left is still alive.
- A parked run refuses nothing ([DR-074](074-a-parked-run-survives.md)). Where the core knows of one in the project, the review reader, the removal's confirmation and the check's control name the waiting conversation in one line.

### Declined

- **A Guards tab, a dashboard, a graph mark.** As in [DR-261](261-guards-in-the-spec-view.md): the rule and its guard item already lead to each other, and the panel holds only what belongs to no one item.
- **A list of results in the panel.** The lens finds the guards whose chip asks for an act, each guard's row holds its last run, and the ended check gives the counts.
- **Editing a guard's files in the view.** A model, a proof and a binding change through a player, which checks what it changed.
- **An agent runner behind `Check`, or `--revise` from the app.** A check is the CLI's alone, and a second way to run agents would need its own progress, stop and record. Players still run checks as their skills say.
- **A check after each save or turn.** A check runs the project's code and may take minutes.
- **Approval of several guards, or by a player.** An approval is one person reading one guard's words.
- **A form before a request.** The composer already shows the request and takes the edit.
- **A queued intent for a request.** A queued intent can advance by itself into a conversation that lacks the playbook ([DR-077](077-up-next-is-a-committed-queue.md)).
- **A run's findings in a request.** They are text from a run of the project's code, and a request instructs an agent that may write. The person reads them and passes on what they choose.
- **A history of runs.** The repository keeps the check record, and the last run is what a person debugs.
- **A trace viewer.** The differing steps are a short table of text, and the run's files open as written.
- **An attention entry for a failed check.** The person started the check and reads its result where they started it.
- **Removal by a player, or of the guard item with the guard.** The person's own confirmed act is the approval a removal needs, and the item is a spec decision of its own.
- **A CLI command that removes a guard.** A guard is its folder, which the library already names. Deleting it reads nothing of the guard, so it is no function on guards of the kind [DR-255](255-two-repositories-spex-and-spex-ide.md) gives the CLI.
- **`Add` for the playbook in the spec view.** It would be a global act on a project's page ([DR-176](176-global-playbooks-and-a-placed-playbook-runs.md)).
- **Refusing while a run is parked.** The core does not know every parked run, and a parked run may wait for good.
- **Playbook's claim on the working folder.** It waits where a refusal is wanted, and it protects no parked call.
- **The same refusal for a spec save.** A save during a turn is [DR-043](043-minimal-spec-editing.md)'s concern, and the guards' acts do not rest on it.
- **A `spex` command on a player's path.** A player's shell can reorder its path, so the app could not promise which `spex` runs.
- **An installer or a gate for Java and the proof system.** The CLI already says what a run would find, and a check says what it lacked.

## Consequences

- The app needs a CLI release that leaves each guard's report as data with the digests of what the run rested on, what the run did to the check record and the printed report; that gives those digests from `readGuards` for the guard as it stands; that prints a guard's review as data with one token; that approves under that token; and that says how a run would find its tools. A decision record of the `spex` repository decides their form, and the app adopts that release as [DR-255](255-two-repositories-spex-and-spex-ide.md) has it.
- The `/guards` actions need two registry packages that nobody publishes yet: the skills', which that record decides, and the playbook's, which is the Playbook repository's to decide. The app offers those actions only from a release made after both are published; until then the view reads, approves, checks and removes, and offers `Fix code`.
- On acceptance, [DR-261](261-guards-in-the-spec-view.md) keeps the relationships it shows, the standings, the rows, the lens and the reader of a guard's files, and loses that the view runs no check and changes no file of a guard, that the chip and a package's count speak of the approval alone, that one lens stands, that a person copies the two commands, that a project with no guard shows nothing, and the name `last check`.
- On acceptance, [DR-051](051-runtime-held-for-a-turn.md) and [DR-074](074-a-parked-run-survives.md) gain that a check, an approval or a removal at work also refuses a message, a rebind and a project's removal, and the spec view, run view, core service, storage and localization packages gain the items for what is decided here.
- The view commits nothing. An approval, a check record and a removal wait in the working folder until the person commits them, or until a player's next commit carries them as changes that were already there.
- An approval makes an earlier run whose values can be compared read `before a change`, so a failed check found before it leaves the chip until the guard is checked again.
- Once the CLI has renewed the chosen guards' folders, a stopped `Check all` leaves the guards it did not finish with no last run, an earlier one included.
- A last run belongs to the computer that ran it. Another computer shows the approval and the check record alone until it runs its own check.
- On the desktop the CLI runs on the app's own runtime, so a binding's `node` commands do too, and Java and a binding's other commands are found by the environment the app took at launch [[app-shell-12](../packages/app-shell.md#app-shell-12)].
- A player needs a `spex` of its own that has what the skills call, which the skill finds or asks for. A check the app runs and a check a player runs may therefore use different runtimes and tools.
- A message can now be refused for a check at work, and a check for a turn at work.
- The line that names a parked run is as complete as the core's knowledge of parked runs. Where one is missed, a call that kept a baseline is held where the repository differs from what the call last observed, until the person reconciles it, and any other call goes on, its player told where the repository differs [[9]].
- A spec save during a turn stays as it is: it can still change the working folder under a player.
- The interface gains phrases in both languages ([DR-078](078-the-interface-speaks-the-readers-language.md)); results, reasons, progress lines and tool lines stay as the CLI writes them ([DR-079](079-the-core-speaks-the-homes-language.md)).

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-16 "Spex guards-16"
[2]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-76 "Spex guards-76"
[3]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-26 "Spex guards-26"
[4]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/decisions/258-a-guard-keeps-in-step-with-the-code.md "Spex DR-258"
[5]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-17 "Spex guards-17"
[6]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-28 "Spex guards-28"
[7]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-12 "Spex guards-12"
[8]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/guards.md#guards-9 "Spex guards-9"
[9]: https://github.com/sublang-ai/playbook/blob/v21.0.0/specs/decisions/114-a-call-continues-until-its-step-has-an-outcome.md "Playbook DR-114"
[10]: https://github.com/sublang-ai/playbook/blob/v21.0.0/specs/packages/playbook-captain.md#playbook-captain-7 "Playbook playbook-captain-7"
