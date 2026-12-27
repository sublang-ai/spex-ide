// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The live lane's compile journeys (DR-086, DR-089, DR-277): the
// machine's signed-in agents and the real Captain, run by `npm run
// e2e:live` (SPEX_E2E_LIVE=1) and never in CI. Those tagged
// `@regression` are also what `npm run regression` runs before a
// regular app release (release-25, release-65). The live smoke observes
// a real /code to live output and aborts it (DR-089), so the lane does
// not repeat it. Both compiles run for real with the released slc on the
// compile player the journey picks, and the compiled playbooks run on
// the seed's claude players (release-66).
// playbook-library-86 pastes the app's own example, a fixed source, so
// a refusal of its first compile is the app's; with
// SPEX_E2E_CAPTURE_COMPILED=<dir> it also
// copies the compiler's output there, the capture that renews the
// hermetic journey's committed fixture (playbook-library-87,
// e2e/fixtures/compiled/README.md). playbook-library-78 authors a
// two-role changelog playbook in chat; it gates no release and runs
// when a change to chat authoring is accepted (release-69). A question a
// player asks in either run is answered through the Captain with one
// neutral reply, attached to the report (DR-089). The new-project
// scenario lives in live-project.spec.ts.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "@playwright/test";
import { parse } from "yaml";

import {
  test,
  expect,
  open,
  newTaskTab,
  packageRow,
  packagesSection,
  playbookCard,
  projectTab,
  send,
  git,
  LIVE,
  LIVE_START,
  COMPILER,
  COMPILER_PLAYER,
  EXAMPLE_ID,
  answeringWith,
  attachRun,
  attachAgents,
  attachCompile,
  awaitCaptainLine,
  captureCompiled,
  commitCount,
  commitIdentity,
  expectEngaged,
  expectNoFailure,
  expectOwnCompile,
  firstCompile,
  turnSettled,
  type App,
} from "../src/harness";

test.use({ appOptions: LIVE_START.compile });

// Passed or failed, the report lists the agents it ran with (release-67).
test.afterEach(({ app }) => attachAgents(app));

/** The example's title, its derived intent (playbook-library-61). */
const EXAMPLE_TITLE = "Two-Agent Change-and-Review Workflow";

/** An agent block as the config writes it: a shorthand or a block. */
type Block = string | { adapter?: string } | undefined;
const adapterOf = (block: Block) => (typeof block === "string" ? block : block?.adapter);

/** A role's player on the Add form. */
const playerFor = (page: Page, role: string) => page.getByTestId(new RegExp(`^register-player-${role}$`, "i"));

/** Keep the players a proposal names (playbook-library-61) unless it
 * leaves a role off claude — on the compile player, or on a new player,
 * which carries the answering agent's block, even one named like a
 * roster lane it would then overwrite — or gives both roles one: both
 * roles then take the roster's own lanes for them. */
async function twoPlayersOnClaude(page: Page, app: App): Promise<void> {
  const roster = (parse(app.readConfig()) as { players: Record<string, Block> }).players;
  const lanes = [await playerFor(page, "coder").inputValue(), await playerFor(page, "reviewer").inputValue()];
  if (lanes[0] === lanes[1] || lanes.some((lane) => adapterOf(roster[lane]) !== "claude")) {
    for (const role of ["coder", "reviewer"]) await playerFor(page, role).selectOption(`dev.${role}`);
  }
}

test.describe("the app's own example", () => {
  test("playbook-library-86 @live @regression: the pasted example compiles for real, registers on the form's prefill, and runs", async ({
    page,
    app,
  }) => {
    test.skip(!LIVE, "live lane only");
    // The compile has taken minutes to two hours (DR-058), the run of a
    // change and its review tens of minutes: the budget covers every
    // step's own bound.
    test.setTimeout(220 * 60_000);
    const TURN = 10 * 60_000;
    await open(page, app);
    await projectTab(page, "Packages");
    await page.getByTestId("example-prefill").click();
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    const chip = page.getByTestId("draft-chip");
    await expect(chip).toContainText("No source");
    const thread = page.getByTestId("draft-thread");
    const attach = async (label: string) => {
      await test.info().attach(label, {
        body: [
          "--- thread ---",
          await thread.innerText(),
          "--- compile ---",
          await page.getByTestId("compile-band").innerText().catch(() => "(no band)"),
        ].join("\n"),
        contentType: "text/plain",
      });
    };

    // The compile player answers the draft, so the compile runs on its
    // block (playbook-library-55, playbook-library-42); nothing is sent.
    const agent = page.getByTestId("draft-agent");
    await agent.click();
    const picker = page.getByTestId("agent-picker");
    await picker.getByTestId(`agent-option-${COMPILER_PLAYER}`).click();
    await expect(picker).toHaveCount(0);
    await expect(agent).toContainText(COMPILER_PLAYER);
    await expect(
      thread.getByTestId("system-line").filter({ hasText: `Now answering: ${COMPILER_PLAYER}` }),
    ).toBeVisible();

    // The placed text, used as it stands, is the draft's source
    // (playbook-library-35, playbook-library-56).
    const pasted = page.getByTestId("paste-text");
    const text = await pasted.inputValue();
    expect(text).toContain("Roles:");
    await page.getByTestId("paste-use").click();
    await expect(pasted).toHaveCount(0);
    await expect(page.getByTestId("source-markdown")).toContainText(EXAMPLE_TITLE);
    const [draft] = await app.core.command("draft.list", {});
    expect(draft.id).toBe(EXAMPLE_ID);
    expect(readFileSync(join(app.draftDir(EXAMPLE_ID), `${EXAMPLE_ID}.md`), "utf8")).toBe(text);

    // Compiled for real from the workspace's own control, asked by the
    // Boss, to Link (playbook-library-57). The source is fixed and the
    // compiler the app's, so this first compile is the one DR-089
    // judges: once it fails, the relay hands the output to the agent,
    // which may change the source, and a later compile is no longer of
    // the app's example. The core's own record of the first is read,
    // since a later one takes its place in the band; its failure stops
    // the journey with the compiler's output attached, for the Releaser
    // to class.
    const from = app.core.mark();
    await page.getByTestId("compile-button").click();
    await expect(page.getByTestId("compile-by")).toHaveText("asked by you");
    const first = await firstCompile(app, EXAMPLE_ID, from, 130 * 60_000);
    expect(first.by, "the first compile is the one asked for here").toBe("boss");
    if (first.outcome !== "ok") {
      await attachCompile(app, EXAMPLE_ID, from, "the example's first compile", first);
      await attach("the thread after it");
    }
    // Judged, accepted and captured only as the app's own compile.
    expectOwnCompile(app, EXAMPLE_ID, from, first.outcome === "ok");
    if (first.outcome !== "ok") {
      throw new Error(
        `the example's first compile ended ${first.outcome}${first.phase ? ` at ${first.phase}` : ""}; ` +
          "class it by the compiler's output attached (DR-089): a provider-side cause in " +
          "the compile's agent — a refusal, a quota, an outage — is retried or waived, " +
          "and the compiler refusing the example blocks the release",
      );
    }
    await expect(page.getByTestId("phase-link")).toHaveAttribute("data-status", "done");
    await expect(chip).toContainText("Compiled");
    // The example's two roles, in the casing the compiler emits
    // (playbook-library-60).
    await expect(page.getByTestId("compile-roles")).toHaveText(/^roles: coder, reviewer$/i);
    await attach("the compile");
    // The capture that renews playbook-library-87's fixture: the
    // compiler's own output, taken before anything else touches it.
    const captureDir = process.env.SPEX_E2E_CAPTURE_COMPILED;
    if (captureDir) {
      const capture = await captureCompiled(app, EXAMPLE_ID, resolve(captureDir), COMPILER);
      await test.info().attach("the capture", {
        body: JSON.stringify(capture, null, 2),
        contentType: "application/json",
      });
    }

    // Every passing compile is followed by the agent's turn, which may
    // propose /<command> (playbook-library-61); the form stands once it
    // ends.
    await expect(page.getByTestId("draft-working")).toHaveCount(0, { timeout: TURN });
    const tabs = page.getByRole("tablist", { name: "Draft artifacts" });
    await tabs.getByRole("tab", { name: "Add", exact: true }).click();
    const form = page.getByTestId("register-form");
    await expect(form).toBeVisible();
    await expect(page.getByTestId(/^register-player-/)).toHaveCount(2);
    if (/Prefilled from the agent's proposal/.test(await form.innerText())) {
      // A proposal fills the form instead of the derived defaults: the
      // journey keeps it — its command included, which the agent may
      // name otherwise than the id — on two players of claude.
      await attach("the proposal");
      await twoPlayersOnClaude(page, app);
    } else {
      // The derived defaults, nothing typed or chosen: the draft's id
      // as the command, the example's title as the intent, and each
      // role on the roster's own lane for it, as that lane stands.
      await expect(form).toContainText("Prefilled from the source and the compiled roles");
      await expect(page.getByTestId("register-command")).toHaveValue(EXAMPLE_ID);
      await expect(page.getByTestId("register-intent")).toHaveValue(EXAMPLE_TITLE);
      await expect(playerFor(page, "coder")).toHaveValue("dev.coder");
      await expect(playerFor(page, "reviewer")).toHaveValue("dev.reviewer");
    }
    // The command the session invokes is the one added.
    const command = await page.getByTestId("register-command").inputValue();
    expect(command, "the form names a command").not.toBe("");
    await page.getByTestId("register-submit").click();

    // The tab lists it beneath its project package, the authoring session
    // staying (playbook-library-10, playbook-library-61); the project's
    // config names its players, and the global config says what they run on,
    // and both roles run on claude.
    await expect(playbookCard(packageRow(packagesSection(page, "project"), `local/${EXAMPLE_ID}`), EXAMPLE_ID)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId(`draft-row-${EXAMPLE_ID}`).getByTestId("draft-chip")).toContainText("Added");
    const config = {
      players: (parse(app.readConfig()) as { players: Record<string, Block> }).players,
      playbooks: (parse(app.readProjectConfig()) as { playbooks: Record<string, { roles: Record<string, unknown> }> }).playbooks,
    };
    const roles = config.playbooks[EXAMPLE_ID].roles;
    expect(Object.keys(roles).map((role) => role.toLowerCase()).sort()).toEqual(["coder", "reviewer"]);
    const players = new Set<string>();
    for (const binding of Object.values(roles)) {
      const player = typeof binding === "string" ? binding : (binding as { player?: string }).player;
      expect(player, JSON.stringify(binding)).toBeTruthy();
      expect(adapterOf(config.players[player!]), `${player} runs on claude`).toBe("claude");
      players.add(player!);
    }
    expect(players.size, "the two roles run on distinct players").toBe(2);

    // A new session's slash menu offers its command, and its turn runs
    // the added playbook and settles without failure, both role players
    // engaged and the change committed (playbook-library-14), any
    // player's question answered through the Captain.
    await newTaskTab(page);
    await page.getByTestId("start-composer").fill("/");
    await expect(page.getByRole("listbox")).toContainText(`/${command}`);
    commitIdentity(app.projectDir);
    const head = git(app.projectDir, "rev-parse", "HEAD");
    const commits = commitCount(app.projectDir);
    await send(
      page,
      `/${command} Add a NOTES.md at the repository root with one line naming this repository's purpose, and commit it.`,
    );
    const captain = page.getByTestId("captain-pane");
    await expect(captain).toBeVisible();
    const answering = answeringWith(page);
    await awaitCaptainLine(page, `/${command} finished`, 60 * 60_000, 1, answering);
    await turnSettled(page, app).finally(() => attachRun(page, "the run"));
    await expect(captain).not.toContainText(/turn failed/i);
    await expectNoFailure(app);
    for (const player of players) await expectEngaged(page, player);
    expect(commitCount(app.projectDir)).toBeGreaterThan(commits);
    await test.info().attach("the commits", {
      body: git(app.projectDir, "log", "--stat", `${head}..HEAD`),
      contentType: "text/plain",
    });
    await test.info().attach("questions answered", {
      body: String(answering.asked()),
      contentType: "text/plain",
    });
  });
});

test.describe("the changelog playbook", () => {
  test("playbook-library-78 @live: a two-role changelog playbook is authored, compiled, added, and run", async ({
    page,
    app,
  }) => {
    test.skip(!LIVE, "live lane only");
    // A compile has taken from minutes (DR-086) to two hours (DR-058),
    // the agent's own turns minutes each, and the run tens of minutes:
    // the budget covers every step's own bound.
    test.setTimeout(250 * 60_000);
    const TURN = 10 * 60_000;
    await open(page, app);
    await projectTab(page, "Packages");
    // The New playbook field proves the surface.
    const idField = page.getByTestId("new-playbook-id");
    await expect(idField).toBeVisible();
    await idField.fill("changelog");
    await idField.press("Enter");
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    const thread = page.getByTestId("draft-thread");
    const attach = async (label: string) => {
      await test.info().attach(label, {
        body: [
          "--- thread ---",
          await thread.innerText(),
          "--- source ---",
          await page.getByTestId("panel-source").innerText(),
        ].join("\n"),
        contentType: "text/plain",
      });
    };
    const composer = page.getByTestId("draft-composer");
    const sendButton = page.getByTestId("draft-send");
    const working = page.getByTestId("draft-working");
    const compileCards = thread.locator('[data-testid="directive-card"][data-kind="compile"]');

    // The compile player answers from the first message on, so the
    // conversation and the compile run on its block (playbook-library-55,
    // playbook-library-42).
    const agent = page.getByTestId("draft-agent");
    await expect(agent).toContainText("Captain");
    await agent.click();
    const picker = page.getByTestId("agent-picker");
    const option = picker.getByTestId(`agent-option-${COMPILER_PLAYER}`);
    await expect(option, "the picker offers every roster player, one bound to no role included").toBeVisible();
    await option.click();
    await expect(picker).toHaveCount(0);
    await expect(agent).toContainText(COMPILER_PLAYER);
    await expect(
      thread.getByTestId("system-line").filter({
        hasText: `Now answering: ${COMPILER_PLAYER} — the conversation so far was replayed to it`,
      }),
    ).toBeVisible();

    const from = app.core.mark();
    await composer.fill(
      "a two-role changelog playbook: Coder drafts release notes from the commits since the last tag and commits them; Reviewer checks them against the commits",
    );
    await sendButton.click();
    await expect(working).toBeVisible();
    // The agent may ask one question before it writes; the Boss answers
    // by confirming the two roles and asking for the compile, until the
    // reply carries the compile request (playbook-library-66).
    for (let round = 0; round < 3; round += 1) {
      await expect(working).toHaveCount(0, { timeout: TURN });
      // The reply landed; the composer is the Boss's again (Send itself
      // stays held while the field is empty, and a compile the reply
      // asked for may already be running).
      await expect(composer).toBeEnabled();
      if ((await compileCards.count()) > 0) break;
      await attach(`reply ${round + 1} without a compile request`);
      await composer.fill(
        "Two roles, Coder and Reviewer, exactly as described; the source is ready — please compile it.",
      );
      await sendButton.click();
    }
    await expect(compileCards.first()).toBeVisible();
    // A source declaring Coder and Reviewer was written (playbook-library-56).
    const source = page.getByTestId("source-markdown");
    await expect(source).toContainText("Coder");
    await expect(source).toContainText("Reviewer");
    await attach("the compile request");

    // The agent's compile runs to Link (playbook-library-57).
    const band = page.getByTestId("compile-band");
    await expect(band).toHaveAttribute("data-outcome", "running", { timeout: 60_000 });
    await expect(page.getByTestId("compile-by")).toHaveText("asked by the agent");
    // …unless the core's bounded relay gives up (playbook-library-58:
    // three failed compiles in a row hand the draft back to the Boss),
    // in which case the journey stops with the thread attached rather
    // than waiting out the compile budget.
    await expect
      .poll(
        async () => {
          if (/three in a row/i.test(await band.innerText())) return "stopped";
          return page.getByTestId("phase-link").getAttribute("data-status");
        },
        { timeout: 130 * 60_000, intervals: [10_000] },
      )
      .toMatch(/^(done|stopped)$/);
    if (/three in a row/i.test(await band.innerText())) {
      await attach("the compile stopped");
      const [draft] = await app.core.command("draft.list", {});
      await attachCompile(app, "changelog", from, "the last compile", draft.compile);
      expectOwnCompile(app, "changelog", from, false);
      throw new Error("the compile failed three times in a row; the compiler's output is attached");
    }
    await expect(page.getByTestId("draft-chip")).toContainText("Compiled", { timeout: TURN });
    expectOwnCompile(app, "changelog", from, true);
    // The derived roles are the two (playbook-library-60), in the
    // casing the compiler emits: the released slc derives canonical
    // lowercase ids from a `Roles:` source.
    await expect(page.getByTestId("compile-roles")).toHaveText(/^roles: coder, reviewer$/i);
    await expect(
      thread.getByTestId("system-line").filter({ hasText: /Compiled — roles: coder, reviewer/i }),
    ).toBeVisible();
    const proposal = thread.locator('[data-testid="directive-card"][data-kind="register"]');
    await expect(proposal).toBeVisible({ timeout: TURN });
    await expect(working).toHaveCount(0, { timeout: TURN });
    await attach("the proposal");

    // /changelog added with a player per role (playbook-library-61).
    const tabs = page.getByRole("tablist", { name: "Draft artifacts" });
    await tabs.getByRole("tab", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("register-form")).toContainText("Prefilled from the agent's proposal");
    await expect(page.getByTestId("register-command")).toHaveValue("changelog");
    await expect(playerFor(page, "coder")).not.toHaveValue("");
    await expect(playerFor(page, "reviewer")).not.toHaveValue("");
    // The players that run the playbook stay on claude (DR-086).
    await twoPlayersOnClaude(page, app);
    await page.getByTestId("register-submit").click();
    await expect(playbookCard(packageRow(packagesSection(page, "project"), "local/changelog"), "changelog")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("draft-row-changelog").getByTestId("draft-chip")).toContainText("Added");
    await expect.poll(() => app.readProjectConfig()).toContain("changelog:");
    // The project's config names the players, and the global config says
    // what each runs on.
    const config = {
      players: (parse(app.readConfig()) as { players: Record<string, Block> }).players,
      playbooks: (parse(app.readProjectConfig()) as { playbooks: Record<string, { roles: Record<string, unknown> }> }).playbooks,
    };
    const roles = config.playbooks.changelog.roles;
    expect(Object.keys(roles).map((role) => role.toLowerCase()).sort()).toEqual(["coder", "reviewer"]);
    const players = new Set<string>();
    for (const binding of Object.values(roles)) {
      const player = typeof binding === "string" ? binding : (binding as { player?: string }).player;
      expect(player, JSON.stringify(binding)).toBeTruthy();
      expect(adapterOf(config.players[player!]), `${player} runs on claude`).toBe("claude");
      players.add(player!);
    }
    expect(players.size, "the two roles run on distinct players").toBe(2);

    // A new session's slash menu offers it.
    await newTaskTab(page);
    const box = page.getByTestId("start-composer");
    await box.fill("/");
    await expect(page.getByRole("listbox")).toContainText("/changelog");

    // The added playbook runs (DR-086): a session's /changelog
    // turn settles without failure, both role players engaged and its
    // notes committed in CHANGELOG.md (playbook-library-14), any
    // player's question answered through the Captain.
    commitIdentity(app.projectDir);
    const head = git(app.projectDir, "rev-parse", "HEAD");
    await send(page, "/changelog Draft release notes for the commits so far into CHANGELOG.md and commit them.");
    const captain = page.getByTestId("captain-pane");
    await expect(captain).toBeVisible();
    const answering = answeringWith(page);
    await awaitCaptainLine(page, "/changelog finished", 45 * 60_000, 1, answering);
    await turnSettled(page, app).finally(() => attachRun(page, "the run"));
    await expect(captain).not.toContainText(/turn failed/i);
    await expectNoFailure(app);
    for (const player of players) await expectEngaged(page, player);
    await test.info().attach("the commits", {
      body: git(app.projectDir, "log", "--stat", `${head}..HEAD`),
      contentType: "text/plain",
    });
    expect(git(app.projectDir, "diff", "--name-only", head, "HEAD").split("\n"), "files the run committed").toContain("CHANGELOG.md");
    expect(git(app.projectDir, "show", "HEAD:CHANGELOG.md").trim(), "the committed notes").not.toBe("");
    await test.info().attach("questions answered", {
      body: String(answering.asked()),
      contentType: "text/plain",
    });
  });
});
