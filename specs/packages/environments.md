<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# environments: Spec Packages and Environments

## Intent

The IDE applies the installed package manager to the working folder or the global records clone and presents the result over its environment protocol.
Its core owns live operations, session integration and the playbooks a new home starts with.

## External Behavior

### Requests and the Lock

#### environments-32

When the core reads a request by path in the global environment — before writing it [[environments-15](#environments-15)], at each resolution [[6]] and at each install [[7]] — it shall accept only a folder below its clone's root that lies outside Spex's own paths, is reached through no link, lies in no Git repository of its own, and holds nothing the clone's sync drops or refuses, refusing any other with the path and its reason, so the folder syncs with the clone ([DR-125](../decisions/125-your-own-groups-path-sources-live-in-its-clone.md), [DR-128](../decisions/128-a-spex-repository-placed-at-several-instances.md)):

| Refused | Reason |
| --- | --- |
| the clone's root, or a path leading out of it | not below the clone's root |
| a path whose first segment — compared without case after Unicode compatibility normalization (NFKC) — is `config`, `sessions`, `intents`, `authoring`, `placements`, `.spex`, `packages`, `skills`, `local`, `.git`, `.spex-uploads`, `spex.yaml`, `spex.lock`, `project.json`, `.gitignore`, `.gitattributes`, `.spex-apply.json` or a name beginning `.lock` | a path Spex keeps [[storage-1](storage.md#storage-1)] |
| a path the clone's Git rules ignore, such as one under a folder named `*.tmp` [[storage-17](storage.md#storage-17)] | not synced |
| a folder that is a link, or lies under one | reached through a link |
| a folder that is, or lies under, a Git repository of its own — a folder below the root holding `.git` | a repository the sync does not carry, named |
| a folder holding a file of its release [[8]] the clone's Git rules ignore, or one of an ignored family of the catalog [[storage-1](storage.md#storage-1)], which a sync refuses to share [[space-15](space.md#space-15)] | a file not synced, named |
| a folder holding at any depth, where the clone's Git rules do not ignore it, a Git repository of its own, a link, or an entry that is no regular file or folder | an entry the sync does not carry, named |
| an existing subtree the clone's Git rules do not ignore whose entries cannot be inspected | confinement cannot be established, the unreadable path named |

- the clone's Git rules are Git's own reading of its `.gitignore` files and this device's excludes, under which a file Git tracks is never ignored, so a rule of one device's excludes refuses no file another device committed;
- a request is checked against what stands at its path when it arrives, so a folder not made yet is refused only by the first five rows, and the last three read it at the first resolution or install finding it;
- an install finding a folder refused fails before anything is installed or linked, its cause naming the path and the reason, the last files and placements staying [[7]].

#### environments-107

While a project's `spex.yaml` holds an empty `packages` mapping and its `spex.lock` is absent or holds one too, when the core comes to read that pair with one of the two in format 1 and neither in a later format than 2, the core shall first bring both to format 2 together under the versions read ([DR-267](../decisions/267-adopting-spec-package-format-3.md)):

- the core comes to read it at its start, before it admits clients, when the working folder holding it is paired [[storage-6](storage.md#storage-6)], when a client reads the project's environment [[environments-14](#environments-14)], when a chosen Space placement [[space-97](space.md#space-97)] or registry [[core-service-143](core-service.md#core-service-143)] is written into it and when a session reads the project's configuration [[environments-9](#environments-9)];
- in `spex.yaml` only the format's value changes, and `spex.lock` becomes the empty lock those requests resolve to;
- an environment that requests or locks a package, a file that does not parse and a file that is a link stay as written, refused as such inputs are [[environments-60](#environments-60)].

### Installing

#### environments-52

When the core starts, before it admits clients or begins any resolution or installation, it shall collect the store [[7]], removing every file that no lock of an environment the home knows [[9]] selects, read-only as it is, and the former `store/x/` once each copy there of a file it keeps is taken as the stored file where the store lacks it [[7]], a copy that does not match its digest removed untaken and one the store cannot take for another reason left standing in `store/x/` for a later collection, the files it keeps left as they are ([DR-104](../decisions/104-spec-package-format-and-client-environments.md), [DR-165](../decisions/165-one-package-manager-hosted-by-the-cli-and-the-app.md), [DR-251](../decisions/251-installs-copy-from-the-store.md)):

- a lock that does not read stops the collection, removing nothing;
- while the environment migration [[storage-24](storage.md#storage-24)] stands stopped part way, nothing is collected;
- collecting is garbage collection: its failure records a diagnostic naming its cause, and each `store/x/` copy left standing, and fails no start; a failure with `store/x/` leaves every other file collected.

### Placement

#### environments-31

When a working folder is paired with a spex repository [[storage-6](storage.md#storage-6)], the core shall read the folder's environment as a use [[9]], installing [[7]] and placing [[10]] as that read requires, so the folder's agents have its tools once it is opened in the app ([DR-104](../decisions/104-spec-package-format-and-client-environments.md), [DR-124](../decisions/124-skills-reach-every-agent.md)).

#### environments-60

When the core starts or pairs a folder, starts a session, places an environment or answers `environment.get`, it shall read the environment at that use through the package manager [[9]]:

- at start, it reads the installed environments before it admits clients and resolves or installs the others afterwards, so a registry that fails or does not answer delays a start only while the core replaces a global request, for ten seconds at most [[environments-102](#environments-102)] ([DR-271](../decisions/271-playbooks-come-from-the-registry.md));
- it supplies the project's working folder on this device, or the global records clone; global path requests are confined under that clone [[environments-32](#environments-32)];
- for incompatible inputs [[28]] — earlier inputs (format 1 requests, requests retaining `select` or a format 1 lock) other than an empty project environment's [[environments-107](#environments-107)], or another unsupported format of either file — the core reports the refusal in environment state [[environments-14](#environments-14)] and skips automatic resolution, installation and placement without changing the files or blocking startup;
- for compatible inputs, `environment.resolve`, an absent lock and the replacement of a global request at start [[environments-102](#environments-102)] invoke the resolver [[6]]; `environment.install`, a resolve or a global sync that changed the lock, and a use that reads a different lock invoke the installer [[7]];
- a locked release the installer leaves out [[7]] is reported as an install failure [[environments-14](#environments-14)], naming the package with its locked version where the registry does not hold it, with the other packages installed and configuration reloaded from the resulting tree;
- each app install and each use that hands the launcher playbook module locations prepares the locked artifacts, including path sources and already installed packages, on the app's engine [[environments-9](#environments-9)]; the former clone-level `packages/` and `skills/` are removed after the installed tree stands;
- a clone's move starts one operation at the new address, which resolves the environment where it has no lock, installs what its lock names and is missing [[7]] and places its entries again [[10]], since the move can end an earlier operation between installing and placing; it reports its outcome there, and neither the move nor the command behind it waits for it ([DR-271](../decisions/271-playbooks-come-from-the-registry.md));
- the state records an operation's success, stale report or failure only while its input manifest and lock still hold the bytes it read or wrote; a newer operation keeps its outcome, and an overtaken caller receives a conflict identifying the changed input;
- the Playbooks tab lists both project and global placements with their origins [[playbook-library-1](playbook-library.md#playbook-library-1)].

#### environments-9

When reading configuration [[core-service-2](core-service.md#core-service-2)], the core shall resolve the playbook modules for the launcher from both environments without writing their paths into shared files ([DR-267](../decisions/267-adopting-spec-package-format-3.md)):

- Settings and binding edits use the available modules even if one environment refuses lookup.
- If either environment refuses lookup for a stale lock, incompatible inputs [[environments-60](#environments-60)] or an unreadable file [[29]], refuse the session even if the other environment is healthy, naming the environment and the library’s cause.
- For earlier global inputs eligible for reset [[playbook-library-129](playbook-library.md#playbook-library-129)], give this explanation in the home’s language [[core-service-111](core-service.md#core-service-111)] in place of the library’s cause, both as the refusal and as the optional `globalReset` of the valid global config state: `Your global playbooks were set up by an earlier version of Spex. “Reset to default playbooks” on the Playbooks page restores the default playbooks and replaces every other global package request.`
- For a stale global lock, point to Update [[playbook-library-92](playbook-library.md#playbook-library-92)] in Playbooks [[playbook-library-122](playbook-library.md#playbook-library-122)], for a newer format to updating Spex, and for an unreadable file to fixing the requests or replacing the lock.
- For earlier project inputs, give the Packages guidance [[playbook-library-92](playbook-library.md#playbook-library-92)], and for a stale project lock direct the reader to check the requests and run `spex update`.
- After both lookups succeed, use each playbook’s exported name, preferring the project module to the global one.
- Use the installed module under that environment’s `.spex/` or its live module for a path source [[11]], prepared on the app’s engine at this use [[playbook-library-46](playbook-library.md#playbook-library-46)].
- Registry and Git modules must match the current installation [[environments-14](#environments-14)].
  Files retained from another lock are never imported during configuration loading, even after a failed install [[7]].
- A registry or Git playbook runs as its current installation whole, every file its module imports included, so an update takes effect for each session runtime opened after it, without a restart, while a running turn keeps what it opened with ([DR-271](../decisions/271-playbooks-come-from-the-registry.md)).
- If successful lookup finds no placement or module for a written entry, set that entry aside without blocking the session and name the missing playbook and repository [[core-service-2](core-service.md#core-service-2)].
- A placed playbook without a written entry uses its default binding [[core-service-2](core-service.md#core-service-2)].

### Authoring and Publishing

#### environments-10

When an authoring session [[storage-23](storage.md#storage-23)] writes a spec package under development, the core shall keep it as a folder in the package manager's publishing layout [[12]], compile its playbooks there with the compiler in the playbook's artifact folder [[playbook-library-57](playbook-library.md#playbook-library-57)], and offer to request it from the environment by `path` and to publish it by name ([DR-104](../decisions/104-spec-package-format-and-client-environments.md), [DR-165](../decisions/165-one-package-manager-hosted-by-the-cli-and-the-app.md)):

- an authoring publication may identify its session and recorded instance to select its package folder before or after adding it, refusing a replaced session or a session outside the named environment [[storage-23](storage.md#storage-23)];
- a confirmation supplying the preview's archive checksum is refused as a conflict before upload when its current snapshot differs [[12]];
- to share before publishing, the folder is requested by `git` at a commit, or published as a prerelease to a private namespace at the registry; to use it yourself on every device, it is kept in the global records repository and requested by path there [[11]];

### The Default Playbooks

#### environments-11

While the global environment holds neither `spex.yaml` nor `spex.lock`, when the core starts, it shall write a format 2 `spex.yaml` there that requests the default playbooks `sublang/branch`, `sublang/code`, `sublang/decide`, `sublang/dev`, `sublang/inspect`, `sublang/pr` and `sublang/review`, each at `^1.0.0`, from the public registry [[14]] ([DR-176](../decisions/176-global-playbooks-and-a-placed-playbook-runs.md), [DR-271](../decisions/271-playbooks-come-from-the-registry.md)):

- It writes no lock, so the packages resolve and install as any others do [[environments-60](#environments-60)].
- `space` names the Space of the global records remote where present [[11]].
- An environment holding either file gains these requests only in place of one for `sublang/playbooks` [[environments-99](#environments-99)] [[environments-102](#environments-102)], so a removal stands, and pairing a project adds none [[storage-6](storage.md#storage-6)].
- A pick recording a local-only clone's first placement at an instance [[storage-35](storage.md#storage-35)] writes `space` naming that instance without changing its registry selection or locked package provenance ([DR-216](../decisions/216-registry-and-space-accounts-stay-apart.md)).

#### environments-99

While the global environment requests `sublang/playbooks` from a registry and has no lock or a stale one, when the environment resolves, the core shall resolve it with that request replaced by the requests for the default playbooks [[environments-11](#environments-11)] it does not already hold ([DR-271](../decisions/271-playbooks-come-from-the-registry.md)):

- Every other request, the registry and `space` stay, and each alias of the replaced request passes to the request added for the package providing that entry.
- Only a successful resolution [[6]] writes `spex.yaml` and `spex.lock`, both under the versions read; otherwise neither changes and the state reports the failure [[environments-14](#environments-14)].
- No config file is written, so each playbook keeps the entry and role bindings written under its id [[core-service-2](core-service.md#core-service-2)].
- A request for `sublang/playbooks` by path or Git, and any request in a project's environment, stays as written.

#### environments-102

While the global environment requests `sublang/playbooks` from a registry and its lock is current, when the core starts or a client sends `environment.resolve`, the core shall replace that request as a resolution without a current lock does [[environments-99](#environments-99)], resolving only the requests it adds and keeping every other package at its locked release and source ([DR-271](../decisions/271-playbooks-come-from-the-registry.md)):

- It writes `spex.yaml` and `spex.lock` together, under the versions read, only once every release it adds is on this device, and then installs [[7]].
- At start it runs before the core admits clients, which waits for it ten seconds at most, and it writes neither file after that.
- On `environment.resolve` it runs before the resolution asked for, whose failure leaves the replacement standing and installed.
- Where only a kept package prevents it there, by requiring `sublang/playbooks` or conflicting with an added package, the resolution asked for replaces the request itself, free to change the kept packages, as one without a current lock does [[environments-99](#environments-99)].
- It otherwise fails where a registry does not answer or lacks a release, or a kept package prevents it.
- A failure changes neither file, leaves the installed release running, ends the command that asked and is reported, naming any package that prevented it, as a failed resolution that the next start and Update try again [[environments-14](#environments-14)].
- No sync, read, session start or repeated attempt [[environments-101](#environments-101)] replaces a request beside a current lock.

#### environments-101

While an environment has no lock or lacks files its current lock names, and its last attempt failed because a registry could not be reached, the core shall repeat the attempt every 30 seconds without an act of the reader's ([DR-271](../decisions/271-playbooks-come-from-the-registry.md)):

- The reported failure names the registry and says that Spex keeps trying [[environments-14](#environments-14)].
- A repeated attempt waits while another operation of that environment runs.
- No other failure is repeated this way; Update runs a failed resolution again [[playbook-library-92](playbook-library.md#playbook-library-92)].

### Listing

#### environments-14

When a client sends `environment.get` for a spex repository, the core shall report the environment from the package manager’s current inspection [[17]] of its inputs and installed files ([DR-104](../decisions/104-spec-package-format-and-client-environments.md), [DR-111](../decisions/111-the-core-coordinates-as-git-does.md)):

- For incompatible inputs [[environments-60](#environments-60)] or an unreadable file, infer no installation or placement from the old tree and report the library’s refusal [[28]] with `spex.yaml` taking precedence over `spex.lock`; while the global reset is available [[playbook-library-129](playbook-library.md#playbook-library-129)], say so and report the reset explanation instead of the refusal [[environments-9](#environments-9)].
- Report the Space for collaboration and Git brokerage [[11]] and the independent registry as `{origin, legacy: false}` (defaulting to the public registry without a Space fallback [[14]]), omitting both if the library refuses `spex.yaml`.
- List each request with its source and each resolved package with its version, source, dependents, entries provided by `main` and their placements [[15]].
- A registry or Git package reads installed only with a matching record of its source, `main` and files and every locked file present [[7]].
- Report missing path sources and the path root on this device, if any [[11]].
- For a provided spec report its path under `specs/`, a local edit with any newer version waiting under `.spex/`, a blocking file or missing `specs/`, and the number of links waiting for each package [[18]], and no placement while its copy awaits an install.
- Report omissions from the last placement for the current root [[10]], including placement without a working folder where this device has none.
- Name each skill kept out by the reader’s folder with its agent folder [[19]], and each package with a missing entry.
- Report lock staleness and the latest operation still running, following a moved clone to its new address through completion.
- Show the last resolution failure until a later resolution succeeds or, one of the two files having changed since, `spex.lock` answers the current requests, as one another computer resolved does once synced, and the last installation failure until a later installation succeeds, ignoring overtaken operations [[6]] [[7]].
- Report the last publication failure apart from both, until a later publication or installation succeeds [[environments-10](#environments-10)].
- For each resolution or installation failure, identify registry packages refused as not found, unauthenticated or forbidden [[20]].
- Where such a failure is that the registry does not hold `sublang/playbooks`, say so without sign-in advice, leave that package out of those refused, and direct the reader to remove or change the package that requires it, by name, or else to remove its request from a project's `spex.yaml`, or in the global environment to Update [[environments-102](#environments-102)] ([DR-271](../decisions/271-playbooks-come-from-the-registry.md)).
- Where such a failure is that its registry has withdrawn a locked release, direct the reader to Update [[playbook-library-92](playbook-library.md#playbook-library-92)].
- Show a conflict only while `spex.yaml` holds the bytes read by that resolution.
- For a project, report both files as committed with the code if both are in `HEAD`, device-only otherwise, or unknown without a working folder [[9]].

#### environments-29

The core shall present generated environment source labels, conflict requirements and operation failures using the instance's naming boundary ([DR-120](../decisions/120-the-instance-is-the-space.md)):

- a Git request is a display summary, distinct from the command that authors its transport locator; a local path or file URL stays as given, while a network repository reads as the display name of an instance under whose reported Git origin its remote lies — the environment's own where it is one, else the earliest in the home's list —, as the external remote with any embedded HTTP(S) user removed when under none, and as an unnamed remote while the home's default instance or a listed instance lacks a current or saved report of its Git origin [[git-host-5](git-host.md#git-host-5)] ([DR-127](../decisions/127-a-home-signed-in-to-several-instances.md)); the same rule governs a locked package's source detail;
- generated failures and conflict requirements follow that source rule, including failures returned by an awaited operation and those reported through state; a transport failure for an instance source, or one whose origin is not known, carries no raw transport output;
- source labels and conflict requirements use the latest known origin without requesting another host read; a recorded failure keeps the safe explanation generated from its operation's source and the origin known when it failed, independent of later request edits;
- presentation changes no request, lock or installed file, and never substitutes a displayed label for the locator Git fetches [[21]].

#### environments-15

When a client sends `environment.request` for a spex repository with a spec package name and a request [[11]], or `environment.remove` with a name, the core shall write `spex.yaml` where the environment lives [[9]], through the revision-checked request edit [[22]], then resolve [[6]] and install [[7]], and announce the environment changed:

- a request naming a path and no package name takes the name and version the folder's `meta.yaml` gives, refused as naming no package where none reads ([DR-172](../decisions/172-surfaces-a-fresh-user-reads.md));
- a dry run makes the same refusals and writes nothing, replying the name the request takes and the version its folder's `meta.yaml` gives, each null where none reads;
- a request naming a path while its environment has no path root on this device, a path outside that root [[11]] or one the global records repository refuses [[environments-32](#environments-32)], a malformed requirement, or a name that is not `<org>/<pkg>` is refused before any write;
- an environment with no root on this device when the command arrives is refused `not_found` before any write;
- the candidate is prepared from the bytes read and written under their version, so a file changed meanwhile, or a root gone after the command read it, is refused `conflict` — changed meanwhile, retry — with the newer file kept and no folder made ([DR-111](../decisions/111-the-core-coordinates-as-git-does.md));
- every command starts at once, beside any operation still running on the environment, and none waits for or refuses another;
- once the core stops, no operation starts, and a request or install its caller awaits is refused before any write.

#### environments-35

When an environment mutation requests `wait: true`, the core shall send that request's correlated reply only after its own operation settles, without changing concurrent-operation admission or the default immediate replies [[environments-15](#environments-15)] [[environments-17](#environments-17)]:

- Success returns `{ completed: true }`; publication adds `published: { instance: { origin, name }, name, version, url }` from its actual upload destination and result [[environments-10](#environments-10)].
- A refusal uses the existing error envelope and code, preserving `conflict` for changed inputs and `invalid_request` for resolution, stale-lock, install or registry failures, with `aborted` when the manager has stopped and the existing safe error explanations [[6]] [[7]].
- Completion is captured from the invocation, never inferred from aggregate state or another operation's `published` value.
- A dry run remains an immediate preview and uploads nothing even when `wait` is supplied [[environments-17](#environments-17)].
- Disconnect ends delivery only: the core neither replays nor cancels or rolls back work already dispatched.

## Internal Behavior

#### environments-17

The core shall expose environments through these commands and one message, each reply validated against the command schema, `repository` naming a spex repository by its key and so the environment of the working folder it pairs with, or the global environment [[9]]:

| Command | Input | Result | Errors |
| --- | --- | --- | --- |
| `environment.get` | `{ repository }` | `EnvironmentState` [[environments-14](#environments-14)] | `not_found` |
| `environment.reset` | `{ repository }` | `{ accepted: true }` after writing the global pair, with installation reported asynchronously [[playbook-library-129](playbook-library.md#playbook-library-129)] | `invalid_request`, `not_found`, `conflict`, `aborted` |
| `environment.request` | `{ repository, name?, request, wait?, dryRun? }`, `name` left out only for a path request [[environments-15](#environments-15)] | `{ accepted: true }`, a dry run adding `preview: { name, version }` [[environments-15](#environments-15)], or terminal reply with `wait: true` [[environments-35](#environments-35)] | `invalid_request`, `not_found`, `conflict`; terminal wait also `aborted` |
| `environment.remove` | `{ repository, name, wait? }` | `{ accepted: true }`, or terminal reply with `wait: true` [[environments-35](#environments-35)] | `invalid_request`, `not_found`, `conflict`; terminal wait also `aborted` |
| `environment.resolve` | `{ repository, wait? }` | `{ accepted: true }`, or terminal reply with `wait: true` [[environments-35](#environments-35)] | `not_found`; terminal wait also `invalid_request`, `conflict`, `aborted` |
| `environment.install` | `{ repository, wait? }` | `{ accepted: true }`, or terminal reply with `wait: true` [[environments-35](#environments-35)] | `not_found`; terminal wait also `invalid_request`, `conflict`, `aborted` |
| `environment.search` | `{ repository, query }`, searching the registry of `repository`'s environment ([DR-127](../decisions/127-a-home-signed-in-to-several-instances.md)) | `{ packages: [{ name, description, versions }] }` | `invalid_request` (signed out of that registry's instance and the registry refusing), `not_found` |
| `environment.publish` | `{ repository, name, publication?: { org, license }, draft?: { id, instance }, expectedChecksum?, dryRun?, wait? }`, `name` naming the local spec package under development and optional publication fields naming its release snapshot, whose folder [[environments-10](#environments-10)] lies inside the environment's path root [[11]] | `{ accepted: true }`, a dry run uploading nothing and adding `preview: { instance: { origin, name }, name, version, license?, checksum, files, orgVerified }`, where `instance` is the server-resolved publication destination; `wait: true` returns its terminal receipt [[environments-35](#environments-35)] | `invalid_request` (no path root on this device; no folder for the name; its manifest naming another spec package; not a release; no `description` or `license`; not signed in for an upload; unauthorized org or unreadable authorization [[23]]), `conflict` (stale authoring instance or reviewed checksum differs from the current snapshot), `not_found`, `aborted` |

- `environment.state { repository, state: EnvironmentState }` is broadcast after every resolve, install, publish, sync-applied lock and pairing's placement [[environments-31](#environments-31)]; a long command without `wait: true` replies `accepted` at once and reports through state ([DR-010](../decisions/010-interface-craft.md) §5).

- explicit registry-org selection waits up to thirty seconds for authorized orgs [[24]]; the authoring-default suggestion treats an invalid, failed or missing answer after two seconds as no suggestion.

## Verification

#### environments-61

When the integration suite installs through a real core, it shall verify the installation lifecycle [[environments-60](#environments-60)]:

- through a real core with an install's download held at the registry: a lock replaced meanwhile, or a `spex.yaml` changed meanwhile, publishes nothing, the files standing stay, and the state records no failure while reading the current lock's standing [[7]] [[environments-14](#environments-14)]; an install awaited by the Add path whose `spex.lock` is rewritten, or whose install record is removed, after its swap and before its placements is refused `conflict` naming that change, to retry, the placements standing byte for byte on the same inodes, the swapped-in files staying and no failure recorded [[7]]; a download held and failing once released, after `spex.yaml` changed and a later install succeeded, records no failure, the later installed state standing [[7]]; an install succeeding after an earlier failure was recorded, whose `spex.yaml` changes after its files are installed and before its placements, is refused `conflict` naming `spex.yaml`, leaving the previous placements and the earlier failure intact, and an install of a lock a path-source manifest change made stale, whose `spex.yaml` changes before its report is recorded, is refused `conflict` naming `spex.yaml`, not with its stale reasons [[7]]; a root removed meanwhile is not made again, no staged tree outlives the refusal, `environment.request` and `environment.remove` on it are refused `not_found`, and a request or install then awaited on it is refused [[environments-15](#environments-15)]; an install of the lock left stale then installs and places nothing and reports its stale reasons alone, and with `spex.yaml` gone beside an installed lock an install awaited by the Add path is refused, resolving again needed; and `environment.get` reports a package installed only where the install record matches the lock, never for files of another lock under the same names [[7]] [[environments-14](#environments-14)];
- a project's `spex.yaml` and `spex.lock` stand at its working folder's root and its installed files under that root's `.spex/`, nothing of either in its clone, the core having staged, committed and ignored nothing outside `.spex/` [[9]]; a working folder paired while holding a committed environment installs from it with nothing but `.spex/` written [[9]] [[7]]; a project's clone holding a former `packages/` and `skills/` loses them at the next install [[7]]; an environment the command line installed in a folder the app then pairs is read installed with its install record, nothing rewritten, and one the app installed is read by the command line the same way [[9]] [[environments-14](#environments-14)]; a lock changed by a Git checkout in the folder is installed at the next use [[7]]; and the environment is listed as this device's while the files are untracked, still after `git add` alone, and as committed once a commit holds both [[environments-14](#environments-14)];

#### environments-53

When the integration suite starts a real core on a scratch home and installs locked environments there, on every platform and on Windows on the Node the app ships, it shall assert:

- a read-only file the store holds that no lock selects, and a former `store/x/` holding read-only files, are removed at the next start, which succeeds, while a file a lock selects stays with its bytes, one made writable before the start writable after it and one read-only still read-only [[environments-52](#environments-52)];
- a start whose registry holds its answer has removed such a file before it admits a client, and an install a client then starts finishes whole [[environments-52](#environments-52)];
- a file that a stale lock selects, which the start installs nothing of, whose only copy stood under `store/x/`, is the stored file after the start, `store/x/` removed, while such a copy that does not match its digest is removed with `store/x/` and is no stored file [[environments-52](#environments-52)];
- on POSIX, where the store's folder takes no new file, such a copy stands with its bytes after the start, a copy no lock selects beside it removed and a diagnostic naming the copy kept and the cause, and the next start, the folder writable, takes it and removes `store/x/`; where `store/x/` itself refuses removals, the stored file no lock selects is removed all the same and a diagnostic names the cause [[environments-52](#environments-52)];
- where the store's folder refuses removals on POSIX, the start succeeds, the file stays and a diagnostic names the cause [[environments-52](#environments-52)];
- an install over an installed tree leaves no obsolete tree, also where that tree's install record does not read, a failed install leaves no staged tree, an install whose staged tree reaches `.spex/packages/` by a copy, as across volumes, leaves no staged tree, also where that copy's move into place fails, the last files then standing, an install of an emptied lock leaves no installed tree of the package, and the environment migration deleting a clone's former `packages/` of read-only hard links beside a working folder holding its own environment leaves none, the stored files and a second environment's installed files holding their bytes after each [[7]];
- a former tree — read-only hard links into the store under an install record of `format: 1`, an executable file's stored copy under `store/x/` alone — reads as not installed, and an install over it with the registry unreachable replaces it with copies under a record of `format: 3`, leaving no obsolete tree, a second former tree holding its bytes until its own install replaces it and the stored files holding theirs; a former copy under `store/x/` that does not match its digest is not taken, the install fetching that file from the registry [[7]];
- an install over an installed tree holding links, as a playbook artifact's engine links are, removes those links with the obsolete tree and leaves the folders they point to whole [[7]].

#### environments-108

When a real-core integration suite starts on projects holding earlier environments, it shall verify which of them the core brings to format 2 [[environments-107](#environments-107)]:

- a `spex.yaml` that requests nothing in format 1 with an empty format 1 lock or none, and one in format 2 with an empty format 1 lock, each read as a format 2 pair whose lock answers its requests, every other byte of `spex.yaml` kept, a byte-order mark and CRLF line ends included, and a session starts in the project [[environments-9](#environments-9)];
- a request in `spex.yaml`, a package in the lock, a lock of a newer format and a `spex.yaml` that does not parse each leave both files byte for byte, and the session is refused [[environments-9](#environments-9)]; a `spex.yaml` that is a link stays one, its target unchanged;
- a folder holding such an empty pair, paired while the core runs, is brought to format 2 by the pairing, and a pair put back in a paired folder by the next read of its environment, the next session's start or the next registry choice, which it then names with a lock that answers it.

#### environments-62

When the core integration suite applies package placements to a working folder and launches a session there, it shall verify how the core uses and reports the placements [[environments-60](#environments-60)]:

- the test compares the library’s project and user skill folders with Cligent’s for every adapter the embedded runtime supports, ignoring other rows, and with no home folder of a reader in the scratch user home, no user-level `.agents/skills/` and no agent home folder is made, while the working folder still receives both project-level folders [[19]];
- a session started in the folder hands the launcher the module location of every playbook either environment places — the project's installed module, the global environment's where the project lacks it, the path source's in the folder for a path request — a playbook no written entry binds launching on its default binding, and a written entry naming a playbook no environment places stands aside, reported naming the playbook and the spex repository whose environment lacks it, while the session starts [[environments-9](#environments-9)];
- with a stale project lock for a playbook also placed globally, a project binding edit succeeds and starting a session reports the stale lock and `spex update` and runs neither copy [[environments-9](#environments-9)];
- with a runnable project playbook and format 1 global requests, global settings remain editable, session start is refused with the reset explanation alone and no project playbook runs, while the global config state carries the same text as `globalReset` until a reset succeeds [[environments-9](#environments-9)] and `environment.get` gives it as the error [[environments-14](#environments-14)];
- session start with format 1 project requests that name a package or requests retaining `select` reports the cause and points to `spex migrate` and `spex update`, and with a format 1 project lock that holds a package to `spex update` alone, without changing either input [[environments-9](#environments-9)];
- a provided spec whose copy awaits an install reads with no placement [[environments-14](#environments-14)];
- a refused global `spex.yaml` yields no registry, while a readable one still names the registry with a format 1 lock [[environments-14](#environments-14)];
- a stale global lock points to Update in Playbooks, a newer format to updating Spex and an unreadable file to fixing the requests or replacing the lock, without blaming the configuration file [[environments-9](#environments-9)];
- through a real core, a failed startup restoration leaves another lock's files unavailable without importing them; one successful resolve installs and prepares the selected release and makes the same process's configuration valid without a restart or a session; a Git source absent from the install record does not import retained files [[environments-9](#environments-9)] [[7]];
- through a real core, a spec-only spec package requested from the stand-in registry by `environment.request` in a project whose working folder holds `specs/` places its spec at `specs/packages/<pkg>.md`, opening with the marker line, and into no agent folder [[10]] [[18]]; requested in the global environment, it stands as a generated skill in the scratch user home's `.claude/skills/<org>-<pkg>/`, its `<pkg>.md` byte-equal to the release's spec file [[10]]; and after `environment.remove` and its install, the placed file, the skill and its copy in the user home are gone [[10]] [[environments-15](#environments-15)];
- through a real core, a project whose environment requests two skills from the stand-in registry and a path source in its working folder, once installed and rebound to a second working folder, broadcasts its state [[environments-17](#environments-17)] and has both skills in the second folder's `.claude/skills/` and the one the reader did not shadow in its `.agents/skills/`, each listed in its `.git/info/exclude`, with no environment command sent [[environments-31](#environments-31)]; the reader's folder under the other skill's name in `.agents/skills/` stays byte for byte [[10]], the path source the second folder lacks has its skill in neither agent folder there [[10]], and `environment.get` names that skill with `.agents/skills`, and that path source, as left out [[environments-14](#environments-14)]; once the reader's folder is moved away and the path source copied in, `environment.install` places both there and the state names nothing left out [[10]] [[environments-14](#environments-14)]; rebound to a third working folder while the registry spec package's installed files are gone, it installs them [[7]] and places both skills there with no environment command sent [[environments-31](#environments-31)], the state naming the path source the third folder lacks as left out [[environments-14](#environments-14)]; and rebound to a fourth whose path source states another version, so the lock is stale there, the state names nothing left out [[environments-14](#environments-14)].

#### environments-33

When an integration suite, through real cores on two scratch homes whose personal global records sync through the stand-in host, requests by path in the global environment a spec package kept in its clone, it shall assert:

- `environment.request` with a path below the clone's root resolves the folder's manifest, the lock holding the path and no files, and `environment.get` names the clone as the path root and the package installed [[11]] [[6]] [[environments-14](#environments-14)];
- the package's skill stands in the first home's user `.claude/skills/` and `.agents/skills/`, and an edit to its `SKILL.md` in the clone stands there after `environment.install` [[7]] [[10]]; a dry run of `environment.publish` with the same path previews that folder's release [[environments-17](#environments-17)];
- a file named `*.bak` then added to the folder fails the next `environment.install`, the state naming the path, the file and its reason and neither user folder's skill holding the file, and once it is removed an install clears the failure [[environments-32](#environments-32)] [[environments-14](#environments-14)];
- with the global records repository paired with a Git working folder holding another release at the same path, `environment.get` still names the clone as the path root and the folder's `.claude/skills/` holds the skill with the clone's bytes [[11]] [[10]] [[environments-14](#environments-14)];
- the clone's root, a path leading out of it, a path under each first segment Spex keeps, `placements` among them [[environments-32](#environments-32)], a first segment `Sessions`, a folder named `*.tmp`, a folder reached through a link, a folder that is a Git repository of its own, a folder holding a file named `*.tmp`, one holding a `*.tmp` file Git was forced to track, one holding a Git repository of its own and one holding a link under `node_modules/` are each refused naming its reason, `spex.yaml` keeping its bytes [[environments-32](#environments-32)] [[environments-15](#environments-15)]; a folder holding a file Git tracks that this device's excludes match is accepted [[environments-32](#environments-32)];
- a path requested before its folder exists is accepted, and once the folder stands holding a file named `*.tmp`, `environment.resolve` fails, the state naming the path, the file and its reason, `spex.lock` keeping its bytes [[environments-32](#environments-32)] [[6]];
- an otherwise valid folder holding a nonignored `node_modules/` that is a Git repository is refused while readable and while unreadable, the unreadable path named by `environment.request`, resolution and install, with the request, lock and previous placements unchanged; ignoring that subtree permits the same folder, while a genuinely absent source retains its missing-folder behavior [[environments-32](#environments-32)] [[environments-15](#environments-15)] [[6]] [[7]];
- once the second home’s global clone syncs from the host, the folder, `spex.yaml` and `spex.lock` stand there, `environment.get` there names the package installed, and the skill stands in that home's user `.claude/skills/` and `.agents/skills/` with the bytes of the first home's edit [[7]] [[10]].

#### environments-23

When an integration suite starts real cores on scratch homes against the stand-in registry serving fixture packages, it shall verify how a home gets the default playbooks in this case matrix:

- a fresh home requests the seven default playbooks at `^1.0.0` in the global environment, its `spex.yaml` naming `space` after the own repository's remote where signed in, while a new project's environment requests nothing, and every default playbook launches once installed [[environments-11](#environments-11)] [[environments-60](#environments-60)];
- a removed default playbook and an edited requirement stand across a restart [[environments-11](#environments-11)];
- with the seven installed and a newer release of one in its range, whose module and the files it imports all differ, `environment.resolve` on the current lock installs that release, and in the same process a new session and a reopened one run it whole, while a turn already running ends on the release it began with [[environments-60](#environments-60)] [[environments-9](#environments-9)];
- on a fresh home whose registry refuses connections, and on one whose registry accepts them and holds its answers, the core starts and admits clients, its state listing the seven requests with none installed [[environments-60](#environments-60)] [[environments-14](#environments-14)];
- with connections refused, the state names the registry and says that Spex keeps trying, and once the registry answers the seven install and a session starts with neither a restart nor an environment command, while a package the registry does not hold leaves a failed resolution in the state that the repeated attempt does not take up, and `environment.resolve` asks again [[environments-101](#environments-101)] [[environments-14](#environments-14)];
- a home running an installed `sublang/playbooks`, with an alias on one playbook and written role bindings, beside a package with a newer release in its range and a private one the registry hides from the signed-out home, has at the next start, before it admits a client, the seven in place of that request, the alias on the package providing that playbook, both other packages locked as they were, and the other requests, the registry, `space` and the config file unchanged; the seven then install and each role is bound to the player it had [[environments-102](#environments-102)] [[environments-99](#environments-99)];
- with the registry refusing connections, lacking one of the seven, or holding a resolution or a download beyond ten seconds, that home's start admits clients within the limit, keeps both files byte for byte also once the held answer is released, runs its playbooks and reports a failed resolution naming the next start and Update, which a later installation from the standing lock does not clear [[environments-102](#environments-102)] [[environments-14](#environments-14)];
- once that registry answers, neither the repeated attempt's interval nor a sync changes either file, and a session begun on `sublang/playbooks` after the start takes its next message [[environments-102](#environments-102)] [[environments-101](#environments-101)]; `environment.resolve` then puts the seven in place and installs them although the hidden package fails the rest of the update, and so does a restart in its stead [[environments-102](#environments-102)];
- where a package beside the installed `sublang/playbooks` requires it, or conflicts with one of the seven, a start changes neither file and its failed resolution names that package; `environment.resolve` then puts the seven in place with a newer release of that package that fits, and where no release fits changes neither file and names the package to remove or change, whose removal puts the seven in place [[environments-102](#environments-102)] [[environments-99](#environments-99)] [[environments-14](#environments-14)];
- with no lock, or one an `environment.request` left stale, the resolution that follows writes the seven in place of the request with its lock, and one that fails writes neither file [[environments-99](#environments-99)];
- an edit of `spex.yaml` during a replacement stays, and requests for `sublang/playbooks` by path or Git in the global environment, or in a project's, stay as written [[environments-99](#environments-99)] [[environments-102](#environments-102)];
- a signed-out project requesting `sublang/playbooks` from a registry without it keeps both files, its failed resolution without a lock and its failed installation from one each directing the reader to remove the request, with no sign-in advice, while the global environment's failed installation from a lock that arrived by a sync directs to Update, which puts the seven in place, as a withdrawn locked release's does in either environment [[environments-14](#environments-14)] [[environments-102](#environments-102)];
- a global home with format 1 requests and lock retains both files byte for byte and reports the requests refusal without treating the old installation as current [[environments-11](#environments-11)] [[environments-14](#environments-14)] [[environments-60](#environments-60)];
- a locked release the installer leaves out produces an install failure naming the package and version while the other packages install and the core announces the reloaded configuration [[environments-60](#environments-60)].

#### environments-24

When an integration suite runs an authoring session that writes a spec package at `spex-packages/<org>/<pkg>/` in a working folder, compiles its playbook, requests it by path, adds it and starts a session with it, then publishes it by name to the stand-in registry and requests the published version from a second scratch home, it shall assert each step's outcome, that a publish naming a package whose folder's manifest names another is refused naming both, and that the published release equals the folder's declared files [[environments-10](#environments-10)] [[environments-15](#environments-15)] [[20]], its compiler-owned paths absent from the preview, the registry and the second home's installed tree while its source, module, rebuild inputs and editable intermediates remain [[8]], its manifest carrying a `description` and a `license`, while a dry run of the folder with `license` taken out of its `meta.yaml` was refused naming the field with nothing reaching the registry [[environments-10](#environments-10)] [[environments-17](#environments-17)].

#### environments-25

When an integration suite drives the environment commands over the protocol, it shall assert each command's reply and refusal of the table, the `environment.state` broadcast after resolve, install and a sync-applied lock, and `environment.get` carrying every field the surface lists [[environments-17](#environments-17)] [[environments-14](#environments-14)] [[environments-15](#environments-15)]:

- with a resolution held at the registry, a second request is admitted and written beside the first, the final lock resolves both, the state reads busy until the last operation ends, and the overtaken resolution, once released after the second installed both, writes no lock and records no failure, the state reading both installed with no error [[environments-15](#environments-15)] [[6]] [[environments-14](#environments-14)];
- with `environment.resolve` held at the registry and `spex.lock` rewritten by hand, `spex.yaml` unchanged, the rewritten lock stands and no failure is recorded, while a resolution the Add path awaits, held and overtaken the same way, is refused `conflict` naming `spex.lock` [[6]];
- a resolution held at the registry while `spex.yaml` changes, and failing there once released after a later resolution succeeded, records no failure, the later outcome standing; and one finding no solution once released after a later request's resolution failed leaves that later failure standing [[6]];
- with the registry unavailable, an `environment.resolve` failing beside a current lock and an `environment.install` failing after it stand as two failures, a later installation ending its own alone and a later resolution the first, while a failed resolution of changed requests ends once `spex.lock` is replaced by one answering them, with no operation run [[environments-14](#environments-14)];
- an environment whose lock and installed files are removed, sent `environment.resolve`, resolves from its current files and installs again [[6]];
- an operation held while its clone is renamed and the store and environment follow the move reads busy at the new address, and its end is announced there with busy cleared and no failure recorded, nothing written at the old [[environments-14](#environments-14)] [[6]];
- a clone whose environment has no lock moves while the registry holds its answers without waiting for them, the move starting one operation at the new address, its failure reported there and the packages installed once the registry answers [[environments-60](#environments-60)] [[environments-14](#environments-14)];
- a project whose environment has no lock moves likewise, once alone and once as a pick writes its `space` [[environments-11](#environments-11)], its skill placed in its working folder in the first and its package installed in the second once the registry answers [[environments-60](#environments-60)];
- a clone whose environment is installed, one of its skills gone from an agent folder, moves and has that skill placed there again with nothing fetched [[environments-60](#environments-60)];
- once the core stops, a request and an install awaited by the Add path are refused `aborted` with `spex.yaml` unchanged [[environments-15](#environments-15)];
- a conflict report reads while `spex.yaml` holds the bytes its resolution read and no longer after the file changes, listing no package as refused [[environments-14](#environments-14)];
- a path request naming no package takes the name its folder's `meta.yaml` gives, a dry run of it, and of one naming a package, replying the name taken and that version with `spex.yaml` unchanged, and a folder whose `meta.yaml` names none previewing nulls and refused as naming no package [[environments-15](#environments-15)];
- a request of a private spec package the stand-in registry hides from a signed-out home lists that package as refused while its failure stands, and no longer once it is removed [[environments-14](#environments-14)];
- with Git sources inside and outside the stand-in instance, replies and broadcasts carry display summaries with an origin unknown, known from the current run, or saved before restart, with no backing storage locator and no embedded HTTP(S) user, and no extra host read for presentation [[environments-29](#environments-29)]; an actual instance-source install fetches the locked commit while the authored request, lock and installed bytes retain their transport and content [[21]] [[environments-29](#environments-29)]; missing revisions, invalid releases, conflicting requirements and refused transports read safely both in state and through an awaited operation [[environments-29](#environments-29)].

#### environments-34

When an integration suite, through a real core on a scratch home signed in to two stand-in instances over one stand-in Git backend, each answered by a stand-in registry of its own [[25]], the first the home's default instance, and on a second scratch home signed in only to a third stand-in instance that the first's registry also answers, drives the environments of a project at the second instance and of a local-only project, it shall assert:

- the second's project, its `spex.yaml` naming the second as `space`, resolves at the second's registry with the second's token, its lock recording the second's origin, and installs from it, the local-only project resolves at the first's, and a `space` or `registry` that is no canonical service origin is refused naming it [[6]] [[20]] [[11]] [[26]] [[7]];
- a lock recording the first's origin for a release the second's registry also holds at that version and checksum, resolved again in the second's project, keeps the first's origin [[6]];
- a new project paired at the second instance has `space` naming the second in its `spex.yaml`, requesting nothing, and a local-only project requesting a registry package, picked there, has `space` naming the second and its locked package's origin unchanged; one paired at the first, the default, or such a local-only project picked there, has `space` naming the first, and a local-only project has none [[environments-11](#environments-11)] [[11]] [[26]];
- the second's project installs a public release its lock records at the first's origin, which the second's registry lacks, from the first's [[7]]; and on the second home, a local-only project whose lock records a private release at the first's origin installs it through the third instance with its token, the first's registry refusing it without one, and with the third signed out fails naming the spec package [[7]] [[20]];
- `environment.search` for the second's project lists the second's registry's spec packages and not the first's [[environments-17](#environments-17)];
- a Git source at the shared Git backend's origin, requested in the second's project, is fetched with the credential the second instance brokers, and its source reads as the second's display name [[21]] [[environments-29](#environments-29)];
- the orgs asked of the second's registry are read with the second's token [[24]];
- a publish from the second's project lands at the second's registry and one from the local-only project at the first's, and once the second is signed out, a publish from its project is refused as not signed in there [[environments-10](#environments-10)] [[environments-17](#environments-17)];
- with the first's registry answering `token_revoked` to the first's tokens, a resolution in the local-only project signs the first instance alone out, the second staying signed in and its project's resolution and install succeeding [[20]];
- with the first signed out and the global records repository following the second by its remote, a start finding the global environment's `spex.yaml` and `spex.lock` gone requests the default playbooks again at the public registry, `space` naming the second [[environments-11](#environments-11)];
- the first then forgotten, the global environment, whose own repository was created at the first and now syncs with the second, resolves at the second's registry, its lock recording the second's origin, and a publish from it lands there [[6]] [[environments-10](#environments-10)].

#### environments-66

When a real core queries a stand-in registry through an explicit org selection or an authoring-default lookup, the IDE integration suite shall verify the two deadlines:

- explicit `registry.orgs` selection accepts an authorized reply delayed three seconds, refuses a missing grant or an unavailable registry, returns a valid empty list and succeeds on retry after recovery [[environments-17](#environments-17)];
- an authoring-default lookup returns no suggestion on a refused, missing or failed grant, or after a two-second deadline [[environments-17](#environments-17)].

#### environments-36

When real protocol clients run delayed and overlapping environment mutations in immediate and terminal-wait modes, the integration suite shall assert unchanged immediate acceptance, request-specific success and failure, conflict/stale-lock refusal and continued execution without replay after disconnect, and shutdown refusing post-preflight writes/uploads [[environments-15](#environments-15)] [[environments-35](#environments-35)].

#### environments-37

When a real protocol client previews and publishes to a controlled registry in terminal-wait mode, the integration suite shall assert actual instance/name/version/files in the upload-free preview, the actual publication receipt on success and a later failure despite a preceding successful `published` state [[environments-17](#environments-17)] [[environments-35](#environments-35)].

#### environments-48

When a real core previews and publishes a local package against a stand-in registry, the integration suite shall verify the publishing-rights cases:

- unsigned previews report unchecked rights and upload nothing [[23]];
- an authorized org produces a checked preview [[23]];
- an org absent from the answer, an empty answer, a name matching only a namespace's path, a malformed answer and an unavailable registry each refuse without uploading [[23]];
- rights removed after a successful preview refuse the later upload, and restored rights permit retry [[23]];
- an id-only authoring session publishes a snapshot under its explicitly selected org and license, before and after adding its local path request, with source files, request and lock unchanged, and its preview uploading and writing nothing [[environments-10](#environments-10)];
- an unauthorized snapshot org, missing release description, stale session instance, wrong owning environment and confirmation checksum mismatch refuse without uploading [[environments-10](#environments-10)] [[23]].

#### environments-51

When a real core's environment migration moves a project's environment into its working folder and rewrites the project and global manifests and locks on POSIX, the integration suite shall assert that each rewritten `spex.yaml` and `spex.lock` keeps the mode a reader set, `0664` or `0600`, and each moved file is new at `0644` [[environments-60](#environments-60)] [[27]].

## References

[6]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-5 "Spex environments-5"
[7]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-7 "Spex environments-7"
[8]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-1 "Spex environments-1"
[9]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-26 "Spex environments-26"
[10]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-8 "Spex environments-8"
[11]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-2 "Spex environments-2"
[12]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-59 "Spex environments-59"
[14]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-38 "Spex environments-38"
[15]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-6 "Spex environments-6"
[17]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-64 "Spex environments-64"
[18]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-41 "Spex environments-41"
[19]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-16 "Spex environments-16"
[20]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-12 "Spex environments-12"
[21]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-13 "Spex environments-13"
[22]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-65 "Spex environments-65"
[23]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-47 "Spex environments-47"
[24]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-27 "Spex environments-27"
[25]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-18 "Spex environments-18"
[26]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-3 "Spex environments-3"
[27]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-49 "Spex environments-49"
[28]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-80 "Spex environments-80"
[29]: https://github.com/sublang-ai/spex/blob/cli-v8.0.0/specs/packages/environments.md#environments-84 "Spex environments-84"
