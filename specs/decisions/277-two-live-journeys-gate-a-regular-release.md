<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-277: Two Live Journeys Gate a Regular Release

## Status

Accepted (2026-12-25); revised (2026-12-25).
Amends [DR-020](020-desktop-live-smoke.md), [DR-039](039-browser-acceptance-journeys.md), [DR-086](086-tests-in-tiers.md), [DR-087](087-beta-app-releases.md), [DR-089](089-every-fresh-user-scenario-walked-for-real.md), [DR-199](199-release-gated-full-validation.md).

## Context

- The regression and the former manual checklist have never gated a regular release: no regular release has shipped since 0.8.0, and no passing run of the regression's three journeys is on record.
- Both compile journeys had come to fail within seconds, before any agent ran: the suite wrote a config of its own that the core refuses, in code no hermetic journey reached.
- The real workflows are accepted live by Playbook and compilation in general by `slc`.
  What the app owns at release time is that the assembled product does real work, and compiles and runs its own example.
- The regression was the whole live lane, so every live journey added became a release gate.
- The checklist's local packaging row was optional, while both native packages already gate publication.

## Decision

**A regular release requires a passing live desktop smoke and two regression journeys, with no manual check.**

The smoke's `live` stage must show real player output and a successful abort on the candidate, even if both regression journeys are waived.
A provider-side failure of that stage may be retried but never waived for a regular release.
For a beta it may be retried or waived with the reason recorded.

### The regression

- It walks the project a fresh user starts and the app's own example, as [DR-089](089-every-fresh-user-scenario-walked-for-real.md) describes both, with its failure classes.
- Its journeys are chosen by name: a live journey joins the gate only by being marked for it.
  One command runs the regression and another the whole live lane, which is what stays apart from the hermetic one.

### The chat-authored playbook

- Its journey leaves the release gate, with no condition that brings it back at a release, and stays in the live lane.
- Running it is part of accepting a change to chat authoring: the prompt, the compile and register directives, the failure relay or the switch of agents.
  The result is recorded with that change.

### What a live journey starts from

- The config is the one the product seeds, never a copy the suite keeps.
  The new project starts from the seed for the machine's sign-ins, so with Claude and Codex both signed in its reviewer runs on Codex ([DR-154](154-the-seed-follows-playbooks-rule.md)).
  A journey that compiles starts from the seed for Claude alone with the compile player added, so its Captain and playbook players run on `claude`.
- The hermetic lane checks, without agents, that the core reads each of these configs as valid.
- Each journey lists the agents it ran with, their adapters and models, since the seed follows the machine and the models follow the runtimes.
  The list says what was configured and what a runtime reported, not who did the work: that players engaged is what a journey asserts.
- It runs on the developer's machine, with their sign-ins and their settings, on purpose.
  Two things are kept out: the former playbook library, which a new home would import and the scratch home's removal then delete, and the compiler overrides of the launching environment.
  What the product itself applies to a run from the machine's settings is its behavior there and stays.
  A compile those settings send to another compiler or agent, passed or failed, is an invalid setup and fails the journey that observes its outcome: it is no evidence of the app's own, nor a provider-side failure to waive.
  The person whose machine it is takes the setting out for the run; no agent preparing a release changes it.
  A compile not shown to be the app's own for any other reason is refused as unverified, since the fault may be the product's.

### No manual check

- The local preparation gates of a regular release are commands run before dispatch, with no manual inspection or keypress.
- `Ctrl+C` in `npm start` is the smoke's: it interrupts the command and the app itself.
- A turn's native notification and the dock badge gate nothing.
  On macOS a notification appears only from a code-signed app [[1]], and the badge needs the permission to show notifications [[2]]; the Electron of a source checkout is not signed so, and no signed build of the candidate exists unless one is dispatched for it.
- The local packaging row is removed.

### A failed regression journey

- Each failure is recorded with its class, also one a repeat then passes.
- A provider-side failure may be retried or waived with its reason recorded.
- Any other failure blocks the release until its cause is removed and the gate passes.

### The record

The preparation record of a regular release states each journey's measured duration and the agents each journey ran with, by adapter and model.

### Considered and declined

- Running the chat-authored journey at a release when chat authoring changed since the last one: the condition is judged late, when the change is no longer at hand, and by someone else.
- Seeing the notification and the badge on a signed build before publication: a dispatch on another branch, or one for the packages alone, builds the signed and notarized Mac download ([DR-270](270-release-from-a-dispatch.md)), but each release would pay a packaging run and a live turn in the installed app for one glance.
- Selecting the regression by leaving journeys out: each new live journey would then join the gate unless someone remembered to exclude it.

## Consequences

- A provider outage on release day holds a regular release until the live smoke passes.
- A regular release no longer shows that a real model can write an acceptable source, issue the directives and repair a real compiler failure.
  The hermetic journey of chat authoring covers the protocol, and the example covers the path once a source exists.
  A model's behavior can change between two changes to chat authoring, and nothing here would notice.
- The live desktop driver's removed manual mode was the only run that enabled the abort notification.
  No packaged or source run in the checks now shows a notification's content or verifies a visible dock badge change.
  Desktop tests check finished-turn titles and bodies in English and Chinese, a finished player's title and body and the text of a Boss question, leaving the abort payload unchecked.
  Core tests observe the attention count fall from two to one and return to two during a retry, and check a zero ledger count.
  The desktop badge test only reads the source for the connection between ledger changes and the badge setter.
- The smoke interrupts by a signal to the process group, not a key pressed in a terminal, and on the machine the release is prepared on: one prepared on Linux interrupts no real app on macOS.
- What compiled is checked only for a compile whose outcome the journey observes; where it observes none, the journey fails by its time limit and a person classes the failure from what it attached.
- The gate still needs a machine signed in to Claude and Codex with Node.js 25.5 or later; it needs no Mac.
- No saving of time is claimed until it is measured; the removed journey is estimated at 7 to 26 minutes of agent time on a clean pass.
- A beta keeps its waiver and skips the regression.
  Full validation and native packaging still follow dispatch.

## References

[1]: https://github.com/electron/electron/blob/v44.0.0/docs/api/notification.md "Electron 44.0.0: Notification"
[2]: https://github.com/electron/electron/blob/v44.0.0/docs/api/dock.md "Electron 44.0.0: Dock"
