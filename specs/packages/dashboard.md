<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# dashboard: Dashboard

## Intent

This spec defines the observable behavior, implementation constraints, and integration coverage of the Dashboard, the one cross-project surface carrying the intent ledger ([DR-035](../decisions/035-intent-ledger.md)): a two-band attention queue over a band of the sessions running unattended and per-project ledger groups.
It also owns the shared queued-intent standing presentation used by Up next, the attention all-clear, resolved delivery cards, and Captain home.
Every visible state derives from stored intents, the session record stream, review state and the target of any active recovery.
Forge data flows only through the forge adapter.
Integration coverage drives fixture intent rows, record streams, persisted store state, and stubbed forge adapters through the core and asserts the derived Dashboard state, so that attention bands, intent-state derivation, capture, sources, history paging, and empty states are verified end to end rather than per unit.

## External Behavior

### Attention Queue

#### dashboard-1

While at least one attention entry derives across the registered projects' intents and sessions [[dashboard-10](#dashboard-10)], the Dashboard shall display an attention queue as its topmost section, in two bands:

| Band | Entries |
| --- | --- |
| Interrupted | one entry per interrupted intent, leading with its interruption summary and metadata [[dashboard-5](#dashboard-5)], with actions matching the interruption [[dashboard-53](#dashboard-53)], the unacknowledged failure in the red chase tone ([DR-029](../decisions/029-session-history-home.md)) |
| Finished | one entry per finished intent awaiting a verdict, leading with the intent's title and showing its project, session, and the run's stats [[dashboard-35](#dashboard-35)] with review rounds foremost, its verdict controls beside it [[dashboard-56](#dashboard-56)] |

- A project's current conversation [[core-service-93](core-service.md#core-service-93)] serving no intent contributes question and failure stand-ins for conditions outside any intent's turn range and at most one unread-turn stand-in per session for a finished Boss turn later than its persisted last-viewed marker [[core-service-49](core-service.md#core-service-49)], with Interrupted stand-ins using the same summaries and actions as linked entries [[dashboard-5](#dashboard-5)] [[dashboard-53](#dashboard-53)] and Finished stand-ins leading with the Boss turn that opened their work rather than an answer sent since ([DR-119](../decisions/119-an-answer-continues-its-intent.md)).
- A Finished entry's title owns its row's slack, with the project name truncated at 10rem and whole in its title, the age hidden below 28rem and the project name hidden below 20rem ([DR-041](../decisions/041-chrome-that-fits.md)).

#### dashboard-5

While an Interrupted entry is displayed [[dashboard-1](#dashboard-1)], the Dashboard shall lead its card with a one- or two-line summary and keep its identifying facts visible at every width ([DR-264](../decisions/264-what-needs-attention.md)):

- A question shows the Captain's relay [[core-service-49](core-service.md#core-service-49)], falling back to the available next action [[dashboard-53](#dashboard-53)].
- A failure shows one plain sentence from the catalogue [[run-view-147](run-view.md#run-view-147)] for the run's own cause [[core-service-49](core-service.md#core-service-49)], or the available next action [[dashboard-53](#dashboard-53)] when the cause is unknown.
- The reason, project, known playbook command and relative time since onset [[core-service-49](core-service.md#core-service-49)] wrap as needed, with the absolute time in the age's tooltip.
- Neither raw question telemetry nor the opening request supplies the summary.
- Group the card's controls under the work title for assistive technology.
- Show the bounded work title [[core-service-49](core-service.md#core-service-49)] alongside the summary and in the card's accessible name, keeping that bound in announcements and tooltips.
- When no work title exists, use the session's untitled marker [[run-view-48](run-view.md#run-view-48)].

#### dashboard-7

While an Interrupted entry represents a parked run [[core-service-49](core-service.md#core-service-49)] available for session controls [[dashboard-53](#dashboard-53)], the Dashboard shall offer that run's actions directly on the card ([DR-263](../decisions/263-controls-for-a-parked-run.md)):

- a failure uses the session's equal-size button row, retry explanation, delivery notice when offered and recovery choices [[run-view-204](run-view.md#run-view-204)], in-place lists [[run-view-208](run-view.md#run-view-208)] and abandonment confirmation [[run-view-209](run-view.md#run-view-209)] for the matching run [[core-service-32](core-service.md#core-service-32)].
- a question, including one still pending after a reply failed outside the park, offers Reply at the composer [[dashboard-3](#dashboard-3)] and End run without recovery or investigation [[run-view-128](run-view.md#run-view-128)].
- both show what stays [[run-view-210](run-view.md#run-view-210)] and confirm End run inline [[run-view-211](run-view.md#run-view-211)] even without captured recoveries [[run-view-128](run-view.md#run-view-128)].

#### dashboard-13

When the user activates an Interrupted card's act [[dashboard-7](#dashboard-7)], the Dashboard shall perform the same operation as the corresponding session control, preserving the session's draft and naming the expected run where published so stale controls cannot affect another run [[core-service-98](core-service.md#core-service-98)] [[core-service-46](core-service.md#core-service-46)]:

| Act | Operation |
| --- | --- |
| Recovery | one named recovery command as the session's next turn, with no intent dispatch [[run-view-129](run-view.md#run-view-129)] [[core-service-98](core-service.md#core-service-98)] |
| Investigate | one advertised investigation command with no intent dispatch, opening the session to see the diagnosis [[run-view-205](run-view.md#run-view-205)] [[core-service-98](core-service.md#core-service-98)] |
| Reply | open the pending question with the composer focused [[dashboard-3](#dashboard-3)], sending nothing |
| End run after confirmation | one ending command for an unlinked run, or one dropped-intent close that must identify and end its parked run before recording the verdict [[run-view-112](run-view.md#run-view-112)] [[core-service-98](core-service.md#core-service-98)] [[core-service-46](core-service.md#core-service-46)] |

- the card uses the session controls' disabled and busy behavior, accepting no duplicate activation while a command is pending and showing any refusal on the card with its cause and the draft preserved [[run-view-130](run-view.md#run-view-130)].

#### dashboard-2

While the attention queue contains two or more entries, the Dashboard shall order the interrupted band entirely before the finished band, and order entries within each band longest waiting first, by the onset time of the condition each entry derives from.

#### dashboard-3

When the user activates an attention entry, the Dashboard shall open the entry's session at the first matching destination:

| Entry | Place | Focus lands on |
| --- | --- | --- |
| Interrupted — external writer | ownership explanation | the ownership notice [[run-view-125](run-view.md#run-view-125)] |
| Interrupted — uncertain turn | interrupted turn | Restore [[run-view-110](run-view.md#run-view-110)] |
| Interrupted — history the core cannot continue | the core's reason | the history notice [[run-view-33](run-view.md#run-view-33)] |
| Interrupted — question | the pending question bubble | the Boss composer, with the parked run's notice beside it where a run stands in that park [[run-view-128](run-view.md#run-view-128)] |
| Interrupted — failure, a run parked in failure | the failure record, drawn as its card [[run-view-147](run-view.md#run-view-147)] | the parked run's own controls [[run-view-128](run-view.md#run-view-128)] |
| Interrupted — failed reply with a pending question | the failure record, or the question on Reply [[dashboard-13](#dashboard-13)] | the Boss composer [[run-view-128](run-view.md#run-view-128)] |
| Interrupted — failure, no run parked | the failure record | the Boss composer [[run-view-135](run-view.md#run-view-135)] |
| Finished intent | the end of the intent's final turn | the delivery card's Confirm [[run-view-87](run-view.md#run-view-87)] |
| Session unread turn | the end of the finished turn | the end of the transcript |

#### dashboard-4

While an attention entry is displayed, when its clearing condition arrives, the Dashboard shall remove that entry without any user action on the Dashboard itself — and viewing alone never clears an intent entry:

| Entry | Clears on |
| --- | --- |
| Interrupted intent | its interruption resolving [[dashboard-10](#dashboard-10)], or a verdict closing the intent [[dashboard-56](#dashboard-56)], with End run on parked work taking the dropped verdict in the same act [[dashboard-13](#dashboard-13)], or the core temporarily setting aside that failure on accepting its recovery [[core-service-49](core-service.md#core-service-49)] |
| Finished intent | a verdict closing the intent [[dashboard-56](#dashboard-56)] |
| Session question | the runtime reporting the question gone — the parked machine leaving its park, or a state report carrying no pending question ([DR-085](../decisions/085-boss-talks-through-captain.md)) — or the parked run ending within a turn — End run on its card or notice [[dashboard-13](#dashboard-13)] [[run-view-112](run-view.md#run-view-112)] ([DR-073](../decisions/073-letting-go-ends-the-parked-run.md)); a Boss turn starting, a clarification among them, leaves it standing |
| Session failure | where a run stands parked in its failure state, that run leaving the state or its call being disposed within a turn, subject to the core's temporary recovery exception [[core-service-49](core-service.md#core-service-49)]; otherwise the next Boss turn starting in the session — and, either way, another conversation becoming the project's current one [[core-service-93](core-service.md#core-service-93)] ([DR-062](../decisions/062-ending-a-failed-workflow.md)) |
| Session unread turn | the session's persisted last-viewed marker advancing past the turn — the reader having that session in front of them [[run-view-134](run-view.md#run-view-134)], or Reviewed on its row [[dashboard-55](#dashboard-55)] |

- Resolving one entry removes no other entry, and viewing alone never clears an intent entry, whose verdict is owed regardless of reading.
- An act taken on a row hands focus on as its entry leaves: to the entry now at its place, else the last entry, else the all-clear's Start where one is available [[dashboard-59](#dashboard-59)] or the all-clear region otherwise, or to the project-filter empty note where hidden attention keeps the global all-clear from standing [[dashboard-32](#dashboard-32)] — never to the page body ([DR-010](../decisions/010-interface-craft.md) §6).
- When a new entry replaces the all-clear, focus moves from the all-clear or its Start control to the first visible entry or the project-filter empty note, leaving focus elsewhere undisturbed.

#### dashboard-53

While an attention entry is displayed [[dashboard-1](#dashboard-1)], the Dashboard shall identify the available actions, applying the first matching session condition and retaining independent ledger actions ([DR-066](../decisions/066-every-summons-has-a-door.md), [DR-264](../decisions/264-what-needs-attention.md)):

| Entry | Acts |
| --- | --- |
| Interrupted, external writer | ownership reason and a way to open the session [[dashboard-3](#dashboard-3)], with no session actions [[run-view-125](run-view.md#run-view-125)] |
| Interrupted, uncertain turn | open the session for Restore and, only where permitted, Discard [[run-view-110](run-view.md#run-view-110)] [[dashboard-3](#dashboard-3)], with no parked controls |
| Interrupted, history the core cannot continue | the core's reason [[run-view-33](run-view.md#run-view-33)] and a way to open the session [[dashboard-3](#dashboard-3)], with no session actions |
| Finished intent | verdict controls for the attributed work [[dashboard-56](#dashboard-56)] |
| Parked question or failure | direct controls [[dashboard-7](#dashboard-7)] and the words explaining their consequences, with activation still opening its session at the right place [[dashboard-3](#dashboard-3)] |
| Failure with no attributed park | an act line naming the message that continues its session, with activation focusing the composer [[dashboard-3](#dashboard-3)] |
| Any open intent with no attributed park | independent ledger verdict controls [[dashboard-56](#dashboard-56)], even when session actions are unavailable |
| Unread turn | Reviewed on the row [[dashboard-55](#dashboard-55)] |

- a button in the main row reads at most 14 English characters, its busy form included, and its translation fits the same control ([DR-041](../decisions/041-chrome-that-fits.md)).
- controls report a refusal with its cause on the row rather than disappearing on a prediction of acceptance, subject to the parked controls' explicit disabled states [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)].
- viewing alone never clears an intent entry [[dashboard-4](#dashboard-4)].
- a spec item naming an entry's clearing condition names the act that produces it [[dashboard-4](#dashboard-4)].

#### dashboard-55

While an unread-turn entry stands on the Dashboard [[dashboard-1](#dashboard-1)], the Dashboard shall carry a Reviewed control on its row that marks that entry's own turn as the session's last-viewed [[core-service-48](core-service.md#core-service-48)], reading "Reviewed", "Marking…" while it is in flight, and naming the session in its accessible name:

- the act needs no session to be open, live, continuable, or owned by this host, so an entry whose conversation this core could never continue clears from its row alone;
- a refusal reads "Couldn't mark it reviewed:" with the cause, and the entry stands [[dashboard-53](#dashboard-53)].

#### dashboard-56

While a Dashboard entry belongs to an open intent, the Dashboard shall offer Confirm for finished work [[dashboard-10](#dashboard-10)] and use the intent's own park [[core-service-49](core-service.md#core-service-49)] to determine how the reader can close it as dropped [[core-service-46](core-service.md#core-service-46)] ([DR-038](../decisions/038-history-is-done-work.md)):

| Work | Action |
| --- | --- |
| Finished with a parked run | End run with the same restrictions, retention line and inline confirmation as in the session [[run-view-87](run-view.md#run-view-87)], targeting the recorded run [[run-view-112](run-view.md#run-view-112)] |
| Interrupted with a parked run | the available parked controls or the reason they are unavailable [[dashboard-53](#dashboard-53)] |
| Finished without a parked run | Drop records the verdict on click |
| Interrupted without a parked run | Drop asks "Drop this work?" on the row first, offering Drop and Keep |

- a refused verdict leaves the intent open and reports its cause on the row [[dashboard-53](#dashboard-53)].

### Attention Badge

#### dashboard-9

The Dashboard shall publish an attention count equal to the number of entries in the attention queue, from the one ledger fold [[dashboard-10](#dashboard-10)] of the connected core, for consumers such as the sidebar's Dashboard badge and the desktop shell's dock badge ([DR-002](../decisions/002-desktop-app-architecture.md), [DR-246](../decisions/246-remove-groups-and-team-servers-from-the-clients.md)):

- When the queue changes, the published count updates to the new queue size.

### Running Band

#### dashboard-50

While a project's live session holds a turn in flight and no attention entry for its current work stands [[dashboard-1](#dashboard-1)], the Dashboard shall list that session in a Running band between the attention queue and the project groups, one row per session in the projects' fixed sidebar order:

| Row part | Content |
| --- | --- |
| Project | the session's project name |
| Title | the Boss turn that opened the work it is doing [[core-service-32](core-service.md#core-service-32)] — never an answer to a question the run asked ([DR-119](../decisions/119-an-answer-continues-its-intent.md)) — and a plain stand-in while it has held no turn |
| Doing | its human-readable engagement state label in the Now band's vocabulary [[dashboard-28](#dashboard-28)] — "deciding" or "running" while a turn is active with no leaf state — with the running player named beside it and the turn's elapsed span |

- activating a row opens that session;
- an attention entry for the current work takes its row out of the band, the summons standing in the queue instead [[dashboard-1](#dashboard-1)] — a session whose runtime waits on a live tool approval raises no ledger entry, that request standing only in the approval inbox [[approvals-5](approvals.md#approvals-5)], nor does historical permission telemetry raise one [[dashboard-54](#dashboard-54)], so it keeps its row, and the turn ending takes it out too [[dashboard-4](#dashboard-4)]; an older intent awaiting its verdict keeps its attention entry without hiding the newer running intent ([DR-077](../decisions/077-up-next-is-a-committed-queue.md));
- the project filter hides the other projects' rows, changing nothing derived [[dashboard-32](#dashboard-32)];
- the band keeps its place while empty, carrying its note there [[dashboard-8](#dashboard-8)].

### Project Groups

#### dashboard-26

While projects are registered, the Dashboard shall display one ledger group per project below the attention queue and its Running band [[dashboard-50](#dashboard-50)], in the projects' fixed sidebar order, each group carrying four bands in order: History [[dashboard-27](#dashboard-27)], Now [[dashboard-28](#dashboard-28)], Up next [[dashboard-29](#dashboard-29)], and Sources [[dashboard-20](#dashboard-20)].

#### dashboard-45

When the reader activates a Dashboard project group's disclosure control, the Dashboard shall fold that group's four bands to its header or unfold them, remembering the state for that project across launches as app preference ([DR-030](../decisions/030-workspace-chrome.md)):

| Most severe attention entry | Mark tone | Accessible description |
| --- | --- | --- |
| failure | red failure | "A session failed" |
| question | amber needs-you | "A session is waiting for your reply" |
| finish | amber needs-you | "A session is waiting for your verdict" |
| review | amber needs-you | "A session has an unread turn" |

- the control reads "Collapse ⟨project⟩" while expanded and "Expand ⟨project⟩" while collapsed, exposes its state accessibly, and remains in the header whose heading is named only for the project;
- the collapsed header carries no band content or summary, but whenever that project contributes an entry to the attention queue [[dashboard-1](#dashboard-1)] it keeps the most severe mark in the table's order and words, so the fold never hides or misnames a duty;
- a project with no remembered state starts expanded; each project's state is independent, and only that project's disclosure control changes it — arriving or changing work never moves the fold;
- the disclosure belongs to the cross-project Dashboard alone: the same ledger group in the project's Overview always draws all four bands [[dashboard-26](#dashboard-26)].

#### dashboard-27

Where a project has done work — intents closed after a turn of theirs ended finished, and finished intent records in its specs tree [[dashboard-24](#dashboard-24)] — the group's History band shall list it as one timeline newest first, every loaded row inside a frame eight rows tall by default that scrolls when the rows exceed it, with an "Older…" control at the end of the scrolled list that fetches the next intent page ([DR-038](../decisions/038-history-is-done-work.md)):

| Row | Rendering |
| --- | --- |
| an intent closed done | a check before its title |
| an intent closed done whose source labels include a bug label | its title struck through under a red "bug" tag, no check |
| an intent closed dropped | a quiet "dropped" tag, the row dimmed, never struck |
| a finished record | a check before its record row [[dashboard-40](#dashboard-40)]; a "superseded" tag after the title, the row dimmed and no check, where the status classifies so |

- an intent closed before any turn of it ended finished never lists — it left the queue without a trace;
- an intent row carries a remove control — named "Remove ⟨title⟩ from history", revealed on hover and on focus within the row, reachable by Tab regardless — which asks the inline confirm in the row's place, "Remove this intent from history?" with Remove and Keep ([DR-010](../decisions/010-interface-craft.md) §4): Keep and Escape back out to the control, Remove retires the intent from the ledger [[core-service-79](core-service.md#core-service-79)] so the row leaves at once and focus lands on the next intent row's control, or on the band where none follows ([DR-010](../decisions/010-interface-craft.md) §6);
- a record row carries no such control — a file in the specs tree is not the ledger's to remove;
- a finished record already named by a closed intent's provenance lists once, as that intent;
- a record orders by the date its status line carries ("Done (2026-09-02)"), else by its last change — the last commit touching its file, else the file's modification time [[spec-view-14](spec-view.md#spec-view-14)]; an intent by its close time; and each row shows that time as an age with the absolute moment in its tooltip;
- every row is one frame unit tall, so the frame's rows fill it exactly and the group's height never grows past it, however many pages load;
- where the rows and the control exceed the frame, its cut edges are drawn and the frame itself takes keyboard focus, so it scrolls by keyboard as well as by tabbing through its rows to the control;
- the frame's bottom edge carries the house's grip turned horizontal ([DR-030](../decisions/030-workspace-chrome.md)) — dragged, or moved a row per arrow key while focused, it sets the frame between four and twenty-four rows, a double-click restores the eight, and the height is remembered for this project's group across launches;
- the grip stands only while the rows and the control exceed the frame — a frame they fit has nothing to page through, so it takes their height and shows no edge to pull;
- the control stands only while unfetched rows wait, and reads "Loading…" while a page is in flight.

#### dashboard-28

While the project has a current conversation [[core-service-93](core-service.md#core-service-93)], the group's Now band shall show that session's status mark, its active playbook once a run draws one (nothing in its place before), human-readable engagement state label — tinted by the state's tone, with the raw state id in the tooltip, reading "deciding" or "running" rather than "idle" while a turn is active with no leaf state [[run-view-59](run-view.md#run-view-59)] ([DR-010](../decisions/010-interface-craft.md) §2) — and the session's start as an age ("started 3m ago") with the absolute moment in its tooltip, together with the open intent the session serves, or, for a session serving no intent, the turn that opened the work it is doing [[core-service-32](core-service.md#core-service-32)] — never an answer to a question the run asked ([DR-119](../decisions/119-an-answer-continues-its-intent.md)):

- the band updates as session records arrive, without a manual refresh, using the most recently active eligible conversation when none is live [[core-service-93](core-service.md#core-service-93)].
- sessions assigned to another runtime are excluded even while live, and the non-live fallback excludes external writers, following the core's current-conversation selection [[core-service-93](core-service.md#core-service-93)].
- the served intent carries the action or explanation its state permits [[dashboard-41](#dashboard-41)].
- a current conversation awaiting recovery reads “interrupted” [[run-view-110](run-view.md#run-view-110)].
- the text owns the row's slack; in a row narrower than 28rem the start age hides, the playbook name too below 20rem, the mark and the state label staying ([DR-041](../decisions/041-chrome-that-fits.md)).
- while the project has no current conversation, the band stays quiet with its empty-state note [[dashboard-8](#dashboard-8)] ([DR-051](../decisions/051-runtime-held-for-a-turn.md)).

#### dashboard-69

When the reader activates the Now session row [[dashboard-28](#dashboard-28)], the Dashboard shall open that conversation, applying the same focus precedence as an Interrupted card [[dashboard-3](#dashboard-3)] for ownership, an uncertain turn or history-only access.

#### dashboard-41

While the Now band shows the open intent the session serves [[dashboard-28](#dashboard-28)], the band shall present the action or explanation appropriate to any run parked within that intent's turns [[core-service-46](core-service.md#core-service-46)]:

| State | Act |
| --- | --- |
| Parked, with an external writer, uncertain turn or history-only access | the first applicable restriction or recovery guidance [[dashboard-53](#dashboard-53)], opening the session [[dashboard-69](#dashboard-69)], without Drop or End run |
| Parked, with session controls available | End run with the same retained-work line [[run-view-210](run-view.md#run-view-210)], confirmation [[run-view-211](run-view.md#run-view-211)] and single close as on the card [[dashboard-13](#dashboard-13)] |
| No attributed park, even without session actions | Drop as a ledger verdict after inline confirmation, with Keep cancelling and an active turn continuing [[core-service-46](core-service.md#core-service-46)] |

- the outcome announces in a status line lasting six seconds, with a refusal's reason retained and focus returning to the control or to the session row once the control leaves with the intent ([DR-010](../decisions/010-interface-craft.md) §6).
- the dropped intent lists in History once the turn it was dropped from ends finished [[dashboard-27](#dashboard-27)].

#### dashboard-29

The group's Up next band shall list the project's queued intents oldest first, every row carrying a neutral `Queued` tag, with the core-published oldest queued intent [[core-service-107](core-service.md#core-service-107)] emphasized as the project's next and rendering its scheduling standing [[dashboard-59](#dashboard-59)], followed by an inline add row whose one Queue action captures a new queued intent ([DR-077](../decisions/077-up-next-is-a-committed-queue.md)):

- the next row carries Start only where its standing makes manual dispatch available, and otherwise carries the standing phrase with no Start; every later row carries only its `Queued` tag, since age says it is later, and a row may be started directly from its menu ([DR-103](../decisions/103-the-home-and-its-groups.md));
- a row assigned to another runtime [[core-service-107](core-service.md#core-service-107)] carries "Runs on <label>" in place of any standing, no Start, and a menu offering only its provenance action, or no menu where it has none ([DR-134](../decisions/134-execution-ownership.md));
- the visible Start and Queue labels stay short while Start's accessible name identifies its intent and project and Queue's identifies its destination project ([DR-041](../decisions/041-chrome-that-fits.md));
- the title and standing share the row's sole shrinkable text region and one line at and above the `@md` container step, each truncating with its full text in its title; below `@md` the standing takes its own line within that region, while the grip, `Queued` mark, available Start, and row menu remain visible ([DR-041](../decisions/041-chrome-that-fits.md));
- the add field is one row while empty, soft-wraps and grows with its text to the smaller of eight lines and two fifths of the viewport, then scrolls with no native resize grip; Queue and Enter take the same capture of a nonblank draft or at least one ready attachment, preserving the exact text and ordered files [[run-view-158](run-view.md#run-view-158)], Shift+Enter inserts a line, and no Start stands beside Queue ([DR-041](../decisions/041-chrome-that-fits.md));
- the queue has no order of its own to change: no grip, no drag, no move control, so an intent captured on another device lands at its place by age on the next sync;
- each row's actions live in a ⋯ menu that follows the house popover idiom ([DR-010](../decisions/010-interface-craft.md) §6) — focus moves into it on open and returns to the trigger on close, Escape and an outside click close it, at most one row menu is open — offering Start, Edit, Remove, and, for a sourced intent, a provenance action named after what it opens: "Issue #N" or "PR #N" opening the page, the record row [[dashboard-40](#dashboard-40)] opening the record, "Session" opening the capturing session;
- Attachment-only titles use the selected filenames; capture and edit use the shared file composer, and staging and Undo preserve the ordered selected files [[run-view-158](run-view.md#run-view-158)].
- Remove acts on the click with no confirmation and leaves no history ([DR-038](../decisions/038-history-is-done-work.md)), then a status line — "Removed “⟨title⟩” — Undo", lasting six seconds beyond the last moment its control holds focus, which it takes from a keyboard-driven removal alone — re-queues the same text and provenance with its capture time kept, so it lands at its place by age; a pointer removal leaves the pointer where it is, so the line lapses on schedule and never stands as a prompt.

#### dashboard-59

The shared queued-intent presentation shall map each core-published scheduling standing [[core-service-107](core-service.md#core-service-107)] to the exact phrase and Start availability in this table ([DR-077](../decisions/077-up-next-is-a-committed-queue.md)):

| Published standing | Phrase | Start |
| --- | --- | --- |
| `after-current-work` | `after current work` | absent |
| `question-park` | `waiting — your reply` | absent |
| `failure-park` | `waiting — current work failed`, followed by the full catalogue cause sentence when known [[run-view-147](run-view.md#run-view-147)] | absent |
| `failed` | `waiting — previous work failed`, followed by the full catalogue cause sentence when known [[run-view-147](run-view.md#run-view-147)] | available |
| `stopped` | `waiting — previous work stopped` | available |
| `manual-ready` | none | available |

- `waiting` marks an automatic handoff held rather than the absence of every possible act: where Start is present it is the explicit way to proceed, and where Start is absent the named current prerequisite resolves elsewhere.
- the scheduling standing is presentation on a `Queued` row, not another intent lifecycle state.
- available Start uses the same current conversation as Now, staging into its composer even across an uncertain recovery boundary and creating no session or turn until submission is admitted [[run-view-86](run-view.md#run-view-86)].

### Record Rows

#### dashboard-40

Where a band or menu of the Dashboard lists a spec record, the row shall present as the one record row — the record's identifier as the chip the Specs outline's package rows wear [[spec-view-2](spec-view.md#spec-view-2)], its title truncated to one line, a hover background and a pointer over the whole row, named as an opener ("Open IR-N") — and activating it opens that record in the project's Specs surface's records reader [[spec-view-7](spec-view.md#spec-view-7)] with the row's surface, the Dashboard or the project's Overview, as the reader's origin [[spec-view-57](spec-view.md#spec-view-57)]:

- the brand-coloured underline link stays reserved for what leaves the app — an issue or pull-request page [[dashboard-6](#dashboard-6)] — so a record, which opens in place, never wears it ([DR-013](../decisions/013-sublang-brand.md));
- the origin's control is the row itself, except where the row leaves the surface with its activation: a row menu's record item names the menu's trigger, and an Open records row names the Sources band's summary line, since the band comes back on its first tab with that row no longer drawn [[dashboard-20](#dashboard-20)].

### Capture

#### dashboard-30

Where a Sources row names an issue, pull request or open intent record, the row shall derive its intent action from the project's ledger [[core-service-49](core-service.md#core-service-49)] ([DR-038](../decisions/038-history-is-done-work.md), [DR-077](../decisions/077-up-next-is-a-committed-queue.md)):

- until the ledger has reported that project on this connection, including while `reading` names it, the source stays accessible without Queue or an intent state;
- an open intent sourced from that artifact replaces Queue with its derived state until it closes;
- only a reading showing no such intent offers Queue as the sole intent action, capturing a queued intent with the source's URL and labels as provenance and the editable seed below.

| Source | First line |
| --- | --- |
| Issue #N | `/dev Address #N: <title>` |
| Pull request #N | `Review PR #N: <title>` |
| Intent record IR-N | `Resume IR-<N>: <title>` |

- an issue seed dispatches `/dev` with the issue, so the playbooks branch, code, open the pull request, and merge ([DR-059](../decisions/059-issue-delivery-through-dev.md)); it carries no delivery instructions;
- issue and pull-request seeds end with the canonical source URL on its own line, separated from an issue's first line by a blank line.

#### dashboard-31

When an intent is captured from any Dashboard Queue gesture, the Up next band shall reveal the new row with its neutral `Queued` mark [[dashboard-29](#dashboard-29)] and briefly highlight it where it landed, rendering the core-published scheduling standing [[core-service-107](core-service.md#core-service-107)] through the shared presentation [[dashboard-59](#dashboard-59)] only when capture makes that row next, without dispatching it.

### Sources

#### dashboard-20

While a project group renders, the group's Sources band shall present three tabs — Issues [[dashboard-6](#dashboard-6)], PRs [[dashboard-6](#dashboard-6)], and Open records [[dashboard-24](#dashboard-24)], each paginated in place — under a one-line summary of the issue, pull-request, and open-record counts with the age of the data, which folds the band to itself and unfolds it again:

- the band stands unfolded wherever a group first draws it, so the tabs are read rather than discovered, and a fold is the project's own — kept while the app runs, never on disk, and the same one the Dashboard's group and the project's Overview [[dashboard-26](#dashboard-26)] read;
- issue and pull-request rows carry their forge labels as tags, which yield with the row [[forge-work-lists-1](forge-work-lists.md#forge-work-lists-1)];
- while GitHub is not connected — no binding, or the adapter not ready — the summary says so in place of the issue and pull-request counts, so zero never reads as an empty tracker; while the project's forge state has not been read yet, the summary and the guidance read as loading, never as not connected;
- folding, switching tabs, and paging are visibility-only and change no ledger state.

#### dashboard-6

Where a project is bound to a forge repository and the forge adapter ([DR-006](../decisions/006-projects-and-forge.md)) reports ready, the group's Sources band shall carry the project's open issues and open pull requests in the one selection and representation the Repo tab shares [[forge-work-lists-1](forge-work-lists.md#forge-work-lists-1)]:

- each row shows its title and number, and activating the title opens its canonical forge URL in the external browser;
- the band shows the age of its data and refreshes when the user triggers a manual refresh [[dashboard-14](#dashboard-14)].

#### dashboard-24

Where a project's `specs/` tree lists intent records [[spec-view-14](spec-view.md#spec-view-14)], the group's Sources band shall carry the project's open records — an intent record is work to finish, not spec law ([DR-027](../decisions/027-linked-views-contract.md)) — listing only records the records read classifies as open [[spec-view-14](spec-view.md#spec-view-14)] ([DR-038](../decisions/038-history-is-done-work.md)):

- each row is the record row [[dashboard-40](#dashboard-40)];
- a record classified finished does not list here — it lists in History [[dashboard-27](#dashboard-27)] — so every record lands in exactly one band;
- a project whose tree lists no open records counts zero open records in the collapsed line.

### Project Filter

#### dashboard-32

When the user selects a project filter, the Dashboard shall show only that project's attention entries and ledger group until the filter is cleared, as pure visibility in the linked-views ghost grammar ([DR-027](../decisions/027-linked-views-contract.md)):

- no derived state or persisted data changes, and the published attention count [[dashboard-9](#dashboard-9)] stays the unfiltered queue's size.
- filtering preserves the reading states [[dashboard-8](#dashboard-8)] and the globally named next.
  Once the ledger is complete, the all-clear keeps its cross-project scope where no attention entry exists anywhere, and the project-named quiet note stands with no queued head or Start where only other projects hold entries.

#### dashboard-61

While the active project filter names no registered project, the Dashboard shall expose and apply All projects before deriving its visible attention entries, Running rows [[dashboard-50](#dashboard-50)], or ledger groups, and retain that normalized choice so a project later returning does not silently restore the stale filter [[dashboard-32](#dashboard-32)].

### Empty States

#### dashboard-8

While a Dashboard section or band has no content, the Dashboard shall display guidance in place of that content, and shall not render it blank:

| Section | Empty condition | Guidance |
| --- | --- | --- |
| Attention queue | no entry in the unfiltered queue, with every project read | all-clear copy naming the globally next queue head — first by sidebar order — and mirroring its scheduling standing [[dashboard-59](#dashboard-59)], with Start only where manual dispatch is available and its accessible name identifying the intent and project; or plain all-clear copy when no queued head exists |
| Attention queue | the selected project's visible slice has no entry while the unfiltered queue does [[dashboard-32](#dashboard-32)] | a focusable quiet note, `Nothing in ⟨project⟩ needs attention.`, with no queued head or Start |
| Running | no live session holds a turn in flight unattended by the queue [[dashboard-50](#dashboard-50)] | a quiet note that nothing is running |
| Project groups | first project list still unknown | “Loading…” |
| Project groups | the core reports no registered project | the key phrase `No projects yet · Add a project`, "Add a project" a link opening Projects ([DR-069](../decisions/069-key-phrases-not-sentences.md), [DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)) |
| History | no done work, once the first history page has answered, and no finished conversation serving no intent | a note that nothing is done here yet — "Loading…" until then |
| History | no done work, once the first history page has answered, while the project holds a finished conversation serving no intent — a session whose last turn ended [[core-service-32](core-service.md#core-service-32)] with no open intent bound to it [[dashboard-33](#dashboard-33)] | the key phrase `Nothing done here yet · finished conversations are in the sidebar; work queued as an intent lands here` ([DR-069](../decisions/069-key-phrases-not-sentences.md)) — "Loading…" until then |
| Now | no current conversation [[core-service-93](core-service.md#core-service-93)] | a quiet idle note |
| Up next | no queued intent | the inline add row [[dashboard-29](#dashboard-29)] with capture guidance |
| Sources | no forge binding, or forge adapter not ready | the GitHub setup guidance naming the unmet condition [[projects-7](projects.md#projects-7)] in place ([DR-006](../decisions/006-projects-and-forge.md)) |

- History, Now and Up next show a quiet loading note for every project until the ledger answers, then for each project it names in `reading` [[core-service-49](core-service.md#core-service-49)];
- until that reply and while any project remains unread, available entries stay visible, with loading in place of empty attention and Running messages, the global all-clear and its next action, even under a filter [[dashboard-32](#dashboard-32)];
- a failed ledger read takes precedence over loading and empty states.
  The failure strip with Retry stands alone in the attention section and Up next names the failure with a Retry of its own.

### No Takeover

#### dashboard-21

While no project is registered, the Dashboard shall still render the attention queue and the projects area with their empty-state guidance [[dashboard-8](#dashboard-8)] and shall not replace the surface with a welcome takeover; first-run onboarding belongs to the Captain home as the single onboarding narrative ([DR-010](../decisions/010-interface-craft.md) §1).

### Surface Fit

#### dashboard-47

The Dashboard shall scroll its queue and its groups inside its own box, which fills the surface it is given and never grows past it, however many projects are registered ([DR-041](../decisions/041-chrome-that-fits.md)):

- that box and the History frame [[dashboard-27](#dashboard-27)] inside it are positioned boxes, so the screen-reader marks their rows carry are contained by the box they scroll in rather than being carried by the page;
- the group carries the same boxes wherever it is drawn [[dashboard-26](#dashboard-26)].

## Internal Behavior

### Ledger Derivation

#### dashboard-10

Where the core derives ledger and attention state, the derivation shall be one deterministic fold over the stored intent rows, the session record stream, the persisted last-viewed turn markers and the core's active recovery target [[core-service-98](core-service.md#core-service-98)] [[core-service-49](core-service.md#core-service-49)], with no stored state column: identical inputs yield identical derived states and an identical attention set, independent of record arrival order, and every consumer reads this one fold.

Each intent's state derives exactly as follows, over its turn range [[dashboard-33](#dashboard-33)]:

| State | Holds while |
| --- | --- |
| Queued | not closed and not bound: never dispatched, or released [[dashboard-34](#dashboard-34)] |
| Working | bound, with an active attributed turn or an accepted recovery of its failed run [[core-service-49](core-service.md#core-service-49)] |
| Interrupted — question | bound, not closed, captain telemetry in its range reported a pending Boss question — `playbook.fsm.state` reaching `awaitBossReply`, or a report carrying pending questions under any state — with no later report of it gone: the parked machine leaving its park, a report carrying none, or the parked run's disposal within a turn; another machine's state report, the Captain's own included, leaves the question standing, and so does a later Boss turn starting, a clarification among them ([DR-085](../decisions/085-boss-talks-through-captain.md)); a restore re-stating a run the stream already showed waiting raises no question of its own turn for it, the question keeping its onset and its turn [[core-service-82](core-service.md#core-service-82)] |
| Interrupted — failure | bound, not closed, a failure lies in its range — a `runtime_error` record, one naming no turn lying in the turn open when it was recorded and in no turn's range where none was [[core-service-49](core-service.md#core-service-49)]; a turn whose engagement settled failed, a run of that session moving into its failure state within a turn that then ended finished, its onset that move, though never within a turn a stop ended, a restore's report being the stop of the turn it reports [[core-service-82](core-service.md#core-service-82)]; or a restore moving a run into its failure state, though not one bringing back a run the stream already showed parked there [[core-service-82](core-service.md#core-service-82)] — and the failure still stands, subject only to targeted recovery suppression [[core-service-49](core-service.md#core-service-49)]: while a run of that session that moved into its failure state in a turn of its range — or that a restore in such a turn first showed parked there [[core-service-82](core-service.md#core-service-82)], a move naming no turn lying, as a `runtime_error` naming none does, in the turn open when it was recorded and in no turn's range where none was — stays parked there, the entry stands until that run leaves the state or its call is disposed within a turn, and otherwise the Boss's next turn acknowledges it; the cause the entry carries is the one the runtime emitted beside that run's own failure [[core-service-49](core-service.md#core-service-49)]; a verdict clears it either way ([DR-062](../decisions/062-ending-a-failed-workflow.md)) |
| Finished | bound, not closed, not interrupted, no turn in its range active, and a turn in its range ended finished — a restore's report counting as the stop it reports [[core-service-82](core-service.md#core-service-82)], and an aborted follow-up not unseating a standing finish |
| Done / Dropped | its close verdict is recorded, done requiring a Finished intent and dropped legal on any open one |

- an intent a remove act retired [[core-service-79](core-service.md#core-service-79)] is absent from every state above: no History row, no source artifact held, no attention entry, and no band lists it ([DR-038](../decisions/038-history-is-done-work.md));
- the fold produces no attention entry from records with `hidden` visibility ([DR-003](../decisions/003-runtime-reuse.md));
- an intent or a session assigned to another runtime [[core-service-49](core-service.md#core-service-49)] enters no band and no badge, its state still deriving for History and the queue ([DR-134](../decisions/134-execution-ownership.md));
- where several rows hold at once, the fold ranks failure, then working, then question, then finished, except that a different run's pending question still requires attention during recovery [[core-service-49](core-service.md#core-service-49)];
- a consumer reading the fold over the protocol applies replies in request order — an older read's reply landing after a newer one's is discarded — so a stale fold never overwrites a fresh one.

#### dashboard-18

When the core publishes a ledger reading [[core-service-49](core-service.md#core-service-49)], the Dashboard shall reflect the core's recovery decision in each affected entry ([DR-264](../decisions/264-what-needs-attention.md)):

- Use the intent state, set of failures and onset times in that reading at acceptance, on refusal, during investigation and at settlement.
- While a failure is set aside, show the session in Running [[dashboard-50](#dashboard-50)] absent another interruption and count only the remaining attention entries [[dashboard-9](#dashboard-9)].

#### dashboard-54

Where the fold derives attention entries [[dashboard-10](#dashboard-10)], it shall derive exactly the kinds below and no other, and shall derive none from a project whose stored state refuses a verdict or a preference write [[core-service-86](core-service.md#core-service-86)] ([DR-066](../decisions/066-every-summons-has-a-door.md), [DR-098](../decisions/098-live-tool-approvals.md)):

| Band | Kinds |
| --- | --- |
| Interrupted | question, failure |
| Finished | finish, review |

- a record assigned to another runtime raises none of them [[core-service-49](core-service.md#core-service-49)] ([DR-134](../decisions/134-execution-ownership.md));

- historical permission telemetry raises no ledger entry and stands in the player's pane [[run-view-136](run-view.md#run-view-136)], while live requests appear only in the approval inbox [[approvals-5](approvals.md#approvals-5)] and never as a ledger entry;
- a project whose acts are refused raises nothing: its conditions stand as storage diagnostics, where the repair is, exactly as a session whose project holds no local binding already does.

#### dashboard-33

Where turns attribute to intents, an intent's turn range shall run from its dispatch turn, inclusive, up to but not including the next turn in that session that is another intent's dispatch turn:

- the newest open dispatched intent owns subsequent turns in its session, so a follow-up Boss turn returns it to Working while elder intents keep their own outcomes;
- an intent is bound while its dispatch turn has started and stands unreleased [[dashboard-34](#dashboard-34)].

#### dashboard-34

While an intent's dispatch turn ended aborted, or its session stopped before the dispatch turn finished, the fold shall derive that intent released — Queued again — with nothing written:

- the dispatch stamps remain as history, and a later dispatch re-writes them;
- the row keeps its place by age, and its text is editable again.

#### dashboard-35

Where an intent's attention entry carries run stats, the fold shall compute them from the intent's turn range [[dashboard-33](#dashboard-33)] alone: review rounds as the count of player prompts whose stored role stamp is reviewer ([DR-032](../decisions/032-session-players.md)), the turn count of the range, and the elapsed time from dispatch to the range's last turn end:

- review rounds are omitted when zero.

#### dashboard-11

When the core restarts with the same persisted intents, record history and review state, the fold shall reproduce the settled intent states and attention set without carrying over any in-flight recovery exception [[core-service-49](core-service.md#core-service-49)].

### Data Sources

#### dashboard-12

Where Dashboard state is assembled, the dashboard read model shall source live-session state from the in-process record bus and the active control from the core [[core-service-98](core-service.md#core-service-98)], and durable state — intent rows, closed-intent history, review markers — from the app store ([DR-036](../decisions/036-file-state-store.md)):

- It does not query the embedded runtime directly, and it does not reach a forge except through the forge adapter ([DR-006](../decisions/006-projects-and-forge.md)).

### Forge List Caching

#### dashboard-14

Where the Sources band's issue and pull-request tabs are served, the dashboard read model shall serve them from a per-project cache persisted in the app store and refreshed through the forge adapter ([DR-006](../decisions/006-projects-and-forge.md)):

- While the Dashboard is displayed, a cache entry older than 10 minutes triggers a background refresh; a fresher entry triggers no adapter call.
- The served lists carry the moment they were fetched, so the Sources summary's age [[dashboard-20](#dashboard-20)] is the data's own on every client, never the client's read.
- When the user triggers a manual refresh, the read model calls the forge adapter regardless of cache age.
- When an adapter call fails, the read model retains the last cached entries and surfaces the failure together with the data age; it does not clear cached lists on failure.

## Verification

### Attention Coverage

#### dashboard-15

Where fixture projects hold interrupted and finished work, when the integration suite renders the Dashboard, it shall verify these cases:

| Case | Expected result |
| --- | --- |
| Linked and stand-in entries | questions and failures precede finished intents and unread turns [[dashboard-1](#dashboard-1)], longest waiting first in each band [[dashboard-2](#dashboard-2)], with each row naming its acts [[dashboard-53](#dashboard-53)] |
| Pending question and failed run | the question leads with the Captain's relay [[dashboard-5](#dashboard-5)] and opens at the question [[dashboard-3](#dashboard-3)], the failure with its catalogue cause, both with project, known command, reason and waiting time [[dashboard-5](#dashboard-5)] and the applicable controls [[dashboard-7](#dashboard-7)] |
| Missing relay or cause, multiline request over 80 code points | the available act leads and the bounded first title line is visible and in the accessible name, with the same bound in tooltips and announcements [[dashboard-5](#dashboard-5)] |
| No opening work title | the untitled marker replaces the title on the card and in its accessible name [[dashboard-5](#dashboard-5)] |
| Same project, command and cause, different work | the visible titles and accessible names distinguish the two requests [[dashboard-5](#dashboard-5)] |
| Parked failure after a cut-off retry | the card names Restore and only permitted Discard, opens at Restore and offers neither parked controls nor Drop [[dashboard-53](#dashboard-53)] [[dashboard-3](#dashboard-3)] [[dashboard-56](#dashboard-56)] |
| External writer over a park, even with an uncertain turn | the ownership explanation replaces session actions and receives focus on open, with no Drop [[dashboard-53](#dashboard-53)] [[dashboard-3](#dashboard-3)] [[dashboard-56](#dashboard-56)] |
| Linked parked question or failure in history the core cannot continue | the card gives the core's reason and opens at the history notice, with neither session actions nor Drop [[dashboard-53](#dashboard-53)] [[dashboard-3](#dashboard-3)] [[dashboard-56](#dashboard-56)] |
| Interrupted intent with no attributed park under an external writer, uncertainty or history-only access | the card retains ledger-only Drop with inline confirmation despite unavailable session actions [[dashboard-53](#dashboard-53)] [[dashboard-56](#dashboard-56)] |
| A reply fails while a question remains parked | the failure keeps its cause, Reply opens the question and End run targets that park, with no plain Drop [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)] |
| Finished work with a stopped follow-up | Confirm stays available. End run replaces Drop, explains what stays and asks first. Keep sends nothing, an unavailable ending shows its reason and a confirmed ending targets that run [[dashboard-56](#dashboard-56)] |
| A later error while a stopped run still belongs to this intent | End run targets the stopped run, with no plain Drop or controls borrowed from a different run [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)] |
| Linked failure with a ready delivery close | only a matching offer explains that the IDE cannot close as delivered and End run drops the linked intent, with no delivery button [[dashboard-7](#dashboard-7)] |
| Parked failure without captured controls | End run remains available with its retention line and confirmation, and an unavailable ending reports its refusal on the card [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)] |
| Reviewer-stamped prompts | the finished entry's review rounds equal the stamped count [[dashboard-35](#dashboard-35)] |
| Recorded permission, project refusing writes or hidden record | no entry [[dashboard-54](#dashboard-54)] [[dashboard-10](#dashboard-10)] |
| Session working beside an earlier delivery | Running shows its project, title and state and opens its session, with Confirm retained for the delivery [[dashboard-50](#dashboard-50)] |
| Missing or stale transcript | the session summary determines activity and a standing question or failure keeps the session out of Running [[dashboard-50](#dashboard-50)] |
| Project filter | the four-band groups follow sidebar order [[dashboard-26](#dashboard-26)] and filtering limits entries, running rows and groups without changing the published count [[dashboard-32](#dashboard-32)] [[dashboard-50](#dashboard-50)] |

#### dashboard-16

When the integration suite drives the Dashboard's attention entries through resolution, it shall verify each outcome and the published count after every change [[dashboard-9](#dashboard-9)]:

- a reply or clarification leaves a question standing until the runtime reports it gone [[dashboard-4](#dashboard-4)].
- Reviewed clears just the unread turn without opening its session, or reports a refusal on the row and keeps the entry [[dashboard-55](#dashboard-55)] [[dashboard-4](#dashboard-4)].
- a finished verdict moves focus to the next available entry, then to the all-clear's Start or region according to availability, or to the filtered empty note when another project's entries remain [[dashboard-4](#dashboard-4)] [[dashboard-32](#dashboard-32)] [[dashboard-59](#dashboard-59)].
- after End run clears a standalone question, an unread turn replacing the all-clear receives focus unless the reader has moved it elsewhere [[dashboard-4](#dashboard-4)].
- confirmed End run on linked work sends one close and unparked work keeps Drop [[dashboard-13](#dashboard-13)] [[dashboard-56](#dashboard-56)]. A refusal keeps the entry with its cause [[dashboard-13](#dashboard-13)] [[dashboard-56](#dashboard-56)] and a refused ending returns focus to End run [[dashboard-7](#dashboard-7)] [[dashboard-56](#dashboard-56)].
- an ordinary Boss turn acknowledges an unparked failure and leaves a parked failure standing until its run leaves failure or is disposed within a turn [[dashboard-10](#dashboard-10)] [[dashboard-4](#dashboard-4)].
- Retry and Investigate on a card each send exactly one command of their own kind with the advertised action and expected run identity and no intent dispatch [[dashboard-13](#dashboard-13)].
- accepted recovery sets aside only its target failure, retaining another run's interruption [[dashboard-18](#dashboard-18)]. Settlement restores a surviving failure with its original age [[dashboard-18](#dashboard-18)] [[dashboard-5](#dashboard-5)]. Investigation and refused recovery leave attention intact [[dashboard-18](#dashboard-18)].

#### dashboard-17

Where fixture intent rows, records, and review state are persisted to the app store, when the fold is re-run from persisted state alone, as after a core restart, the test suite shall assert that the fold reads the store and the record bus [[dashboard-12](#dashboard-12)] and reproduces the settled intent states and attention set without carrying live recovery across restart [[dashboard-11](#dashboard-11)].

#### dashboard-62

Where the displayed Dashboard is filtered to one project while another project retains an attention entry, live Running row, and ledger group, when the filtered project leaves the registered project list, the test suite shall assert that the filter reads All projects in that same render, the remaining project's entry, Running row, and group are visible, and neither attention empty state stands [[dashboard-61](#dashboard-61)] [[dashboard-8](#dashboard-8)].

#### dashboard-65

Where the core runs a scripted Captain that parks a run on a Boss question, when the Boss answers it in the project's current conversation, the test suite shall assert the answer's place case by case:

- with no intent bound, the question entry leads with the Captain's relay or a prompt to reply, its opening-turn title only bounded context [[dashboard-5](#dashboard-5)], and the later unread finished entry leads with the turn that opened the work, never the answer, while a turn sent once no question stands leads its own entry [[dashboard-1](#dashboard-1)].
- with an intent bound, the Interrupted card uses the same summary and bounded title context [[dashboard-5](#dashboard-5)], the answer belongs to that intent, its finished entry leads with the intent title and counts both turns, and the History row its confirmation lists reads that title [[dashboard-1](#dashboard-1)] [[dashboard-33](#dashboard-33)] [[dashboard-35](#dashboard-35)] [[dashboard-27](#dashboard-27)].

### Ledger Coverage

#### dashboard-36

Where a fixture project holds a queue of three intents captured in order, when the fixture stream dispatches the first, runs a follow-up Boss turn, dispatches the third from its row menu into a turn that aborts, then finishes the first and closes it done, the test suite shall assert each derived state in sequence: Working on dispatch and again on the follow-up owned by the newest open intent [[dashboard-10](#dashboard-10)] [[dashboard-33](#dashboard-33)], the aborted dispatch releasing the third to Queued at its place by age with its stamps intact and text editable [[dashboard-34](#dashboard-34)], Finished when its last turn ends finished [[dashboard-10](#dashboard-10)], the second standing as the project's next throughout with no grip, drag or move control drawn [[dashboard-29](#dashboard-29)], the row menu opening with focus inside and closing on Escape and on an outside click with focus back on its trigger, one menu open at a time [[dashboard-29](#dashboard-29)], and a Remove followed by Undo re-queuing the same text and provenance at its place by age, the status line outlasting six seconds only while its control holds the focus a keyboard removal gave it, a pointer removal's line lapsing on schedule with focus untouched [[dashboard-29](#dashboard-29)], attachment-only capture, edit, staging, and Undo preserving the selected files and using their filenames as titles [[dashboard-29](#dashboard-29)], and each sourced row's provenance item named after what it opens, the record's drawn as the record row [[dashboard-29](#dashboard-29)] [[dashboard-40](#dashboard-40)].

#### dashboard-42

Where two ledger reads overlap and the older one's reply lands last, the test suite shall assert that the newer fold stays in place and the Up next band lists its queue, the older reply discarded [[dashboard-10](#dashboard-10)].

#### dashboard-60

Where fixture ledger replies publish next intents spanning every scheduling standing, when the Dashboard renders them, the test suite shall assert the queue presentation case by case:

- every Up next row carries `Queued`, exactly the core-published oldest row is next, and every later row carries no Start outside its menu [[dashboard-29](#dashboard-29)];
- a `manual-ready` next carries Start with no explanatory phrase, while `after-current-work` reads `after current work` with no Start [[dashboard-29](#dashboard-29)] [[dashboard-59](#dashboard-59)];
- `question-park` reads `waiting — your reply`, and `failure-park` reads `waiting — current work failed` with the fixture's full catalogue cause sentence, each with no Start [[dashboard-29](#dashboard-29)] [[dashboard-59](#dashboard-59)];
- `failed` reads `waiting — previous work failed` with its full catalogue cause sentence and carries Start, while `stopped` reads `waiting — previous work stopped` and carries Start [[dashboard-29](#dashboard-29)] [[dashboard-59](#dashboard-59)];
- the all-clear names the same global next with the same phrase and Start availability, its Start accessible name identifying the intent and project; under a project filter its copy names the cross-project scope, while hidden attention replaces it with the selected project's quiet empty note [[dashboard-8](#dashboard-8)] [[dashboard-32](#dashboard-32)] [[dashboard-59](#dashboard-59)];
- visible row Start and Queue labels keep their short forms while their accessible names identify the intent and project or destination project, respectively [[dashboard-29](#dashboard-29)];
- a row assigned to another runtime reads "Runs on <label>", carries no Start, and its menu offers only its provenance action, a row with none drawing no menu [[dashboard-29](#dashboard-29)];
- another runtime's finished, interrupted and working intents and its failed session add no band row, project mark or Running row [[dashboard-10](#dashboard-10)] [[dashboard-54](#dashboard-54)].

### Capture Coverage

#### dashboard-37

Where a fixture Sources row lists issue #7 and the project already holds a next intent, when the user activates Queue, the test suite shall verify the capture through reconnection:

- the row offers no sibling Start and captures the exact editable issue seed and provenance without dispatch [[dashboard-30](#dashboard-30)];
- Up next reveals and briefly highlights the captured later row with `Queued` but no scheduling standing or Start [[dashboard-31](#dashboard-31)];
- on reconnect with that issue already queued, its link works and Queue stays absent before the first ledger reply, while `reading` names the project and when its queued state returns, with Queue restored only after the intent closes [[dashboard-30](#dashboard-30)].

### Sources Coverage

#### dashboard-19

Where a stubbed forge adapter returns fixture open issues and pull requests with labels for two bound projects, when the group's Sources band is displayed, the test suite shall assert that the band stands unfolded under a summary line showing the counts and data age [[dashboard-20](#dashboard-20)], that its paginated Issues and PRs tabs render their rows' titles, numbers, and forge labels [[dashboard-20](#dashboard-20)] [[dashboard-6](#dashboard-6)], that the line folds one project's band and unfolds it again while the other's stands open, with the fold surviving a redraw on either surface [[dashboard-20](#dashboard-20)] [[dashboard-26](#dashboard-26)], that the summary's data age is measured from the fetch moment the served lists carry, a list fetched before the client's read showing its own age rather than the read's [[dashboard-14](#dashboard-14)], that a manual refresh invokes the stub again [[dashboard-14](#dashboard-14)], and that a stub failure on refresh leaves the previously served lists in place with the failure and data age surfaced [[dashboard-14](#dashboard-14)].

#### dashboard-25

Where a fixture project's `specs/` tree lists one intent record whose status reads Done and one unfinished record, the test suite shall assert that the Open records tab lists only the unfinished record [[dashboard-24](#dashboard-24)] as the record row — chip, title, pointer, no brand link — that activating it opens the record in the Specs surface's records reader [[dashboard-40](#dashboard-40)], and that its Queue control seeds `Resume IR-<N>: <title>` [[dashboard-30](#dashboard-30)].

### History Coverage

#### dashboard-38

Where a fixture project holds more worked closed intents than one history page, one done intent from a bug-labeled issue, one dropped intent that never ran, and a specs tree with finished and open records, the test suite shall assert the History contract of [[dashboard-27](#dashboard-27)]: rows list newest first with the check, bug, dropped, and record renderings — each record as the record row that opens the reader [[dashboard-40](#dashboard-40)] — a dated status line placing its record before an undated newer file, and their ages with the absolute moment in the tooltip, the never-run drop is absent, the open record is absent, the band reads "Loading…" until the first page answers, every loaded row lists inside the frame, which draws its cut edges and takes focus only past eight rows, and the "Older…" control at the frame's end stands only while a page waits and fetches and appends the older intent page with the cursor of the last served row, and the frame's grip — absent while eight rows hold everything — sets the frame between four and twenty-four rows by arrow key, restores the eight on a double-click, and leaves that height remembered for the project's group [[dashboard-27](#dashboard-27)], and each intent row's remove control — the record row carrying none — opens the confirm whose Keep backs out to the control with nothing sent, while Remove retires the intent, drops its row at once, and hands focus to the next row's control [[dashboard-27](#dashboard-27)].

### Empty-State Coverage

#### dashboard-22

Where Dashboard state is derived across the empty conditions, the test suite shall assert the guidance of [[dashboard-8](#dashboard-8)] case by case:

- before the first project list arrives, even with a complete ledger, the projects area shows loading without the add link [[dashboard-8](#dashboard-8)];
- with no registered project, the attention queue renders its empty-state guidance and the projects area reads `No projects yet · Add a project`, "Add a project" navigating to Projects [[dashboard-8](#dashboard-8)], and no welcome takeover replaces the surface [[dashboard-21](#dashboard-21)];
- with a registered project whose ledger is empty, each band renders its guidance in place, the Sources line reading as loading until the project's forge state has been read and as not connected after [[dashboard-8](#dashboard-8)] [[dashboard-20](#dashboard-20)];
- with no done work, a project holding a finished conversation serving no intent reads History's note naming the sidebar, while one whose conversations are in a turn or serve an open intent reads the plain note [[dashboard-8](#dashboard-8)];
- with one manually ready queued intent and no attention entry, the all-clear names that intent with Start, while a queued intent behind active work carries the same `after current work` standing as its Up next row and no Start [[dashboard-8](#dashboard-8)] [[dashboard-59](#dashboard-59)];
- before the ledger is read, the attention queue and the Up next band show their loading notes and no all-clear; with a failed read, the failure strip with Retry stands alone, and Retry reads the ledger again [[dashboard-8](#dashboard-8)];
- with one project still being read, another project's entries remain usable, the first project's History, Now and Up next show loading [[dashboard-8](#dashboard-8)], and no idle claim, all-clear or global Start appears, even when filtered [[dashboard-32](#dashboard-32)];
- a failed refresh during that wait replaces loading with Retry in attention and Up next, and a successful complete reading restores ordinary guidance [[dashboard-8](#dashboard-8)];
- Up next keeps the focused add field and its draft across a disconnect and accepts a new intent while the ledger is pending or its read failed [[dashboard-29](#dashboard-29)].

### Now-Band Coverage

#### dashboard-23

Where fixture session summaries and record streams cover a current conversation serving an open intent, when the Dashboard and Project Overview render the Now band, the test suite shall assert the current conversation case matrix:

- session-summary activity governs the status mark and human state label despite missing or stale transcripts, an active player turn with no leaf state reading "running", with its known playbook, nothing in its place before a run has drawn one, raw state tooltip, start age and absolute tooltip, and open intent title [[dashboard-28](#dashboard-28)] [[dashboard-26](#dashboard-26)].
- End run explains that commits, branch, conversation, open pull requests and requested auto-merge remain, confirms the run cannot resume and closes its intent as dropped in one command. Keep sends nothing and restores focus, refusal shows its cause and success returns focus to the row. An unparked intent offers Drop alone [[dashboard-41](#dashboard-41)].
- an uncertain session reads “interrupted” and opens at Restore [[dashboard-28](#dashboard-28)] [[dashboard-69](#dashboard-69)]. With no attributed park it offers ledger-only Drop, but with a surviving park it names Restore and permitted Discard without Drop or End run [[dashboard-41](#dashboard-41)].
- a live external writer over a park leaves only ownership guidance, and opening the row focuses that explanation [[dashboard-41](#dashboard-41)] [[dashboard-69](#dashboard-69)]. If the conversation becomes history-only as it opens, the history notice receives focus [[dashboard-69](#dashboard-69)].
- with a live external writer and no park attributed to the open intent, Now still offers Drop as a ledger verdict alone [[dashboard-41](#dashboard-41)].
- with history-only access to the displayed conversation and a run parked within the intent's turns, Now shows the core's reason and offers neither Drop nor End run [[dashboard-41](#dashboard-41)].
- a close or refusal announces the outcome for six seconds, including the refusal reason [[dashboard-41](#dashboard-41)].
- with no live session, the band uses the current conversation selected by the core, including an interrupted conversation both alone and beside an older continuable one [[dashboard-28](#dashboard-28)].
- sessions assigned to another runtime are excluded even while live, and external writers and history-only sessions are excluded from the non-live fallback, with Dashboard and Project Overview selecting the same eligible current conversation [[dashboard-28](#dashboard-28)].
- available Start stages into the same eligible conversation as Now in each case, including an uncertain recovery boundary with no older continuable session or with an older one, creating no session or turn [[dashboard-59](#dashboard-59)].
- with no current conversation, the band renders its quiet note [[dashboard-28](#dashboard-28)] [[dashboard-8](#dashboard-8)].

#### dashboard-66

Where fixture state holds a project's current conversation serving no intent — its transcript a first Boss turn of earlier work, the Boss turn opening the work it is doing, the question its run asked and the Boss's answer, its summary as the core folds them — the test suite shall assert that while the answer's turn runs the Now band's text [[dashboard-28](#dashboard-28)] and the Running band's title [[dashboard-50](#dashboard-50)] are the opening turn's, never the answer's or the first turn's, and that once a later ordinary request is sent with no question standing both are that request's [[dashboard-28](#dashboard-28)] [[dashboard-50](#dashboard-50)].

### Browser Journeys

#### dashboard-39

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and the scripted Captain, when the journey works the ledger through the page, the test suite shall assert:

- every empty band carries its guidance, and the Sources line reads collapsed with the seeded example's open records behind it, each with a Queue control [[dashboard-8](#dashboard-8)] [[dashboard-20](#dashboard-20)] [[dashboard-24](#dashboard-24)] [[dashboard-30](#dashboard-30)];
- the inline add field begins one row high with Queue and no Start beside it; a long line soft-wraps and grows it without adding a newline, Shift+Enter adds a line, text beyond its maximum leaves it capped and scrolling without a native resize grip, and Queue or Enter captures the trimmed multiline draft with its internal lines intact and clears the field without dispatching a turn, revealing its row with `Queued` as the `manual-ready` next — Start and no phrase — while the all-clear names the same next [[dashboard-29](#dashboard-29)] [[dashboard-31](#dashboard-31)] [[dashboard-59](#dashboard-59)];
- a queued intent removed before any turn leaves History untouched [[dashboard-27](#dashboard-27)];
- queuing from a record row lands a row wearing the record's identifier [[dashboard-30](#dashboard-30)] [[dashboard-31](#dashboard-31)];
- while the dispatched intent's session runs, the Now band shows it [[dashboard-28](#dashboard-28)];
- once its turn ends finished, the attention queue lists the finished entry with Confirm and the count badge reads one [[dashboard-1](#dashboard-1)] [[dashboard-9](#dashboard-9)];
- Confirm removes the entry, the badge clears, and History lists the intent as done [[dashboard-4](#dashboard-4)] [[dashboard-27](#dashboard-27)];
- in the row menu, Start dispatches the row's intent, Escape closes the menu with focus back on its trigger, and Remove then Undo restores the row at its place by age [[dashboard-29](#dashboard-29)];
- an intent dropped from its running session leaves the Now band showing the session serving none, with no Drop beside it, and lists in History as dropped once that turn ends finished, no verdict owed [[dashboard-28](#dashboard-28)] [[dashboard-27](#dashboard-27)].

#### dashboard-57

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and a session written into the shared session store by another writer, its turn already finished before this core read it, when the journey shows the Dashboard and then opens that session, the test suite shall assert that a summons written elsewhere drains ([DR-066](../decisions/066-every-summons-has-a-door.md)):

- the Dashboard lists the session in the finished band reading "unread turn", naming its act, with the sidebar's project and session marks and the Dashboard badge all standing [[dashboard-1](#dashboard-1)] [[dashboard-53](#dashboard-53)] [[dashboard-9](#dashboard-9)];
- showing that session clears the entry, and every mark and both badges go quiet with no control touched [[dashboard-4](#dashboard-4)];
- on a second such session, Reviewed on its row clears it without the session ever being opened, and hands focus on [[dashboard-55](#dashboard-55)] [[dashboard-4](#dashboard-4)];
- a reload re-reads the fold and neither entry returns [[dashboard-11](#dashboard-11)].

#### dashboard-43

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and holding more closed work than one History page, a queued intent with a second queued behind it and a current conversation parked on a failure whose catalogue sentence carries a long path, and ten further projects each holding a live session parked on a player question, when the journey shows the Dashboard and the project's Overview tab at the widths 320, 480, 640, 800, 1024, and 1280 pixels, each at 800 and 400 pixels tall, with the sidebar collapsed and, from 480 pixels, open ([DR-041](../decisions/041-chrome-that-fits.md)), the test suite shall assert fit through the page, naming every offending element: no element outside a sideways-scrolling canvas is wider than its box, the surface scrolls inside its own box with nothing positioned past the viewport uncontained and, wherever the centered column leaves empty space, a wheel over either its left or right margin advances that same surface scroll box [[dashboard-47](#dashboard-47)], Captain relay summaries occupy one or two lines and the reason, project, known command and onset age wrap without hiding [[dashboard-5](#dashboard-5)], the short control row retains equal control sizes and order [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)], within every list row and header no two visible siblings overlap and every child lies inside its parent [[dashboard-1](#dashboard-1)] [[dashboard-29](#dashboard-29)] [[dashboard-20](#dashboard-20)], the Up next title-and-standing region alone owns its row's slack with both texts' full values in their titles, sharing one line where the measured row is at or above `@md` and placing the standing on its own line below `@md`, while the long phrase truncates and `Queued` remains visible at 320 pixels [[dashboard-29](#dashboard-29)], and every control keeps its accessible name at every size [[dashboard-4](#dashboard-4)] [[dashboard-30](#dashboard-30)].

#### dashboard-58

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with two registered projects and one project contributing an attention entry, when the journey exercises that project's disclosure through the page, the test suite shall assert the project-local fold [[dashboard-45](#dashboard-45)]:

- collapsing leaves the disclosure control and project-only heading with the question entry's amber mark and "A session is waiting for your reply" description while hiding all four bands, and the other project's group remains expanded [[dashboard-45](#dashboard-45)];
- work arriving or changing under the collapsed project leaves it collapsed [[dashboard-45](#dashboard-45)];
- reloading the app restores the same project's collapsed state while leaving the other expanded [[dashboard-45](#dashboard-45)];
- the collapsed project's Overview still draws all four bands with no project-group disclosure, and returning to the Dashboard permits the header control to expand the group again [[dashboard-45](#dashboard-45)] [[dashboard-26](#dashboard-26)].

#### dashboard-44

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and more worked, closed intents in its state root than one intent page, when the journey shows the Dashboard and then the project's Overview tab, the test suite shall assert the History frame through the page: the first page's rows all list inside a frame exactly eight rows tall that scrolls, with "Older…" as its last item [[dashboard-27](#dashboard-27)]; "Older…" appends the next page while the frame's and the group's heights stay, the control leaving once nothing waits [[dashboard-27](#dashboard-27)]; every row is one frame unit tall [[dashboard-27](#dashboard-27)]; the frame takes keyboard focus and scrolls by key [[dashboard-27](#dashboard-27)]; and the Overview draws the same frame [[dashboard-26](#dashboard-26)] [[dashboard-27](#dashboard-27)].

#### dashboard-48

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and more worked, closed intents than the frame holds, when the journey drags the History frame's grip down by two rows and then reloads the page, the test suite shall assert the frame the reader set [[dashboard-27](#dashboard-27)]:

- the grip names itself, reports the frame's height in rows, and stands only while the rows run past the frame [[dashboard-27](#dashboard-27)];
- the drag leaves the frame exactly two rows taller, still scrolling its rows [[dashboard-27](#dashboard-27)];
- the reloaded page draws the frame at that height, chrome state being preference rather than project state [[dashboard-27](#dashboard-27)].

#### dashboard-51

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and the scripted Captain holding each call long enough for a turn to be watched, when the journey sends a task and shows the Dashboard, the test suite shall assert the Running band through the page:

- while the turn is in flight, the band lists one row naming the session's project, its title, and what it is doing [[dashboard-50](#dashboard-50)];
- an older intent awaiting confirmation in the same session retains its attention entry while the newer intent runs in this band [[dashboard-50](#dashboard-50)];
- activating that row opens the session [[dashboard-50](#dashboard-50)];
- once the turn ends, no row stands in the band, which reads its note in place [[dashboard-50](#dashboard-50)] [[dashboard-8](#dashboard-8)].

#### dashboard-52

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and worked, closed intents in its state root, when the journey removes one from History on the Dashboard, the test suite shall assert the removal through the page [[dashboard-27](#dashboard-27)]:

- the row's control opens the confirm, whose Keep leaves the row listed [[dashboard-27](#dashboard-27)];
- Remove drops that row from History while its neighbours stay, and the reloaded page still lists it nowhere [[dashboard-27](#dashboard-27)] [[dashboard-10](#dashboard-10)];
- the project's Overview tab draws the same row with the same control [[dashboard-26](#dashboard-26)] [[dashboard-27](#dashboard-27)].

#### dashboard-46

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and a finished intent record written into its specs tree, when the journey opens that record from a History row and activates the reader's Back, the test suite shall assert the round trip through the page:

- from the Dashboard, the History row lists the record and opens it in the Specs tab's records reader, whose Back control reads "← Back to Dashboard" [[dashboard-27](#dashboard-27)] [[dashboard-40](#dashboard-40)];
- Back shows the Dashboard with the project's group in view and the invoking row focused [[dashboard-40](#dashboard-40)];
- from the project's Overview tab, the same row opens the reader behind "← Back to Overview", and Back shows the Overview tab with the row focused [[dashboard-40](#dashboard-40)].

#### dashboard-49

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered, a substitute forge adapter serving open issues that carry ordinary GitHub labels, and one of those issues captured as an intent standing behind another, when the journey shows the Dashboard's Sources rows at the 320-pixel viewport floor with the sidebar collapsed, the test suite shall assert through the page: the labelled row's every child lies inside the row with its label tags yielded and their words in the row's title [[dashboard-20](#dashboard-20)], the captured row wearing its intent's state where its Queue control stood [[dashboard-30](#dashboard-30)], and the Dashboard scrolling in neither direction [[dashboard-47](#dashboard-47)].

#### dashboard-63

Where the live journey lane runs with the machine's signed-in agents ([DR-089](../decisions/089-every-fresh-user-scenario-walked-for-real.md)) and a project has been created from the palette with specs scaffolded, when the journey captures a `/decide` intent and starts it, queues a `/code` intent behind it, answers any player's question through the Captain, and waits for both to settle, the test suite shall assert through the page:

- the first intent's session lists in the Running band while its turn runs [[dashboard-50](#dashboard-50)] and the Now band shows it [[dashboard-28](#dashboard-28)];
- the `/code` intent stands `Queued` as the project's next while the first runs [[dashboard-29](#dashboard-29)], its standing reading `waiting — your reply` while a question parks the run ahead [[dashboard-59](#dashboard-59)];
- a question a run asks lists in the attention queue's Interrupted band [[dashboard-1](#dashboard-1)];
- the clean settlement of the turn that finishes the first intent dispatches the `/code` intent with no Confirm pressed, the Up next band no longer listing it [[dashboard-29](#dashboard-29)] and the Now band showing it [[dashboard-28](#dashboard-28)];
- each finished intent lists in the attention queue with Confirm [[dashboard-1](#dashboard-1)] and leaves it on Confirm [[dashboard-4](#dashboard-4)], and History then lists both as done [[dashboard-27](#dashboard-27)];
- the repository carries a commit from each cycle, and its own tests pass.

#### dashboard-64

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and substitute agents ([DR-089](../decisions/089-every-fresh-user-scenario-walked-for-real.md)), when the journey starts a queued intent from the Dashboard with a second queued behind it and lets the first turn settle cleanly, the test suite shall assert through the page that the second stands `Queued` as the project's next, reading `after current work` with no Start, while the first runs [[dashboard-29](#dashboard-29)] [[dashboard-59](#dashboard-59)], that the first turn's clean settlement dispatches the second with no Confirm pressed, the Up next band no longer listing it [[dashboard-29](#dashboard-29)] and the Now band showing it [[dashboard-28](#dashboard-28)], that the first lists in the attention queue as finished with Confirm [[dashboard-1](#dashboard-1)], and that once both are confirmed, each leaving the queue on Confirm [[dashboard-4](#dashboard-4)], History lists both as done [[dashboard-27](#dashboard-27)].

#### dashboard-67

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered and substitute agents ([DR-089](../decisions/089-every-fresh-user-scenario-walked-for-real.md)), when the journey lets one intent finish with a second queued behind it and the session interrupted, then restarts the core under another `device` in `home.yaml`, the test suite shall assert through the page:

- Before the restart, Start stages the queued intent in the interrupted conversation with sending blocked [[dashboard-59](#dashboard-59)].
- After the restart, the queued row reads "Runs on <label>" with no Start and a menu offering only its provenance action [[dashboard-29](#dashboard-29)].
- The bands, the badge and the Running row show nothing for the other runtime's finished intent and interrupted session [[dashboard-10](#dashboard-10)] [[dashboard-54](#dashboard-54)].

#### dashboard-68

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) serves a project with a scripted Captain, when representative journeys exercise linked and unlinked failed runs and an unlinked question from their Dashboard cards, the test suite shall assert through the page:

- the failed card leads with its catalogue cause and the question with the Captain's relay, with context wrapping on both [[dashboard-5](#dashboard-5)].
- during a stand-in's retry, Running and Now keep the opening request [[dashboard-50](#dashboard-50)] [[dashboard-28](#dashboard-28)]. After another failure and, where advertised, an investigation, the card still shows its bounded opening title and names it accessibly [[dashboard-5](#dashboard-5)], and Now keeps the same work [[dashboard-28](#dashboard-28)].
- the failed card presents Retry or Retry… first, Investigate second when advertised, other recoveries including earlier steps behind More options with its list inside the card and focus returned on Escape, and End run last with its retained-work line and finality confirmation [[dashboard-7](#dashboard-7)].
- selecting abandonment under More options asks for inline confirmation that the engagement will end without a verdict, with Keep focused [[dashboard-7](#dashboard-7)]. Escape returns to that choice without sending [[dashboard-7](#dashboard-7)], and confirming after reselection sends one named recovery [[dashboard-13](#dashboard-13)].
- direct Retry adds one Boss turn with the advertised label and continues the same work [[dashboard-13](#dashboard-13)]. The intent reads Working and the session appears in Running with the badge adjusted through settlement [[dashboard-18](#dashboard-18)] [[dashboard-9](#dashboard-9)]. A second failure returns to attention at its new onset [[dashboard-18](#dashboard-18)] [[dashboard-5](#dashboard-5)].
- where the shell advertises investigation, Investigate opens the session for its read-only diagnosis [[dashboard-13](#dashboard-13)] while the parked failure keeps its attention [[dashboard-18](#dashboard-18)].
- question Reply opens the composer at the pending question without sending, no recovery appears, and confirmed End run sends one ending command, or one dropped-intent close for linked work, with refusal on the card and success handing focus on [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)] [[dashboard-4](#dashboard-4)].
- at a 320px viewport with the sidebar collapsed, the card in English and Simplified Chinese keeps metadata visible and the controls equal-sized in resting and busy forms, prevents duplicate or disconnected submissions, and preserves the draft and card refusal [[dashboard-5](#dashboard-5)] [[dashboard-7](#dashboard-7)] [[dashboard-13](#dashboard-13)].
