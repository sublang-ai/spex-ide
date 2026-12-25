<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# storage: The Home and Its Spex Repositories

## Intent

The IDE keeps its project records, config, sessions and local preferences in the Spex home.
This package defines their layout, migration, read and write coordination and verification ([DR-103](../decisions/103-the-home-and-its-groups.md), [DR-275](../decisions/275-records-in-the-readers-git-repository.md)).
A **spex repository** is a clone under `workspace/` holding the global records or one project's on its `spex` branch, its key being its path there.

## External Behavior

### storage-1

The store shall persist core-owned data in Spex home using these locations:

- The data root is the shared Spex home [[3]].

| Path | Contents | Git |
| --- | --- | --- |
| `workspace/<own>/` | the home’s personal records folder, named after this computer's user in lowercase kebab-case [[4]] | — |
| `workspace/<own>/<own>-spex/`, `workspace/<own>/<name>-spex/` | the clone of the global records repository, and of each project's spex repository [[storage-6](#storage-6)], on its `spex` branch | the clone |
| `<clone>/project.json` | the code's remote [[storage-3](#storage-3)], present when the spex repository is a project's | Tracked |
| `<clone>/config/playbook.config.yaml` | the spex repository's launcher configuration [[core-service-2](core-service.md#core-service-2)] | Tracked |
| `<clone>/spex.yaml`, `<clone>/spex.lock` | the requests and lock of the global environment [[5]] [[6]]; a project's are at its working folder's root [[7]], a clone of an earlier layout holding them until the migration moves them [[storage-24](#storage-24)] | Tracked, one unit |
| `<clone>/intents/<id>.json`, optional `<clone>/intents/<id>.assets/` | one intent [[storage-4](#storage-4)] and its retained attachments [[media-4](media.md#media-4)] | Tracked, one unit |
| `<clone>/sessions/<id>.json`, `<clone>/sessions/<id>.replay/`, optional `<clone>/sessions/<id>.blobs/` and `<clone>/sessions/<id>.assets/` | a Playbook session bundle, read and validated through its hydrated API [[1]] ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)) | Tracked, one unit |
| `<clone>/authoring/<id>.json`, `<clone>/authoring/<id>.records.jsonl`, optional `<clone>/authoring/<id>.assets/` | an authoring session [[storage-23](#storage-23)] | Tracked, one unit |
| `<clone>/<folder>/` holding `meta.yaml`, below the root and outside every other path of this table | a spec package's folder, such as one the global environment requests by path [[environments-32](environments.md#environments-32)] ([DR-125](../decisions/125-your-own-groups-path-sources-live-in-its-clone.md)) | Tracked, one unit |
| `<clone>/.spex/` | the installed files, generated skills and install record of the global environment [[8]] [[9]] | Ignored |
| `<clone>/sessions/<id>.hints.json`, session leases, staging and atomic-write temporary files | provider hints and writer coordination [[1]] | Ignored |
| `<clone>/local/`, `<clone>/.spex-uploads/`, `<clone>/.spex-apply.json` | Playbook's own migration receipts, which may hold provider tokens; upload staging; the sync repair marker | Ignored |
| `<clone>/.legacy-sessions/` | the earlier-format files of sessions Playbook's conversion command converted [[1]] ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)) | Ignored |
| `home.yaml` | this device, the personal records folder's name and each working folder with its spex repository, beside what the library alone keeps there [[4]] | — |
| `local/prefs.json` | core preferences and viewed markers [[storage-5](#storage-5)] | — |
| `local/credentials.yaml` | each registry's app token [[10]] | — |
| `local/registry-accounts.json` | each registry's display name and signed-in account as last read, without credentials [[core-service-143](core-service.md#core-service-143)] | — |
| `local/migrations/` | migration receipts and retained inputs [[storage-9](#storage-9)] | — |
| `local/environment-reset/<time>/` | the global `spex.yaml` and `spex.lock` a reset replaced [[playbook-library-129](playbook-library.md#playbook-library-129)] | — |
| `local/former-home.git`, `local/forge-cache.json` | the former home's Git history kept aside [[storage-9](#storage-9)]; the rebuildable forge cache | — |
| `.lease/`, `.lease.stage.<token>/`, `.lease.retired/<token>/` | the root lease held by the one process serving this home [[storage-14](#storage-14)], its staging and its permanent retirement records [[storage-26](#storage-26)] | — |

- Only a clone is a Git work tree; the home itself is none, and nothing outside `workspace/` is ever committed.
- `local/` never leaves the device, and its credentials file is created owner-only [[11]].
- A clone keeps the path it lies at, one an earlier Spex put under `workspace/@<host>/` included [[storage-74](#storage-74)].
- The records repository's address and each project's branch there stand in the clones' own Git configuration alone, never in a file of this table [[space-144](space.md#space-144)] [[space-145](space.md#space-145)].

### storage-64

When the core reads or changes the home's registered folders, it shall reconcile the home file [[4]] with the available local clones, reading their current state on demand:

- a folder whose clone is missing, and a clone no folder pairs, are reported as diagnostics [[storage-12](#storage-12)] without deleting either;
- the store reads `home.yaml` and the clones under `workspace/` as they stand when a command needs them, with no reload; a read creates no folder, a session's open making its clone's `sessions/` where missing, never the clone, `session.create` refused `not_found` where that clone is gone before or during its open, and a clone gone since it was read is absent and refused where a command names it, the global records repository being made only when the store opens ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md));
- a `home.yaml` that will not read, or that was deleted after it was read, is reported as blocking and refuses every write that needs it, a deleted one as changed meanwhile, the file neither written over nor recreated from memory until it reads again; meanwhile reads answer with no pairs, never pairs from an earlier reading, and with this device's id as last read, one damaged when the store opens taking an id minted for that run, so no command acts in a working folder through a pair the file no longer holds, and the pairs and id read from the file once it reads again.

### storage-74

When the core opens a home that an earlier Spex synced elsewhere, the store shall read it as it stands, changing nothing but a `home.yaml` of format 1, rewritten in place to format 2 [[4]] ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)):

- every clone, project, session and intent stays at its path under its key, one whose move an earlier Spex had begun or deferred among them;
- a clone's former remotes and tracking refs, a tracked file under `placements/`, and `space` in a `spex.yaml` are neither read for a destination nor changed;
- such a home names no records repository until the reader connects one [[space-144](space.md#space-144)].

### storage-3

The project file shall encode `<clone>/project.json` as exactly `{format: 1, name, remote}`: the project's name, and the code's canonical remote identity derived from the working folder's `origin`, or `null` where the folder has none, a credential embedded in the URL never written [[space-5](space.md#space-5)] ([DR-213](../decisions/213-public-github-code-opens-over-https.md)):

- `git@github.com:<owner>/<repository>`, `ssh://git@github.com[:22]/<owner>/<repository>` and `https://github.com[:443]/<owner>/<repository>` identify `https://github.com/<owner>/<repository>.git`, with schemes, host and both path components compared without case, path components written lowercase, an optional case-insensitive `.git` suffix and one trailing `/` removed before normalization;
- each recognized path component, after suffix removal, is nonempty ASCII letters, digits, `_`, `-` or `.`, other than `.` and `..`; another SSH user, host, port or path shape, an HTTP URL, and a URL with a credential, query or fragment retain their given identity, subject to the credential refusal;
- deriving or recording the identity changes no working folder's Git remote and runs no transport;
- a sync refreshes the remote from its safely paired working folder before saving [[space-12](space.md#space-12)];
- the store reads the file as it stands when a command needs it, with no reload ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md)).

### storage-4

The intent store shall encode each `<clone>/intents/<id>.json` as a closed JSON object with `format: 2` and exactly these fields — a file of `format: 1` reading the same without `runtime` — the file's name being the intent's canonical lowercase UUID `id` ([DR-103](../decisions/103-the-home-and-its-groups.md), [DR-134](../decisions/134-execution-ownership.md)):

| Field | Content |
| --- | --- |
| `id`, `text`, `createdAt` | the identity, the exact staged text, and the capture time in Unix milliseconds |
| `attachments` | optional ordered references into `intents/<id>.assets/` [[media-5](media.md#media-5)] |
| `source` | optional `{kind, ref, url, labels?}` provenance — issue, PR, record, or chat |
| `author` | optional `{login, displayName}` an earlier Spex recorded, kept and shown as it stands and written in no new intent |
| `runtime` | `{device, label}` in a format 2 file, required there and forbidden in a format 1 file: the `device` of the home whose core captured it [[4]] and a label for display, written once at capture and never rewritten [[core-service-42](core-service.md#core-service-42)] |
| `dispatched` | optional `{sessionId, turnId, at}`, re-written by a later dispatch |
| `closed` | optional `{as: 'done' \| 'dropped', at}` |

- an intent holds no rank and no link to another intent: the next to run is the oldest queued one by `createdAt`, then by `id`;
- the store reads every intent file as it stands when a command needs it, with no reload ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md));
- an edit, a dispatch and a close rewrite the file whole as it reads at that instant, in one step with that read, keeping its format, its captured `author` and its `runtime` as they were; an edit whose intent changed since its command read it, across the command's own wait, is refused as changed meanwhile; a remove deletes the file and its asset directory;
- a capture writes format 2 with the runtime of the home that captures it; a file of a format above 2 is malformed;
- a capture writes a new file only where no clone holds an intent of its id and no file holds its name, never replacing one;
- no write recreates the clone holding `intents/` where it moved or was removed;
- a malformed file is reported without deletion, and its intent is listed nowhere; a linked or non-directory intent folder is reported without reading its contents.

### storage-43

When a session is created, the session store shall append to its replay stream, under the session's lease and before its first turn, one hidden `captain_telemetry` record with topic `spex.session.runtime`, no turn id, and payload `{device, label}` — the `device` of the home whose core created it [[4]] and a label for display — never rewritten, so that the assignment rides the session bundle as one unit [[storage-11](#storage-11)] ([DR-134](../decisions/134-execution-ownership.md)):

- the first such record in the stream names the session's runtime; a stream with none names no runtime, and one whose first such record cannot be read names an unknown runtime, never this home's;
- the record is hidden, so no session channel carries it [[core-service-8](core-service.md#core-service-8)].

### storage-5

The preference store shall encode `local/prefs.json` as exactly `{format: 1, prefs: {...}}`, with these core preference values:

- each preference is a JSON value, read from the file as it stands and changed in one step with that read, so a value another writer changed meanwhile stands ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md));
- `viewed:<sessionId>` stores the last viewed turn as a nonnegative integer and resets when that session's stored history changes;
- `records:<repository>:last` stores the last completed sync of that spex repository as `{at, sent, received}` — Unix milliseconds and unit counts — removed when it stops syncing or the records repository changes [[space-22](space.md#space-22)];
- `space:repair:<repair>` records that this device's reader dismissed a folder reminder, keyed by the facts the repair names, so it remains available without counting as an issue here [[space-54](space.md#space-54)];
- `authoring:<instance>:player` stores the roster player id answering the conversation of the authoring session with that instance [[storage-23](#storage-23)]; absent means the Captain's block; removed with the session.
- `session:<id>:agents` maps each session agent id — the reserved `captain` or a roster player — to its settings. Model, subagent model, effort and subagent effort take a string or `false` for the runtime default. Fast mode, independent Ultracode and browser access take booleans. An absent field uses the configured value. These settings are removed with the session [[core-service-100](core-service.md#core-service-100)] [[media-9](media.md#media-9)].
- `session:<id>:parked` stores the last settlement's park reason, `runId` where known [[core-service-32](core-service.md#core-service-32)], recovery actions, shell ending and any separate investigation for a failure, each control with its id, label and any standing and reason [[core-service-32](core-service.md#core-service-32)].
  - Preserve a ready delivery offer [[core-service-32](core-service.md#core-service-32)] as a flag only on an identified failure.
  - Older readings supply no missing identity, investigation or delivery offer.
  - Settlement replaces the reading or removes it where no parked run advertises controls [[core-service-91](core-service.md#core-service-91)].
  - Removing the session removes the reading.
- `agents` maps `captain` or a player id to the whole agent block this computer runs that agent on [[core-service-179](core-service.md#core-service-179)]; absent, or without the id, the global one stands ([DR-276](../decisions/276-agents-for-this-computer.md)).
- `config:seed` stores the config the core seeded on this device as `{path, version}` — the file's absolute path and the SHA-256 of the bytes it wrote [[core-service-3](core-service.md#core-service-3)] [[core-service-137](core-service.md#core-service-137)]; absent means no seeded config stands untouched here ([DR-156](../decisions/156-an-untouched-seed-follows-the-credentials.md)).
- `language` stores the home's interface language as an offered language code [[core-service-108](core-service.md#core-service-108)]; absent means the reader's system ([DR-078](../decisions/078-the-interface-speaks-the-readers-language.md)).

### storage-6

When a working folder is added, the core shall pair it with a spex repository and record the pair in `home.yaml` [[4]] ([DR-103](../decisions/103-the-home-and-its-groups.md)):

- a new project's spex repository is created at `workspace/<own>/<name>-spex/`, `<name>` being the folder's name in lowercase kebab-case, numbered from 2 where that place is taken, and stays on this computer until the reader first syncs it [[space-145](space.md#space-145)];
- a folder already paired selects its existing pair; a folder inside another working folder below its top level is refused;
- the clone's `project.json` is written with the folder's remote [[storage-3](#storage-3)], its `spex` branch created with the first commit on this device where the repository is new, and, where the working folder holds no `spex.yaml`, its environment is written at the folder's root with its `registry` alone, requesting nothing [[environments-11](environments.md#environments-11)] [[7]] ([DR-176](../decisions/176-global-playbooks-and-a-placed-playbook-runs.md)), a folder holding one being installed from it [[8]];
- a first commit that fails leaves the clone a plain folder, the `.git` it made removed on every platform, Windows included, Git's read-only objects among its files, and records a diagnostic naming the failure's own cause, a removal failing recorded beside it;
- a session is a project's by the clone that holds it, never by matching its working directory; its recorded working directory decides only where it may continue [[core-service-73](core-service.md#core-service-73)];
- a clone's path and its pair change only by the reader's own act: a removal [[projects-9](projects.md#projects-9)] or another folder chosen [[core-service-85](core-service.md#core-service-85)].

### storage-7

Where a spex repository's clone holds `config/playbook.config.yaml`, the config loader shall read it as that spex repository's own, composing a session's configuration from the global file with the project's on top [[core-service-2](core-service.md#core-service-2)], so that a module location never stands in a shared file: playbooks come from the environment's lock [[environments-9](environments.md#environments-9)].

### storage-23

The authoring store shall encode `<clone>/authoring/<id>.json` as exactly `{format: 1, id, instance, createdAt, touchedAt, package, language?, queued, failures, compile?, proposal?}` and `authoring/<id>.records.jsonl` as newline-terminated `{seq, record}` objects in sequence order:

- `instance` is a canonical lowercase UUID minted at creation and never rewritten, the session's identity; a file an earlier version wrote without it reads as the UUID formed from the first 32 hex digits of the SHA-256 of `authoring:<id>:<createdAt>`, its version digit `8` and its variant bits `10`, until its next write records that UUID;
- `package` is the relative path, inside the working folder, of the spec package under development [[environments-10](environments.md#environments-10)]; `language` is the well-formed language tag for the session's source prose and prompts, fixed at creation, a file without it reading as `en`; `queued` is an array of `{text, attachments?}` content entries preserving ordered owned references [[media-5](media.md#media-5)]; `failures` a nonnegative integer; `compile` is `{at, by: 'boss' | 'agent', outcome: 'running' | 'ok' | 'failed' | 'canceled' | 'interrupted', device?, phase?, output?, questions?, relay?: 'sent' | 'stopped' | 'queued', roles?, sourceSha256?}`, `device` being the home's `device` [[4]] that runs it while `outcome` is `running`; `proposal` is `{command, intent, players}`;
- a `turn_started` record carries the home's `device` as `device`;
- timestamps use Unix milliseconds; no provider token enters either file; an incomplete final record line is not a record;
- the session with its records and assets is one unit [[storage-11](#storage-11)], shared with the spex repository like any session.

### storage-9

Before admitting writers to the groups layout, when the core finds the former layout — `projects.json` at the home's root and no `home.yaml` — migration shall complete once under the home lease [[storage-14](#storage-14)] with old writers stopped, and leave a receipt ([DR-103](../decisions/103-the-home-and-its-groups.md)):

1. Preserve the original bytes of every file it rewrites or moves under `local/migrations/<migrationId>/inputs/<n>`, with `receipt.json` encoded as `{format: 1, id, kind: 'groups', inputs: [{path, sha256}], steps: [], complete}`; a restart verifies completed outputs or retries incomplete work without overwriting divergent destinations.
2. Write `home.yaml` [[4]] with `own` as this device's user name and one folder per entry of `projects.json` whose path `local/project-paths.json` records, keeping its aliases; an entry with no path becomes a repair the Records surface lists [[space-46](space.md#space-46)].
3. For each project, make `workspace/<own>/<name>-spex/` a repository on a new `spex` branch with no history from the former home, replay its act log once into one file per intent [[storage-4](#storage-4)] — ranks and links dropped, a removed or never-worked dropped intent written nowhere — move its asset directory beside the intents, move the sessions whose working directory resolves to the project into its `sessions/`, write `project.json` [[storage-3](#storage-3)], write the working folder's environment with its `registry` alone, requesting nothing, where the folder holds none [[environments-11](environments.md#environments-11)] [[7]], and commit.
4. Make `workspace/<own>/<own>-spex/` the global repository the same way, moving `config/playbook.config.yaml` into it with every `playbooks.<id>.from` dropped and recorded in the receipt, and the sessions that resolve to no project into its `sessions/`.
5. Move `prefs.json` to `local/prefs.json` [[storage-5](#storage-5)], converting `space:lastSync` to no entry and `draft:<id>:player` to `authoring:<id>:player`; move the home's `.git`, where the home was a repository, to `local/former-home.git` unchanged, so the old remote is kept aside; leave `playbooks/<id>/` and `local/drafts/` in place, listed as retired.
6. Validate every output [[storage-12](#storage-12)] before setting the receipt's `complete` to true.

- an unknown `v` or `format` in an input is preserved unchanged and reported, never guessed or downgraded;
- no Git history is written before validation confirms session recovery fields contain no provider tokens;
- `meta.json` remains `{version: 1, importedLegacy?: string[]}` for completed legacy database imports.

### storage-50

While source writers are stopped, before admitting writers, when the home holds Playbook sessions in its current storage format, schema 9, in its root `sessions/` — where the Playbook CLI writes by default [[1]] — or an incomplete session import receipt, a separate import stage shall preserve and move those complete families into the groups layout under the home lease [[storage-14](#storage-14)] without changing a released migration ([DR-144](../decisions/144-bounded-session-storage.md), [DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)):

1. Under each source session's management lease, validate its whole bundle through Playbook, retain every file named for the session — its root, replay segments, blob parts, assets and local hints — under `local/migrations/<id>/inputs/<sessionId>/`, and record `{format: 1, id, kind: 'bounded-sessions', sessions: [{id, cwd, files: [{path, sha256}], retained, staged, repository?, complete}], complete}` in `receipt.json` before removing the source's files.
2. Verify the receipt's state transitions, every retained file's digest, its unchanged `cwd` and shared bundle validation before retiring source files; a changed source member or a file added since retention refuses without deleting that change, and a retry accepts only remaining source members whose bytes still equal the retained ones.
3. Run the existing groups migration [[storage-9](#storage-9)] over the remaining inputs, then select the clone whose working-folder path or recorded alias equals the session's unchanged `cwd`, or the global records repository where no pair matches [[4]].
4. Under the destination session's management lease, refuse a missing clone, unsafe parent or divergent existing family; otherwise copy the retained files with the root last, keeping hints local and all directories and files private [[storage-1](#storage-1)].
5. Validate the destination through Playbook before marking that session and then the receipt complete; a restart verifies retained bytes and resumes identical partial output without overwriting a divergent destination [[storage-12](#storage-12)].

- a held or unverifiable source or destination lease refuses before that family's retirement or publication;
- the stage contacts no host, rewrites no session bytes or working directory, and does not import or remove another session's files, nor a file a family does not own, such as a temporary file a writer left, which stays with its folder;
- a session there in an earlier storage format stays in place until Playbook's conversion command converts it.

### storage-24

When the core, serving a home under the root lease [[storage-26](#storage-26)], finds a project's clone holding `spex.yaml` or `spex.lock` — it looks at its start and at each pairing of a working folder [[storage-6](#storage-6)] — the environment migration shall move that project's environment into its working folder once and leave a receipt under `local/migrations/` with `kind: 'environment'`, as the groups migration does [[storage-9](#storage-9)] ([DR-113](../decisions/113-a-projects-environment-lives-in-its-working-folder.md), [DR-165](../decisions/165-one-package-manager-hosted-by-the-cli-and-the-app.md)):

| The working folder | Outcome |
| --- | --- |
| holds neither file | the clone's `spex.yaml` and `spex.lock` are moved to the folder's root, and the clone's `packages/` with its install record and `skills/` under the folder's `.spex/` where that record matches the lock, else deleted and the lock installed from the store [[8]] |
| holds either file | the folder's files stand and the clone's files and trees are deleted, the folder's lock installed where it is not [[8]] |
| is missing on this device | the clone's files stay until the folder is paired, when the move runs for that project |

- the deletion from the clone is a local change the next sync of that spex repository carries [[space-7](space.md#space-7)];
- a `spex.yaml` moved or standing keeps the fields it holds, one naming a `space` among them, which nothing here reads;
- the global records repository, holding no `project.json`, keeps its two files [[storage-1](#storage-1)], its former `packages/` and `skills/` moving under its clone's `.spex/` as above;
- an environment with nothing to move is left as it stands, with no receipt;
- the moved files are installed and placed from where they now stand [[8]];
- before changing either destination file, persist a per-repository pending plan with the source versions, both destination files' original and planned versions and retained planned bytes; resume only where every destination is still original or planned, verifying both planned files before retiring unchanged sources, including a retirement interrupted after source removal;
- a divergent destination or source remains untouched, the original source files not yet retired retained, and the receipt incomplete; until that repository recovers, its package operations and automatic preparation, resolution, installation and placement make no changes, while other repositories remain usable;
- an unsupported or damaged journal refuses package writes across the home because its affected repositories cannot be trusted, with original files unchanged; an unreadable shared journal may refuse opening the home before package management starts;
- the plan preserves an explicit registry, locked origins, versions, checksums and file digests, advancing a lock's request digest only where it matched the manifest before the migration [[12]].

### storage-17

When preparing a clone's Git rules before its first commit and before each sync, the store shall replace its managed rule blocks while preserving authored rules:

- `.gitignore` excludes, for the ignored families of the catalog [[storage-1](#storage-1)], `/.spex/`, `/packages/`, `/skills/`, `/local/`, `/.spex-uploads/`, `/.spex-apply.json`, `/.legacy-sessions/` and `/.lock*` at the root, and anywhere in the clone `*.hints.json`, `*.spex.json`, `*.lock`, `*.lock.*`, `*.tmp`, `*.bak`, `*.bak.*`, `*.backup` and `*.backup.*` but the root `spex.lock`, with every path of an unsupported session, its attachments among them and a record stream standing alone [[storage-12](#storage-12)] included, as a `/`-separated path relative to the clone; a Save then takes every path of a session in an earlier storage format out of the index, so it leaves Git while its files stay on every device syncing through Spex ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)); retried migration removes generated ignores for newly validated bundles;
- `.gitattributes` disables line-ending conversion for portable JSON/JSONL files and every file under `sessions/`;
- generated privacy and byte-preservation rules take precedence over authored exceptions, without accumulating stale blocks.

### storage-10

The storage Git tool shall expose `plan`, `select`, `validate` and `rebind` through `node scripts/storage-git.mjs [--home path] --repository <key> <command>`, using `--home`, then nonempty `SPEX_HOME`, then `~/.spex` to select the home and `--repository` to select the clone:

- commands report JSON results on stdout; invalid arguments and refused operations report their cause on stderr and exit nonzero;
- a mutating command takes the root lease by the core's rule [[storage-26](#storage-26)] — recovering a verifiably dead owner of this machine, and refusing with `stop the Spex core before changing stored data` followed by the lease path and the reason while a live, foreign, or unverifiable owner holds it — and refuses before any change while this machine's identity is unavailable, naming the identity file and the reason;
- Git transport and committing remain ordinary Git operations; local writers must stop for checkout, merge and mutating storage commands, and each session runs on at most one device at a time;
- this tool is the stopped-core path; the desktop and server app perform the same plan, validation and application in-process under the running core's lease, one spex repository at a time ([DR-103](../decisions/103-the-home-and-its-groups.md)).

### storage-20

When invoked as `plan <ours> <theirs>`, the storage Git tool shall report the resolved revisions, common ancestor and every unit choice [[storage-11](#storage-11)] of the selected clone without changing files or the Git index; the report names the ancestor and, where none exists, reports the revisions unrelated.

### storage-21

When invoked as `select [unit=ours|theirs ...]` during a Git merge, the storage Git tool shall apply the validated selection between `HEAD` and `MERGE_HEAD` in the selected clone under the home lease [[storage-14](#storage-14)]:

- reject unknown or duplicate choices, unresolved conflicts and choices contrary to an unambiguous comparison [[storage-11](#storage-11)];
- validate the complete candidate — `HEAD`'s tree with each unit taken whole from its selected side — in a private copy before applying files [[storage-12](#storage-12)]; validation failure leaves working files and index unchanged;
- materialize that copy with Git's filters and write its validated bytes; LFS materialization uses only locally available objects, refusing before live writes without attempting a download where an object is missing or corrupt or cleaning the bytes does not recover the selected blob, including a noncanonical pointer;
- write or delete each unit whose working-tree files differ from its selection by a versioned replacement [[storage-14](#storage-14)] naming the unit's tracked paths as Git's merge left them when the selection began, each read as Git reads its path, a file in neither side's tree left untouched as Git leaves an untracked file, a session's other files before its root and, for a replacement root, obsolete files removed afterward, each of its folders the write emptied removed, and under that session's lease, its files and attachment folder owner-only, clear hints and viewed markers when its selected bundle differs from `HEAD`, and set the index to the candidate's tree;
- before reading a live unit or writing, deleting or clearing one of its files or hints, inspect every existing parent below the clone without following links, refusing a symbolic link or non-directory even where the leaf or a later parent is absent; check the session parent before taking its lease and check the destinations again after each awaited preparation or lease acquisition, never reading or changing a path outside the clone through a parent;
- a file added under a session's replay or blob folder since the selection began is a changed member of that session's unit;
- a unit changed since the selection began, or a session whose lease is held, refuses selection naming it, leaving its files and the index unchanged and the units written before it in place;
- report filesystem failures without claiming success; retrying selection completes an interrupted or refused application before reopening.

### storage-22

When invoked as `validate`, the storage Git tool shall reserve the home and validate the selected clone [[storage-12](#storage-12)] without staging or changing file contents; and when invoked as `rebind <key> <path> [--alias path ...]`, it shall pair the spex repository with the working folder under the home lease [[storage-6](#storage-6)], the destination a folder on this device, supplied aliases replacing the alias list and omitted ones preserving it, the result including the pair and the remaining storage diagnostics.

### storage-11

When selecting stored data during a Git merge of a spex repository's `spex` branch, the validator shall compare both pre-merge revisions with their common ancestor:

- compare complete file bytes and existence;
- treat every tracked file of `sessions/` named for one session as one session bundle [[1]] ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md)); each `intents/<id>.json` with its `intents/<id>.assets/` as one unit; each `authoring/<id>.json` with its records and assets as one unit; `spex.yaml` with `spex.lock`, where the spex repository holds them [[storage-1](#storage-1)], as one unit; each folder below the root holding `meta.yaml` in either revision or their common ancestor, outside `config/`, `sessions/`, `intents/`, `authoring/`, `placements/` and the folders the catalog ignores, `.spex/`, `packages/`, `skills/`, `local/` and `.spex-uploads/`, with every file under it on every side, as one unit, the outermost where two nest [[storage-1](#storage-1)] ([DR-125](../decisions/125-your-own-groups-path-sources-live-in-its-clone.md)); and `config/playbook.config.yaml`, `project.json` and each other tracked file as a separate unit.

| Comparison | Selection |
| --- | --- |
| Neither side changed, or both agree | Agreed bytes or deletion |
| Exactly one side changed | That side's entire unit or deletion |
| Both changed differently | Explicit choice of the entire unit from either branch, even after a clean text merge |

- absence means deletion; a present bundle requires every owned file of the unit from the same selected revision, never mixed generations;
- an intent added on one side is never a conflict, because its file exists on that side alone;
- an unresolved choice refuses selection; revisions with no common ancestor refuse selection unless the caller explicitly joins them, whereupon the empty tree is the ancestor and every unit present on both sides differently is an explicit choice;
- unselected history remains recoverable from Git, but its intents and settings leave current state;
- hunk-level preferences, record concatenation and automatic unions do not satisfy this contract.

### storage-12

Before reopening selected state, the validator shall validate the complete selected tree of a clone without modifying file contents, after Playbook's preparation removes excess permissions from verified user-owned session entries and refuses unsafe paths [[1]]:

- before each Spex-owned project, intent, authoring or configuration read, inspect the clone-relative parents and leaf without following links: existing parents must be directories and an existing leaf must have its expected regular-file or directory kind; missing optional paths remain absent, and unsafe paths refuse before reading their contents; repeat these checks at the actual read boundary after awaited work, including before handing session or attachment paths to Playbook, whose validation remains authoritative [[1]];
- file formats and closed encodings are valid [[4]] [[storage-3](#storage-3)] [[storage-4](#storage-4)] [[storage-5](#storage-5)] [[storage-23](#storage-23)] [[storage-43](#storage-43)] [[storage-50](#storage-50)] [[1]];
- open artifact-source identities are unique within a spex repository [[core-service-42](core-service.md#core-service-42)], and dispatch targets still present belong to the same spex repository with valid turn boundaries;
- deleted session targets retain the existing ledger re-derivation behavior [[core-service-70](core-service.md#core-service-70)]; a missing session alone is not permission to discard a verdict or repeat work;
- a clone no folder pairs, and a folder whose clone is missing, are reported without blocking unrelated valid spex repositories or automatically pairing anything; a present unpaired clone's saved sessions remain listed as history-only [[core-service-60](core-service.md#core-service-60)] and readable [[core-service-10](core-service.md#core-service-10)], while a missing clone's records remain unlisted ([DR-195](../decisions/195-read-saved-conversations-before-locating-files.md));
- incompatible modules or unsupported checkpoint relocation permit history only;
- a session whose root Playbook refuses in an earlier storage format — schema 7 or 8, or a schema 2–6 record [[1]], its version the one Playbook's refusal names whatever the root's size — is ignored as if absent: never reported, kept out of Git [[storage-17](#storage-17)] with its files unchanged, and refused only where a selection would bring it back into Git ([DR-254](../decisions/254-sessions-are-a-manifest-and-a-replay-log.md));
- a session standing as its record stream alone, `sessions/<uuid>.records.jsonl` with no root and no file in a replay or blob folder of its id, is one in an earlier storage format; a replay or blob part without its root is refused, naming the missing file and that the session's other files are here;
- invalid session data blocks that session's execution and recovery, preserving lease-checked deletion; an invalid intent file blocks that intent alone;
- invalid shared files block operations that require them; diagnostics name the failing file and reason, while startup, unrelated valid spex repositories and independent configuration or preference edits remain available;
- a damaged session file's diagnostic leaves once that file is gone; the forge cache's diagnostic follows the cache file as it stands when reported, leaving once the file is repaired or removed and reported again once it is damaged again;
- a config whose playbook cannot be loaded — the environment lacking it, or its module older than the toolchain — is reported without blocking, the validator telling that case by the failure's kind rather than by its reason's words, so the reason's language decides nothing.

### storage-13

When continuing after Git selection, the host shall require Playbook's repository/effect reconciliation [[1]] before any external action, preserving unresolved evidence because selecting or deleting history cannot undo executed work.

### storage-14

The core shall write Spex-owned files as the one process holding the Spex home lease at `.lease/` [[core-service-61](core-service.md#core-service-61)], each write an atomic same-directory replacement or an append, while session mutations use Playbook's per-session lease and shared store [[1]], one shared store per spex repository's `sessions/`:

- a versioned replacement names the bytes and existence it read and is refused where the file no longer holds them at the instant before its rename;
- one made through the shared file library holds that library's lock on the file for its check and rename alone [[14]], and fails while another Spex process keeps the lock, a command awaiting that write refused in the library's words;
- a process that takes no such lock keeps ordinary filesystem behavior: nothing holds it off a file, and what it writes outside that instant is never refused;
- a replacement of a session's files takes that session's management lease for that write alone, releasing it once the write lands.

### storage-26

When a home writer — the core or a mutating storage Git command — takes the root lease, it shall admit itself by one shared rule over `.lease/owner.json`, a record of `pid`, `hostname`, `acquiredAt` and `token` whose `hostname` carries this machine's identity from Playbook's facade [[2]] ([DR-108](../decisions/108-the-root-lease-names-the-machine.md)):

1. Inspect `.lease` without following links: a definite `ENOENT` permits publication; any other inspection error refuses.
2. Read an existing owner: a symlink, a non-directory, an empty directory, contents other than one regular `owner.json` of the current user's, a record of another shape, a non-positive `pid`, a `token` that is not a UUID, or a `hostname` of the tagged form of step 3 in an `owner.json` failing the private-storage check [[11]] is malformed and refuses; an untagged record is read whatever its mode.
3. Read the owner's `hostname`: exactly the tagged form `machine-id:v1:<lowercase UUID>` is an identity, local when it equals this machine's; an untagged value is a legacy host name, local when it equals the current `os.hostname()`; a value that begins `machine-id:` but fails the exact form is unverifiable and refuses; another machine's owner refuses.
4. Probe a local owner's `pid` with signal `0`: success or `EPERM` is live and refuses; `ESRCH` is dead; any other error refuses, naming its code.
5. Retire a dead owner: create the private `.lease.retired/`, or, where it already stands, validate it as a non-symlink directory passing the private-storage check [[11]], any other creation error refusing with its code; refuse an existing `.lease.retired/<token>/` target, rename `.lease/` there, re-read the moved `owner.json` and require its `token`; a changed token refuses without deleting anything, and the retired directory with its `owner.json` is kept forever.
6. Publish: write a private `.lease.stage.<token>/owner.json`, rename the stage to `.lease/` — a rename failing with `EEXIST` or `ENOTEMPTY`, a target that appeared meanwhile, makes the writer re-inspect, and any other staging or rename error refuses at once with its code — and re-read `.lease/owner.json` to confirm its own `token`.
7. Release: re-read `.lease/owner.json`; only an owner carrying this writer's `token` is retired as in step 5, and a successor is never touched.

- Every refusal names the lease path and the reason, calling a tagged value a machine identity and never a host name; a live owner's refusal names its `pid`.
- A writer whose identity is unavailable refuses before inspecting the lease, naming the identity file and the reason, and never publishes `os.hostname()`.
- The core, once published, reads a `.lock/owner.json` of the former layout [[storage-9](#storage-9)] by steps 3 and 4: an owner of another machine, an unverifiable one, a live one, or one whose probe answers neither way refuses and retires this writer's lease; a dead owner of this machine, or a record naming no `pid` and `hostname`, is left for the migration.

## Verification

### storage-75

Where a home of format 1, 2 or 3 holds clones under a former service's folder and beside it, one with its move unfinished, when an integration suite opens it with a real core, it shall verify that every project, session, history and intent is served with no blocking diagnostic, that the clones' Git configuration, refs and placement files are byte-identical afterwards, a records sync included, and that a stored `author` survives an edit while a new intent has none [[storage-74](#storage-74)] [[storage-4](#storage-4)].

### storage-52

When a real-core integration suite signs in to a registry and restarts the core, it shall verify that the core reads the current home on restart [[storage-64](#storage-64)], including the account with its credential [[10]], a removal scoped to that registry [[10]] and public registry metadata without any credential [[13]].

### storage-15

When an integration suite migrates a former-layout home of two projects and one unmatched session with writers stopped and opens it through desktop and CLI, it shall verify:

- default and explicitly selected locations, and that nothing outside `workspace/` is a Git work tree afterwards [[storage-1](#storage-1)];
- `home.yaml` in format 2 with this device's user name as `own` and both folders with their aliases [[4]] [[storage-9](#storage-9)];
- each project's clone on a `spex` branch with one commit, its `project.json` naming the folder's remote, one file per open or worked intent with ranks and links dropped, its asset directory beside them, its sessions inside, and its working folder's root holding `spex.yaml` naming its `registry` and requesting nothing [[storage-3](#storage-3)] [[storage-4](#storage-4)] [[storage-9](#storage-9)];
- the global records repository holding the configuration with every `from` dropped and the unmatched session, the receipt naming the dropped entries [[storage-9](#storage-9)], with the unmatched session listed and readable as history-only before pairing [[storage-12](#storage-12)];
- preferences moved with their viewed markers and session tuning, the former home's `.git` kept aside, the retired library folder in place [[storage-5](#storage-5)] [[storage-9](#storage-9)];
- a working folder added afterwards paired with a local spex repository, the folder's own `spex.yaml` naming its `registry` and requesting nothing, the clone holding none, one added holding a committed environment installed from it with nothing written, and sessions listed by the clone that holds them [[storage-6](#storage-6)];
- a project's configuration composed on top of the global [[storage-7](#storage-7)];
- restart-safe migration and token-free Git ancestry [[storage-9](#storage-9)];
- refreshed Git rules after a migration retry [[storage-17](#storage-17)];
- exact authoring session and credential encodings written and read back, the credential keyed by its registry's origin, a session file without `instance` reading as the same derived UUID in two homes and recording it at its next write, the credentials file owner-only [[storage-23](#storage-23)] [[10]];
- a credential write naming a pair the file no longer holds writing nothing, and one naming the held pair replacing or removing it with another registry's pair kept [[10]];
- a malformed entry for a registry refused by a read and a versioned write, a sign-out's removal of it keeping another registry's pair, a well-formed pair stored after the failed read kept by that removal, and a file of another format left byte for byte as it was [[10]].

### storage-25

When a real-core integration suite migrates environments, including child processes killed after the first destination write and during source retirement, it shall verify these cases:

- a project's empty working folder receives its clone's two files as they stand, format 1 requests and a format 1 lock included, its matching installed trees move without fetching, and its clone keeps none of them; a folder holding either file keeps its own pair, while a missing folder's clone keeps its environment until pairing [[storage-24](#storage-24)];
- a tree whose install record does not match installs from the store, the global pair remains in its clone as it stands, one receipt stands and none for an environment with nothing to move, a restart repeats nothing and the next sync carries the clone's deletion [[storage-24](#storage-24)];
- interrupted moved, global and preexisting-folder pairs resume with their explicit registry, package origins, versions, checksums and file digests unchanged, fresh locks still fresh and originally stale locks still stale, including retirement after one or both source files were removed [[storage-24](#storage-24)];
- a divergent partial destination remains byte-identical with the remaining source retained and receipt incomplete, that repository's package mutations are refused without automatic file changes, another repository remains usable, restoring planned bytes allows recovery, and unreadable, unsupported or damaged journal metadata refuses package writes or home startup without bootstrapping an incomplete global environment pair [[storage-24](#storage-24)].

### storage-16

When an integration suite merges two real Git branches of the global records repository containing sessions, intents, an authoring session and an environment, it shall verify:

- command results and refusals through the documented entry point with `--repository` [[storage-10](#storage-10)];
- an unchanged index after planning and refused selection, followed by staged complete choices [[storage-20](#storage-20)] [[storage-21](#storage-21)];
- stopped writers and reopening after a real Git checkout with umask `022`, saved session identities and their repository retained for history-only reading while unpaired [[storage-12](#storage-12)], and the pair restored through the rebind command without changing those identities [[storage-22](#storage-22)];
- every whole-unit choice, including clean text merges and deletion, a deleted session leaving none of its folders; an intent added on each side present on both afterwards with no choice asked; the environment unit and the empty-ancestor join [[storage-11](#storage-11)] [[storage-20](#storage-20)]; a spec package folder whose two sides changed different files, nested folders and a file added on one side included, one choice taken whole, a file beside it its own unit, a folder one side made a spec package folder by adding its `meta.yaml` while the other edited a file under it one unit in conflict, and a `meta.yaml` Git was forced to track under `packages/` forming no unit, each file there its own [[storage-11](#storage-11)], and, through the apply seam, a file added under a spec package folder since the plan refusing its replacement with that file kept [[storage-11](#storage-11)] [[storage-14](#storage-14)];
- reports of unpaired clones and folders, and rejection of duplicate sources, invalid dispatches and damaged bundles [[storage-12](#storage-12)]; a config naming a playbook the environment lacks is reported as a nonblocking diagnostic whether the core speaks English or Chinese [[storage-12](#storage-12)];
- through the real validator over a Git clone, linked parents or leaves, non-directory parents and special-file leaves in the project, intent, authoring and configuration paths refuse before their external contents are parsed, with original bytes, modes and index unchanged; replacing an intent parent while the validator awaits its first import also refuses, while absent optional paths and ordinary malformed-file diagnostics retain their behavior [[storage-12](#storage-12)];
- a selected replay or blob folder without its root refused by snapshot validation, the missing file named, before Save can commit or push [[storage-12](#storage-12)];
- sessions selected whole through the real shared store, their hydrated state and history preserved, a missing or corrupt replay segment refused before live writes, a segment added while a session lease is awaited refusing the unit in both Save-version and merge-output selection, its bytes kept and a preexisting untracked segment retained by merge-output selection, and the root published after its other files [[storage-11](#storage-11)] [[storage-12](#storage-12)] [[storage-21](#storage-21)];
- a session in an earlier storage format, a schema 7 root past the per-file bound and a record stream alone among them, validated with nothing reported and kept out of Git, its files unchanged [[storage-12](#storage-12)] [[storage-17](#storage-17)], and refused where a selected tree holds it [[storage-12](#storage-12)];
- a format-2 intent and its dispatch selected alongside a session, with its captured runtime preserved through later edit, dispatch and close [[storage-4](#storage-4)] [[storage-11](#storage-11)];
- no repetition of actions omitted from selected history [[storage-13](#storage-13)];
- through a real core, a request refused as busy while another process holds the library's lock on `spex.yaml`, the file unchanged, and accepted once that process has ended [[storage-14](#storage-14)];
- through the apply seam, a versioned replacement refused where a file changed while its session's lease was awaited — against the Save commit, and under `select` against Git's merge output as it stood when the selection began — the change kept and the index unchanged, a session's lease free once its write lands, and the index holding the validated tree [[storage-14](#storage-14)] [[storage-21](#storage-21)];
- through the apply seam, a clone moved or removed while a lease is awaited refusing the write with no folder made at its former path, a held session lease refusing before any other unit is written, and a Git-checked-out CRLF file under `core.autocrlf` read as unchanged [[storage-14](#storage-14)];
- through real filtered Git branches, selected LFS content and ordinary filtered bytes materialized exactly, with the candidate tree retained in the index; a missing or corrupt LFS object refusing locally before any live write and making no network request, recognized noncanonical pointer versions or whitespace refusing instead of being installed as ordinary bytes, and an intervening working-file change refusing replacement with its bytes preserved [[storage-14](#storage-14)] [[storage-21](#storage-21)];
- through the apply seam over real Git branches, an incoming overwrite, creation or deletion beneath a linked or non-directory parent refusing with external canaries and the index unchanged, including an absent leaf or tail, a parent replaced at the before-write boundary or while a session lease is awaited, nested assets and hint cleanup; safe missing directories still permit the selection [[storage-21](#storage-21)];
- an untracked attachment in a unit neither side changed surviving selection [[storage-21](#storage-21)];
- the home lease refusing every mutating command, a held session lease refusing selection of that session's unit with the index unchanged and a retry after its release completing it, and a lease in another spex repository's store refusing nothing [[storage-14](#storage-14)] [[storage-21](#storage-21)].

### storage-47

When integration tests import CLI sessions through a real home open and shared store, they shall verify a former home and an established home receiving a later default-location session, complete root/replay/blob/asset transfer with unchanged semantic recovery and hints retained locally, held source and destination leases leaving their families unchanged, retry after interrupted destination publication, and refusal of inconsistent receipts, divergent destination bytes and unsafe parents without overwriting them, an earlier-format session left in place, and a temporary file left in a family's folder staying there while the family imports [[storage-50](#storage-50)].

### storage-28

When an integration suite exercises a real home under concurrent edits and across reopen, it shall verify these persistence cases:

- writing `home.yaml` preserves an editor's intervening change [[4]].
- editing an intent rewritten by another writer during the wait is refused as changed meanwhile with the other change standing, and a write after the clone vanishes is refused without recreating it [[storage-4](#storage-4)].
- a preference write leaves a marker another writer cleared from `local/prefs.json` cleared, with the next read following the file [[storage-5](#storage-5)].
- after a parked failure, reopening the home preserves the run identity, recoveries, ending, investigation and delivery offer separately, an older reading lacking the new fields still opens without inventing them and ending the run removes the reading [[storage-5](#storage-5)].
- an agent set for this computer stands in `local/prefs.json` after the home reopens, and returning the last one removes the key [[storage-5](#storage-5)].

### storage-29

When an integration suite changes the files of a running real store from outside it, it shall verify, with no reload between change and read:

- a project's name, its working-folder pair and a clone another process added read on the next query, which leaves no `sessions/` in the clone it found [[4]] [[storage-3](#storage-3)];
- a damaged `project.json` reported with its bytes kept, and its report gone once it is repaired [[storage-3](#storage-3)] [[storage-12](#storage-12)];
- a clone removed from outside absent from every read with its pair reported as a repair, its session store refused, the global records repository refused once removed, and neither made again [[4]];
- intent files added, closed, dispatched, repaired and removed from outside read by the queue, History, source, dispatch and asset reads, and an edit applied to the file as it stands [[storage-4](#storage-4)];
- a damaged intent file listed nowhere, reported without blocking, refused with its cause, and its bytes left by an edit and by a capture of its id, while a capture of an id another clone holds writes nothing [[storage-4](#storage-4)] [[storage-12](#storage-12)];
- a capture written at format 2 with this home's runtime, a format 1 file read without one and kept at format 1 by its edit, dispatch and close, a format 2 file kept at format 2 with its runtime and historical personal display name in its author unchanged by them, and a format 3 file reported as malformed [[storage-4](#storage-4)];
- a created session's stream holding one hidden runtime record naming this home before its first turn, read as the session's runtime, a stream without one reading as none, and one whose record is unreadable reading as unknown [[storage-43](#storage-43)];
- a damaged `home.yaml` answering no pairs, by id or by path, its device unchanged, and refusing a registration with its bytes kept while preferences stay writable, its repair restoring its pairs and admitting the next registration, a deleted one answering no pairs, refused as changed meanwhile and not written again, and one damaged when the store opens recovering its pairs once repaired [[4]];
- through a real core, a `home.yaml` damaged after a project was paired refusing `specs.write`, `draft.create` and `compile.run` naming that project as no project of this device, with nothing written in its working folder or its clone [[4]];
- through a real core, a compile admitted before `home.yaml` is damaged settling as this device's while the file does not read, its outcome recorded and never left running, and the file not written [[4]];
- through a real core, a session created in a paired clone with no `sessions/` — one another process added, one whose `sessions/` was removed, and one a rebind paired — making that folder and succeeding, while one whose clone was removed from outside is refused `not_found` alike before its open and while the open prepares, the clone not made again [[4]];
- a damaged session file and a damaged forge cache reported, each report gone once its file is removed, another damaged session's report standing, and the forge cache reported again once damaged again and gone once repaired [[storage-12](#storage-12)].

### storage-27

When the root-lease integration suite runs the core's store and the storage Git reservation against one home with real competing processes and a fixed machine identity, it shall verify:

- a killed owner of this machine is reclaimed by the core and by a storage command alike, its `.lease.retired/<token>/owner.json` retained, and a normal release retires the same way so repeated starts leave one retired directory each [[storage-26](#storage-26)];
- a live owner refuses naming its `pid`, an owner tagged with another machine's identity refuses naming it as a machine identity, a legacy host-name owner is reclaimed when its name is the current one and refused when it differs, and a value that only begins like the tag refuses as unverifiable [[storage-26](#storage-26)];
- a malformed record, a tokenless record, a tagged `owner.json` open to the group or others, an empty active directory, a dangling symlink at `.lease`, and a probe failing with an error other than `ESRCH` each refuse without changing the home, the probe's refusal naming the error's code [[storage-26](#storage-26)];
- a dead local legacy owner whose `owner.json` is open to the group or others is reclaimed by the core's store, the storage command and the shared lease alike [[storage-26](#storage-26)];
- a `.lease.retired/` parent another writer created is validated and retired into, while one open to others or a symlink refuses with the lease left in place [[storage-26](#storage-26)];
- a home the writer cannot write refuses at once, naming the error's code rather than a race [[storage-26](#storage-26)];
- a reclaimer that read owner O, delayed until another process retired O and published N, refuses on the occupied retired target and N stays authoritative [[storage-26](#storage-26)];
- a second writer publishing between a contender's inspection and its rename leaves the contender refusing without overwriting the active entry [[storage-26](#storage-26)];
- a moved owner whose token differs from the one read fails closed with the moved directory intact [[storage-26](#storage-26)];
- a former-layout `.lock/` held by a live owner or another machine's keeps the core out, leaving no lease, and a dead one of this machine is left in place [[storage-26](#storage-26)];
- a storage command with an unavailable identity refuses before any change, naming the identity file [[storage-10](#storage-10)].

### storage-55

Where real cores pair working Git folders with project records, the integration suite shall verify their recorded code identities through registration and Save:

- recognized GitHub SCP-style, SSH and HTTPS forms, including default ports, path-case differences, optional `.git` suffixes and trailing slashes, write the same lowercase HTTPS identity while each working folder's original `origin` stays unchanged [[storage-3](#storage-3)];
- repeated saves from equivalent SSH and HTTPS folders keep the same project remote, with no transport needed to derive it [[storage-3](#storage-3)];
- a custom host, SSH alias, nondefault port, other SSH user, extra path component, query, fragment and HTTP URL keep their given identities [[storage-3](#storage-3)].

### storage-58

Where CI runs on Windows, the integration suite shall verify real Windows storage:

- beneath a folder granting every principal read access, the home's root and `local/` a real core creates, a file the store writes owner-only there, and `local/` a store, or a migration of a former home, creates first in an existing home granting every principal read access, grant only the current user, LocalSystem and built-in Administrators [[11]];
- a home granting every principal read access before a real core starts, and one granted it while the core runs, admit the start, the core's writes and a restart [[11]];
- a lease owner record granting another principal read access is read, and one granting another principal write access is malformed and refuses [[11]] [[storage-26](#storage-26)].

### storage-59

When the integration suite makes a scratch clone a repository whose first commit fails after Git stored its files, on every platform and on Windows on the Node the app ships, it shall assert that the clone is left a plain folder with no `.git`, its files standing, and that the failure reported is the commit's own [[storage-6](#storage-6)].

## References

[1]: https://github.com/sublang-ai/playbook/blob/main/specs/packages/session-storage.md "Shared Playbook session storage"
[2]: https://github.com/sublang-ai/playbook/blob/main/specs/packages/playbook-cli.md#playbook-cli-98 "Playbook playbook-cli-98: the machine identity facade"
[3]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-63 "Spex storage-63"
[4]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-2 "Spex storage-2"
[5]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-2 "Spex environments-2"
[6]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-3 "Spex environments-3"
[7]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-26 "Spex environments-26"
[8]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-7 "Spex environments-7"
[9]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-8 "Spex environments-8"
[10]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-19 "Spex storage-19"
[11]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-57 "Spex storage-57"
[12]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-38 "Spex environments-38"
[13]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-51 "Spex storage-51"
[14]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-69 "Spex storage-69"
