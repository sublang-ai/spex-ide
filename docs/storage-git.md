<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Synchronize a spex repository with Git

Your global records and each project's records live in separate spex repositories, cloned under `~/.spex/workspace/`, each on its own local `spex` branch.
The app syncs each one from **Records** with one Git repository of yours, without stopping the core; [Keep your records in a Git repository](records.md) describes that, and is what you normally use.
The commands below are the command-line path for one spex repository and require the core stopped.

Each command names the home with `--home` (else `SPEX_HOME`, else `~/.spex`) and the spex repository with `--repository <key>`, the clone's path under `workspace/`, such as `alice/a-spex`.
A clone an earlier version synced with a Space keeps its longer key, such as `@spex.sublang.ai/alice/a-spex`.
Spex writes `.gitignore` and `.gitattributes` in every clone for the portable format.
Run `scripts/storage-git.mjs` from a built checkout of this repository.

Stop the desktop/server core and all CLI sessions of that spex repository before committing, checking out or merging its records. The commands below operate locally; use ordinary Git fetch/push for transport.

## Where the settings are

| What | Where |
| --- | --- |
| The records repository's address | `remote.records.url` in the Git configuration of your global records clone, `workspace/<own>/<own>-spex` |
| A project's branch there | `spex.recordsBranch` in the Git configuration of the project's clone; absent while the project is on this computer only |
| The global records' branch there | always `spex` |
| The branch as last fetched | `refs/remotes/records/spex` in each clone |

Remotes, `placements/` files and `branch.spex.remote` that an earlier version left for the Space are ignored.

## Sync one clone by hand

This syncs the project `alice/a-spex`:

```sh
umask 077
records=$(git -C ~/.spex/workspace/alice/alice-spex config remote.records.url)
cd ~/.spex/workspace/alice/a-spex
branch=$(git config spex.recordsBranch)      # for your global records: branch=spex
git add -A
git commit -m "Save records"
git fetch "$records" "+refs/heads/$branch:refs/remotes/records/spex"
```

The app leaves a record holding a file over 50 MB out of its commits. `git add -A` does not, so check `git status` first.

A session in an earlier storage format is one the app's sync takes out of Git, keeping its files on every device that syncs through the app; Git's own merge of that change deletes them from this clone. Before the `git merge` below, copy the clone's files of any earlier-format session you want to keep, or convert them first, as [Converting earlier sessions](storage.md#converting-earlier-sessions) describes.

```sh
node /path/to/spex-ide/scripts/storage-git.mjs --repository alice/a-spex plan HEAD refs/remotes/records/spex
git merge --no-commit --no-ff refs/remotes/records/spex
```

The plan compares both revisions with their common ancestor. Each `sessions/<id>` entry is every file named for that session: its manifest file with its replay, blob and asset folders; each `intents/<id>` is one intent file with its attachments; each `authoring/<id>` is one authoring session; `environment` is `spex.yaml` with `spex.lock`; the configuration and `project.json` are separate entries. A `conflict` requires an explicit choice even if Git reports a clean text merge. An intent added on either side is never a conflict.

While the merge is pending, choose each conflicting entry, apply the validated selection, commit and push:

```sh
node /path/to/spex-ide/scripts/storage-git.mjs --repository alice/a-spex select \
  sessions/<session-id>=theirs \
  intents/<intent-id>=ours

git diff --cached
git commit
git push "$records" "refs/heads/spex:refs/heads/$branch"
git update-ref refs/remotes/records/spex spex
```

Omit choices for entries that changed on only one side or agree. `select` applies those entries automatically, validates the complete candidate, takes the home and session leases, then stages each selected file. A session, intent or authoring bundle is selected or deleted whole, including its owned assets. Replaced sessions lose local hints and viewed markers. No history is combined or discarded outside Git; the unselected revision remains available there.
A session's other files precede its replacement root; obsolete files leave after that root is published, while deletion removes the manifest last.
A replay segment or blob part added while selection waits for its lease counts as a changed session and refuses replacement.
A session in an earlier storage format cannot be selected: convert it first, as [Converting earlier sessions](storage.md#converting-earlier-sessions) describes.

Where Git answers that the branch is already up to date, there is nothing to select or commit; push.

A push that is rejected means that another computer sent something meanwhile: fetch and merge again as above. Never force it.

Validation failure leaves the selected files unapplied. Resolve the reported issue or use `git merge --abort`. A filesystem failure during application may leave an incomplete merge; run `select` again before reopening. Never bypass a held or unverifiable lease.

After an ordinary checkout or fast-forward, validate before reopening:

```sh
node /path/to/spex-ide/scripts/storage-git.mjs --repository alice/alice-spex validate
```

Validation tightens safe session, replay, blob and asset permissions and rejects malformed data, mismatched replay bytes, missing segments, blob parts or assets, corrupt content, duplicate open sources and invalid dispatches.

## Pair a clone with its folder

With the core stopped, pair a spex repository with its working folder on this device:

```sh
node /path/to/spex-ide/scripts/storage-git.mjs --repository alice/a-spex rebind alice/a-spex /local/repository \
  --alias /recorded/repository
```

Repeat `--alias` for other recorded paths. Omit it to retain existing aliases; supplied aliases replace that list. The command rescans history and reports remaining unpaired clones and folders. Aliases let a session continue in the folder it ran in; they do not relocate checkpoints.

**Different repository or module paths permit history only under schema 7.** Git does not undo external actions; continuation still requires repository/effect reconciliation.

See the [catalog](storage.md) for file ownership and the [storage contract](../specs/packages/storage.md) for exact validation and selection rules.
