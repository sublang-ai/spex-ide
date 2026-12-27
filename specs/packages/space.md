<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# space: Records

## Intent

This package defines the Records surface and the sync of the home's records with one Git repository the reader names ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)).
The **records repository** is that repository, reached with this computer's own Git access; it holds the global records on branch `spex` and each synced project's on a branch of its own, `project/<name>`.
A **spex repository** is a clone under `workspace/` holding the global or one project's records on its local branch `spex`, and is identified by its path there [[storage-1](storage.md#storage-1)].
The core performs every Git operation; the surface renders the core's state and runs none itself.

## External Behavior

### At a Glance

#### space-1

While the IDE is connected, the Records surface shall show the records repository, the records on this computer and the projects the repository holds beyond them, in this order beneath its title ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the connect card while no records repository is connected [[space-153](#space-153)], otherwise the repository card [[space-154](#space-154)];
- "Records on this computer": "Global records", then each project by name, each row with its phrase and the one act beside it [[space-120](#space-120)], "Code: <where>" where its records name a code remote [[storage-3](storage.md#storage-3)], and its opening action [[space-111](#space-111)];
- "Not on this computer", where the repository holds a project no clone here syncs with [[space-61](#space-61)];
- each row's name opens its records directly below the row, one row at a time, exposing its expanded state and its panel's identity [[space-125](#space-125)], and each row's menu offers "Explore records" and, where they apply, Sync and "Stop syncing" [[space-147](#space-147)];
- the title row carries Files & history while the home reports a diagnostic [[space-55](#space-55)], with the count of unresolved notices and a warning icon where that count is above zero [[space-49](#space-49)] ([DR-214](../decisions/214-project-navigation-and-contextual-recovery.md));
- the navigation entry reads "Records — waiting for you" to assistive technology and carries a mark while a repository is connected and some row needs the reader: a choice, separate histories, a removed branch, waiting deletions, or a stop whose cause no later sync clears by itself — any but `unreachable`, `timeout`, `stopped`, `rejected`, `lease` and `writer` [[space-15](#space-15)];
- without Git, "Git is not installed" with the install guidance stands in place of the card and both lists.

#### space-120

While a records repository is connected, the Records surface shall give each row on this computer the first phrase below that its state holds, with at most one act beside it, and no phrase or act otherwise ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Phrase | Holds while | Act |
| --- | --- | --- |
| the running step's line [[space-12](#space-12)], or "Opening…" while the records come [[space-63](#space-63)] | an operation the reader asked for runs | none |
| "Changed here and in the repository" | choices are needed [[space-14](#space-14)] | Resolve |
| "Started separately" | the histories share nothing [[space-13](#space-13)] | Resolve |
| "Removed from the repository" | the branch is gone [[space-148](#space-148)] | Resolve |
| "Deletions waiting" | a quiet sync left deletions [[space-150](#space-150)] | Details |
| "<step> stopped — <cause>" [[space-15](#space-15)] | an operation stopped | Retry, or Details where a terminal command is the way forward or no retry helps; "Sync…" for a first sync that named no branch yet |
| "On this computer only" | a project has no branch [[space-61](#space-61)] | "Sync…" [[space-145](#space-145)] |
| "1 record to sync" or "<n> records to sync", its kinds in the title [[space-7](#space-7)] | something is to be sent | Sync |
| "Newer in the repository" | something is to be received | Sync |
| "1 record too large to sync" or "<n> records too large to sync" [[space-151](#space-151)] | nothing else waits | Details |
| "Synced <age>" or "Never synced" [[space-22](#space-22)] | otherwise | none |

- Resolve and Details open the row's Sync tab, where the choice, the confirmation or the command stands [[space-125](#space-125)];
- a quiet sync changes no phrase; its row carries a mark named "Syncing in the background" [[space-149](#space-149)];
- a project with no paired folder shows "Choose folder…" in place of Sync and "Sync…" [[space-111](#space-111)], its menu offering the sync.

#### space-2

The Records surface shall re-read the core's state only on an event, never on a timer: when the surface opens, when the window regains focus, when the core announces a changed records state, a project added or removed, a configuration change, a session added or removed, a turn starting or settling, or an intent change while no turn of that intent's project runs, when the core accepts an intent change this page sent, and when the reader activates Refresh, which also makes the core read a connected records repository [[space-8](#space-8)]:

- a record stored while a turn runs prompts no re-read, the re-read at that turn's settle showing it;
- an intent changed from another client while a turn of its project runs shows at that turn's settle, on window focus or on Refresh.

#### space-106

When a reply carrying the records state arrives, the UI shall apply it only if no newer state request or `records.state` broadcast has superseded its request, including replies to Disconnect, Stop syncing and dismissing a repair.

### The Records Repository

#### space-153

While no records repository is connected, the Records surface shall offer the connection in one card, "Keep your records in a Git repository of yours", with one address field and Connect ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the card says what connecting does — "Your other computers can then read these conversations." — what to prepare — "Create an empty private repository first, then enter its address." — and "Everyone with access to this repository can read every conversation.", and names no host;
- the field is captioned "Repository address"; Connect is disabled while it is empty and reads "Connecting…" until the core answers [[space-144](#space-144)];
- the core's reasons to ask first are shown in place under "Use this repository?", with "Use it" and a focused Cancel: "This repository already holds other branches: <names>. Spex leaves them alone.", naming at most three and then "and <n> more", and "Your global records and <n> synced projects will be sent to it.";
- a refusal stands under the field with its cause and, where the core names one, its terminal command with a copy control, the address kept and focused.

#### space-144

When the reader connects a records repository, the core shall check its address, read its branches and either refuse, ask first or connect, in this order ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

1. refuse an address outside the accepted forms [[space-5](#space-5)], naming the rule;
2. refuse the repository that holds a registered project's code — its recorded code remote, its working folder or any Git remote of that folder, however either address spells the scheme, user, port, letter case or `.git` — with "This repository holds the code of <project> — create one for your records alone";
3. list its branches with this computer's Git access, a failure refused with its cause and terminal command [[space-15](#space-15)], and at the same time list them as a stranger would, at the address's HTTPS form, with none of the reader's Git configuration, credential helpers, netrc file or prompts, for at most ten seconds;
4. refuse a repository the stranger could read with "Anyone can read this repository — make it private, then Connect"; a stranger's failed read is never reported, nor taken as proof that the repository is private;
5. unless the request is already confirmed, ask first where the repository holds branches and none is `spex`, naming them, and where the address changes while projects here have a branch, naming how many;
6. connect: where the address changes, stop every running operation, make every clone forget what it last knew of the former repository and write the address; then sync everything with a branch [[space-146](#space-146)].

- the address is kept once, in the global records clone's own Git configuration, and never in a tracked file;
- a connection cut short is completed by connecting again, no record taken for deleted.

#### space-170

While a records repository is connected, the core shall keep every project whose code it holds, by the rule of its connection [[space-144](#space-144)], out of it with "Your records repository holds the code of <project> — connect another one for your records alone" ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- a folder added [[projects-1](projects.md#projects-1)], paired [[space-47](#space-47)] or chosen for an opening [[space-63](#space-63)] is refused;
- each sync of such a project stops at Save, before anything is committed or sent [[space-12](#space-12)].

#### space-5

When a working folder's remote is read for `project.json` [[storage-3](storage.md#storage-3)] or the reader names the records repository [[space-144](#space-144)], the core shall accept only the addresses below, checking them before Git runs and never writing a credential:

| Address | Outcome |
| --- | --- |
| `ssh://…`, `git@host:path`, `https://…`, `file://…`, an absolute local path, on Windows a drive's or a share's | accepted: the code's canonical identity for `project.json` [[storage-3](storage.md#storage-3)], as given for records; an SSH form's user is the transport's own and no credential |
| `http://…`, `git://…` | accepted for `project.json`; refused for records with "<scheme> sends your records unprotected — use the https:// or SSH address" |
| any other scheme | accepted for `project.json`; refused for records as malformed, naming the accepted forms |
| blank, holding whitespace or a control character, any other form, or a host beginning with a hyphen, spelled or percent-encoded | refused as malformed, naming the accepted forms |
| an `https://` address with a query or a fragment, which may hold a token | refused for records, naming what to remove |
| an invisible format character, but in a local path | refused for records as malformed |
| anything before the host on `http://` or `https://`, or a password on any scheme | refused naming the rule that Spex stores no credential, pointing to SSH keys or this computer's credential helper |

#### space-154

While a records repository is connected, the Records surface shall show one card with its address, "Everyone with access to this repository can read every conversation." and these controls ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Control | Does |
| --- | --- |
| Sync all | syncs the global records and every project with a branch [[space-146](#space-146)], reading "Syncing…" meanwhile, disabled where every one of them waits for the reader |
| Refresh | reads the repository [[space-8](#space-8)], reading "Reading…" meanwhile, its title saying when it was last read |
| Change… | shows the address form [[space-153](#space-153)] beneath, holding the address, its submit reading "Change"; Escape and Cancel give the focus back |
| Disconnect | asks inline "Stop syncing? Nothing is deleted here or in the repository", then disconnects [[space-152](#space-152)] |

- the last read's failure stands on the card with its terminal command until a read succeeds.

#### space-152

When the reader disconnects the records repository, the core shall stop every running sync and opening and forget the repository's address on this computer alone, deleting nothing here or there and keeping each project's branch name for a later connection ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)).

#### space-8

When the reader activates Refresh, the core shall list the records repository's branches once and fetch, without merging, each branch a clone here syncs with that has moved, so that every row shows what the repository now holds ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- a row's Sync tab lists what is to be received under "To receive (<n>)", with the labels of [[space-7](#space-7)], each unit marked new, updated or deleted against the common ancestor and marked "choose" where this computer changed it too [[space-33](#space-33)];
- a fetch brings the Git LFS objects of the branch it reads where that branch uses LFS, and needs no LFS otherwise;
- a branch the repository no longer lists turns its row to "Removed from the repository" [[space-148](#space-148)], and back once it is listed again;
- a Refresh asked while one runs joins it, and one while no repository is connected is refused with "Connect a records repository first";
- a failure stands on the repository card with its cause and command [[space-154](#space-154)], each clone keeping what it held.

### Projects

#### space-61

The Records surface shall show each project in exactly one of these places, never deleting anything on this computer because the repository refused or lost it ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Project | Holds while | Shown |
| --- | --- | --- |
| on this computer only | its clone names no branch, or no records repository is connected | under "Records on this computer" |
| synced | a repository is connected and its clone names a branch | under "Records on this computer" with its phrase [[space-120](#space-120)] |
| not on this computer | the repository, as last listed, holds a `project/…` branch no clone here names and no opening's row shows | under "Not on this computer" by the branch's name after `project/` |

- the global records sync on branch `spex` while a repository is connected, asking for no branch.

#### space-145

When the reader first syncs a project, the surface shall show the branch it will use, for the reader to change, and the core shall record that branch only once the records repository has answered ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the name offered is `project/` followed by the project's name in lowercase, each run of characters other than letters, combining marks and digits of any script as one hyphen and none at either end, numbered from 2 where another project here uses it; a name that leaves nothing is the reader's to type;
- where the repository holds branches no clone here uses, the form asks whether to sync with "A new branch" or "One already there", the latter chosen where one has the project's own name, whose records are then combined [[space-13](#space-13)];
- a name that does not begin with `project/` or that Git refuses, one another project here syncs with, a new one the repository already holds and an existing one it no longer holds are each refused naming the branch, and one whose records another project here holds is refused naming that project [[space-169](#space-169)], the project staying on this computer only;
- the project then syncs as any other [[space-12](#space-12)], and quietly from then on [[space-149](#space-149)].

#### space-147

When the reader stops syncing a project, the core shall end its running sync and forget its branch and last sync, keeping both copies, so that its new records stay on this computer ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the global records refuse it with "The global records sync while a records repository is connected — Disconnect to stop".

#### space-169

When a sync has fetched a project's branch, the core shall stop it at Check, before anything is combined, applied or sent, where the branch holds a session, an intent or an authoring session, the last known by its instance, that this project lacks and another project here holds, so that records stand in one project on a computer ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the message is "<other project> holds these records on this computer already";
- where the two sides share no commit, as at a first sync with a branch already there [[space-145](#space-145)], the project stays on this computer only, without Retry, and the guidance names the other project's "Sync…", "One already there" and the branch, after "Stop syncing" where that project syncs with another branch [[space-147](#space-147)];
- where they do, another computer having combined the two projects, the project keeps its branch and offers Retry, and the guidance names "Stop syncing" on it to keep them apart here, or removing the other project from this computer.

#### space-111

When the reader activates a project's opening action [[space-1](#space-1)], the surface shall act by what this computer holds:

| Project | Action |
| --- | --- |
| its records here with a paired folder | "Open project" opens it |
| its records here without a paired folder | "Choose folder…" opens the code there where the project has a branch and a repository is connected [[space-63](#space-63)], otherwise pairs the folder with the records [[space-47](#space-47)] |
| not on this computer | "Open" asks for "Project folder on this computer", through the native picker where the shell has one, and opens the project there [[space-63](#space-63)]; a cancelled picker sends nothing |

#### space-63

When the reader opens a project from the records repository [[space-111](#space-111)], the core shall bring its records into a new clone under `workspace/`, then its code into the chosen folder, and pair the two [[storage-6](storage.md#storage-6)] ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the folder must be absent, empty or a Git work-tree root, and no other project's; one that holds other files is refused before anything is fetched, as is a branch outside `project/` and a project already here with its folder;
- where a project here already holds records of the fetched branch, the opening keeps nothing and stops as that project's first sync with another's branch does [[space-169](#space-169)]; the branch stays among those a first sync offers, and the row goes once a project here syncs with it;
- a folder of a project here that syncs with no branch is refused naming that project and the same way forward, in case the records are its own;
- the records are fetched into a private folder beside their place, checked as a sync's are [[storage-12](storage.md#storage-12)], and moved in one step to a place where nothing stands, the next free name where another clone took it meanwhile;
- the row's step reads "Opening…" while the records come and "Downloading code…" while the code clones, with Stop once the Git child runs;
- the code is cloned from the address `project.json` names, public GitHub code over HTTPS [[projects-44](projects.md#projects-44)], beside the folder and moved there complete, a chosen folder that already holds the project being paired as it is;
- an opening stopped or failed before its records arrived keeps nothing of them and offers Retry; one whose code failed, or whose records name no code address, keeps the records and offers "Choose folder…";
- with no folder named, the records come alone and no project is registered;
- what an interrupted opening left is removed at the next start.

#### space-59

When a clone that holds nothing of the reader's first meets a branch whose records started separately [[space-13](#space-13)], the core shall take the branch's side of every unit without asking, so a second computer starts from what the first one sent ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- a clone holds nothing of the reader's only where it holds no session, intent or authoring session but the branch's own, its history is the bootstrap commit the core recorded when it generated the starter configuration and environment, followed by nothing but this sync's Saves, and each file of that bootstrap is present and is the bootstrap's own, the `spex.lock` the core resolved from the bootstrap's requests [[environments-60](environments.md#environments-60)], or byte for byte the branch's file at that path;
- any other clone takes the ordinary comparison and choices [[space-13](#space-13)].

#### space-125

When the reader opens a row's records, the Records surface shall show them attached beneath the row, sharing its background with a thin interaction-colour left rule, with a Sync and an Explore tab, the records' folder and a close control ([DR-211](../decisions/211-a-panel-carries-its-own-way-out.md), [DR-225](../decisions/225-bounded-surfaces-and-attached-records.md)):

- records that sync nowhere show Explore alone;
- opening moves the focus into the panel, the arrow keys move between its tabs, and Escape and the close control return the focus to what opened it, stopping no sync.

### Repairs

#### space-46

When the core reports the home's diagnostics, it shall fold every diagnostic a folder on this computer would repair into one task, carrying the facts that task needs, and leave every unrelated diagnostic unfolded [[core-service-86](core-service.md#core-service-86)] ([DR-065](../decisions/065-repairs-the-reader-answers.md), [DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md), [DR-195](../decisions/195-read-saved-conversations-before-locating-files.md)):

| Repair | Raised by | Presented as |
| --- | --- | --- |
| a spex repository with no working folder here | a clone under `workspace/` that no pair names [[1]] | a separate group headed by the project name from valid metadata with a folder icon, otherwise Earlier conversations, with “Reading sessions…” until its saved-conversation count is complete [[core-service-86](core-service.md#core-service-86)], then that count; no storage-derived name or project/group composite |
| a working folder whose clone is missing | a pair naming a clone that is not under `workspace/` | the named folder whose saved records are unavailable |

- blocking and unrelated diagnostics stay separate from a folder task;
- a task's conversation previews form a semantic list of up to three recent title excerpts with decorative chat-bubble icons and known saved dates, with date or untitled fallbacks and, once complete, the count of further conversations, never a raw identifier;
- the count and previews refresh automatically as the project finishes reading [[core-service-186](core-service.md#core-service-186)];
- a preview carrying a session identity opens that conversation's stored history directly in its reader [[run-view-33](run-view.md#run-view-33)], without choosing a project folder or starting a turn; an older preview without an identity remains text, and only confirmed absence after reading [[core-service-187](core-service.md#core-service-187)] keeps the reader on Records with a Refresh instruction;
- different saved-record groups remain separate even when their project names match, and opening or locating a folder for one affects none of the others;
- one chosen folder applies to every conversation held by that repository, with every previously used directory labelled explicitly rather than implied to be missing;
- repairs stand before unfolded diagnostics, blocking ones first, then by session count descending, name and path, with no reordering while an editor is open; dismissed items stand in their own section [[space-124](#space-124)].

#### space-47

When the user locates a repair's existing project folder or dismisses the reminder, the Records surface shall settle that choice in place ([DR-195](../decisions/195-read-saved-conversations-before-locating-files.md)):

- the shared introduction explains the folder task's purpose [[space-55](#space-55)] without promising continuation after relocation [[core-service-73](core-service.md#core-service-73)]; "Locate folder…" opens the editor, "Use <folder>" may directly accept a checked proposal [[space-53](#space-53)], and Dismiss sets the reminder aside [[space-49](#space-49)];
- the editor asks where the files for that project or saved work are, labels its field "Project folder on this computer", starts with only the checked proposal or an empty value, offers Browse… where a directory picker exists, and states that the existing-folder selection creates or downloads no project and applies to all conversations in that group alone;
- Use this folder confirms the candidate, Cancel and Escape cancel without changing it, and a refusal stays beside the field with its value kept;
- confirmation applies the existing-identity folder choice [[core-service-85](core-service.md#core-service-85)], recording the previous directories as aliases so those conversations remain readable with the chosen folder [[storage-6](storage.md#storage-6)];
- a different folder already paired elsewhere, a nested working folder and a running turn remain refusals [[core-service-85](core-service.md#core-service-85)];
- sync does not disable the choice [[space-21](#space-21)].

#### space-48

When a repair's folder is saved with its recorded directories attached [[space-47](#space-47)], the Records surface shall replace that task in place with an outcome confirming the saved folder, without claiming that every older conversation could be opened ([DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md)):

- Open project alone leaves the review; any import still refused keeps its own diagnostic [[core-service-85](core-service.md#core-service-85)];
- the live region confirms the saved-folder outcome;
- focus moves to the next unanswered task's first action, wrapping to the top, or to the outcome's Open project when none remains;
- the outcome holds its place through background reads until the reader's Refresh [[space-2](#space-2)] or leaving the surface.

#### space-49

While a task stands unanswered, the core shall count it as an unresolved task, only this computer's reader's act settling it ([DR-065](../decisions/065-repairs-the-reader-answers.md), [DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md)):

- drawing the task, opening review or re-reading state settles nothing;
- Dismiss keeps saved conversations and reduces the header count by that task alone, leaving unrelated active notices counted and moving the task to Dismissed [[space-124](#space-124)], without claiming the project is absent from this computer ([DR-197](../decisions/197-dismiss-reminders-without-losing-history.md));
- the dismissed task remains reachable with its folder choice and Show again still available [[space-124](#space-124)];
- resolving removes the repair, and postponement lapses only when its recorded facts change, not when a folder appears or disappears.

#### space-53

When the core reports a repair, it shall check the folders that repair already names and the one named by joining the parent this computer's working folders most share to the spex repository's own name without `-spex`, reporting what it found and proposing at most one, and shall search the disk for none ([DR-065](../decisions/065-repairs-the-reader-answers.md)):

| Finding | Reported |
| --- | --- |
| the folder is not on this computer | present false |
| it is here, a Git work tree root, and no pair names it | present, a repository, unclaimed |
| it is here and another pair names it | present, with that spex repository's name |
| it is here and is no work tree root | present, not a repository |
| the check could not complete within its bound | unknown |

- exactly one folder present, a work tree root and unclaimed is the proposal; two qualifying folders propose nothing, and the row asks instead;
- the check lists no directory and descends none, so a path never reported is a path never examined;
- a check is bounded and one that exceeds it reports unknown, so an unreachable folder never delays the surface's read [[space-2](#space-2)];
- the surface keeps checks beside their explicitly named previously used folders inside Technical details, with an unknown check claiming neither absence nor an invalid project; a failed candidate submission names that candidate and the existing-project requirement [[core-service-85](core-service.md#core-service-85)] ([DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md)).

#### space-54

While this computer's reader has postponed a repair's folder choice, the core shall hold that answer in this computer's preferences alone, keyed by the facts the repair names [[storage-5](storage.md#storage-5)] ([DR-065](../decisions/065-repairs-the-reader-answers.md)):

- the record is written only when he declines, and removed when the repair is answered otherwise, never by a read or a render;
- a repair whose recorded facts change is another repair, so it carries no record and counts afresh;
- an answer naming no repair the core still reports is discarded, except where the fold carries a blocking diagnostic;
- answering a repair the core does not report is refused.

#### space-55

While saved-work diagnostics exist, the Records surface shall offer a review that distinguishes optional recovery from work requiring attention ([DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md)):

- nonblocking review stays initially closed and neutral, opened by Files & history [[space-1](#space-1)] or a saved conversation's Back to Records action [[run-view-33](run-view.md#run-view-33)], with active folder tasks and their explanation under Locate project files, standalone active diagnostics under a separate Review notices heading, and dismissed items in their own section [[space-124](#space-124)];
- one introduction above repository folder tasks says the conversation history is saved on this computer, that identified conversations can be read now and further project work needs the files; while a task is still being read [[space-46](#space-46)] the introduction draws no conclusion from a missing preview; where the completed tasks contain no conversations, it explains only the required files; where no preview can open history, it makes no read-now promise, and no version claims the project files are absent or repeats the explanation under each project [DR-214](../decisions/214-project-navigation-and-contextual-recovery.md);
- a newly appearing blocking diagnostic opens review automatically and gives the panel the Needs attention heading and attention styling, without turning unrelated optional tasks into blockers; closing review keeps that blocker closed through a refresh while no new blocker arrives ([DR-211](../decisions/211-a-panel-carries-its-own-way-out.md));
- review has a borderless Close cross at its first card's trailing header edge, or inside the Dismissed card outside its summary control for a dismissed-only review ([DR-212](../decisions/212-panel-dismissal-as-quiet-chrome.md)); Close and the nearest Escape close the view and return focus to its opener without dismissing a task or changing the unresolved count and warning [[space-1](#space-1)]; a pending repair or notice mutation keeps review visible and disables its Close and Files & history controls until response;
- each task has one recognizable heading and its controls, separated by spacing or dividers rather than one large warning field;
- dismissed folder tasks retain Locate folder and remain reachable at Records → Files & history → Dismissed after a zero count, reload or later visit [[space-54](#space-54)] [[space-124](#space-124)]; resolved tasks show the saved-folder outcome [[space-48](#space-48)] ([DR-214](../decisions/214-project-navigation-and-contextual-recovery.md)).

#### space-121

While an unfolded storage diagnostic other than a pending merge stands, the Records surface shall say that saved data cannot be used, without matching its reason or inventing a cause or recovery [[core-service-86](core-service.md#core-service-86)], with original file and reason inside collapsed Technical details ([DR-194](../decisions/194-saved-work-is-a-choice-not-setup-debt.md)):

- no instruction asks the person to share details through an unspecified support route, and nonblocking impact is not repeated on every row;
- technical paths and reasons wrap without widening the surface.

#### space-124

When the reader changes an optional item's dismissal, the Records surface shall move that item between active review and one collapsed Dismissed section only after the core confirms the change ([DR-197](../decisions/197-dismiss-reminders-without-losing-history.md)):

- folder reminders offer Dismiss through their existing local acknowledgement [[space-54](#space-54)]; no other diagnostic offers it;
- Dismissed shows its own item count, grouping folder reminders outside the active sections and warning count; each item offers Show again, which restores its active count, while folder reminders retain their conversation and folder actions;
- an ordinary Files & history visit starts with Dismissed collapsed, the control remaining available when its contents alone stand at zero pending notices [[space-1](#space-1)]; a saved-conversation reader's Back to Records action [[run-view-33](run-view.md#run-view-33)] reveals dismissed folder items;
- a successful dismissal confirms that the original saved work is kept, visibly and through the live region, with a dismissed folder task naming Dismissed within Records → Files & history as its return path ([DR-214](../decisions/214-project-navigation-and-contextual-recovery.md)); a refusal keeps the item, its count and an adjacent error, and pending commands disable repeated actions;
- keyboard focus remains on a useful review control after the acted-on item moves, and technical details remain available inside either list [[space-121](#space-121)].

### Changes

#### space-7

While a row's Sync tab is shown, it shall list the local units — those whose working-tree bytes differ from their common ancestor with the project's branch while the branch's do not, or from the last commit where no branch has been read [[space-33](#space-33)] — grouped by kind in this order with these labels under the heading "To send (<n>)", <n> being their count, never a raw diff of a session ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)):

| Kind | Unit | Label | Detail |
| --- | --- | --- | --- |
| Sessions | `sessions/<id>` bundle | the session's title, or "untitled session" | new, updated or deleted; turn count |
| Intents | `intents/<id>.json` with its assets | the intent's title | new, updated or deleted |
| Authoring | `authoring/<id>` | the session's title, or "untitled authoring session" | new, updated or deleted |
| Packages | `spex.yaml` with `spex.lock`, wherever a clone holds them — the global records, or a project's until the migration moves them [[storage-1](storage.md#storage-1)] | "Spec packages changed" | a View diff control [[space-10](#space-10)] |
| Settings | `config/playbook.config.yaml` | "Settings changed" | a View diff control [[space-10](#space-10)] |
| Code | `project.json` | "Code remote changed" | a View diff control [[space-10](#space-10)] |
| Sync rules | `.gitignore`, `.gitattributes` | "Sync rules updated" | a View diff control [[space-10](#space-10)] |
| Other | a spec package's folder with every file under it [[storage-11](storage.md#storage-11)], or any other tracked path | the folder, ending `/`, or the path | new, updated or deleted |

- a session in an earlier storage format whose files changed on this computer alone is no local unit: a Save takes it out of Git with its files kept here [[space-12](#space-12)] ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md));
- a session row to be sent carries Open session, which opens the session as a tab [[run-view-68](run-view.md#run-view-68)];
- a side with nothing to list takes no room.

#### space-9

While a sync has ended in choices needed [[space-14](#space-14)], the Sync tab shall show the conflict picker [[space-17](#space-17)] above what is to be sent and received, each conflicting unit in the picker alone.

#### space-10

When the user activates View diff on a Packages, Settings, Code, Sync rules or Other row, the surface shall show that unit's line diff in place — this computer's version against the common ancestor under "Changes on this computer", the branch's against it under "Changes in the repository", either side from a conflict row — additions and removals marked in text as well as color, and Hide diff removing it; a session, intent or authoring row offers no diff ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)).

### Syncing

#### space-11

When the reader activates Sync on a row, the core shall admit it only while every condition below holds, otherwise refusing before the first step with the reason shown at the row:

| Condition | Refusal |
| --- | --- |
| a records repository is connected | "Connect a records repository first" |
| `git` runs | the install guidance |
| the clone is a Git repository with a commit | the records named as no Git repository or as holding no commit yet, with Refresh, then Retry |
| `spex` is checked out in the clone | "On <branch>; check out spex in a terminal", or "Not on a branch; check out spex in a terminal" |
| no Git merge is pending from a terminal in the clone | "Finish or abort the merge in your terminal" |
| a project has a branch, or its first sync names one it may use [[space-145](#space-145)] | "Choose a branch for <project> first", or the first sync's own refusal |
| no blocking storage diagnostic stands for a file inside its clone or for a home file outside `workspace/` [[core-service-86](core-service.md#core-service-86)], a refresh's finding aside [[space-20](#space-20)] and, while its repair marker stands, every diagnostic of a file inside its clone, the repair's own finding among them [[space-67](#space-67)] | the file and reason |

- no turn, session, compile, upload or environment change, and no operation of another spex repository, refuses or delays the sync; an operation of its own clone runs first, the sync joining or following it [[space-21](#space-21)].

#### space-12

When a sync is admitted, the core shall run these steps on the project's one branch, the row naming the step in flight, and end in one of the outcomes below ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Step | The core | The line reads |
| --- | --- | --- |
| 1 Save | refresh the managed rules [[storage-17](storage.md#storage-17)] and the project file's code remote [[storage-3](storage.md#storage-3)] from the paired working folder's `origin`, stage the catalog files but the units too large [[space-151](#space-151)], refuse a staged ignored-family path, validate the staged tree in a private copy [[storage-12](storage.md#storage-12)], commit that tree, where it differs from `HEAD`'s, on the `HEAD` it was staged against by a conditional ref update | "Saving…" |
| 2 Check | list the branch and fetch it, with the Git LFS objects it names | "Checking…" |
| 3 Compare | plan every unit against the common ancestor [[storage-11](storage.md#storage-11)] [[space-33](#space-33)]; nothing incoming skips to Push | "Comparing…" |
| 4 Apply | write the selection and one merge commit, or fast-forward [[space-19](#space-19)] | "Merging…" |
| 5 Refresh | re-validate and re-index [[space-20](#space-20)] | "Reloading…" |
| 6 Push | push `spex` to that branch alone, never forced and with no tag; nothing to send skips it | "Sending…" |

| Outcome | State afterwards |
| --- | --- |
| synced | the branch equals the clone's `spex`; the tab reads "Synced just now", with "N sent · M received" where anything moved |
| choices needed | no merge made, the Save standing [[space-14](#space-14)] |
| started separately | no merge made, the Save standing [[space-13](#space-13)] |
| removed | the branch not made again [[space-148](#space-148)] |
| stopped | the step, cause and way forward [[space-15](#space-15)] |

- where the repair marker an interrupted Apply left stands, the sync first runs its repair, before Save [[space-67](#space-67)];
- a branch that does not exist yet receives everything, with no Compare;
- a push the repository rejects because the branch moved runs the sync once more from Check;
- the code remote refresh changes only `remote`, atomically and only where it names another repository than the recorded canonical address does, whatever scheme, user or port each uses, preserving the project's name and format; only a paired existing working folder that is its Git work-tree root supplies it, an absent `origin` writing `null`, and a failed Git read or a refused address [[space-5](#space-5)] stops Save without replacing the project file; reads and checks alone never refresh it;
- Save takes every path of a session in an earlier storage format out of the staged tree, so the session leaves Git while its files stay where they are [[storage-17](storage.md#storage-17)] ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)).

#### space-146

When the reader activates Sync all, or a records repository has been connected [[space-144](#space-144)], the core shall sync the global records and then each project that has a branch, one after another ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- a sync that stops, is refused or needs a choice shows it on its own row and the others go on, except that global records stopped at Check or Push end the round, since the repository did not answer;
- one asked while another runs joins it.

#### space-167

When a transport runs, the core shall use the SSH command this computer's own Git would, so that an address that works in a terminal works in Spex ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| First that is set | Runs |
| --- | --- |
| `GIT_SSH_COMMAND` in the captured environment | as given |
| `core.sshCommand` in Git's configuration | with `-oBatchMode=yes` added where its program is `ssh`; any other program as given, since it may not know the option |
| `GIT_SSH` in the captured environment | as given |
| none | `ssh -oBatchMode=yes` |

#### space-149

When the core starts, and when 30 seconds have passed since the last turn of a project or an authoring session ended or since the reader last saved a change of the global or a project's config [[core-service-44](core-service.md#core-service-44)], the core shall sync quietly: list the records repository's branches once, then sync each clone that has a branch and something to send or receive ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the round waits for each clone's sessions [[core-service-187](core-service.md#core-service-187)] before deciding what to sync there, applying the following checks at that time;
- a clone is passed over while an operation or a turn of it runs, while its last turn ended less than 30 seconds ago, while a choice, separate histories, a pending merge or a blocking diagnostic stands, or where `spex` is not checked out or holds no commit;
- it applies no deletion [[space-150](#space-150)], makes no choice and creates no removed branch again [[space-148](#space-148)], leaving each to the reader on its row;
- its Git opens no window to sign in: it runs with `GCM_INTERACTIVE=never` for Git Credential Manager and with no askpass program;
- it gives way to the reader's own sync, a turn beginning in that clone, a change of repository and the core's stop, leaving the row as it found it;
- a failure shows once, a failed listing on the repository card [[space-154](#space-154)] and any other on its row, and nothing is tried again before the next round;
- one round runs at a time, one asked meanwhile following it;
- it delays no start, client or quit, sends nothing at quit, moves no focus and is never announced.

#### space-150

When a quiet sync finds a unit deleted in the repository since this computer last synced, so that applying it would delete it here, the core shall apply nothing and leave the row at "Deletions waiting", the Sync tab listing the units marked deleted and the reader's own Sync applying them ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)).

#### space-148

When the branch a clone synced with is gone from the records repository, the core shall not create it again, leaving the row at "Removed from the repository" with the records kept until the reader decides ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the Sync tab says that the records are still on this computer and offers "Stop syncing" [[space-147](#space-147)], which the global records do not, and "Send again", which creates the branch from this computer's records.

#### space-151

While a changed unit holds a file over 50,000,000 bytes, the core shall keep that whole unit out of every commit, as it was last committed, and list it as too large, everything else syncing ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- the Sync tab names each such unit with its size and says that it stays on this computer;
- a file Git LFS carries does not count;
- a unit already sent is never taken for deleted, and one made smaller is sent by the next sync;
- where the repository changed the same unit, the sync stops at Compare naming it, with its large file to be made smaller or removed [[space-15](#space-15)].

#### space-13

Where the clone's `spex` and its branch share no common ancestor, when a sync compares them, the core shall stop with "Started separately" unless the clone holds nothing of the reader's [[space-59](#space-59)] or the reader asked to combine them, whereupon it shall compare against the empty tree [[storage-11](storage.md#storage-11)], a unit on one side only taken and a unit on both sides with different bytes a choice [[space-17](#space-17)]:

- "Combine…" confirms inline that both sets of records become one and that records that differ will ask for a choice ([DR-010](../decisions/010-interface-craft.md) §4);
- the core holds the reader's word until that combining has completed, for its own run, so the choices it needs are sent alone.

#### space-14

When Compare finds a unit changed differently on both sides without a choice for it [[storage-11](storage.md#storage-11)], the sync shall end in choices needed — no merge made, the Save commit standing, no lease held — the row reading "Changed here and in the repository" with Resolve, which shows the picker beneath the row [[space-9](#space-9)] [[space-17](#space-17)].

#### space-15

When a sync's or an opening's step fails, the core shall stop that operation alone, leave the state below, and show the step, the cause, its guidance, the terminal command that repeats the step where there is one, and Retry where a retry can help ([DR-064](../decisions/064-honest-remote-failure.md), [DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Step | Cause | State left | Message, then guidance |
| --- | --- | --- | --- |
| Save | `validation`: a staged path of an ignored family, or validation refusing a file | index reset, no commit, files untouched | the path or file and reason; fix or remove the file; Retry |
| Save | `git`: `spex` moved while the Save validated — a commit from a terminal | no commit; that commit and every file stand | Git's summary |
| Check, Push | `unreachable`: no connection, or the host answering 502–504 | commits stand | "Could not reach <host>"; check the network or the address |
| Check, Push | `timeout`: no answer within the transport limit [[space-32](#space-32)] | commits stand | "No answer from <host>"; Git runs without prompts, so a helper that prompts fails instead of hanging |
| Check, Push | `stopped`: Stop | commits stand | "You stopped the transfer; your commits stand" |
| Check, Push | `reauth` or `refused`: this computer's sign-in failing, or its account not allowed | commits stand | "<host> refused this computer's access"; the remedy for the address's form [[space-50](#space-50)] |
| Check, Push | `gone`: no repository found | commits stand; nothing deleted | "No repository this computer can see at <address>"; the remedies for an absent and a private repository alike [[space-50](#space-50)] |
| Push | `refused`: the repository's own rule | commits stand | "<host> refused: <its words>", or "<host> refused the send"; check the repository's rules at its host |
| Push | `size_limit`: the host rejecting content above its size limit | commits stand | "<host> refused content above its size limit", with the limit where it can be read; address the content limit |
| Push | `rejected`: the branch moved again after the one more run | merge committed | "<host> changed again"; the merge is saved here |
| Check | the first sync's branch not as chosen [[space-145](#space-145)] | the project without a branch | the branch; Refresh, then choose the branch again; no Retry |
| Compare | `size_limit`: a unit too large here and changed in the repository [[space-151](#space-151)] | commits stand | the unit; make its large file smaller or remove it |
| Apply | `validation`: a chosen unit refused | nothing written [[space-19](#space-19)] | the unit and reason; the picker stays with the unit marked |
| Apply | `lease` or `writer`: a written session's lease held elsewhere, or a written authoring session's turn running [[space-19](#space-19)] | no merge commit; the units written before it kept with the repair marker | the session and reason; Retry, whose repair finishes the selection [[space-67](#space-67)] |
| Apply | `writer`: a written unit changed since its base on the second cycle [[space-19](#space-19)] | no merge commit; the units written before it left as local changes | "Records changed twice while syncing" |
| Refresh | a diagnostic | the merge stands committed and the sync goes on | the file and reason under Files & history |
| Code, of an opening | any of the above, or no code address | the records stand [[space-63](#space-63)] | the cause; "Choose folder…" for the code |
| any | `git`: Git's own error, or a failing system call, otherwise | that step's row | its cause-preserving summary |

- <host> is the address's host name, or the folder for a local path, and an address is never shown with a credential;
- a generic Git failure summary keeps at most three nonempty lines: the first line containing `fatal:` or `error:` (case-insensitive), else the first line, followed by the final two other distinct lines in their original order; wrapping an already summarized failure preserves that cause;
- an explicit content-size rejection carries only the host, the size cause and a reported limit where readable ([DR-064](../decisions/064-honest-remote-failure.md));
- a stopped sync's Retry sends the same request again, its branch, choices or combining among it;
- the report stands until the next operation.

#### space-16

While a sync's Check or Push, or an opening's fetch or code clone, runs its Git child, the surface shall offer Stop, which ends that child and every process it started and leaves that step's stopped state [[space-15](#space-15)]; Save, Compare, Apply and Refresh are bounded local steps and offer no Stop.

#### space-50

Where a Git host refuses a read or a push [[space-15](#space-15)], the core shall name the next action that this computer's own access supports, by the address's form ([DR-064](../decisions/064-honest-remote-failure.md)):

| Address | Access refused | No repository seen |
| --- | --- | --- |
| a local folder | let this user read the folder | check the path, or create the repository there |
| GitHub over HTTPS | check the account with `gh auth status`, switch with `gh auth login` | check the address, create the repository, or sign in with an account that can see it |
| another host over HTTPS | sign this computer in there with an account that can see it | the same |
| SSH | add this computer's SSH key to the account, and accept a new host key in a terminal | check the address, create the repository, or add this computer's SSH key to an account that can see it |

- the refusal itself is the answer: no role, account or list is read for the guidance;
- a rule's refusal and a content-size rejection give no access guidance.

#### space-19

When a sync's Apply step runs, the core shall build the candidate as `select` does [[storage-21](storage.md#storage-21)] — the tree of its base, `spex` as it stands when Apply begins, with each unit taken whole from its selected side — validate it complete in a private copy before any file is written [[storage-12](storage.md#storage-12)], write each unit whose selected bytes differ from the base's by a versioned replacement naming the base's bytes [[storage-14](storage.md#storage-14)], and, with no Git merge pending, record the candidate's tree as the merge commit with `spex` and the branch's commit as parents, or move `spex` to the branch's commit where that tree equals its tree and `spex` is its ancestor ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md)):

- the selected files are the filtered bytes validated in the private copy; LFS uses local objects fetched by Check [[space-12](#space-12)], a missing object refusing before live writes, with no download during Apply or its repair;
- a unit is every file of it on disk — a session's root and the files under its replay, blob and asset folders, one added since its base among them — each read as Git reads its path, filters applied, and its write is one versioned write at its instant [[storage-14](storage.md#storage-14)], made only while the clone's folder and its `.git` are the ones the apply began in, every file of the unit holds the base's bytes or the selected ones, a session's management lease is taken, and no turn this core runs for an authoring session instance [[core-service-96](core-service.md#core-service-96)] owns an authoring unit's current recorded instance, a turn its transcript records unfinished refusing nothing, and otherwise refused with no folder made; a file already holding the selected bytes is left as it is;
- live unit reads, replacements, deletions and hint cleanup obey selection's destination-parent checks [[storage-21](storage.md#storage-21)];
- a unit whose selected bytes equal the base's is neither written nor leased, so a session held elsewhere stops no write but its own;
- sessions are written before the other units, so an intent naming a session's newer turn is never written ahead of a session refused at its write;
- each written unit's files are replaced with a session's other files before its root and, for a replacement root, obsolete files removed afterward, each of its folders the write emptied removed, they and its attachment folder owner-only whatever the process umask or the hand that made the folder, its session's hints and viewed marker cleared [[storage-5](storage.md#storage-5)]; once every unit holds its selection, so are those of every session the selection changed, one written before an interruption among them;
- the index is set to the candidate's tree and the commit records that tree, never the working tree, so what another process writes beside the apply stays a local change;
- the working tree never holds Git's own merge output — no conflict marker, no `MERGE_HEAD`;
- a refused write records no merge commit, its base standing: a held lease or a running authoring turn stops the sync naming the session with the repair marker kept, so units naming one another are finished together by the next admission's repair [[space-67](#space-67)]; a changed unit removes the marker, leaves the units already written as local changes equal to the branch's side, and restarts the sync once from Save, stopping on the second time [[space-15](#space-15)];
- an unsafe destination stops Apply with its repair marker and already-written units retained, deferring live refresh until the folder is restored and Retry repairs the selection [[space-20](#space-20)];
- an apply interrupted before its commit lands is repaired from its recorded selection [[space-67](#space-67)].

#### space-20

When a sync's Apply step has changed the working tree — by merge or fast-forward, by the units it wrote before a changed unit refused its write [[space-19](#space-19)], or by a repair [[space-67](#space-67)] — the core shall re-validate [[storage-12](storage.md#storage-12)] and re-index the clone before the sync pushes, restarts or stops, so every view reflects the working tree without a restart:

- a session whose bundle changed is announced with its history replaced [[core-service-87](core-service.md#core-service-87)], a new one served and a deleted one forgotten as the shared store's arrivals and departures are [[core-service-60](core-service.md#core-service-60)] [[core-service-76](core-service.md#core-service-76)], and the project's ledger is announced changed [[core-service-51](core-service.md#core-service-51)];
- the intents, the global environment and the preferences are re-read, and the configuration reloads through its ordinary reload [[core-service-2](core-service.md#core-service-2)], that environment's placements refreshed [[2]];
- before partial-write refresh, inspect the live record and settings families without following links; an unsafe parent defers validation and re-indexing, reports the path with instructions to restore the folder then Retry, and preserves the repair marker and written bytes [[space-19](#space-19)];
- a diagnostic found here is reported under Files & history and undoes nothing; it refuses no later sync, whose Save validates the staged files and names any still invalid [[space-15](#space-15)], and a Save whose staged files validate clears it.

#### space-21

While a sync, a refresh or an opening of a spex repository is running, the core shall refuse no command and no operation because it runs ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md)):

- every write beneath the clone lands or is refused at its own instant — a file changed since its writer read it as "changed meanwhile; retry", a session's lease as that session's refusal — and the runtime's own admission of messages stays;
- each of the core's own writes beneath the clone resolves the clone's address at that write, never at an earlier read, so no write lands where a removed clone stood and no folder is made there again;
- the clone's own operations run one at a time [[space-31](#space-31)]: a second Sync asked while the reader's sync runs joins it, one asked while a quiet sync runs takes over from it [[space-149](#space-149)], and one asked while a refresh fetches that clone's branch makes no Save until that fetch has ended;
- an operation's progress is its own, ended by it alone, and what it shows is no reason to wait.

#### space-67

While a clone holds the repair marker an interrupted Apply left [[space-31](#space-31)], the core shall finish the marker's recorded selection before it reopens that clone at its start, and at each sync's admission as the first work of that sync's operation, before its Save, so a second admission joins that work and no two repairs of one marker run at once [[space-21](#space-21)]:

| The repair finds | Outcome |
| --- | --- |
| `spex` on the recorded base | each unit written as Apply writes it [[space-19](#space-19)], a file already holding the selected bytes accepted, then the same tree recorded with the same parents and the marker removed |
| a file holding neither the recorded base's bytes nor the selected ones | that file left as it stands, the marker removed, no merge commit; the sync goes on from Save and replans |
| `spex` moved off the recorded base — the merge landed, or a terminal commit moved it on | the marker removed with nothing written |
| a write refused for a held session lease or a running authoring turn [[space-19](#space-19)], or any other failure | the marker standing as a blocking issue, and the sync admitted stopped naming the session or the cause; the next admission repairs again |

- a sync's repair reads as its Apply step while it runs [[space-12](#space-12)];
- the sync's blocking issues — those of its own clone's files that its admission set aside while the marker stood among them [[space-11](#space-11)] — are read again once its repair has ended, one standing then stopping the sync before Save with the file and reason.

#### space-22

When a sync completes, the core shall record its time and its counts of units sent and received among this computer's preferences [[storage-5](storage.md#storage-5)], never in a tracked file, and forget them when the project stops syncing [[space-147](#space-147)] or another records repository is connected [[space-144](#space-144)].

#### space-155

When a new conversation begins in a project, the core shall let it take up the stopped work of the sessions assigned to this computer alone [[storage-43](storage.md#storage-43)], so that a session another computer made is read here and never continued or written to ([DR-134](../decisions/134-execution-ownership.md), [DR-275](../decisions/275-records-in-the-readers-git-repository.md)).

### Choices

#### space-17

While conflicting units stand, the picker shall present each as one row — its kind, its label [[space-7](#space-7)] and two exclusive choices, "Keep this computer's" and "Take the repository's", each carrying its side's summary — with nothing preselected and Apply disabled with "N of M chosen" until every row has a choice ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)):

| Unit | Side summary |
| --- | --- |
| session, authoring | updated or deleted; last activity; turn count |
| intent | updated or deleted; its title |
| Packages, Settings, Code, Sync rules, Other | changed at; a View diff control per side [[space-10](#space-10)] |

- "All here" and "All there" fill every row at once;
- a deletion on one side against a change on the other reads "deleted" on the deleting side; taking it deletes the whole unit;
- each row is a radio group named by the unit's label, arrow keys moving within it ([DR-010](../decisions/010-interface-craft.md) §6);
- the choices stand while the row is closed and until its sync completes.

#### space-18

When every conflict has a choice and the user activates Apply, the surface shall ask one inline confirm — naming how many units the repository's version replaces, that the other version stays in Git history [[storage-11](storage.md#storage-11)], and that a replaced session loses its local resume hints and viewed position — with Cancel focused and Escape cancelling ([DR-010](../decisions/010-interface-craft.md) §4), and on confirmation shall start a sync carrying the choices [[space-12](#space-12)]:

- Cancel keeps the choices made;
- a sync whose Compare finds conflicts that no longer match the choices — the branch moved — ends again in choices needed with the new set [[space-14](#space-14)].

### Explorer and Privacy

#### space-23

While a row's Explore tab is shown, the Records surface shall present its clone as a read-only tree with a preview pane beside it, every entry annotated from the catalog [[storage-1](storage.md#storage-1)]:

| Annotation | Content |
| --- | --- |
| what it is | the surface's word for the catalog family, a file the reader may touch named by its file name — session file, session transcript, session history, provider hints, intent, intent attachments, authoring session, `spex.yaml`, `spex.lock`, package, Settings, where the code is, installed packages, skills for agents, sync rules, in-use file, Git data — or "Not a Spex file" ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)) |
| sharing | "Shared" (its branch in the records repository, as last fetched, holds it as it is here), "Not yet shared" (a kind that syncs, otherwise), "Stays here" (ignored), "Git data" |
| size | the file size, or a directory's entry count |
| owner | the session's title, or the intent's title, where the family belongs to one |

- `.git` is one closed entry that never opens; a session's files group under one node titled by the session, which offers Open session [[run-view-68](run-view.md#run-view-68)];
- the tree offers no rename, edit, move or delete;
- the tree is one ARIA tree with a single focus stop, arrow keys moving and disclosing ([DR-010](../decisions/010-interface-craft.md) §6).

#### space-24

When an entry is selected in the tree, the preview pane shall show it by type:

| Type | Preview |
| --- | --- |
| JSON, YAML | the text, JSON pretty-printed, in a monospace box scrolling inside itself |
| Markdown | rendered as the transcript renders Markdown, horizontal overflow contained |
| JSONL | one record per line with the record count; a session's records add "reads better as a conversation" with Open session |
| provider hints | withheld: "May hold provider tokens — not shown" |
| other text over 256 KB | the first 2,000 lines, saying so |
| binary | "binary file" with its size |
| directory | its annotation and counts |

#### space-25

While the Explore tab is shown, the Records surface shall present a "Stays on this computer" panel listing every ignored family of the catalog [[storage-1](storage.md#storage-1)] with one plain reason each ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)):

| Family | Reason |
| --- | --- |
| provider hints | resume tokens for this computer's agent conversations; they work nowhere else |
| in-use files | which process is writing right now |
| installed packages and skills for agents | copies installed from spex.lock; every computer installs its own |
| where projects live | where your project folders are on this computer, in the home file |
| preferences | where you last stopped reading in each session |
| credentials | this computer's sign-in to package registries |
| migration receipts and inputs | original files kept from an upgrade |
| temporary files | copies made while writing |

- the panel collapses and remembers its state as chrome preference ([DR-030](../decisions/030-workspace-chrome.md)).

#### space-26

When the user activates a reveal control — beside a clone's path, or in the preview pane for its entry — the surface shall reveal that path in the OS file manager through the native bridge where it exists [[app-shell-28](app-shell.md#app-shell-28)], and where the bridge is absent shall offer Copy path instead, acknowledging the copy in words ([DR-010](../decisions/010-interface-craft.md) §3):

- the reveal control reads "Show in Finder" on macOS and "Show in folder" elsewhere;
- where the page has no clipboard access, Copy path falls back to a selectable read-only field holding the path.

### Copy and Fit

#### space-27

User-facing copy on the surface shall name a sync's two sides "this computer" and "the repository", and the things it syncs "records", "project" and "branch", never `ours`, `theirs`, `HEAD`, `MERGE_HEAD`, a remote-tracking branch, "origin", "clone", "spex repository", "unit", "device" or "machine" in the interface's own words — a terminal command the reader is offered and Git's or a host's own words excepted ([DR-010](../decisions/010-interface-craft.md) §2, [DR-172](../decisions/172-surfaces-a-fresh-user-reads.md)).

#### space-28

The Records surface shall fit its pane at every width down to the 320-pixel floor ([DR-041](../decisions/041-chrome-that-fits.md)):

- its content stands in a centered column capped at 48rem, with a positioned, height-constrained outer surface spanning the available width and owning vertical scrolling over the content and both empty side gutters ([DR-225](../decisions/225-bounded-surfaces-and-attached-records.md));
- each row aligns its name and action group within matching 28-pixel leading frames, with its phrase and code location beneath the name at the same leading edge ([DR-226](../decisions/226-project-names-align-with-their-actions.md));
- in each row and change row the label owns the slack and truncates with its title, the code location and optional detail hiding below 28rem, a control that turns to an icon there keeping its accessible name;
- Explore's viewing area for its tree and preview stays in the surface flow at 60vh bounded between 24rem and 36rem; the tree and preview stand side by side from 42rem and stack below it, the preview under the tree; the tree and preview's boxes scroll inside themselves and the diff box scrolls sideways as a canvas ([DR-225](../decisions/225-bounded-surfaces-and-attached-records.md));
- every control reads at most 14 characters, its busy form included; a menu's entries, conversation-title controls [[space-46](#space-46)] and the acts a decision fixes as whole phrases — "Files & history" and its count-bearing form ([DR-214](../decisions/214-project-navigation-and-contextual-recovery.md)), "Technical details", "Choose folder…", "Use <folder>", "Use this folder", "Keep this computer's", "Take the repository's" — stand outside the budget and wrap within their row ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md));
- the surface scrolls inside its own box and the page never scrolls.

## Internal Behavior

### Protocol

#### space-29

The core shall expose the Records surface through these commands and messages, each reply validated against the command schema, `repository` naming a spex repository by its key ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

| Command | Input | Result | Errors |
| --- | --- | --- | --- |
| `records.get` | — | `RecordsState` [[space-30](#space-30)] | — |
| `records.connect` | `{ url, confirmed? }` | `{ status: "connected" }`, or `{ status: "confirm", reasons }`, a reason being `{ kind: "other_content", branches }` or `{ kind: "uploads", projects }` [[space-144](#space-144)] | `invalid_request`, a failed read's terminal command in its details |
| `records.disconnect` | — | `RecordsState` | — |
| `records.refresh` | — | `{ accepted: true }` | `invalid_request` (none connected) |
| `records.sync` | `{ repository, branch?: { name, existing }, choices?: { [unit]: "mine" \| "remote" }, join?, pushAgain? }` | `{ accepted: true }` | `invalid_request` [[space-11](#space-11)], `not_found` |
| `records.syncAll` | — | `{ accepted: true }` | `invalid_request` (none connected) |
| `records.stop` | `{ repository }` | `RecordsState` | `invalid_request` (the global records), `not_found` |
| `records.open` | `{ branch, folder? }` | `{ accepted: true }` | `invalid_request` [[space-63](#space-63)] |
| `records.cancel` | `{ repository }` | `{ stopped }` | `not_found` |
| `records.diff` | `{ repository, unit, path, side: "mine" \| "remote" }` | `{ patch, truncated }` | `invalid_request` for a session, intent or authoring unit |
| `records.tree` | `{ repository, path? }` | `{ path, entries }` | `not_found`, `invalid_request` for a path outside the clone |
| `records.read` | `{ repository, path }` | text, withheld or binary | `not_found`, `invalid_request` |
| `records.repair.decline` | `{ repair, declined }` | `RecordsState` | `invalid_request` (no such repair) |

- `records.state` broadcasts the state at every phase and step change and after any change above, one broadcast at a time and never an older reading after a newer;
- a read never joins the lists of one moment with the phase of another: a reading begun before an operation's own cannot replace it, and an older idle reading cannot replace a later one;
- an accepted command's failure is told by the row, the card or the later state, never by its reply.

#### space-30

`RecordsState` shall carry what the surface renders without a second read ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- `home`, and `git` as `{ ok: true, version }` or `{ ok: false, guidance }`;
- `repository`, absent while none is connected: its address, `check` as idle, running or failed with its message and command, and `checkedAt`;
- `repositories`, the global records first, each with its key, name, code address, paired folder, `branch`, `suggestedBranch`, `mergePending`, `ahead`, `behind`, `checkedAt`, its `local`, `incoming`, `conflicts` and `tooLarge` units, `lastSync` as `{ at, sent, received }` and `sync`;
- `sync` as one of `idle`; `running` with its operation, step, start, `cancelable` and `quiet`; `choices`; `unrelated`; `removed`; `deletions`; `stopped` with its operation, step, cause, message, guidance, `command` and `retry`; `done` with its time and counts;
- `elsewhere`, each `project/…` branch no clone here names and no running opening holds, with its name after `project/`;
- `diagnostics` folded to repairs [[space-46](#space-46)], and `issues`, those that no repair holds;
- a unit's `paths`, kind, label, detail, change and, for a session or an intent, its identity.

### Sync Machine

#### space-31

The core shall run every operation of one spex repository on one state machine per clone, one operation per clone at a time — a second joining or following it [[space-21](#space-21)] — and any number of clones at once:

```text
idle ─sync→ save → check → compare → apply → refresh → push → done
idle ─sync, repair marker standing→ repair → save;  repair: lease | authoring turn | failure | blocking issue → stopped
idle ─refresh→ fetch → idle;  branch gone → removed
idle ─open→ fetch records → place → code → idle;  failure | Stop → stopped
save: ignored path staged | validation | commit error → stopped
check: no branch yet → push;  branch gone → removed;  failure | Stop | timeout → stopped
compare: conflict without choice → choices;  no ancestor and not combining → unrelated;  nothing incoming → push;  quiet and a deletion → deletions;  unit too large here and changed there → stopped
apply: a written unit changed since its base (first) → save;  validation | lease | authoring turn | changed twice → stopped
refresh: diagnostic → push;  unsafe parent → stopped
push: rejected (first) → check;  rejected twice | failure | Stop | timeout → stopped
any step: Git's own error → stopped
choices ─sync with choices→ save;  unrelated ─sync with join→ save;  removed ─sync with pushAgain→ save;  deletions | stopped ─sync→ save
```

- one full rescan of the clone runs as `refresh`;
- before the first file is replaced, `apply` records its base, the plan's revisions, ancestor and choices in an ignored `<clone>/.spex-apply.json` and removes it after the ref update lands or a changed unit refuses its write [[space-19](#space-19)]; a marker left standing is finished by the repair [[space-67](#space-67)];
- the last sync persists in the preferences [[storage-5](storage.md#storage-5)]; the sync's transient state persists nowhere;
- a row read while an operation runs reads the clone at that instant, keeping that operation's own lists;
- reads recomputing one clone's lists from its working tree run one recomputation at a time: a read asking while one runs shares the next, which starts once that one ends, so any number of overlapping reads costs two recomputations at most and each reads the working tree as of its asking or later.

#### space-32

The core shall invoke Git as a child process per step, never through a shell, from the clone, with this environment and these commands, `<url>` being the records repository's address and `<branch>` the clone's own there ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- environment: the core's captured environment plus `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C`, `LANG=C`, with this computer's own credential helpers and SSH command [[space-167](#space-167)]; a new clone and an opening written for their owner alone, the core's own umask unchanged; `GIT_LFS_FORCE_PROGRESS=1` for a transport, that is `ls-remote`, `fetch`, `clone`, `push` or `lfs fetch`; a transport that prints nothing for 120 seconds is ended, however long one that reports progress takes: the child and what it started receive `SIGTERM`, then `SIGKILL` after five seconds;
- a stranger's read [[space-144](#space-144)] runs `ls-remote --heads` with an empty home, no system, global or repository configuration, no credential helper, askpass, netrc file, header or prompt, for ten seconds at most;
- the address and the branch: `config --local remote.records.url <url>` in the global records' clone and `config --remove-section remote.records` to disconnect; `config --local spex.recordsBranch <branch>` in a project's clone, unset to stop syncing; `update-ref -d refs/remotes/records/spex` to forget what was last read;
- commit-writing commands carry `-c commit.gpgsign=false -c core.hooksPath=/dev/null`, and `-c user.name=Spex -c user.email=spex@<hostname>` only where `var GIT_COMMITTER_IDENT` fails;
- state: `--version` once per assembled state, `rev-parse --show-toplevel --absolute-git-dir`, `symbolic-ref -q --short HEAD`, `rev-parse -q --verify` of `HEAD^{commit}`, `refs/remotes/records/spex^{commit}` and `MERGE_HEAD`, `rev-list --left-right --count <head>...<remote>`, or `rev-list --count` where nothing was read, `status --porcelain -z --untracked-files=all --no-renames`, and `config --local --get spex.bootstrap` for an untouched bootstrap [[space-59](#space-59)];
- a new clone: `init -q -b spex`, falling back to `init -q` then `symbolic-ref HEAD refs/heads/spex`;
- save: under a temporary index, `add -A` of the catalog's own changed paths and `write-tree`, `check-attr` telling the files Git LFS carries; `diff --cached --name-only -z`; `rm --cached` of an earlier-format session; `read-tree <tree>` and `checkout-index -a -f --prefix=<private copy>/`; `commit-tree <tree> -p <head> -m <message>`; `update-ref refs/heads/spex <commit> <head>`; `reset -q` on refusal; and for every version check, `hash-object --stdin-paths` over a unit's files;
- check: `ls-remote --heads <url> refs/heads/<branch>`, or of every head for a Refresh and a quiet sync, then `-c fetch.unpackLimit=1 fetch --progress --no-tags --no-write-fetch-head <url> +refs/heads/<branch>:refs/remotes/records/spex`, and `lfs fetch` where that branch uses LFS;
- plan: `merge-base`, `ls-tree -rz --full-tree <rev>` per revision, and the working tree's tree as at Save;
- labels and diffs: one `cat-file --batch` over the files of each session side summarized [[space-33](#space-33)], `cat-file blob <oid>` per other described file, `log -1 --format=%ct <rev> -- <paths>` for a side's change time, `diff --no-color <ancestor> <side> -- <path>` for `records.diff`;
- apply: under a temporary index, `read-tree HEAD`, `update-index -z --index-info` setting or removing each path of a unit taken from the branch and `write-tree`, then that tree checked out into a private copy as at Save; `cat-file blob <oid>` per file of a unit written; `read-tree <tree>` and `update-index -q --refresh` on the clone's index; `commit-tree <tree> -p <head> -p <remote>`, or none on a fast-forward, and `update-ref refs/heads/spex <commit> <head>`;
- push: `push --progress --no-follow-tags records refs/heads/spex:refs/heads/<branch>`, the remote `records` named for that command alone in a project's clone;
- opening: `init -q`, `symbolic-ref HEAD refs/heads/spex`, the check's fetch, `update-ref`, the branch's configuration and `reset -q --hard` in the private folder; `clone --progress -- <code address> <partial folder>` for the code;
- a failure is classified under `LC_ALL=C` in this order, the first rule its output matches giving the cause of [[space-15](#space-15)], and nothing Git prints is shown with a credential, its progress or the folder a clone names first:

| Output | Cause |
| --- | --- |
| a killed child | `timeout` or `stopped` |
| "Could not resolve host", "Connection refused", "Network is unreachable", HTTP 502 to 504 | `unreachable` |
| a content-size rejection: a whole `remote:` sentence, case-insensitively, "You are attempting to check in one or more blobs which exceed the <limit> limit", with an optional single ASCII identifier and colon before it and an optional final period or colon; <limit> is a nonnegative quantity of at most twelve digits with an optional decimal of at most six, followed by `byte`, `bytes` or a `K`, `M`, `G` or `T` unit as `B` or `iB`, whitespace allowed before the unit, or the words "size" or "file size"; the number is shown only where every such sentence carries the same quantity and unit; quoted sentences, file names, addresses and a bare hook decline establish nothing | `size_limit` |
| "[remote rejected]", "protected branch", "pre-receive hook declined" | `refused` by the repository's rule |
| "Permission denied", HTTP 403 | `refused` |
| "Authentication failed", "could not read Username", "terminal prompts disabled", "Host key verification failed", HTTP 401 | `reauth` |
| "Repository not found", "does not appear to be a git repository", HTTP 404 | `gone` |
| "[rejected]" with "fetch first" or "non-fast-forward" | `rejected` |
| anything else | `git` |

#### space-33

The core shall compute one three-way plan for each read or sync of a clone — this computer's tree, its branch as last read, and their common ancestor — over every tracked path, grouping paths into units and classifying each unit by complete bytes and existence under the selection rule [[storage-11](storage.md#storage-11)]:

| Side | Tree |
| --- | --- |
| mine | the working tree for the lists of [[space-7](#space-7)] and [[space-8](#space-8)]; `HEAD` inside a sync |
| remote | `refs/remotes/records/spex`; `HEAD` itself before the branch was first read, and the empty tree where the branch does not exist |
| ancestor | `merge-base(HEAD, refs/remotes/records/spex)`; `HEAD` before the branch was first read; the empty tree while combining; the plan withheld for separate histories otherwise |

- a working-tree reading's plan and branch counts use the same captured commit identities for `HEAD` and the branch, rather than resolving those names again after awaited work;
- session choice titles, turn counts and activity read the selected revision through Playbook's shared history reader, with its replay and blob files from that revision and no changes to the live session [[storage-11](storage.md#storage-11)]; a side's summary is kept in memory by the blob ids of its files, so a side unchanged since its last summary is not read again;
- units: every tracked file of `sessions/` named for one session — `sessions/<uuid>.json` with every file of `sessions/<uuid>.replay/`, `sessions/<uuid>.blobs/` and `sessions/<uuid>.assets/` ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)) — `intents/<uuid>.json` with `intents/<uuid>.assets/`, `authoring/<uuid>.json` with its records and assets, `spex.yaml` with `spex.lock` wherever a clone holds them [[storage-1](storage.md#storage-1)], a folder holding `meta.yaml` on any side with every file under it [[storage-11](storage.md#storage-11)], and each other tracked path alone; a bundle unit taken from a side needs every file of it on that side or none;
- a unit is local where mine differs from the ancestor and remote does not, incoming where remote differs and mine does not, a conflict where both differ from the ancestor and from each other, and agreed otherwise;
- unknown units, duplicate choices, and choices contrary to a decided unit are refused before any write; the command-line tool keeps its contract [[storage-10](storage.md#storage-10)], sharing this plan, the validator and the application code behind a seam that takes a caller-supplied ancestor and whether the working tree holds the apply's base [[space-19](#space-19)] or Git's merge output.

#### space-34

The core shall derive a unit's label and side summaries from the bytes of the side described, never from the live index alone:

- a session's title is the first `turn_started` prompt of that side's replay, read through the stream fold until it is found; its turn count and last activity come from that side's records;
- an intent's title is its text's trimmed first line, or its attachment names where the text is blank;
- an authoring session's title is its first queued entry's text;
- the environment unit lists which of its two files changed; Settings, Code, Sync rules and Other carry no detail beyond the change and time.

### Explorer

#### space-35

The core shall build each `records.tree` level by reading one directory of the clone without following symlinks, confined to the clone's real path, reporting `.git` as one closed entry never read, and mapping each path to its family and its sharing mark, "Shared" where the branch as last fetched holds the path with the bytes the working tree has:

| Path | Family |
| --- | --- |
| `sessions/<uuid>.json` / `.replay/` / `.blobs/` / `.hints.json` / `.assets/` | session manifest / session records / session chunks / provider hints / session attachments ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)) |
| `sessions/<uuid>.spex.json` | legacy session sidecar |
| `.lock*`, `sessions/.<uuid>.lock*`, `.spex-apply.json` | lease; sync repair marker |
| `intents/<uuid>.json`, `intents/<uuid>.assets/` | intent; intent attachments |
| `authoring/<uuid>.json` / `.records.jsonl` / `.assets/` | authoring session; its records; its attachments |
| `spex.yaml`, `spex.lock`, `.spex/` | spec package requests; spec package lock; installed spec packages with their placed skills |
| `config/playbook.config.yaml`; `*.bak*`, `*.backup*` | Settings; config backup |
| `project.json` | code remote |
| `.gitignore`, `.gitattributes` | sync rules |
| `*.tmp` | temporary write |
| a folder outside `config/`, `sessions/`, `intents/`, `authoring/`, `placements/`, `.spex/`, `local/` and `.spex-uploads/` holding `meta.yaml`, the outermost where two nest, and every path under it no row above names | spec package |
| other | Not a Spex file |

- a path in an ignored family of the catalog is marked ignored whatever Git reports [[storage-1](storage.md#storage-1)];
- a session in an earlier storage format, every file named for it, and `.legacy-sessions/` are left out of the listing, and a `records.tree` or `records.read` of one of their paths or one under them answers not found, ignored as if absent ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md));
- `records.read` refuses a path resolving outside the clone or through a symlink, withholds provider hints and config backups, and caps text at 256 KB or 2,000 lines on complete lines.

## Verification

### Core

#### space-37

When an integration suite runs a real core on a fresh home and names a local bare repository for its records, it shall assert the first computer's path:

- without Git the state carries the install guidance; with it, the global records and an added working folder's project stand on this computer only, their commits holding portable files alone [[space-1](#space-1)] [[space-30](#space-30)] [[space-61](#space-61)];
- connecting keeps the address once, in the global clone's own Git configuration, and disconnecting removes it with every record and branch name kept [[space-144](#space-144)] [[space-152](#space-152)];
- a project's first sync pushes its branch alone and records its time and counts, which a restart reads again and another repository clears [[space-12](#space-12)] [[space-145](#space-145)] [[space-22](#space-22)];
- a running compile, a session's lease held outside and writes beneath the clone refuse no sync; a second Sync joins the first and Stop ends a held child [[space-11](#space-11)] [[space-21](#space-21)] [[space-16](#space-16)];
- a Sync asked while a Refresh fetches the clone's branch makes no Save commit until that fetch ends [[space-21](#space-21)];
- a planted `MERGE_HEAD` reads as a pending merge and refuses that clone's sync, and a blocking diagnostic of one clone refuses that clone alone, one whose path prefixes it admitted [[space-11](#space-11)];
- a home of format 1, 2 or 3 that an earlier Spex synced elsewhere opens with every project, session and intent, its former remotes left alone, and syncs with the repository named now [[space-12](#space-12)] [[space-145](#space-145)].

#### space-38

When an integration suite runs two real cores on two scratch homes sharing one bare repository, it shall assert the sync loop of one spex repository:

- the second home's global records join with one Settings choice, and a project's session of the first lands there with its history served and the ledger announced [[space-13](#space-13)] [[space-20](#space-20)];
- a project intent added on each home lists on the other after a sync with no choice asked, the newer queue reading the older first [[space-12](#space-12)] [[space-33](#space-33)];
- both homes editing the same intent, and both changing the same session, each yield one conflict whose repository choice replaces the unit whole, clears the planted hints file and the `viewed:` marker, and publishes history-replaced before the summary; a delete-versus-modify row deletes the unit when the deleting side is chosen [[space-14](#space-14)] [[space-17](#space-17)] [[space-19](#space-19)] [[space-20](#space-20)];
- the configuration changed differently on both sides is one Settings conflict and no conflict marker or `MERGE_HEAD` ever appears in either clone [[space-19](#space-19)] [[space-33](#space-33)];
- a chosen unit that fails validation stops at Apply naming the file with every clone file byte-identical to before [[space-15](#space-15)];
- an incoming intent changed on this computer after Save is refused at its write with the change kept and no merge commit, the sync restarting once from Save into a choice for it; with the repository's side chosen and the intent changed again before each of two writes the sync stops, and Retry with that choice takes the repository's unit whole [[space-19](#space-19)] [[space-15](#space-15)] [[space-31](#space-31)];
- an incoming file whose parent is replaced with a symbolic link after Save stops at Apply without reading or changing the linked destination, committing a merge or changing the index [[space-19](#space-19)] [[space-15](#space-15)];
- a push rejected because the peer advanced after the check re-checks once and succeeds; advanced again, it stops "changed again" with the merge kept and `ahead` reported [[space-12](#space-12)] [[space-15](#space-15)];
- a fast-forward sync leaves `spex` equal to the branch with no merge commit, clears the hints of its changed session, and, under process umask `022`, leaves no `sessions/` entry wider than `0600` [[space-19](#space-19)] [[space-20](#space-20)];
- a marker planted with a half-written selection is repaired at startup into the recorded commit before `records.get` answers, a marker left standing after its merge landed is cleared with nothing re-applied, a marker whose file was changed since by another hand is removed with that change kept and no merge commit, the next sync saving the change and asking a choice for it, and a marker whose merge never landed under a `spex` a terminal commit moved on is removed with nothing written; a session the interrupted apply had already written whole loses its hint and viewed marker [[space-67](#space-67)] [[space-19](#space-19)];
- a terminal commit landing while Save validates refuses the Save with that commit and the changed file kept, and a file rewritten after validation stays a local change while the validated bytes are committed [[space-12](#space-12)] [[space-15](#space-15)]; a file another process leaves invalid during an Apply stands as the refresh's finding, admits the next sync whose Save names it, and once the reader repairs it the sync after goes through with the core still running and the finding cleared [[space-20](#space-20)] [[space-11](#space-11)];
- a session another process holds through an Apply that writes only an incoming intent stops nothing; held while the Apply would write it, beside an incoming intent dispatched to that session's newer turn, it stops the sync naming it with no merge commit, the marker kept and the intent not yet written; still held across a restart, the startup repair stands as a blocking issue and a Retry stops naming the session with the marker kept, and after its release the next Retry finishes both units into the recorded merge, which the ledger then lists [[space-19](#space-19)] [[space-15](#space-15)] [[space-67](#space-67)] [[space-20](#space-20)];
- a selection half applied — the repository's replay of a session both sides changed landed, its manifest not — whose startup repair a session lease held elsewhere refused, standing as a blocking diagnostic of that session's file, admits the Sync asked once the lease is released, which finishes the recorded merge with the repository's manifest and replay and leaves no issue [[space-11](#space-11)] [[space-67](#space-67)];
- two Syncs sent together over a marker a released lease left are both accepted as one operation, with one merge of the recorded sides on the Save commit, the marker gone, and no state broadcast from the first send to that sync's end naming the marker as an issue [[space-67](#space-67)] [[space-21](#space-21)];
- a session an earlier release saved and synced in schema 7, with its attachment, is neither listed nor reported, and the next sync's Save takes it out of Git and the pushed tree while every one of its files stays in place [[space-12](#space-12)], the local list and the count to send leaving it out before that Save [[space-7](#space-7)] and the explorer's listing leaving it out [[space-35](#space-35)]; so is one standing as its record stream alone, with or without a desktop sidecar, tracked or not, while the clone's other records sync [[space-12](#space-12)] [[space-7](#space-7)];
- a file of a clone that validation refuses stops the sync at Save with Retry, and once the file is repaired that Retry syncs [[space-15](#space-15)];
- a missing repository, an unreachable host and a sleeping transport stop `gone`, `unreachable` and, within a test-shortened limit, `timeout`, each with its guidance [[space-15](#space-15)] [[space-50](#space-50)] [[space-32](#space-32)];
- a transport that reports progress for longer than that limit is not ended by it, and its failure is told in Git's words without the progress [[space-15](#space-15)] [[space-32](#space-32)];
- a refused sign-in and a repository not seen each stop with the guidance of the address's form — another host over HTTPS, GitHub over HTTPS and, for a refused key, SSH — and a push the repository's own rule refuses carries the repository's words and no access guidance [[space-15](#space-15)] [[space-50](#space-50)];
- an unsafe parent introduced while a later session lease is awaited leaves the first session written, stops with the repair marker and deferred-refresh diagnostic, reads no linked intent body during the stop broadcast, and finishes repair and refresh on Retry after the parent is restored [[space-19](#space-19)] [[space-20](#space-20)] [[space-67](#space-67)].

#### space-39

When an integration suite writes local changes of every unit kind into a clone, it shall assert the listings and the explorer:

- the local list carries a titled session as new, an intent by its title, an authoring session, "Settings changed" with a diff, "Code remote changed" and "Sync rules updated", in the kinds' order, and in a clone holding `spex.yaml` with `spex.lock` "Spec packages changed" with a diff in its place [[space-7](#space-7)] [[space-34](#space-34)]; a spec package's folder reads as one row of its own, labelled with the folder ending `/`, its every file among its paths [[space-7](#space-7)] [[space-33](#space-33)];
- two computers whose folders reach one code repository by different addresses leave the recorded address and the branch as they were, and one whose folder names another repository records it [[space-12](#space-12)];
- after a peer pushes, a Refresh lists the incoming units the same way with conflicts marked and ahead and behind counted, and `records.diff` returns a patch for Settings on each side and refuses a session and an intent unit [[space-8](#space-8)] [[space-10](#space-10)];
- `records.tree` maps every catalog path to its family and sharing mark with session and intent owners, a file reading "Shared" only once the repository holds it as it is here, reads an empty directory of a tracked kind as not yet shared, reports `.git` closed, `.spex/` as staying here, a spec package's folder and a file under it as spec package and a stray file as not a Spex file, leaves out a session in an earlier storage format and `.legacy-sessions/`, answering not found for a path in them, and neither follows nor lists through a planted symlink; `records.read` pretty-prints JSON, returns YAML, Markdown and JSONL text, cuts a long log on a line, withholds a hints file, and refuses `../` [[space-23](#space-23)] [[space-24](#space-24)] [[space-35](#space-35)].

#### space-51

When an integration suite reports diagnostics on a home holding a clone no pair names and sessions recorded under a directory, it shall assert the repair contract:

- the diagnostics fold to one repair naming the spex repository by its project name, carrying the recorded directory and the count of sessions there [[space-46](#space-46)];
- an import requiring the same folder joins that repair, while an unrelated missing-directory report keeps its own row [[space-46](#space-46)];
- a rebind to a chosen folder, carrying the repair's recorded directories as aliases, pairs the saved records without promising relocated continuation [[space-47](#space-47)];
- a rebind refused because the folder is inside another working folder, because the folder is another spex repository's, or because that repository's turn is running leaves the repair standing with its reason [[space-47](#space-47)];
- a repair still counts while drawn, while declining reduces the count and writes only this computer's preference, the count and postponement surviving a core restart and changed folder findings, and direct folder selection removing the repaired task and its postponement [[space-49](#space-49)] [[space-54](#space-54)];
- answering a repair the core does not report is refused [[space-54](#space-54)];
- a recorded directory that is here and a work tree root no pair names is proposed, one that is absent is reported absent and proposed not at all, and no directory outside those the repair names and the shared-parent candidate is examined [[space-53](#space-53)].

#### space-52

When an integration suite reads a working folder's remote carrying a credential, and Git prints an address its own settings gave a password, it shall assert that an address carrying a credential in any form is refused before it is written to `project.json` [[space-5](#space-5)] and that no message or command the core reports carries the password [[space-15](#space-15)] [[space-32](#space-32)].

#### space-76

Where the place of a project being opened from the records repository is taken while its records arrive, when the integration suite lets the opening finish, on every platform and on Windows on the Node the app ships, it shall assert that the project takes the next free place with what stands at the first left as it is, that asking for it twice is one opening, and that no private folder of it remains, its read-only Git objects removed with it [[space-63](#space-63)].

#### space-105

Where a real core syncs a clone with a records repository, the test suite shall assert coherent readings across controlled Git barriers:

- a read held while its counts are read never pairs a completed Refresh's phase with the earlier incoming list [[space-29](#space-29)] [[space-8](#space-8)];
- a read begun before a Refresh cannot replace its completed plan when that read resumes, with the retained remote diff still naming the incoming unit [[space-29](#space-29)] [[space-10](#space-10)];
- an idle read held after capturing the tracking ref cannot replace the plan a later idle read completed after that ref advanced, with the retained remote diff still naming the incoming unit [[space-29](#space-29)] [[space-10](#space-10)];
- a read whose captured branch names move while it waits computes its branch counts and three-way lists from the captured commits consistently [[space-33](#space-33)].

#### space-129

Where a real core syncs a project whose working folder is a Git repository, the integration suite shall exercise a code remote published after registration and assert the Save refresh:

- adding and pushing `origin` then syncing updates the local and published project file and exposes the metadata a second home uses to open the code [[space-12](#space-12)] [[space-63](#space-63)];
- changing and removing `origin` update that metadata on later syncs [[space-12](#space-12)];
- a credential-bearing remote refuses Save and leaves the previous project file unchanged [[space-12](#space-12)];
- reads alone and an unavailable or non-root paired folder leave the metadata unchanged [[space-12](#space-12)].

#### space-130

When an integration suite holds a clone's lists recomputation at its session's summary, asks for the records state twice more meanwhile and then releases it, it shall assert:

- the two later reads recompute that clone's lists once between them, after the held one, and every read lists the session by its title [[space-31](#space-31)];
- the session's files are read through one `cat-file --batch` per summary and never one `cat-file blob` each, and a further read of the unchanged session reads none of its files again [[space-32](#space-32)] [[space-33](#space-33)].

#### space-142

When real cores send and receive records whose attachments Git LFS carries, the integration suite shall verify their transport:

- a Check brings a cold reader the objects before its Apply, over HTTP and over SSH alike [[space-8](#space-8)] [[space-12](#space-12)] [[space-19](#space-19)];
- a large file added here is pushed with its object and is no unit too large [[space-12](#space-12)] [[space-151](#space-151)];
- Stop during a held LFS Check ends the transfer before Apply, with `HEAD`, the index and the local asset unchanged [[space-16](#space-16)] [[space-12](#space-12)].

#### space-156

When an integration suite connects a real core to repositories of each kind below, it shall assert the outcome:

| Repository | Outcome |
| --- | --- |
| an address malformed, on another scheme, with a host beginning with a hyphen, carrying a credential or a query, or on `http://` or `git://` | refused before Git runs, nothing connected [[space-5](#space-5)] [[space-144](#space-144)] |
| a registered project's code, its address spelled in another scheme, port or letter case | refused naming the project [[space-144](#space-144)] |
| one connected before a project whose code it holds | the folder refused as it is added or paired, and a project whose code moved there later stopped at Save on its first and later syncs, the repository unchanged [[space-170](#space-170)] |
| one a stranger can read | refused, the stranger's read carrying nothing of the reader's configuration [[space-144](#space-144)] [[space-32](#space-32)] |
| one a stranger cannot read, or whose answer to the stranger never comes | connected, the latter within the bound, with no word of it; not awaited where the reader's own read fails [[space-144](#space-144)] |
| one holding other branches and no `spex` | connected only once confirmed, the branches named [[space-144](#space-144)] |
| another one while projects here have a branch | connected only once confirmed, their number named, each then sent whole [[space-144](#space-144)] [[space-146](#space-146)] |
| another one, the change cut short at either of its writes | connected by asking again, no project's record deleted [[space-144](#space-144)] |

#### space-157

When an integration suite gives projects their branches in a real core, it shall assert the rules of a branch:

- the name offered follows a project's letters and digits in any script and is numbered where another project here has it [[space-145](#space-145)];
- a name outside `project/`, one another project here uses, a new one already there and an existing one gone are each refused with the project still on this computer only [[space-145](#space-145)];
- the branch of a project here that stopped syncing is refused to another project, asked to combine or not, with nothing applied or sent, and that project's conversation continues and its own first sync takes the branch [[space-169](#space-169)] [[space-147](#space-147)];
- the records of one project that another computer put in the branch of a second stop the second's sync, its branch kept, until the first is removed here [[space-169](#space-169)];
- a branch deleted at the repository turns its row removed after a Refresh and after a sync and is never made again by either, until "Send again" pushes the records or Stop syncing forgets the branch with both copies kept [[space-148](#space-148)] [[space-147](#space-147)] [[space-8](#space-8)].

#### space-158

When an integration suite runs a second computer's core over a repository the first has filled, it shall assert how a project opens there:

- connecting takes the first's global records with no choice asked where the second holds nothing of its own [[space-59](#space-59)] [[space-144](#space-144)];
- the project is listed as not on this computer, and Open brings its records and its code and pairs them, its conversation read there and assigned to the first [[space-61](#space-61)] [[space-63](#space-63)];
- a branch outside `project/`, a folder in use and a project already here are refused; without a folder the records come alone [[space-63](#space-63)];
- a project that stopped syncing is not opened beside itself, in its own folder or another, nor from a second branch holding its records, with nothing kept and its conversation continuing; the branch chosen at its first sync, its row alone remains; another computer's project with records of its own opens [[space-63](#space-63)] [[space-61](#space-61)];
- records that name no code address, or one out of reach, stay with the cause on the row until a folder is chosen [[space-63](#space-63)] [[space-15](#space-15)];
- an opening stopped by the reader keeps nothing and is retried, and one cut short by a crash at any step is cleared at the next start [[space-63](#space-63)] [[space-16](#space-16)];
- the clone is written for its owner alone while the core's umask stays as it was [[space-32](#space-32)].

#### space-168

Where `core.sshCommand`, `GIT_SSH` or `GIT_SSH_COMMAND` names a program that notes its arguments, when an integration test lists a repository at an SSH address, it shall assert which program runs and with which options, for each of the cases and for two set at once [[space-167](#space-167)].

#### space-159

When an integration suite syncs several clones of real cores at once, it shall assert that two projects sent from two computers push to branches of their own with neither checked again [[space-12](#space-12)], and that Sync all takes the global records, then each project with a branch in turn, past one that needs a choice, a project without one staying here [[space-146](#space-146)].

#### space-160

When an integration suite runs real cores with a shortened quiet wait, it shall assert the quiet sync:

- a start lists the repository once and syncs only the clones one side of which moved [[space-149](#space-149)];
- a clone still being read at start sends nothing until its sessions are accounted for, then joins that round if still eligible [[space-149](#space-149)];
- a turn's work is sent once its project has rested, a project with no branch staying here, and a turn running or begun meanwhile keeps its project's records from it [[space-149](#space-149)];
- a deletion, a choice and a removed branch wait for the reader over later rounds as they were [[space-150](#space-150)] [[space-14](#space-14)] [[space-148](#space-148)];
- its Git is told to open no sign-in window and to ask no program for a password, and the reader's own sync's is not [[space-149](#space-149)];
- saved global settings are sent after the wait with no turn run, several saves in one round, a project's with its own records, and an agent set for this computer alone sends nothing [[space-149](#space-149)];
- a failure shows once and is tried again only in the next round [[space-149](#space-149)];
- the reader's own Sync, a change of repository and quitting take over from one that hangs, whose row never reads as stopped by the reader [[space-149](#space-149)] [[space-21](#space-21)];
- a repository that never answers holds up neither the start, a client nor quitting, and nothing is sent at quit [[space-149](#space-149)];
- projects that settle together each sync one round at a time [[space-149](#space-149)].

#### space-161

When an integration suite gives records of a real core a file over 50,000,000 bytes, it shall assert that the whole unit — a conversation by its title among them — stays out of the commit and is listed with its size while the rest syncs, that one sent before is never taken for deleted, and that it is sent once smaller [[space-151](#space-151)]; and that a repository whose own rule refuses a file's size stops the push `size_limit` with the limit it stated and no word of its hook [[space-15](#space-15)] [[space-50](#space-50)].

#### space-162

When an integration suite begins conversations in projects whose newest stopped session is this computer's or another's, it shall assert that the first's work is taken up and the second's never is, its files unchanged [[space-155](#space-155)].

### Surface

#### space-163

Where the Records surface renders over a controlled command connection, the integration suite shall assert the card and the rows:

- not connected, the card says what connecting does, what to create and who can read the records, and names no host; Connect reads "Connecting…" until the core answers, a refusal keeps the address with its command beside it, and only "Use it" sends the address confirmed [[space-153](#space-153)];
- connected, the card shows the address and a failed read with its command; Change… and Disconnect confirm in place and give the focus back; Sync all rests where every sync waits for the reader [[space-154](#space-154)];
- every state of a row reads its phrase with at most its one act, and none while nothing is connected [[space-120](#space-120)] [[space-1](#space-1)];
- "Sync…" shows the branch to change, or the one already there chosen where it has the project's name, and a refusal keeps the name; the global records ask for none [[space-145](#space-145)];
- Resolve opens the picker, whose choices wait for every row, survive a closed row and are sent once confirmed [[space-9](#space-9)] [[space-17](#space-17)] [[space-18](#space-18)]; separate histories, a removed branch and waiting deletions each offer their own way on [[space-13](#space-13)] [[space-148](#space-148)] [[space-150](#space-150)];
- a stop shows its step, cause, guidance and command, one at Save over a refused file offering Retry on its row and its card [[space-15](#space-15)] [[space-120](#space-120)], and a too-large unit its size [[space-151](#space-151)];
- a quiet sync marks its row and moves neither the live region, the focus nor the panel [[space-149](#space-149)];
- a project elsewhere asks for its folder, the native picker where there is one, and one here without a folder offers "Choose folder…" [[space-111](#space-111)];
- a project whose opening stopped because its records are here stands once, on its row, whose Details carries the way forward without Retry, its branch still offered to a first sync [[space-63](#space-63)] [[space-120](#space-120)];
- the panel opens beneath its row with its tabs, and Escape and Close return the focus, stopping no sync [[space-125](#space-125)];
- Show in folder reveals through the native bridge, and Copy path falls back to a selectable field [[space-26](#space-26)];
- no visible text uses the words [[space-27](#space-27)] excludes.

#### space-56

Where the Records surface renders over a home whose issues list holds three unanswered repairs, each proposing its recorded folder, when the reader dismisses the first, activates the third's "Use <folder>", lets the core deliver a re-read, activates Refresh, then the second's "Use <folder>" and then the dismissed first's, the core reporting after each act what then remains, the test suite shall assert through the surface:

- the dismissed row moves to Dismissed with its folder action available, and the review remains neutral and Files & history shows the remaining unresolved count [[space-124](#space-124)] [[space-49](#space-49)] [[space-1](#space-1)];
- the third row gives way in its own place to an outcome confirming the chosen folder and a live-region announcement of that outcome [[space-48](#space-48)];
- focus rests on the second repair's "Use <folder>", wrapping past the declined row [[space-48](#space-48)];
- the core's re-read retains the active outcome and remaining task in their places and the dismissed task in Dismissed [[space-48](#space-48)] [[space-124](#space-124)];
- after Refresh the outcome is gone, the second task remains active and the dismissed first task remains under Dismissed [[space-48](#space-48)] [[space-124](#space-124)];
- the second's "Use <folder>" leaves the live region confirming its saved folder and focus on its outcome's Open project, which opens that project [[space-48](#space-48)];
- the dismissed repair's "Use <folder>" leaves both outcomes in active review with the core reporting no diagnostic, focus on the new outcome's Open project, until Refresh closes the list [[space-48](#space-48)].

#### space-107

Where the Records surface uses the production store over a controlled command connection, when Disconnect, Stop syncing or declining a repair returns an older running-state reply after a completed-state broadcast, the test suite shall assert that the displayed completion is retained and an unsuperseded reply to each action still applies [[space-106](#space-106)].

#### space-122

Where the Records surface renders over a controlled command connection reporting folder recovery and unfolded diagnostics, the integration suite shall assert the English and Chinese review flow:

- an incomplete folder task shows reading in place of counts, with no false missing-session instruction, then shows its final count and previews without a manual refresh [[space-46](#space-46)];
- optional recovery starts closed behind Files & history with the core's positive count and warning icon, its accessible name identifying that number as notices, a zero count leaving neutral Files & history with no icon, while only a blocking diagnostic opens attention-styled review [[space-1](#space-1)] [[space-55](#space-55)];
- review explains location, reading and locating project files once above the tasks, without claiming that project files are absent, repeating per-project instructions or adding leave-for-later guidance; when all folder tasks report zero conversations, the introduction makes no saved-history or read-now claim [[space-55](#space-55)];
- named projects have separate groups, including equal names at distinct identities, and unnamed history shows Earlier conversations with every previous folder; previews have conversation icons and known-date or untitled fallbacks [[space-46](#space-46)];
- opening an identified conversation shows its saved transcript with no registered project or folder choice, starts no turn and sends no folder change; previews without an identity remain text and a removed session's stale preview stays on Records with a Refresh instruction [[space-46](#space-46)];
- Locate folder opens the selected group's existing-folder editor, explains why files are needed and that none are created or downloaded, starts empty when the recorded folder is unusable, keeps the candidate on refusal and sends only that group's confirmed choice, leaving the other groups unchanged and Cancel and Escape sending nothing [[space-47](#space-47)];
- Dismiss lowers the count once and preserves unrelated active notices [[space-49](#space-49)], confirms preservation and names Dismissed within Records → Files & history, where all-dismissed folder tasks remain reachable at zero after a remount and reconnect without a registered project [[space-124](#space-124)] [[space-55](#space-55)], and a saved-folder outcome does not claim all imports succeeded [[space-48](#space-48)];
- diagnostics show only that saved data cannot be used, with technical evidence collapsed and expandable [[space-121](#space-121)];
- diagnostics and blocking repairs offer no dismissal, an ordinary Files & history visit leaves Dismissed collapsed, and return from a saved conversation reveals its dismissed folder choices in Files & history [[space-124](#space-124)].

#### space-131

Where the Records surface renders over the production store holding an idle session of the shown project, the integration suite shall assert the re-reads announcements prompt, each debounced by 300 ms:

- `session.state`, `session.removed`, `intents.changed` and `config.state` delivered together re-read once, and a minute of silence re-reads nothing [[space-2](#space-2)] [[space-29](#space-29)];
- a `session.state` starting that session's turn re-reads once, and further `session.state` for it with the same `live`, `turnActive`, `title` and `turns`, and `intents.changed` naming its project, re-read nothing while that turn runs [[space-2](#space-2)] [[space-29](#space-29)];
- an intent this page queues while that turn runs re-reads once after the core accepts it [[space-2](#space-2)] [[space-29](#space-29)];
- an `intents.changed` naming a project with no running turn re-reads once while that turn runs, alone or beside that turn's project [[space-2](#space-2)] [[space-29](#space-29)];
- a `session.state` settling that turn re-reads once, and a new session's first `session.state` re-reads once [[space-2](#space-2)] [[space-29](#space-29)].

### Journeys

#### space-36

Where the harness boots two served homes over one bare repository, the first with a project and a finished session, the test suite shall assert the two computers' days through their pages:

- the first connects the repository, its global records syncing and its project reading "On this computer only"; "Sync…" offers `project/<name>` and the project then reads synced [[space-153](#space-153)] [[space-61](#space-61)] [[space-145](#space-145)];
- the second connects it, combines its own global records and opens the project from "Not on this computer" with its records and code, the first's session in its sidebar and its queued intent on Overview [[space-13](#space-13)] [[space-111](#space-111)] [[space-63](#space-63)] [[space-20](#space-20)];
- a session run there is sent after the turn with no act of the reader, and what the first sent arrives with it [[space-149](#space-149)];
- a setting changed on both waits as a choice, which the page resolves [[space-14](#space-14)] [[space-17](#space-17)] [[space-18](#space-18)];
- the branch removed at the repository reads so, "Send again" makes it again, and Stop syncing keeps both copies [[space-148](#space-148)] [[space-147](#space-147)].

#### space-40

When a standalone browser journey uses a fresh home, the suite shall verify a project's lifecycle on one computer:

- Add registers an existing folder and Create makes a local working folder, both listed under "Records on this computer" with no destination asked [[space-1](#space-1)];
- after connecting and one project's first sync, the other still reads "On this computer only" [[space-61](#space-61)] [[space-145](#space-145)];
- Sync and Explore stand attached to a row [[space-125](#space-125)], and after Disconnect every record remains [[space-152](#space-152)];
- a project whose folder is gone keeps its saved conversations readable from Files & history [[space-46](#space-46)] [[space-55](#space-55)].

#### space-41

Where the harness boots the served shell on a home whose project a peer home has pushed to — the peer holding a differing configuration, the same session changed and an intent it queued — the test suite shall assert the daily sync with conflicts through the page:

- Refresh lists the peer's session, Settings and intent under "To receive (3)" with the conflicts marked and a draft typed elsewhere kept [[space-8](#space-8)] [[space-2](#space-2)];
- Sync ends "Changed here and in the repository" with Apply disabled reading "0 of 2 chosen" and the Records entry marked; "Take the repository's" for the session and "Keep this computer's" for Settings by keyboard enable Apply; its confirm names one replaced record with Cancel focused, Escape keeps the choices, and confirming ends "Synced just now" with what was sent and received, the mark gone [[space-1](#space-1)] [[space-9](#space-9)] [[space-14](#space-14)] [[space-17](#space-17)] [[space-18](#space-18)] [[space-12](#space-12)];
- View diff on the Settings row shows "Changes on this computer" and "Changes in the repository" [[space-10](#space-10)];
- the session's tab shows the repository's turns and Settings shows this computer's configuration [[space-20](#space-20)];
- no visible text on the surface uses the words [[space-27](#space-27)] excludes.

#### space-42

Where the harness boots the served shell with the demo project registered and a finished session, the test suite shall assert the exploring journey through the page:

- the Explore tab lists the session's node titled by its first turn, its manifest "Shared" once the project has synced, its hints file "Stays here" and its records offering Open session; selecting the manifest previews pretty-printed JSON and selecting the hints file reads withheld [[space-23](#space-23)] [[space-24](#space-24)];
- an empty directory of a tracked kind — `intents/` before any queued intent — reads "Not yet shared", never "Stays here" [[space-23](#space-23)];
- "Stays on this computer" names the eight families with their reasons [[space-25](#space-25)];
- the served page offers Copy path beside the repository and no reveal control, and acknowledges the copy [[space-26](#space-26)].

#### space-43

Where the harness boots the served shell on a home whose project carries local changes of every kind and a sync ended in choices, when the journey shows Records with its Sync tab and Explore tab at the widths 320, 480, 640, 800, 1024 and 1280 pixels, each at 800 and 400 pixels tall, with the sidebar collapsed and, from 480 pixels, open ([DR-041](../decisions/041-chrome-that-fits.md)), the test suite shall assert fit through the page, naming every offending element:

- the page scrolls in neither direction, no element outside the diff canvas is wider than its box, within every header, card, row, list row and picker row no two visible siblings overlap and every child lies inside its parent, and every control keeps its accessible name at every width [[space-28](#space-28)];
- the connect card, its confirmation, a first sync's form, each question a row asks and each stop fit the narrowest pane and a wide one in both interface languages [[space-28](#space-28)];
- a long-named project not on this computer or without a folder aligns its name and opening action on the leading line, its phrase and code location beneath the name, wrapping without overlap at narrow widths [[space-1](#space-1)] [[space-28](#space-28)];
- at the wide viewport with overflowing content, the centered column is at most 48rem and scrolling over each empty side gutter moves the surface, with the page still [[space-28](#space-28)];
- the selected row and its records share one continuous expansion before the next row [[space-1](#space-1)] [[space-125](#space-125)], and Explore retains its bounded viewing area, internal scrolling and tree-preview reflow [[space-28](#space-28)]; visual evidence includes the owning project row and neighboring rows in both themes and both interface languages.

#### space-44

Where the harness boots the served shell with a project whose sync ended in choices, when the Records surface is scanned by axe-core at WCAG 2.1 AA in the light and the dark theme, the test suite shall assert no serious or critical violation, with the picker's radio groups, the tree, the lists and the tabs named for assistive technology [[space-17](#space-17)] [[space-23](#space-23)] [[space-1](#space-1)].

#### space-164

Where the harness boots the served shell with no records repository, the test suite shall assert connecting through the page:

- an unsafe address, a project's code and a repository out of reach are refused in place with nothing connected, the last with its command [[space-153](#space-153)] [[space-144](#space-144)] [[space-5](#space-5)];
- a repository anyone can read is refused and receives nothing [[space-144](#space-144)];
- another's branches, and a change of repository, are confirmed first, a cancelled one sending nothing [[space-153](#space-153)] [[space-154](#space-154)];
- a repository gone when the reader refreshes shows its failure on the card [[space-8](#space-8)], and Disconnect deletes nothing, connecting again finding each project's branch [[space-152](#space-152)].

#### space-165

When a browser journey connects a repository, syncs a project for the first time, opens and closes its records and stops its syncing by keyboard alone, the test suite shall assert that each act leaves the focus on a control the reader can use next [[space-153](#space-153)] [[space-145](#space-145)] [[space-125](#space-125)] [[space-147](#space-147)].

#### space-166

Where the harness boots two homes over one bare repository, the test suite shall assert through the page what waits for the reader:

- a record deleted on the other computer stands as "Deletions waiting" until the reader's own Sync, while one deleted here goes with it [[space-150](#space-150)];
- a record too large stays here, named with its size, the rest synced, and a repository's own size refusal stops with Retry [[space-151](#space-151)] [[space-15](#space-15)];
- a project both computers already had syncs with the branch already there and is combined once the reader says so [[space-145](#space-145)] [[space-13](#space-13)].

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-2 "Spex storage-2"
[2]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-8 "Spex environments-8"
