<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-273: Guards Managed Where They Are Read

## Status

Proposed (2026-12-24).
Amends [DR-051](051-runtime-held-for-a-turn.md), [DR-074](074-a-parked-run-survives.md), [DR-111](111-the-core-coordinates-as-git-does.md), [DR-261](261-guards-in-the-spec-view.md).

## Context

- A guard checks that the code keeps one rule. The rule is a behavior item, and the guard's test item, its guard item, names the rule and holds the guard's cases ([DR-261](261-guards-in-the-spec-view.md)).
- [DR-261](261-guards-in-the-spec-view.md) shows a project's guards in the spec view and stops there: the reader copies `spex approve <guard>` and `spex verify` to a terminal, and the view runs no check and edits no file of a guard.
- A person does seven things with rules and guards: review, explore, create, approve, check, debug and remove. The view serves the first two.
- A terminal already serves the rest. `spex approve` prints a review and writes the approval record in the same run [[1]]. `spex verify` prints each guard's report [[3]], writes the check record for the person to commit with the code [[2]] and, from CLI 9.0.0, leaves each guard's result as data in a folder its caller names [[11]].
- In the CLI's division of the work a person approves the words and a guard's removal, an agent drafts and approves only on the person's express word [[4]], and Spex alone judges, a check calling no language model [[5]].
- A person installs the skills that draft and keep guards for their agents, as the CLI's guide says [[12]], and a working player keeps its runtime's own skill discovery ([DR-130](130-playbook-17-11-0-cligent-0-36-0-slc-0-19-0-adoption.md)).
- A new home requests the playbooks `code` and `inspect` among its defaults ([DR-271](271-playbooks-come-from-the-registry.md)): CODE ends its work in commits [[13]], and INSPECT investigates and leaves the repository unchanged [[14]].
- One turn works in a project at a time ([DR-051](051-runtime-held-for-a-turn.md)). Playbook holds a player's call that had changed the repository, or had asked a deferred question, one asked in a step that may change the repository, where the repository then differs from what the call last saw [[9]].

## Decision

The spec view does for a person what a terminal does.
It runs the CLI's commands as released and shows what they print and leave.
Its own part is where an act is started, the removal of a guard's folder, and the requests it composes for players.
A person starts each of the seven in the spec view: at the rule or the guard item it concerns, or, where it concerns all the project's guards, in one panel of that view.

### One means for each kind of act

| Act | Means |
| --- | --- |
| Read: review and explore | the CLI library's `readGuards`, with the spec files, as [DR-261](261-guards-in-the-spec-view.md) has it |
| Approve and check | the core runs the released command a person would type |
| Work given to players: draft, resume, propose, replay, fix code | a request to a default playbook, which the person sends |
| Remove a guard | the core deletes one folder |

- The app asks nothing of the CLI, of Playbook or of the registry that a person at a terminal does not have.
- The view decides nothing about a guard: each standing, result and problem is the CLI's, taken from the library's values and a run's report file, and the view phrases it.
- Printed text is shown unchanged.
- Nothing starts by itself: no check, approval, removal or request follows a save, a turn or a read.
- The terminal stays an equal way: the guard item keeps the two commands to copy, and options the app does not offer are run there.
- No Guards tab, side panel or graph mark is added ([DR-009](009-at-hand-interaction.md)).

### What a guard's block shows

| Row | Source | Says |
| --- | --- | --- |
| `approval` | `guards/<guard>/approval.json` | as [DR-261](261-guards-in-the-spec-view.md) has it |
| `check record`, until now `last check` | `guards/<guard>/checked.json` | as [DR-261](261-guards-in-the-spec-view.md) has it |
| `last run` | the report file the app's last check of the guard left on the computer that runs Spex | what that run found, and when |

- The `last run` row gives the result as the CLI spells it, or that the guard could not be checked, whether the guard passed, each reason or cause in the CLI's words, and when the report file was written.
- It is the record of one check the app ran. It says that the run is kept on the computer that runs Spex, is not committed, and says nothing of the files as they stand. A check run in a terminal or by a player does not change it.
- It reads red where the run found `Violated on the code`, `Code differs from the model`, `Rule broken on the model` or `Case failed`, amber where the guard did not pass for any other cause, and in neutral ink where it passed.
- `Report` on that row opens what that check printed, whole, and the run's files in the reader, as inert text that can be copied ([DR-240](240-a-script-step-shows-what-it-ran.md)).
- The chip, a package's count and the lens stay as [DR-261](261-guards-in-the-spec-view.md) has them. The check record says which parts match what an earlier run established, and only a check says whether a guard passes.
- A `Guards` control stands in the filter row, and in the view of a project with no spec to list. It opens a panel attached beneath it ([DR-211](211-a-panel-carries-its-own-way-out.md)) holding `Check all`, `Add guard`, `Suggest rules`, the check that runs or last ended, and each guard folder whose guard item the spec files do not hold, with its problems in the library's words, its last run, `Resume guard` and `Remove guard`.
- The acts on one guard stand on its guard item, one jump from its rule.

### Creating

- An expanded behavior item of the project's own packages offers `Add guard`, whether or not a guard names it already.
- `Add guard` in the panel names no rule: the person writes the behavior in their own words.
- `Suggest rules` asks for the rules most worth guarding, in a project with or without specs.
- All three are requests to players. A drafted guard arrives not approved, and the view shows it so at its next read.
- A project with no `specs/` keeps the view's instruction to scaffold it first [[spec-view-9](../packages/spec-view.md#spec-view-9)].
- A rule is a behavior item: it is written, changed and removed as any item is, in the editor or by `/decide`, and the view shows what that does to its guards at the next read.

### Approving

- `Review` on the `approval` row opens a reader in place of the view, behind Back, as a guard's file opens [[spec-view-71](../packages/spec-view.md#spec-view-71)].
- The reader holds all that an approval records, each whole: the guard item with its cases, the rule, and every item either cites directly, read from the project's spec files at the places the library names, `specs/meta.md` among them. It marks each that changed, was added or is gone since the last approval.
- Under each case it shows the case's steps and says that they are no part of the approval: they show how the guard reads the case.
- It says that the approval records those items' words and no file of the guard, that a proof speaks of the model, and that a check validates the behavior the binding exercises.
- `Approve` stands in the reader alone. It is reached by keyboard as any control is, takes no focus when the reader opens and has no shortcut.
- Where an input cannot be read whole, the reader says which and offers no `Approve`.
- Where the last approval record cannot be read, the reader says that it cannot show what changed since, and that an approval replaces that record.
- `Approve` runs `spex approve <guard>` only where every file the reader showed, the guard's own and the last approval record among them, is as it was when read, as a spec save is refused [[spec-view-47](../packages/spec-view.md#spec-view-47)], and the project is still paired with the working folder they were read in. Otherwise it runs nothing, shows the review anew and says that it changed.
- From that comparison until the command has ended, the core writes none of the files the reader showed: a save from the editor is refused for a retry, and an install's placing or removing of a package's spec among them waits.
- A writer outside the app, in that interval, is not excluded.
- The reader then shows what the CLI printed, unchanged: its review of what it recorded and the file left to commit, its line that nothing changed, or its cause where it recorded nothing. It offers `Check`, which runs only when pressed.
- An approval stands in the working folder from that moment: the guard reads approved, and a check counts it. A commit makes it the project's.
- Where the library reads the approval as standing, the reader says so and offers no `Approve`.
- For a guard changed since its approval, the reader says that the approved words changed, that the model and the proofs may still follow the earlier ones, and that the `guard` skill redrafts them before it asks for approval again. It offers `Resume guard` beside `Approve`, and the person chooses, as at a terminal.
- There is no approval from a row, of several guards at once, by a player, or as part of a check.

### Checking

- `Check` on a guard's block checks that guard, `Check all` in the panel checks every guard, and `Full check` in the guard's menu checks it with nothing taken from the check record, for where that record is in doubt.
- The core runs `spex verify` for it with an output folder of its own and the whole report asked for, never with `--revise`, so a check calls no model.
- The control says what a check does: it runs the project's own commands and tests on a copy that links the project's dependencies [[7]], may fetch the model checker once [[8]], empties the chosen guards' last runs before it checks the first, and may write, replace or remove their check records in the working folder, uncommitted ones included [[2]] [[6]].
- `Check` and `Check all` replace what an earlier run left without asking again: a last run and the parts of a check record are evidence that a check generates, and even such a check can leave less than it found ([DR-010](010-interface-craft.md) §4).
- `Full check` asks once, in place: it forgoes reuse, and where it checks the guard but cannot establish the model's part or the kept faults', as without the proof system, that part is dropped from the check record until a check establishes it again.
- A check replies at once and is state from then on, sent to every client: the guards chosen, since when, and the CLI's latest progress line as written ([DR-010](010-interface-craft.md) §5).
- While a check runs, the panel and the block of each chosen guard show that one line, with `Stop` where `Check` stood. The view tells no guard's own progress apart. An act the check refuses is shown unavailable and names the check.
- `Stop` asks the run and the programs it started to end, and the check stands until the run has ended. A program that the project's own commands started may outlive it.
- The ended check stays in the panel until the next one: how it ended, what it printed, and the guards whose report files from that check say they did not pass, each a jump to its guard item or, without one, to its entry in the panel.
- A check that the CLI refuses, or that ends without a guard's report for any cause but `Stop`, shows what the CLI wrote where the check was started, with `Check` to try again.
- A report file that cannot be read is shown as that, with its cause.
- While a check runs, and after it ends until the Specs tab is shown, that tab carries a mark. A check raises no attention entry ([DR-066](066-every-summons-has-a-door.md)).
- No result prescribes its repair. A red `last run` row offers `Check` and `Resume guard`, and for `Violated on the code` also `Fix code`; the person chooses.

### Removing

- `Remove guard` in the guard's menu asks once, in place, naming the folder `guards/<guard>/`, the files in it that Git cannot give back, and what stays: the binding, and the guard item, which reads as an ordinary test item and which a new guard can take up ([DR-010](010-interface-craft.md) §4).
- The core removes only that folder: a real folder directly under the project's `guards/`, other than `bindings`, following no link.
- It refuses where the folder, its files or what Git holds of them are not as the confirmation showed them, as a spec save is refused [[spec-view-47](../packages/spec-view.md#spec-view-47)], and the person confirms again.
- It is the app's own act on the project's files, in which the CLI has no part. It commits nothing, and names the removal left to commit.
- Further cleanup is a separate edit: the guard item in the editor, the binding and its probes by a player.

### Requests to players

| Action | Stands | Sentence |
| --- | --- | --- |
| `Add guard` | on a rule, and in the panel | `/code Draft a guard for <rule> with the guard skill, and finish where the skill says a draft is finished. Do not approve it, and do not change the project's code: report a violation the guard shows. Commit the draft; that spex verify does not pass it yet is expected.`, the rule left for the person to write where the panel composed it |
| `Suggest rules` | in the panel | `/inspect Suggest the rules most worth guarding, with the guard-candidates skill. Write no file in the repository.` |
| `Resume guard` | in every guard's menu, on a red row, in the review reader of a guard changed since its approval, and in the panel | `/code Resume guard <guard> with the guard skill, and finish where the skill says. Do not approve it, and do not change the project's code: report a violation the guard shows. Commit what you changed.`, and from a red row `An earlier check in Spex reported "<result>"; see first whether it still does.` after it |
| `Replay defects` | in every guard's menu | `/inspect Replay guard <guard> on past defects, with the guard-history skill. Write no file in the repository.` |
| `Fix code` | on a red row of `Violated on the code` | `/code An earlier check of guard <guard> in Spex reported "Violated on the code". See first whether it still does; if so, fix the code to keep the guard's rule.` |

- The requests go to `code`, for work that ends in commits, and to `inspect`, for work that leaves the repository unchanged. No playbook and no package is added for guards.
- A request that needs a skill names it, and the player's runtime may load it from the skills the person installed. The view checks for no skill before it composes ([DR-274](274-the-skills-in-agents-folders-are-shown.md)), and each such request ends `If you do not have that skill, say so and stop.`
- An action opens the project's start tab with its sentence in the composer, under the command the project's playbooks give the playbook. The person edits it and sends it, which starts a new conversation [[run-view-26](../packages/run-view.md#run-view-26)].
- It fills only a composer that holds no text, attachment or staged intent. Otherwise it leaves the composer as it is and copies the sentence for the person to paste, saying so.
- A composed sentence stays with its project: the composer of another project does not show it.
- A composed sentence sent with its command unchanged is sent only where that command still selects the playbook the action meant. Otherwise nothing is sent, the draft stays, and the composer says that the command now means something else.
- No intent is queued.
- A new conversation is the rule because a conversation keeps the playbooks it began with ([DR-051](051-runtime-held-for-a-turn.md)), and a command for a playbook outside the run a conversation is engaged in can end that run [[10]].
- Of what the project and a run hold, only an item ID of the spec files and a guard's name that the library gave, each matching the pattern of one, and the name of one of the CLI's results enter a request. Only such a guard's name enters a CLI argument. An action whose guard's name does not match is unavailable.
- A request reports a result as that of one earlier check, without naming the rule it was found against, and asks the player to see first whether it still holds. The person adds what they choose.
- Where the project's playbooks cannot run an action's playbook, the action says so in place, in the words the project's Playbooks tab or the Playbooks surface gives that playbook, or that it is not installed where neither lists it, and leads to the Playbooks surface ([DR-176](176-global-playbooks-and-a-placed-playbook-runs.md)). It composes nothing.
- No request asks a player to approve. A player finds the `spex` command as the skills say, and the app puts none on a player's path.

### The core's part

| Operation | Does |
| --- | --- |
| review | replies with one guard's approval inputs, whole, and a token of the files they were read from |
| approve | runs `spex approve` for one guard under that token and replies with what it printed |
| check, stop | starts or ends the project's one check |
| remove | replies with what a removal loses, then removes the folder under that reply's token |
| output | reads one file of a guard's run, confined to this project's output folder |

- The core runs a command only for a guard whose folder is a real folder directly under the project's `guards/`, so that no record is written outside the working folder. `Check all` names each such guard, and a guard behind a link is shown as one the app does not check or approve.
- A review's token and a removal's name the working folder the project was paired with when they were given, and a rebind or the project's removal voids them.
- The CLI is the installed `@sublang/spex` entry on the shell's own executable, as the scaffold is run ([DR-096](096-the-app-supplies-the-scaffold.md)). The library call stays `readGuards` alone [[spec-view-74](../packages/spec-view.md#spec-view-74)].
- The output folder is one per project under the home's `local/`, which never leaves the device [[storage-1](../packages/storage.md#storage-1)]. The CLI empties the part of every guard a run is to check before it checks the first, so the folder holds each guard's last run and no history.
- The core keeps what a check printed, whole, beside the reports that check left, for as long as they stand.
- It drops a guard's last run when it removes the guard, and a project's when the project is rebound or removed.
- The spec view's read of a project carries each guard's last run beside its entry.
- When a guard's report is left, and when a check, an approval or a removal ends, the core tells every client, and a client that shows the project's specs reads them again.
- One check, approval or removal works in a project at a time, and each reserves the project as a session does, by the rule that admits a session [[core-service-4](../packages/core-service.md#core-service-4)], so that a running records operation refuses neither, from before it starts until it has ended. None starts while a session of the project opens, recovers, works or settles, and no session is admitted while one runs.
- While one runs, the project is not rebound, and its removal is refused as while a turn is in flight [[projects-9](../packages/projects.md#projects-9)].
- A process outside the app is not excluded: a terminal can run a command, or a launcher a turn, at any time.
- Each refusal names what stands in the way and, for a check, its `Stop`. A queued intent started meanwhile is refused so when it is sent, and its standing does not change ([DR-077](077-up-next-is-a-committed-queue.md)).
- One run writes the output folder at a time: the core ends its check when it stops, and starts none while a run that an earlier core left is still alive.
- A parked run refuses nothing ([DR-074](074-a-parked-run-survives.md)). Where the core knows of a conversation waiting in the project, the review reader, the removal's confirmation and the check's control name it in one line and say that the act may change the repository under it, so that it may then be held [[9]].

### Declined

- **New commands or data from the CLI.** A person already does all of this from a terminal.
- **An approval the CLI ties to the review that was read.** A token the CLI checks at its write would close the gap an outside writer leaves. The app compares the files it showed, holds its own writes to them and runs the released command, and the CLI prints what it recorded.
- **Undoing an approval.** A second writer of the approval record would need every rule the first has. A person who approved by mistake restores the record where Git holds it, or approves again once the words are right.
- **A standing for the last run.** A chip, a count or a lens from a run would need to know that the run still speaks of the files as they stand, which no released data says. The row gives the run with its time and claims no more.
- **Each guard's own progress.** The CLI writes one progress line for a person to read, and the view shows it as written.
- **A playbook or a package of skills for guards.** The default playbooks carry the requests, and a player's runtime may load the skills the person installed for its agent. A playbook of its own waits until use shows that CODE and INSPECT do not fit.
- **Testing for a skill, or requiring a particular provider of a playbook.** Only the runtime knows the skills a run loads, and a project may supply its own playbook under a command.
- **A look at the tools before a check.** A check says itself what it could not find.
- **A Guards tab, a dashboard, a graph mark.** As in [DR-261](261-guards-in-the-spec-view.md): the rule and its guard item already lead to each other, and the panel holds only what belongs to no one item.
- **Editing a guard's files in the view.** A model, a proof and a binding change through a player, which checks what it changed.
- **An agent runner behind `Check`, or `--revise` from the app.** A check is the CLI's alone, and a second way to run agents would need its own progress, stop and record. Players still run checks as their skills say.
- **A check after each save, turn or approval.** A check runs the project's code and may take minutes.
- **Approval of several guards, or by a player.** An approval is one person reading one guard's words.
- **A form before a request.** The composer already shows the request and takes the edit.
- **A queued intent for a request.** A queued intent can advance by itself into a conversation that lacks the playbook ([DR-077](077-up-next-is-a-committed-queue.md)).
- **A run's findings in a request.** They are text from a run of the project's code, and a request instructs an agent that may write. The person reads them and passes on what they choose.
- **A history of runs.** The repository keeps the check record, and the last run is what a person debugs.
- **A trace viewer.** The printed report holds the differing steps, and the run's files open as written.
- **An attention entry for a failed check.** The person started the check and reads its result where they started it.
- **Removal by a player, or of the guard item with the guard.** The person's own confirmed act is the approval a removal needs, and the item is a spec decision of its own.
- **Refusing while a run is parked.** The core does not know every parked run, and a parked run may wait for good.
- **Refusing a spec save during a turn.** That is [DR-043](043-minimal-spec-editing.md)'s concern. Only an approval at work holds a save, for its own moment.
- **A `spex` command on a player's path.** A player's shell can reorder its path, so the app could not promise which `spex` runs.

## Consequences

- The app adopts CLI 9.0.0 [[11]], which names the output folder and leaves the report file. Its own acts, approving, checking and removing, wait for no CLI work, no playbook and no package.
- The requests need what a player's agent has: the skill a request names, and a `spex` the skill accepts. The guide's command [[12]] installs a skill as the CLI repository's main branch holds it, which may be ahead of the released CLI: the `guard` skill there now asks for `spex guard` commands that no release has, while the one at the CLI 9.0.0 tag works with that release. `Suggest rules` needs no `spex`, and `Fix code` names no skill.
- How the skills' own steps sit with the two playbooks is settled in use, and three frictions are known. CODE takes an unresolved failure as unfinished work [[13]], while the `guard` skill finishes a draft that awaits approval or that shows a real violation; so a draft request says where it ends and that a guard not yet passing is expected, and a project whose own checks must pass at every commit drafts from a terminal. CODE has no outcome for work that proves unneeded: such a request can leave its run parked, and the person ends the run ([DR-263](263-controls-for-a-parked-run.md)). A ledger that a person asks a skill to write in the repository breaks INSPECT's unchanged outcome [[14]].
- After `Fix code`, the guard may itself need `Resume guard`: its model or its evidence may still follow the earlier code.
- A project that supplies its own playbook under `code` or `inspect` gets the requests in that playbook.
- On acceptance, [DR-261](261-guards-in-the-spec-view.md) keeps what it shows, its standings, chip, count, lens, the two commands to copy and its reader of a guard's files, and loses that the view runs no check and changes no file of a guard, that a project with no guard shows nothing, and the name `last check`.
- On acceptance, [DR-051](051-runtime-held-for-a-turn.md) and [DR-074](074-a-parked-run-survives.md) gain that a check, an approval or a guard's removal at work refuses a message, a rebind and the project's removal, and that none starts while a session of the project is at work. [DR-111](111-the-core-coordinates-as-git-does.md) gains the same, that one of them works in a project at a time, that no check starts while one an earlier core left still runs, and that an approval at work holds the core's own writes to the files it was read from. The spec view, run view, core service, projects, environments, storage and localization packages gain the items for what is decided here, and the app shell's item on network use gains the model checker's one download.
- The view commits nothing. An approval, a check record and a removal wait in the working folder until the person commits them, or until a player's next commit carries them as changes that were already there.
- An approval given while a drafting conversation waits on a question changes the repository under that conversation's call, which is then held until the person abandons it, or restores the repository as the call last saw it and reconciles [[9]]. A draft request therefore asks for the commit first.
- A last run is history: a failure stays on its row, with its time, until the app checks that guard again.
- A stopped check leaves no last run for each guard whose part of the output folder the CLI had emptied and for which it left no new report, an earlier run's included.
- A last run is kept on the computer that runs Spex and shown to every client of it. Another computer's Spex shows the approval and the check record alone until it runs its own check.
- On the desktop the CLI runs on the app's own runtime, so a binding's `node` commands do too, and Java and a binding's other commands are found by the environment the core passes to the CLI, which starts from the one the app took at launch [[app-shell-12](../packages/app-shell.md#app-shell-12)].
- A check the app runs and a check a player runs may use different runtimes and tools.
- A message can now be refused for a check at work, and a check for a turn at work.
- The line that names a waiting conversation is as complete as the core's knowledge of parked runs.
- The interface gains phrases in both languages ([DR-078](078-the-interface-speaks-the-readers-language.md)); results, reasons, progress lines and printed reports stay as the CLI writes them ([DR-079](079-the-core-speaks-the-homes-language.md)).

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
[11]: https://github.com/sublang-ai/spex/blob/cli-v9.0.0/CHANGELOG.md "Spex CLI 9.0.0 changelog"
[12]: https://github.com/sublang-ai/spex/blob/cli-v9.0.0/docs/guard-quickstart.md "Spex guard quickstart at CLI 9.0.0"
[13]: https://github.com/sublang-ai/playbook/blob/v21.0.0/reference/sdlc/code.md "Playbook CODE source"
[14]: https://github.com/sublang-ai/playbook/blob/v21.0.0/reference/sdlc/inspect.md "Playbook INSPECT source"
