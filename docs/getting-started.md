<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# Start using Spex

Spex brings specs and AI workflows into one IDE. Specs describe how a
system should work and how to check it. A playbook coordinates AI work
and review through a workflow written in plain language.

A **spec package** shares specs, skills, playbooks or applets as a
versioned bundle. Packages come from a registry, and
[Spex Space](https://spex.sublang.ai) is the public one: find and publish
packages there, and add them from a project's **Packages** tab, from
**Playbooks** for every project of yours, or with the `spex` command
line. Public packages need no account to browse or install. Publishing
and private packages need a registry sign-in. Your conversations and
settings stay on this computer unless you
[sync them](#optionally-sync-your-records) with a Git repository of
yours.

The command-line workflows use the Spex CLI, installed with
`npm install -g @sublang/spex` and Node.js 22.15 or later. This guide
describes the IDE at this source revision.

## Open the IDE and a project

Download the macOS Apple silicon DMG or the Windows x64 installer from
[Spex IDE releases](https://github.com/sublang-ai/spex-ide/releases).
Releases before 2026-12-06 are in the
[earlier release archive](https://github.com/sublang-ai/spex/releases).
Use the guide at your download's release tag for the controls in that version.

On macOS with Apple silicon, open the DMG and drag Spex.app to
Applications. On Windows with an Intel or AMD x64 processor, run the
per-user installer. The macOS app and DMG are signed and notarized.
The Windows installer is unsigned, so Windows may ask for
approval. Each release's notes give the signing details for its
downloads.

Use Git and Node.js 22.19 or later. Source builds also need Xcode Command
Line Tools on macOS, or Python 3, `make`, and `g++` on Linux. Native
Windows uses the bundled Node SQLite and skips that native-module rebuild.
To build a published app, follow **Run from source** on its release page
to clone the repository and check out its tag. To build current `main`,
use the commands below. The first installation and launch need the
network; [Run Spex IDE from source](running.md) has the details, and the
server shell for use from another machine.

```sh
git clone --depth=1 https://github.com/sublang-ai/spex-ide.git
cd spex-ide
npm ci
npm start
```

Choose **Add a local project** for an existing Git repository, or expand
**Create a new project…** and keep the specs scaffold enabled. **Open the
Academy example** opens the included sample. Configure your Git name and
email before creating projects or running workflows that commit changes.

Sign in a coding agent first: run `claude` or `codex` once in a
terminal, or set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`.
Open **Settings → Agents**. Choose the Captain's adapter and model, save,
and follow its readiness instructions. Check the players your playbooks
use too. Captain coordinates; players inspect files, implement, and
review through playbooks.
These settings are for all your computers. To run an agent differently
here, open its editor and choose **This computer only**; **Same as
global** sets it back.
The IDE supports Claude Code, Codex and OpenCode.

`/dev` defaults to pull-request delivery when the repository has a remote,
using `/branch` and `/pr` to publish and merge the work. Request local work
explicitly to keep it local. Repositories without a remote use local delivery.

## Install and use a package

Open **Packages** after **Specs** and **Overview** in the project.
At the top you'll see the registry named in `spex.yaml` and your account
there. A new project shows **Registry: Spex Space**.
To use another registry, open that chooser and select **Other…**, then
enter its website address. The choice updates `registry` in this
project's `spex.yaml`. If the file names no `registry`, packages use the
public registry. A `space` field an earlier version wrote there is
ignored.

1. **Find a package.** On the project's **Packages** tab, choose
   **Add…** and search on **Registry**. On the command line, run
   `spex search <words>` in the project's folder.
2. **Add it.** Pick a version — "1.2.0 and newer 1.x" takes later fixes
   and features, "1.2.0 exactly" stays put — and choose **Add**. On the
   command line, `spex add <org>/<pkg>` adds the newest. Spex writes the
   package into `spex.yaml` and its exact version into `spex.lock`, and
   installs it. Commit both files, and a spec it places, with your code
   so everyone on the project installs the same packages; until you do,
   the tab shows **spex.yaml, spex.lock not committed**.
3. **Run its playbooks.** A playbook the package provides runs in the
   project at once, for everyone who pulls `spex.yaml`. Each role is
   played by the player named after it; one you have not set up plays
   on the Captain's agent until you add it in **Settings**. On
   **Packages**, each playbook sits beneath the package that provides
   it. Choose ✎ on a role to give it another player in this project.
   Start a new task and type `/` to find the playbook's command.
4. **Publish your own.** See
   [Publish specs, skills, and playbooks](#publish-specs-skills-and-playbooks).

Skills and specs take effect at once too. Spex places skills in
`.claude/skills/` for Claude Code and `.agents/skills/` for Codex and
OpenCode, so each supported agent finds them its own way. The package
library may also export skills for external agents such as Gemini CLI and
Kimi Code. The IDE cannot run those two agents.
Playbook launch skills are placed for Claude Code alone. With other
agents, run playbooks from Spex's `/` menu. A package's spec is
placed in `specs/packages/<pkg>.md`, beside your own specs, and agents
and `spex lint` read it as any spec. Its first line names the package
and version; once you edit it, it is yours: Spex leaves it, and a newer
version waits. The spec's line in the package row says where it stands.
A global package's spec reaches your agents as a skill instead.

To see which skills your agents' folders hold, whoever put them there,
open **Skill folders** at the end of **Settings → Agents** for your own
folders, or on a project's **Packages** tab for the project's. The list
covers the folders above and changes nothing. Spex looks only at the
folders shown and only at what stands directly inside them, so a skill
stored elsewhere, such as in Codex's own folder under its home, is not
listed. An agent may load skills from elsewhere, skip some of those
listed, or use a different copy with the same name.

Private packages never appear in search. Choose **Sign in** beside the
registry and approve in your browser, or run `spex login`, which signs
you in with a code in your browser. Then type the package's `org/name`
on **Add… → Registry**: its row reads "not listed publicly". Enter a
version such as `1.2.3`, `^1.2.3` or `~1.2.3` and choose **Add**, or run
`spex add <org>/<pkg>@<version>`. This also works for known public
packages. A package the registry would not give you reads
**Not installed · private**, with **Sign in**.

**Update**, beside **Add…**, moves every package to the newest version
`spex.yaml` allows, installs them and says what changed; `spex update`
does the same. Conversations take the update without a restart, though
one whose playbook changed its definition needs a new session. When
`spex.yaml` changes — after a pull, or an edit by hand — the tab shows
**spex.yaml changed** until you choose **Update**. A row reading **Files
missing** offers **Install**, which puts back what `spex.lock` records,
as `spex install` does after a clone. **Remove** stands in a package
row's overflow; once you commit `spex.yaml`, its playbooks leave the
project for everyone.

**Playbooks**, beside **Records** and **Settings**, holds your global
packages: their playbooks run in every project of yours. Its **Update**
and **Add…** work as the **Packages** tab's, **New playbook** starts a
global playbook, and ✎ on a role chooses its player everywhere. The
default playbooks are seven packages, `sublang/branch`, `code`,
`decide`, `dev`, `inspect`, `pr` and `review`, which Spex requests when
it first starts and installs from the registry. Choose **Update** to get
their newer releases: a new version of the app no longer brings them.
You can remove them and add them again like any other package.
On the project's **Packages** tab, look under **Global playbooks** for
these playbooks. If the project also supplies one, it appears just once,
under its project package. In either place, ✎ changes a role's player
for this project alone. A dot marks the change. Choose **Same as global**
to undo it.

**Add… → Folder** adds a package folder inside the project, such as
`spex-packages/<org>/<pkg>`, used in place, so you can try a package
before you publish it; `spex add <org>/<pkg> --path <folder>` does the
same.

## Use the CLI

The Spex CLI manages the same package files as the IDE without a running
app. Install it with Node.js 22.15 or later, then run `spex` in your
project's folder:

```sh
npm install -g @sublang/spex
cd /absolute/path/to/project
spex search toolkit
spex add my-org/toolkit
spex list
```

Replace the example name with a real one. `spex list` shows what is
added, installed, and placed for your agents and in `specs/`. Open the
same folder in the IDE and its **Packages** tab shows the same packages;
what either changes, the other reads.

Public packages need no sign-in. For private packages or publishing:

```sh
spex login
spex whoami
```

`spex login` signs in to the project's registry with a code in your
browser: open the address it prints and enter the code. To use another
registry, edit `registry` in `spex.yaml`, preserving the rest of the file,
then sign in there. `spex login --registry <url>` signs in at that
address without changing the project's registry. `search` and `add` use
the file's choice. `publish --registry <url>` can select a different
destination for one invocation.
`spex whoami` reports that account. See the
[CLI guide](https://www.npmjs.com/package/@sublang/spex) for commands, sign-in and exit
codes.

## Review a guard

A guard checks that your code keeps one rule of your specs. An agent drafts
it, you approve its words, and `spex verify` checks it. See the
[guard guide](https://github.com/sublang-ai/spex/blob/main/docs/guards.md).

In **Specs**, click the outlined shield on a rule to go to its guard item.
If several guard items are available, choose one from the menu. The solid
shield on a guard item leads to its rule. If the other item is missing,
the shield just shows the guard's status.

The guard item shows what the approval covers, what changed since the
last approval, each case with its steps, and the binding's review note.
The text of an item there is a preview and can leave words out. Choose
**source** beside it to read what the approval records. The commands to run
follow with the folder to run them in:

- `spex approve <guard>` writes the approval record at once, for the files
  as they are at that moment. Read its review as it prints.
- `spex verify <guard>` checks the guard and may change its check record.
  **check record** in the view says how that record compares with your
  files, not that the latest check passed.

Then choose **Refresh specs**, and review and commit what changed.

To ask an agent, copy a request from the guard item. For your first guard,
open a rule and choose **Guard this rule**. The requests use the guard
skills, which you install for your agent. The latest `guard` skill needs Spex
CLI 10.0.0 or later where the agent runs.

To remove a guard, first run `git status --short --ignored guards/<guard>`
and look at any uncommitted, untracked or ignored file there, since Git cannot
bring those back. Then delete the folder `guards/<guard>/`. The rule and the
guard item stay in your specs, so remove the guard item or cover it with
another test. The binding under `guards/bindings/` and any probes in your
tests stay too, since other guards may use them.

## Try a spec-first task

The default playbooks supply starter workflows to every project. If Spex
first starts without a network, it opens without them, says so and
installs them once the registry answers. Open **Specs** to read your
project, then describe your goal or use a command:

```text
/decide Define a small local task list's behavior and acceptance checks.
```

Answer questions through Captain. Review the specs and Git changes before
implementing with `/code`. See [Approvals](approvals.md) for permissions.

## Publish specs, skills, and playbooks

Publishing needs a namespace your registry account can use. It is the
first part of `namespace/package`, called **Org** in the CLI and
**Publish under** in the playbook publishing setup.
At Spex Space, sign in to your
[registry account](https://spex.sublang.ai/account?scope=registry), then
check [Your orgs](https://spex.sublang.ai/account/orgs?scope=registry).
Your sign-in name becomes a personal namespace when it is valid and
available; you can also claim an organization you own. Use a name listed
there.
The publishing setup suggests only names authorized by that registry
account. Without available names its **Publish under** field starts
empty. Creating, compiling and adding a playbook need no registry sign-in
or publishing namespace. Existing draft and package names remain unchanged.

Packages are public by default. **Private packages** restricts a
namespace's packages to its personal owner or organization members.
For another registry, check its account page and
publishing rules.

Older locks keep their exact source, version and checksums. Installing
one may require a separate registry sign-in at its recorded source. To
keep using a different registry for new resolution or publication,
select it explicitly in `registry`. For a one-time CLI publication, use
`spex publish --registry <url>`. Changing the project registry preserves
existing locked source provenance.

### Publish a spec or skill package

To publish a skill you already have, such as one Claude Code keeps under
`.claude/skills/`, sign in to the registry, then build a package from the
skill in your project's folder, under an org of yours. This example
assumes your project uses the public registry:

```sh
spex login --registry https://spex.sublang.ai
spex export my-org/my-skill --skill .claude/skills/my-skill
```

The login command signs in with a code in your browser. Open the address
it prints, enter the code and approve. `spex export` writes
`spex-packages/my-org/my-skill/` with its `meta.yaml`, a README and your
project's license, copying the skill, which stays in `.claude/skills/`
for your agent; it adds nothing to `spex.yaml`. After you edit the skill,
run `spex export my-org/my-skill` again to refresh the copy. For a spec,
pass `--spec specs/packages/<name>.md` and name the package
`<org>/<name>`: a citation of another package's spec becomes its
address, and one the package cannot carry is dropped with a warning.
`--description` and `--license` override what it reads. To write a
folder by hand, follow the
[package format](https://github.com/sublang-ai/spex/blob/main/specs/packages/environments.md#environments-1).

Check what will be published, then publish it:

```sh
spex publish my-org/my-skill --dry-run
spex publish my-org/my-skill
```

Publishing uses the project's `registry`, or `https://spex.sublang.ai`
if no registry is set. To publish elsewhere, sign in at that address
with `spex login --registry <url>` and pass `--registry <url>` to both
publish commands.

The dry run shows the registry, the name, the version and the files, and
publishes nothing. When signed in, it also checks that your account can
publish under the namespace; an unsigned dry run explicitly leaves those
rights unchecked. Exporting works offline and checks no publishing rights.
The publish prints the package's page at the registry. A published version
cannot be replaced: refresh the exported files and raise `version` in
`meta.yaml` before publishing another release.

Or publish from the IDE. On the **Packages** tab, choose **Add… →
Folder** and pick `spex-packages/<org>/<name>`, the folder `spex export`
built or one you made another way; Spex reads its name and version from
its `meta.yaml`. Open the package row's overflow and choose
**Publish**, which reads **Sign in to publish** while you are signed out.
Review "Publish ⟨org⟩/⟨name⟩ ⟨version⟩ to Spex Space", the files it will
publish and the account, then confirm **Publish**. No playbook, compile or
API token is needed.

### Publish a playbook

1. For a project, type `/` in the task field and choose **New playbook…**
   to jump to **Command** on **Packages**. You can also go straight to
   **Packages** for a project playbook or **Playbooks** on the rail for a
   global one. Enter a lowercase **Command** and choose **Start writing**.
   Its package starts under `spex-packages/local/<id>/` without a license.
   Return to the same tab or page to resume an open draft.
2. Describe what the workflow does, who does what, and when it is done.
   Inspect **Source**, or supply text with **Source → Paste → Use as source**.
3. Select the answering agent in the conversation header, then **Compile**.
   The same agent runs the compiler, unless Spex was started with
   `SLC_AGENT`, `SLC_MODEL`, `SLC_EFFORT` or `SLC_FAST_MODE` set. Check
   the phases, **Gears**, and **Machine**. Compiling needs Node.js 25.5
   or later on your `PATH`, with the downloaded app too
   ([details](running.md#what-you-need)).
4. On **Add**, check the command, the intent and a player per role, then
   choose **Add**: the playbook runs where you created it. Try its
   command in a new task and review its work.
5. Reopen the draft under **Authoring**. On **Add**, choose **Publish**.
   When signed out, choose **Sign in to publish** first.
   Choose **Publish under** and **License**, then **Preview**. Review
   the registry, the package's name, version and license, the files and
   the account, then confirm **Publish**. These publishing details leave
   your local package, command and environment requests unchanged.
   Success shows the published version and a link to its page. **Its
   package** takes you to the package row on the project's **Packages**
   tab or the global **Playbooks** page, leaving the draft available.

Only what `meta.yaml` declares is published; your project and its
`specs/` directory are not. Commit a project playbook's package folder
with your code, so the team runs it too; a global one's stays with your
settings. Another project adds a public release through **Add…** on its
**Packages** tab, and its playbooks run there at once. The
[HTTP publishing guide](https://spex.sublang.ai/llms.txt) serves
automation.

## Show a page with an applet

A package can carry an applet: a small static web page at
`applets/<id>/index.html` with its scripts and styles beside it. Once the
package is installed, the project shows a tab named `<id>` with the page
in it, after Specs, Overview and Packages. From the page,
`./~/<path>` reads one file of the project folder and `./~/<folder>/`
lists a folder as JSON, read-only, so a playbook can write a report into
the project and the applet can show it. The page runs in a sandbox: it
reaches neither the network nor Spex itself, and its frame stays at
Spex's own address. Add the folder by hand and list `applets/<id>` under
`main` in `meta.yaml`; `spex export` does not add applets, and leaves
them as they are.

## Optionally sync your records

Create an empty private repository at GitHub, Gitee, CNB or a server of
your own, open **Records** and connect it by its address. Your settings
sync at once, and each project once you choose its **Sync…**. Everyone
with access to the repository can read every conversation in it.

On another computer, connect the same repository and open a project from
it with its working folder. Conversations made elsewhere can be read
there and continue only on the computer that made them.
[Keep your records in a Git repository](records.md) covers signing Git
in, what syncs and when, size limits and moving from the Space.
