// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Settings as a user edits them (settings-29): the Captain row's editor
// writing the shared config with its comment kept, a refused edit,
// readiness per adapter, and an outside edit reflected live.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Locator } from "@playwright/test";
import { parse } from "yaml";

import { AUTHORING_SOURCE } from "@sublang/spex-core/testing";

import { test, expect, open, nav, clonePath, newTaskTab } from "../src/harness";

test.use({ appOptions: { project: true } });

test("settings-36: runtime model choices narrow tuning and preserve custom drafts on refresh", async ({ page, app }) => {
  // The Captain starts on a model this runtime no longer lists.
  await app.core.command("config.edit", { op: { kind: "captain.set", patch: { model: "claude-opus-5" } } });
  await open(page, app);
  await nav(page, "Settings").click();
  const captain = page.getByTestId("captain-section");
  const before = app.readConfig();
  await captain.getByTestId("captain-edit").click();
  const modelTrigger = captain.getByTestId("agent-model-trigger");
  const modelList = captain.getByTestId("agent-model-listbox");
  const custom = captain.getByTestId("agent-model");
  const effort = captain.getByTestId("agent-effort");
  const ultracode = captain.getByTestId("agent-ultracode");

  // An omitted current model stays editable; discovery never replaces it.
  await expect(modelTrigger).toHaveText("Custom model…");
  await expect(custom).toHaveValue("claude-opus-5");
  await expect(captain).toContainText("Not in this runtime's list");
  await expect(captain.getByTestId("agent-fast-mode")).toBeVisible();
  await expect.poll(() => effort.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(["", "minimal", "low", "medium", "high", "xhigh", "max"]);
  await expect(ultracode).toHaveValue("inherit");
  await expect(ultracode.locator("option")).toHaveText(["Provider default", "On", "Off"]);

  // Each row names the specific model the runtime reports, with its own
  // description; the provider default names the model it runs
  // (settings-38, settings-39).
  await modelTrigger.click();
  await expect(modelList).toBeVisible();
  const rows = modelList.getByRole("option");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toHaveAccessibleName("Provider default");
  await expect(rows.nth(0)).toHaveAccessibleDescription("Opus · claude-opus-5-5");
  await expect(rows.nth(1)).toHaveAccessibleName("Opus claude-opus-5-5");
  await expect(rows.nth(1)).toHaveAccessibleDescription("Opus 5.5 · Best for everyday, complex tasks");
  await expect(rows.nth(2)).toHaveAccessibleName("Claude Fable 5.1 claude-fable-5-1");
  await expect(rows.nth(3)).toHaveAccessibleName("Custom model…");
  await expect(rows.nth(3)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(modelList).toHaveCount(0);
  await expect(modelTrigger).toBeFocused();
  await expect(captain.getByTestId("agent-editor")).toBeVisible();

  // Exact discovered IDs are the list's choices, taken from the
  // keyboard, with this model's narrower effort list and known lack of
  // fast-mode support (settings-40).
  await page.keyboard.press("Enter");
  await expect(modelList).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(modelList).toHaveCount(0);
  await expect(modelTrigger).toBeFocused();
  await expect(modelTrigger).toHaveText("Claude Fable 5.1 claude-fable-5-1");
  await expect(custom).toHaveCount(0);
  await expect.poll(() => effort.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(["", "high", "max"]);
  await expect(ultracode).toHaveCount(0);
  await expect(captain.getByTestId("agent-fast-mode")).toHaveCount(0);
  expect(app.readConfig()).toBe(before);
  await effort.selectOption("high");
  await captain.getByTestId("agent-save").click();
  await expect(captain.getByTestId("agent-chip")).toContainText("claude-fable-5-1");
  await expect.poll(() => app.readConfig()).toContain("model: claude-fable-5-1");

  await captain.getByTestId("captain-edit").click();
  await expect(modelTrigger).toHaveText("Claude Fable 5.1 claude-fable-5-1");
  await modelTrigger.click();
  await modelList.getByRole("option", { name: "Custom model…" }).click();
  await custom.fill("manual-private-model");
  const refresh = captain.getByRole("button", { name: "Refresh models", exact: true });
  await refresh.click();
  await expect(refresh).toBeEnabled();
  await expect(custom).toHaveValue("manual-private-model");
  await expect(captain).toContainText("Adapter option; model support unverified");
  await captain.getByTestId("agent-fast-mode").check();
  await ultracode.selectOption("on");
  await expect(effort).toHaveValue("high");
  await captain.getByTestId("agent-save").click();
  await expect(captain.getByTestId("agent-chip")).toContainText("manual-private-model");
  const readCaptain = () => parse(app.readConfig()).captain;
  await expect.poll(readCaptain).toMatchObject({ adapter: "claude", model: "manual-private-model", effort: "high", fastMode: true, ultracode: true });

  // Deliberately switching adapters clears saved tuning; discovery alone
  // above preserved it. The independent workflow setting resets too.
  const beforeSwitch = app.readConfig();
  await captain.getByTestId("captain-edit").click();
  await expect(custom).toHaveValue("manual-private-model");
  await expect(effort).toHaveValue("high");
  await expect(captain.getByTestId("agent-fast-mode")).toBeChecked();
  await expect(ultracode).toHaveValue("on");
  await captain.getByTestId("agent-adapter-codex").click();
  await expect(modelTrigger).toHaveText("Provider default");
  await expect(effort).toHaveValue("");
  await expect(captain.getByTestId("agent-fast-mode")).not.toBeChecked();
  await expect(ultracode).toHaveCount(0);
  expect(app.readConfig()).toBe(beforeSwitch);
  await captain.getByTestId("agent-save").click();
  await expect(captain.getByTestId("agent-editor")).toBeHidden();
  await expect.poll(() => readCaptain().adapter).toBe("codex");
  const switched = readCaptain();
  for (const key of ["model", "effort", "fastMode", "ultracode"]) expect(Object.hasOwn(switched, key)).toBe(false);
});

test("settings-82: an agent set for this computer keeps its own settings beside the global ones", async ({ page, app }) => {
  test.setTimeout(90_000);
  // The Captain and both players run on Claude.
  await app.core.command("config.edit", { op: { kind: "player.set", playerId: "dev.reviewer", patch: { adapter: "claude", model: "claude-opus-5-5" } } });
  await open(page, app);
  await nav(page, "Settings").click();
  const row = page.getByTestId("player-row-dev.coder");
  const edit = row.getByTestId("player-edit-dev.coder");
  const scope = row.getByRole("radiogroup", { name: "Applies to" });
  const all = row.getByTestId("agent-form-all");
  const here = row.getByTestId("agent-form-computer");
  const model = (form: Locator) => form.getByTestId("agent-model-trigger");
  const chooseCustom = async (form: Locator, value: string) => {
    await model(form).click();
    await form.getByRole("option", { name: "Custom model…" }).click();
    await form.getByTestId("agent-model").fill(value);
  };
  const globalCoder = () => parse(app.readConfig()).players["dev.coder"];
  const before = app.readConfig();

  // The scope comes first; each keeps its own draft (settings-78).
  await edit.click();
  await expect(scope.getByRole("radio", { name: "All computers" })).toBeChecked();
  await expect(model(all)).toHaveText("claude-opus-5-5");
  await chooseCustom(all, "draft-for-all");
  await scope.getByRole("radio", { name: "This computer only" }).click();
  await expect(all).toBeHidden();
  await expect(model(here)).toHaveText("claude-opus-5-5");
  await model(here).click();
  await here.getByRole("option", { name: /claude-fable-5-1/ }).click();
  await scope.getByRole("radio", { name: "All computers" }).click();
  await expect(all.getByTestId("agent-model")).toHaveValue("draft-for-all");
  await scope.getByRole("radio", { name: "This computer only" }).click();
  await expect(model(here)).toContainText("claude-fable-5-1");
  await here.getByTestId("agent-save").click();
  await expect(row.getByTestId("agent-editor")).toHaveCount(0);

  // The row says so with the model chosen, over the file as it stood
  // (settings-79).
  await expect(row.getByTestId("player-here-dev.coder")).toHaveText("Only on this computer");
  await expect(row.getByTestId("agent-chip")).toContainText("claude-fable-5-1");
  expect(app.readConfig()).toBe(before);
  await edit.click();
  await expect(scope.getByRole("radio", { name: "This computer only" })).toBeChecked();
  await expect(model(here)).toContainText("claude-fable-5-1");

  // A save for all computers leaves what this one runs.
  await scope.getByRole("radio", { name: "All computers" }).click();
  await expect(row.getByTestId("agent-scope-note")).toHaveText("This computer keeps its own settings");
  await chooseCustom(all, "claude-opus-5");
  await all.getByTestId("agent-save").click();
  await expect(row.getByTestId("agent-editor")).toHaveCount(0);
  await expect.poll(() => globalCoder().model).toBe("claude-opus-5");
  await expect(row.getByTestId("agent-chip")).toContainText("claude-fable-5-1");

  // A card's one model passes it over and names it (settings-81).
  await page.getByTestId("agent-change-claude").click();
  await page.getByTestId("agent-unify-model-claude-trigger").click();
  await page.getByTestId("agent-unify-model-claude-option").filter({ hasText: "Provider default" }).click();
  await page.getByTestId("agent-unify-apply-claude").click();
  await expect(page.getByTestId("agent-unify-kept")).toHaveText("dev.coder");
  await page.getByTestId("agent-unify-confirm-claude-confirm").click();
  await expect(page.getByTestId("agent-unify-done-claude")).toBeVisible();
  expect(parse(app.readConfig()).captain.model).toBeUndefined();
  expect(globalCoder().model).toBe("claude-opus-5");
  await expect(row.getByTestId("agent-chip")).toContainText("claude-fable-5-1");

  // Behind a third-party service its official name is listed, with the
  // way to its editor, and is outside the batch. The reviewer's is in it.
  await app.core.command("config.edit", { op: { kind: "player.set", playerId: "dev.reviewer", patch: { model: "claude-opus-5-5" } } });
  mkdirSync(join(app.home, ".claude"), { recursive: true });
  writeFileSync(join(app.home, ".claude", "settings.json"), JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://models.example.test" } }));
  await page.getByTestId("agents-recheck").click();
  const names = page.getByTestId("agent-official");
  await expect(names).toBeVisible();
  await names.getByTestId("agent-official-roles").locator("summary").click();
  const listed = names.getByTestId("agent-official-list").getByRole("listitem").filter({ hasText: "dev.coder" });
  await expect(listed).toContainText("claude-fable-5-1");
  await expect(listed).toContainText("Only on this computer");
  await names.getByTestId("agent-official-fix").click();
  const cleared = names.getByTestId("agent-official-confirm-row");
  await expect(cleared.filter({ hasText: "review.reviewer" })).toHaveCount(1);
  await expect(cleared.filter({ hasText: /dev\.coder|code\.coder|review\.coder/ })).toHaveCount(0);
  await names.getByTestId("agent-official-confirm-confirm").click();
  // With it alone left, there is no batch to offer.
  await expect(names.getByTestId("agent-official-fix")).toHaveCount(0);
  expect(parse(app.readConfig()).players["dev.reviewer"].model).toBeUndefined();
  expect(globalCoder().model).toBe("claude-opus-5");
  await names.getByTestId("agent-official-roles").locator("summary").click();
  await listed.getByRole("button", { name: "Edit dev.coder" }).click();
  await expect(scope.getByRole("radio", { name: "This computer only" })).toBeChecked();
  await expect(edit).toBeFocused();
  await expect(edit).toBeInViewport();

  // A new player's editor offers no scope; the Captain's in the run
  // view does.
  await page.getByTestId("player-add").click();
  await expect(page.getByTestId("player-add-form").getByTestId("agent-editor")).toBeVisible();
  await expect(page.getByTestId("player-add-form").getByRole("radiogroup", { name: "Applies to" })).toHaveCount(0);
  await newTaskTab(page);
  await page.getByTestId("captain-settings").click();
  const popover = page.getByTestId("agent-popover");
  await expect(popover.getByRole("radio", { name: "All computers" })).toBeChecked();
  await popover.getByRole("radio", { name: "This computer only" }).click();
  await expect(popover.getByTestId("agent-form-computer").getByTestId("agent-model-trigger")).toBeVisible();
  await popover.getByRole("radio", { name: "This computer only" }).press("Escape");

  // The block made invalid on disk: the form lists the player, and Same
  // as global restores a config that composes (settings-80).
  const prefsPath = join(app.dataDir, "local", "prefs.json");
  const prefs = JSON.parse(readFileSync(prefsPath, "utf8"));
  prefs.prefs.agents["dev.coder"].adapter = "no-such-agent";
  writeFileSync(prefsPath, JSON.stringify(prefs));
  await page.reload();
  await nav(page, "Settings").click();
  const broken = page.getByTestId("config-broken");
  await expect(broken.getByTestId("broken-agent-dev.coder")).toContainText("Only on this computer");
  await broken.getByTestId("broken-agent-global-dev.coder").click();
  await expect(broken).toHaveCount(0);
  await expect(row).toBeVisible();
  await expect(row.getByTestId("player-here-dev.coder")).toHaveCount(0);
  await expect(row.getByTestId("agent-chip")).toContainText("claude-opus-5");
});

test("settings-29: the Captain row's editor round-trips the shared config", async ({
  page,
  app,
}) => {
  const handmade = join(app.home, ".claude", "skills", "my-notes");
  mkdirSync(handmade, { recursive: true });
  writeFileSync(join(handmade, "SKILL.md"), "Read my notes first.\n");
  await open(page, app);
  await nav(page, "Settings").click();

  // The captain block as configured: a collapsed row, its chip naming
  // the model, the editor opening on the pencil (settings-1).
  const captain = page.getByTestId("captain-section");
  await expect(captain).toBeVisible();
  const chip = captain.getByTestId("agent-chip");
  await expect(chip).toContainText("claude-opus-5-5");
  await expect(captain.getByTestId("agent-editor")).toHaveCount(0);
  await captain.getByTestId("captain-edit").click();
  // A canonical pin the runtime lists through an alias reads as itself.
  const trigger = captain.getByTestId("agent-model-trigger");
  await expect(trigger).toHaveText("claude-opus-5-5");
  await trigger.click();
  await captain.getByTestId("agent-model-listbox").getByRole("option", { name: "Custom model…" }).click();
  const model = captain.getByTestId("agent-model");
  await expect(model).toHaveValue("claude-opus-5-5");

  // Change the model; the editor closes, the row ticks Saved and
  // shows the new value, and the file keeps its comment and key order.
  await model.fill("claude-sonnet-5");
  await captain.getByTestId("agent-save").click();
  await expect(captain.getByTestId("captain-saved")).toHaveText("Saved ✓");
  await expect(captain.getByTestId("agent-editor")).toHaveCount(0);
  await expect(chip).toContainText("claude-sonnet-5");
  await expect.poll(() => app.readConfig()).toContain("claude-sonnet-5");
  const written = app.readConfig();
  expect(written.startsWith("# Spex demo config")).toBe(true);
  // The served page prints the shell's version, never "dev"
  // (settings-31, server-shell-4).
  await expect(page.getByText(/^Spex \d+\.\d+\.\d+/)).toBeVisible();
  await expect(page.getByText(/^Spex dev/)).toHaveCount(0);
  expect(written.indexOf("captain:")).toBeLessThan(written.indexOf("players:"));
  expect(written.indexOf("players:")).toBeLessThan(written.indexOf("playbooks:"));

  // The Agents section: the standing Claude and Codex cards, and an
  // entry for each other adapter the config names (settings-5).
  const agents = page.getByTestId("agents-section");
  await expect(agents.getByTestId("agent-card-claude")).toBeVisible();
  await expect(agents.getByTestId("agent-card-codex")).toBeVisible();
  await expect(agents.getByTestId(/^agent-row-/)).toHaveCount(0);

  // At its end, the skills in the user's folders (settings-76).
  const skills = agents.getByTestId("skill-folders");
  await skills.getByRole("button", { name: "Skill folders" }).click();
  await expect(skills.getByTestId("skill-folder-~/.claude/skills")).toContainText("my-notes");

  // The shortcut sheet names the palette binding with this platform's
  // modifier, and the terminal theme stands last under its CLI name.
  const sheet = page.getByTestId("shortcuts-section");
  await expect(sheet).toContainText("Switch or add a project");
  await expect(sheet.getByRole("row").nth(1)).toContainText(/⌘P|Ctrl\+P/);
  await expect(page.getByRole("heading", { level: 2 }).last()).toHaveText(
    "Terminal pane theme (CLI only)",
  );

  // A refused edit: a player id that already exists is turned back
  // with its message, and the file stays as it was.
  const before = app.readConfig();
  await page.getByTestId("player-add").click();
  await page.getByTestId("player-add-id").fill("dev.coder");
  await page.getByTestId("player-add-form").getByRole("button", { name: /add|save/i }).click();
  await expect(page.getByTestId("player-add-error")).toBeVisible();
  expect(app.readConfig()).toBe(before);

  // An outside edit lands on the surface without a reload.
  writeFileSync(app.configPath, before.replace("claude-sonnet-5", "claude-opus-5-5"));
  await expect(chip).toContainText("claude-opus-5-5");
});

test.describe("players to set up", () => {
  test.use({
    appOptions: {
      project: true,
      homeConfig: true,
      // A playbook of the project's own, authored and compiled on the
      // passing stub (playbook-library-7).
      authoring: { slc: "ok", phaseDelayMs: 50, script: { fallback: { deltas: ["Compiled."], result: "Compiled." } } },
    },
  });

  test("settings-47: a player a binding names and your roster lacks plays on the Captain's agent until Add creates it from the Captain's block", async ({
    page,
    app,
  }) => {
    test.setTimeout(120_000);
    const projectConfig = join(clonePath(app.dataDir, app.projectId!), "config", "playbook.config.yaml");
    // The project's own package places /triage, running on its default
    // players, which no written entry names: added, then its entry
    // taken out again (core-service-2).
    const projectId = app.projectId!;
    const org = projectId.split("/")[0]!;
    const { instance } = await app.core.command("draft.create", { projectId, draftId: "triage", org, license: "Apache-2.0" });
    await app.core.command("draft.source.write", { projectId, draftId: "triage", instance: instance!, content: AUTHORING_SOURCE.replaceAll("<id>", "triage") });
    await app.core.command("draft.compile", { projectId, draftId: "triage", instance: instance! });
    await expect
      .poll(async () => (await app.core.command("draft.list", {})).find((draft) => draft.id === "triage")?.state, { timeout: 60_000 })
      .toBe("compiled");
    await app.core.command("draft.register", {
      projectId,
      draftId: "triage",
      instance: instance!,
      command: "triage",
      intent: "Sort incoming issues",
      bindings: { Triager: "dev.coder", Verifier: "dev.reviewer" },
    });
    await app.core.command("config.edit", { repository: projectId, op: { kind: "playbook.delete", playbookId: "triage" } });
    await open(page, app);
    await nav(page, "Settings").click();
    await expect(page.getByTestId("players-section")).toBeVisible();

    // The project's config binds review's reviewer to a player the
    // global roster lacks, by name alone (core-service-2), as an
    // updated file arrives while the core runs. The core reloads it. The global environment places /inspect,
    // which no entry binds: its role plays the default `dev.inspector`,
    // which the roster lacks too.
    mkdirSync(dirname(projectConfig), { recursive: true });
    writeFileSync(projectConfig, "playbooks:\n  review:\n    roles:\n      coder: dev.coder\n      reviewer: dev.auditor\n");
    expect(parse(app.readConfig()).playbooks.inspect).toBeUndefined();

    // Settings edits the global config. Project playbooks and role
    // bindings are edited in the project's Playbooks tab (settings-46).
    await expect(page.getByTestId("settings-scope")).toHaveCount(0);
    await expect(page.getByText(/Your own group's config|edited in Playbooks/)).toHaveCount(0);
    await expect(page.locator('[title*="edited in Playbooks"]')).toHaveCount(0);

    // The roster shows each as a player to set up, playing on the
    // Captain's agent, with Add (settings-46); no "not set up here" row
    // names a project.
    const captain = parse(app.readConfig()).captain;
    for (const [player, position] of [
      ["dev.inspector", "inspect.inspector"],
      ["dev.auditor", "review.reviewer"],
      // The defaults of a playbook the project alone places
      // (settings-46).
      ["dev.triager", "triage.Triager"],
      ["dev.verifier", "triage.Verifier"],
    ] as const) {
      const row = page.getByTestId(`player-row-${player}`);
      await expect(row).toHaveAttribute("data-to-set-up", "true");
      await expect(row.getByTestId(`player-setup-${player}`)).toHaveText("Plays on the Captain's agent");
      await expect(row.getByTestId(`player-setup-${player}`)).toHaveAttribute("title", new RegExp(position.replace(".", "\\.")));
      expect(parse(app.readConfig()).players[player]).toBeUndefined();
    }
    await expect(page.getByText("not set up here")).toHaveCount(0);

    // Add creates the player from the Captain's block, and its row
    // leaves the players to set up.
    for (const player of ["dev.auditor", "dev.inspector"]) {
      const row = page.getByTestId(`player-row-${player}`);
      await row.getByTestId(`player-setup-add-${player}`).click();
      await expect.poll(() => parse(app.readConfig()).players[player]).toMatchObject({ adapter: captain.adapter, model: captain.model });
      await expect(row).not.toHaveAttribute("data-to-set-up", "true");
      await expect(row.getByTestId(`player-setup-${player}`)).toHaveCount(0);
      await expect(row.getByTestId(`player-edit-${player}`)).toBeVisible();
    }
  });
});
