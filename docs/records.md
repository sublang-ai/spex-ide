<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Keep your records in a Git repository

Your **records** are your conversations and intents, each project's and
your own, with your settings and the packages you added globally. Spex
keeps them on this computer. To back them up and read them on your other
computers, connect one private Git repository of yours, at any host.

**Everyone with access to that repository can read every conversation**,
with the files you attached and what the agents and commands printed.
Share it only with people who may read all of it. Deleting a conversation
later takes it out of the latest records, not out of the repository's
history.

A project's code is not part of its records. It stays in its own
repository, which Spex refuses to use for records.

## 1. Create an empty private repository

Create it without a README, a `.gitignore` or a license.

| Host | Create it | Address to use |
| --- | --- | --- |
| [GitHub](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository) | **+** → **New repository**, visibility **Private** | `https://github.com/you/records.git` or `git@github.com:you/records.git` |
| [Gitee](https://help.gitee.com/repository/base/%E6%96%B0%E5%BB%BA%E4%BB%93%E5%BA%93) | **+** → **新建仓库**, private (私有) | `https://gitee.com/you/records.git` or `git@gitee.com:you/records.git` |
| [CNB](https://docs.cnb.cool/en/guide/first-repo.html) | **＋** → **Create Organization**, then **＋** → **Create Repository**, not public | the repository page's own address, `https://cnb.cool/you/records` |
| Your own server | `ssh you@server git init --bare records.git` | `you@server:records.git` |

Any other host that serves Git over HTTPS or SSH works the same way.
Spex refuses an `http://` or `git://` address, which sends everything
unprotected, a web address holding a user name, a password or a token,
and a repository that anyone can read without signing in.

## 2. Let Git sign in

Spex uses the Git on this computer and stores no password of yours. It
runs Git without terminal prompts, so sign in once in a terminal first:

```sh
git ls-remote https://github.com/you/records.git
```

Use your own address. The command prints nothing for an empty repository.
Run it a second time: once it asks for nothing, Spex can use the
repository.

**Over HTTPS**, a credential helper keeps what you enter:

| System | Set up once |
| --- | --- |
| Windows | [Git for Windows](https://gitforwindows.org/) includes Git Credential Manager, which opens a sign-in window |
| macOS | `git config --global credential.helper osxkeychain` keeps it in the keychain. Or install [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager/blob/main/docs/install.md) with `brew install --cask git-credential-manager` |
| Linux | Install [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager/blob/main/docs/install.md), run `git-credential-manager configure` and choose [where it keeps credentials](https://github.com/git-ecosystem/git-credential-manager/blob/main/docs/credstores.md), such as `git config --global credential.credentialStore secretservice` on a desktop |

- **GitHub** accepts no account password for Git. Sign in through Git
  Credential Manager's browser window, or run `gh auth login`, choose
  **HTTPS** and answer **Y** to signing Git in.
- **Gitee** asks for your account name and password.
- **CNB** serves [HTTPS only](https://docs.cnb.cool/en/guide/git-access.html).
  The user name is always `cnb` and the password is an
  [access token](https://docs.cnb.cool/en/guide/access-token.html), made
  under **Personal Settings → Access Token → Add Access Token**. A new
  token cannot reach private repositories: select a scope that reads and
  writes code. When the token expires, make another and run the command
  above again.
- On a Linux machine without a desktop, `git config --global
  credential.helper store` also works, but keeps the password
  unencrypted in `~/.git-credentials`. Use an SSH key where the host
  takes one.

**Over SSH**, at GitHub, Gitee and your own server, on every system:

1. Make a key with `ssh-keygen -t ed25519`, unless you have one.
2. Add the public key, `~/.ssh/id_ed25519.pub`, to your account at
   [GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/adding-a-new-ssh-key-to-your-github-account)
   or [Gitee](https://help.gitee.com/base/account/SSH%E5%85%AC%E9%92%A5%E8%AE%BE%E7%BD%AE), or to
   `~/.ssh/authorized_keys` on your server.
3. Connect once in a terminal and accept the host's key:
   `ssh -T git@github.com`, `ssh -T git@gitee.com` or `ssh you@server`.

If the key has a passphrase, load it with `ssh-add` first, since Spex
cannot ask for it. Spex runs the SSH command Git is set to use, from
`core.sshCommand`, `GIT_SSH_COMMAND` or `GIT_SSH`.

## 3. Connect it

1. Open **Records** in the sidebar, enter the address and choose
   **Connect**. If the repository already holds other branches, Spex
   names them and asks **Use this repository?**. It leaves them alone.
2. **Global records** sync at once, to the branch `spex`: your settings,
   global packages, playbook drafts and the conversations that belong to
   no project.
3. Each project reads **On this computer only** until you choose its
   **Sync…**. Spex proposes a branch of its own, `project/<name>`. Choose
   **Sync**.

**Disconnect** stops syncing on this computer and deletes nothing.
**Change…** names another repository and sends the global records and
every project with a branch to it. **Stop syncing**, in a project's menu,
keeps both copies and sends nothing more.

## On another computer

Install Spex, let Git sign in there too, and connect the same repository
under **Records**, which the welcome page's **Open from another
computer** leads to. Your settings come at once. Each project under **Not on this
computer** has **Open**: choose its Git folder if you have it there, or
an empty folder to clone the code into.

- **A conversation runs only on the computer that made it.** Elsewhere it
  is a record to read, marked **Runs on** with that computer's name.
  Start a new conversation to go on there.
- For a project you already work on in both places, choose **Sync…**,
  **One already there** and its branch. **Open** refuses a project whose
  conversations or intents are on this computer already, and **Sync…**
  refuses the branch of another project here.
- Where the two computers' records were never synced together, a
  project's or the global ones, the row reads **Started separately**.
  Choose **Resolve**, then **Combine…**. Records that differ then ask
  which to keep.
- **Do not copy `~/.spex` from one computer to another.** Both would then
  count as the same computer and write the same conversations. Connect
  the repository instead.
- The Playbook command line does not know which computer a conversation
  belongs to. Do not use `--continue` or `--session` on one that was
  synced from another computer. A conversation made there, or by an early
  version of Spex, may name no computer. Spex then lets any computer
  with the project at the same path continue it, so continue it on one
  alone.

## What syncs, and when

Spex syncs the global records and every project with a branch by itself,
when it starts, and 30 seconds after a turn ends or you save settings.
It opens no window to sign in then: the row says when a sign-in expired,
and **Retry** may ask for it. Nothing is sent when you quit, so choose
**Sync all** before you change computers. A project you never synced is
never sent.

| Row reads | What to do |
| --- | --- |
| **Changed here and in the repository** | **Resolve**: keep this computer's version or take the repository's, record by record, then **Apply** |
| **Deletions waiting** | **Details** lists what another computer deleted. **Sync** deletes it here too |
| **Removed from the repository** | The project's branch was deleted at the host. **Resolve**, then **Send again** or **Stop syncing** |
| **… too large to sync** | See [Size limits](#size-limits) |
| **… stopped** | **Retry**, or **Details** for the command that shows the cause in a terminal |

Your settings count as one record. If you change settings on two computers
before they sync, you keep one computer's and make the other's changes
again.

Spex never makes these choices by itself: the row waits, and **Records**
is marked in the sidebar. What you delete on this computer is deleted in
the repository by the next sync. It never forces a push, and touches no branch
but `spex` and your projects' own.

A first sync over a slow connection may take a while, and **Stop** ends it.
Spex gives up on a transfer only after two minutes without progress.

Agent settings chosen for **This computer only**, agent and registry
sign-ins, the agents' own resume tokens, installed package files and
caches never leave the computer. The
[`~/.spex` catalog](storage.md) lists every file.

## Size limits

A record holding a file over 50 MB stays on this computer and is listed.
The others sync. One such file would make some hosts refuse every later
sync.

Hosts set limits of their own, and records only grow:

| Host | One file | One repository |
| --- | --- | --- |
| [GitHub](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits) | 100 MB | 10 GB recommended |
| [Gitee](https://help.gitee.com/account/usage-quota), community edition | 50 MB | 500 MB, and 5 GB for all of yours |
| [CNB](https://docs.cnb.cool/en/pricing.html), community edition | not stated | 100 GiB free for all of an organization's |

Checked 24 December 2026; the hosts may change them. **Change…** sends the
whole history to the new repository, so when one fills up, move to a host
with more room.

## Moving from the Space

Earlier versions synced records through Spex Space, which kept each
project's in a repository at gitlab.com. The app no longer keeps records
there. Spex Space remains the public package registry.

1. **Before you upgrade**, sync every project in the earlier version, so
   that its records are on this computer.
2. Upgrade Spex on every computer, then connect your repository on one of
   them. The records already there need no conversion. Choose **Sync…** on
   each project you want to send. Use a new repository, not one that
   0.8.0 or earlier synced the whole Spex home with.
3. On your other computers, connect the same repository and choose
   **Sync…** and **One already there** for the projects they hold.

The repositories at gitlab.com stay with their owners. Spex neither reads
nor changes them, and you may delete yours once your records are in the
new repository.

If a project is only at gitlab.com, carry it over with Git, signed in
there with your own account:

```sh
git clone --branch spex <its gitlab.com address> menu-spex
cd menu-spex
git push <your records repository> spex:refs/heads/project/menu
```

Then choose **Refresh** under **Records** and open it from **Not on this
computer**.
