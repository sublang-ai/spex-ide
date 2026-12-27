// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Project Packages and the global Playbooks surface (DR-280). Exercise
// shared and global-only bindings, stages, and the command clash that
// ends when the project's package is removed.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { AUTHORING_SOURCE, makeRelease } from "@sublang/spex-core/testing";

import {
  test,
  expect,
  open,
  newTaskTab,
  packageRow,
  packagesSection,
  playbookCard,
  playbooksSurface,
  projectTab,
  projectTabControl,
  rowAct,
} from "../src/harness";

test.use({ appOptions: { project: true } });

/** The default playbooks, each its own package `sublang/<id>`. */
const DEFAULTS = ["branch", "code", "decide", "dev", "inspect", "pr", "review"];
/** The one of them the project's environment requests too. */
const CODE = "sublang/code";

/** The project as its tabs name it (playbook-library-1). */
const PROJECT = "demo-project";

/** The project's config as a person left it: a comment and an entry of
 * its own, which every override and set-back leaves byte for byte
 * (playbook-library-21, playbook-library-16). */
const PROJECT_CONFIG = [
  "# The team's notes on this file stay as written.",
  "playbooks:",
  "  # Branches are cut by the reviewer here.",
  "  branch:",
  "    roles:",
  "      coder: dev.reviewer # the reviewer cuts branches",
  "",
].join("\n");

/** The project's config text with the `<id>` entry an override wrote
 * taken out: the rest is what stood before it. */
function withoutEntry(text: string, id: string): string {
  const lines = text.split("\n");
  const start = lines.indexOf(`  ${id}:`);
  if (start < 0) return text;
  let end = start + 1;
  while (end < lines.length && lines[end]!.startsWith("    ")) end += 1;
  return [...lines.slice(0, start), ...lines.slice(end)].join("\n");
}

/** A package of the project's own, added by folder, whose row's
 * overflow holds Remove (playbook-library-92). */
const NOTES = "acme/notes-kit";
const NOTES_PATH = "spex-packages/acme/notes-kit";

test.describe("runtime binding options", () => {
  test.use({ appOptions: {
    project: true,
    discoverAgentModels: async () => ({
      status: "available", unreportedEffortValues: ["ultracode"], models: [
        { id: "claude-fable-5-1", name: "Claude Fable 5.1", effortValues: ["low", "high"], fastModeSupported: false },
        { id: "opus", name: "Claude Opus 5.5", resolvedModel: "claude-opus-5-5", effortValues: ["low", "high", "xhigh", "max"], fastModeSupported: true },
      ],
    }),
  } });

  test("playbook-library-39: discovered binding tuning saves explicit Off and restores inheritance", async ({ page, app }) => {
    await app.core.command("config.edit", { op: { kind: "player.set", playerId: "dev.coder", patch: { fastMode: true } } });
    const readRole = () => parse(app.readConfig()).playbooks.code.roles.coder;
    await open(page, app);
    // The global entry carries each role's tuning (playbook-library-4):
    // ✎ on the Playbooks surface edits it (playbook-library-122).
    const surface = await playbooksSurface(page);
    const edit = playbookCard(surface, "code").getByTestId("role-bind-code-coder");
    const editor = page.getByTestId("binding-editor-coder");
    await edit.click();
    // The player's model, known only through an alias's resolution,
    // is inherited by name as it reads (playbook-library-4).
    await expect(editor.getByTestId("binding-model-mode").locator("option").first()).toHaveText("inherit the player (claude-opus-5-5)");
    await editor.getByTestId("binding-model-mode").selectOption("pin");
    const model = editor.getByTestId("binding-model-value-trigger");
    const list = editor.getByTestId("binding-model-value-listbox");
    /** Open the model list and choose the row holding `value`. */
    const choose = async (value: string) => {
      await model.click();
      await list.locator(`[role="option"][data-value="${value}"]`).click();
      await expect(list).toHaveCount(0);
    };
    // A canonical pin reads as itself, never rewritten to its alias.
    await expect(model).toHaveText("claude-opus-5-5");
    await expect(editor).not.toContainText("Not in this runtime's list");
    await expect(editor).not.toContainText("model support unverified");
    const configBefore = app.readConfig();
    await choose("__spex_custom__");
    const custom = editor.getByTestId("binding-model-value");
    await custom.fill("");
    await expect(editor.getByTestId("binding-model-mode")).toHaveValue("pin");
    await expect(editor.getByRole("alert")).toContainText("Enter a model ID");
    await expect(editor.getByTestId("binding-save")).toBeDisabled();
    expect(app.readConfig()).toBe(configBefore);
    await custom.fill("claude-opus-5-5");
    await expect(editor).not.toContainText("Not in this runtime's list");
    await expect(editor).not.toContainText("model support unverified");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(readRole).toEqual({ player: "dev.coder", model: "claude-opus-5-5" });

    await edit.click();
    await expect(model).toHaveText("claude-opus-5-5");
    await choose("claude-fable-5-1");
    await expect(model).toHaveText("Claude Fable 5.1 claude-fable-5-1");
    await editor.getByTestId("binding-effort-mode").selectOption("pin");
    const effort = editor.getByTestId("binding-effort-value");
    await expect.poll(() => effort.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(["", "low", "high"]);
    await expect(editor.getByTestId("binding-ultracode")).toHaveCount(0);
    await effort.selectOption("high");
    await expect(editor.getByTestId("binding-save")).toBeDisabled();
    await editor.getByTestId("binding-fast-mode").selectOption("off");
    // The role's own subagent model and subagent effort (DR-093,
    // DR-095): the player sets neither, so inheriting either
    // reads as "Agent chooses" (DR-272), and the pinned effort is one of
    // the adapter's without its orchestration value.
    await expect(editor.getByTestId("binding-subagent-model-mode").locator("option").first()).toHaveText("inherit the player (Agent chooses)");
    await editor.getByTestId("binding-subagent-model-mode").selectOption("pin");
    await editor.getByTestId("binding-subagent-model-value").fill("claude-haiku-5");
    await expect(editor.getByTestId("binding-subagent-effort-mode").locator("option").first()).toHaveText("inherit the player (Agent chooses)");
    await editor.getByTestId("binding-subagent-effort-mode").selectOption("pin");
    const subagentEffort = editor.getByTestId("binding-subagent-effort-value");
    await expect.poll(() => subagentEffort.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)))
      .toEqual(["", "minimal", "low", "medium", "high", "xhigh", "max"]);
    await subagentEffort.selectOption("low");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(readRole).toEqual({ player: "dev.coder", model: "claude-fable-5-1", subagentModel: "claude-haiku-5", subagentEffort: "low", effort: "high", fastMode: false });

    await edit.click();
    await expect(editor.getByTestId("binding-fast-mode")).toHaveValue("off");
    await choose("opus");
    await expect(model).toHaveText("Claude Opus 5.5 claude-opus-5-5");
    await expect(editor.getByTestId("binding-save")).toBeEnabled();
    await expect.poll(() => effort.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(["", "low", "high", "xhigh", "max"]);
    const ultracode = editor.getByTestId("binding-ultracode");
    await expect(ultracode).toHaveValue("inherit");
    await expect(ultracode.locator("option")).toHaveText(["inherit the player", "On", "Off"]);
    await ultracode.selectOption("on");
    await expect(effort).toHaveValue("high");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(readRole).toEqual({ player: "dev.coder", model: "opus", subagentModel: "claude-haiku-5", subagentEffort: "low", effort: "high", fastMode: false, ultracode: true });

    await edit.click();
    await expect(editor.getByTestId("binding-fast-mode")).toHaveValue("off");
    await editor.getByTestId("binding-fast-mode").selectOption("inherit");
    await expect(ultracode).toHaveValue("on");
    await expect(editor.getByTestId("binding-subagent-model-mode")).toHaveValue("pin");
    await editor.getByTestId("binding-subagent-model-mode").selectOption("inherit");
    await expect(editor.getByTestId("binding-subagent-effort-mode")).toHaveValue("pin");
    await editor.getByTestId("binding-subagent-effort-mode").selectOption("inherit");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(readRole).toEqual({ player: "dev.coder", model: "opus", effort: "high", ultracode: true });
    expect(parse(app.readConfig()).players["dev.coder"].fastMode).toBe(true);
  });

  test("playbook-library-41: a role whose player is set for this computer is edited as the global entry holds it", async ({ page, app }) => {
    const readRole = () => parse(app.readConfig()).playbooks.code.roles.coder;
    await app.core.command("config.edit", { op: { kind: "player.set", playerId: "dev.writer", patch: { adapter: "claude", model: "opus" } } });
    await app.core.command("config.edit", { op: { kind: "playbook.role.bind", playbookId: "code", role: "coder", playerId: "dev.coder", model: "opus", effort: "high" } });
    await app.core.command("config.edit", { op: { kind: "computer.agent.set", agentId: "dev.coder", patch: { adapter: "claude", model: "claude-fable-5-1" } } });
    await open(page, app);
    const surface = await playbooksSurface(page);
    const card = playbookCard(surface, "code");
    const editor = page.getByTestId("binding-editor-coder");
    await expect(card.getByTestId("role-line-code-coder")).toContainText("claude-fable-5-1");
    await card.getByTestId("role-bind-code-coder").click();
    await expect(editor.getByTestId("binding-here-note")).toHaveText("For your other computers: this one runs dev.coder on its own settings");
    await expect(editor.getByTestId("binding-model-mode")).toHaveValue("pin");
    await editor.getByTestId("binding-player").selectOption("dev.writer");
    await expect(editor.getByTestId("binding-here-note")).toHaveCount(0);
    await expect(editor.getByTestId("binding-model-mode")).toHaveValue("pin");
    await editor.getByTestId("binding-model-mode").selectOption("inherit");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(readRole).toEqual({ player: "dev.writer", effort: "high" });
  });
});

test("playbook-library-41: project Packages and global Playbooks, role overrides, stages and Remove", async ({
  page,
  app,
}) => {
  test.setTimeout(90_000);
  // The project also requests the global code package and adds its own
  // skill package by folder.
  await app.core.command("environment.request", { repository: app.projectId!, name: CODE, request: { kind: "registry", version: "^1.0.0" }, wait: true });
  await makeRelease(join(app.projectDir, NOTES_PATH), {
    format: 3, org: "acme", name: "notes-kit", version: "0.1.0", description: "A note reader", license: "Apache-2.0",
    main: ["skills/notes-reader"],
  }, { "skills/notes-reader/SKILL.md": "---\nname: notes-reader\ndescription: Read a note\n---\nRead the note without changes.\n" });
  await app.core.command("environment.request", { repository: app.projectId!, name: NOTES, request: { kind: "path", path: NOTES_PATH } });
  // A skill put in the project's agent folder by hand.
  const handmade = join(app.projectDir, ".claude", "skills", "house-style");
  mkdirSync(handmade, { recursive: true });
  writeFileSync(join(handmade, "SKILL.md"), "Write plainly.\n");
  // The project's config holds a comment and an entry of its own.
  app.writeProjectConfig(PROJECT_CONFIG);
  await app.core.command("draft.create", { projectId: app.projectId!, draftId: "local-notes" });
  await app.core.command("draft.create", { projectId: app.ownKey, draftId: "global-notes" });
  await open(page, app);
  const tab = await projectTab(page, "Packages");
  await expect(page.getByRole("tab", { name: "Packages", exact: true })).toHaveCount(1);
  await expect(projectTabControl(page, "Packages")).toHaveAttribute("title", "This project's packages and playbooks, and who plays each role");
  await expect(page.getByRole("tab", { name: "Playbooks", exact: true })).toHaveCount(0);
  await expect(tab.getByText("Manage packages", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("playbooks-switch")).toHaveCount(0);
  await expect(tab.getByTestId("playbooks-project")).toHaveCount(0);

  const packages = packagesSection(page, "project");
  await expect(packages.getByRole("heading")).toHaveText(["Packages"]);
  await expect(packages.getByTestId("registry-chooser")).toBeVisible();
  await expect(packages.getByTestId("registry-account").getByTestId("registry-signin")).toBeVisible();
  await expect(packages.getByRole("button", { name: "Add…", exact: true })).toHaveCount(1);
  await expect(packages.getByRole("button", { name: "Update", exact: true })).toBeVisible();
  await expect(page.getByTestId("packages-personal")).toHaveCount(0);
  await expect(packages).not.toContainText("-spex");
  await expect(packages).not.toContainText(app.projectId!);
  // The project requests code, which also installs review as a dependency.
  await expect(packages.getByTestId(/^env-package-/)).toHaveCount(3);
  await expect(packageRow(packages, NOTES)).toBeVisible();
  const projectCode = packageRow(packages, CODE);
  await expect(projectCode).toBeVisible();

  // All package rows precede the project's draft and creation form.
  await expect(tab.getByTestId("draft-row-global-notes")).toHaveCount(0);
  await expect(tab.getByTestId("draft-row-local-notes")).toBeVisible();
  await expect(tab.getByTestId("new-playbook-id")).toBeVisible();
  const sections = tab.getByRole("heading")
    .or(packages.getByTestId(/^env-package-/))
    .or(tab.getByTestId("new-playbook-button"))
    .or(tab.getByRole("button", { name: "Skill folders" }));
  await expect(sections).toHaveText([
    "Packages", /acme\/notes-kit/, /sublang\/code/, /sublang\/review/,
    "Authoring", "Start writing", "Global playbooks", "Example", "Skill folders",
  ]);

  const skills = tab.getByTestId("skill-folders");
  await expect(packages).not.toContainText("Skill folders");
  await skills.getByRole("button", { name: "Skill folders" }).click();
  await expect(skills.getByTestId("skill-folder-.claude/skills")).toContainText("house-style");
  await expect(skills.getByTestId("skill-folder-.agents/skills")).toContainText("Codex and opencode");

  // The shared id has just its project card, even with inventory open.
  const global = tab.getByTestId("playbooks-global");
  const code = playbookCard(projectCode, "code");
  const review = playbookCard(packageRow(packages, "sublang/review"), "review");
  const expand = projectCode.getByTestId(`env-expand-${CODE}`);
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(code).toBeVisible();
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  const inventory = projectCode.getByTestId(`env-artifact-${CODE}-code`);
  await expect(inventory).toHaveText("/code");
  await expect(inventory.getByRole("button")).toHaveCount(0);
  await expect(code).toBeVisible();
  await expect(tab.getByTestId(/^playbook-card-/)).toHaveCount(DEFAULTS.length);
  for (const id of DEFAULTS) {
    const card = id === "code" ? code : id === "review" ? review : playbookCard(global, id);
    const { default: registry } = await import(`@sublang/playbook/${id}/registry`);
    await expect(card).toContainText(`/${id}`);
    await expect(card).toContainText(registry.intent);
    await expect(card.getByTestId(`playbook-from-${id}`)).toHaveText(`from sublang/${id} 1.0.0`);
    for (const role of registry.requiredRoleIds) await expect(card.getByTestId(`role-bind-${id}-${role}`)).toBeVisible();
  }
  await expand.click();
  await expect(code).toBeVisible();
  await expect(playbookCard(tab, "code")).toHaveCount(1);
  await expect(code.getByTestId("role-binding-code-coder")).toHaveText("Ccoder");
  await expect(code.getByTestId("role-binding-code-coder")).toHaveAttribute("title", /^dev\.coder · /);
  await expect(review.getByTestId("role-binding-review-coder")).toHaveText("Ccoder");
  await expect(review.getByTestId("role-binding-review-reviewer")).toHaveText("Rreviewer");
  await expect(review.getByTestId("role-binding-review-reviewer")).toHaveAttribute("title", /^dev\.reviewer · /);
  // No switch, no Enable or Disable, no scope (playbook-library-26).
  for (const words of ["Enable", "Disable", "Available", "Personal", `in ${PROJECT}`, "built in"]) {
    await expect(tab).not.toContainText(words);
  }

  // Direct, required and global-only cards all edit the project alone.
  const globalBefore = app.readConfig();
  for (const [card, id, role, player, roles] of [
    [code, "code", "coder", "dev.reviewer", { coder: "dev.reviewer" }],
    [review, "review", "reviewer", "dev.coder", { coder: "dev.coder", reviewer: "dev.coder" }],
    [playbookCard(global, "pr"), "pr", "coder", "dev.reviewer", { coder: "dev.reviewer" }],
  ] as const) {
    const edit = card.getByTestId(`role-bind-${id}-${role}`);
    const dot = card.getByTestId(`role-override-dot-${id}-${role}`);
    const editor = page.getByTestId(`binding-editor-${role}`);
    const choice = editor.getByTestId("binding-player");
    await edit.click();
    await expect(choice.locator("option").first()).toHaveText("Same as global");
    await expect(choice).toHaveValue("");
    await expect(editor.getByTestId("binding-tuning-note")).toHaveText("Tuning lives in your players, in Settings");
    await choice.selectOption(player);
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(() => parse(app.readProjectConfig())?.playbooks?.[id]?.roles).toEqual(roles);
    expect(app.readConfig()).toBe(globalBefore);
    expect(withoutEntry(app.readProjectConfig(), id)).toBe(PROJECT_CONFIG);
    await expect(dot).toBeVisible();
    if (id === "review") {
      await expect(review.getByTestId("role-override-dot-review-coder")).toHaveCount(0);
      await expect(review.locator('[data-roles="coder reviewer"]')).toHaveCount(1);
    }

    await edit.click();
    await expect(choice).toHaveValue(player);
    await choice.selectOption("");
    await editor.getByTestId("binding-save").click();
    await expect(editor).toBeHidden();
    await expect.poll(() => app.readProjectConfig()).toBe(PROJECT_CONFIG);
    expect(app.readConfig()).toBe(globalBefore);
    await expect(dot).toHaveCount(0);
    await expect(card.getByTestId(`role-binding-${id}-${role}`)).toHaveText(role === "coder" ? "Ccoder" : "Rreviewer");
  }

  // The stage row stands on the card — here /code's:
  // a press opens that stage, a press beside it swaps, a second press
  // closes (playbook-library-22).
  const row = code.getByTestId("stages-code");
  const stage = (name: string) => row.getByRole("button", { name });
  const pipeline = code.getByTestId("pipeline-code");
  await expect(stage("Source")).toBeVisible();
  await expect(pipeline).toHaveCount(0);

  await stage("Source").click();
  await expect(pipeline).toBeVisible();
  await expect(stage("Source")).toHaveAttribute("aria-pressed", "true");
  await expect(pipeline).not.toContainText("loading…");

  await stage("State machine").click();
  await expect(stage("Source")).toHaveAttribute("aria-pressed", "false");
  await expect(stage("State machine")).toHaveAttribute("aria-pressed", "true");

  // The derived state list is the stage's pinned header: it stands
  // outside the frame, so scrolling the module to its end leaves the
  // states where they were.
  const states = code.getByTestId("stage-states-code");
  await expect(states).toContainText("states");
  const stateBox = await states.boundingBox();
  await code.getByTestId("stage-box-code").evaluate((box) => {
    box.scrollTop = box.scrollHeight;
  });
  await expect(states).toBeVisible();
  expect((await states.boundingBox())!.y).toBeCloseTo(stateBox!.y, 0);
  expect(await code.getByTestId("stage-box-code").evaluate((box) => box.scrollTop > 0)).toBe(true);

  await stage("State machine").click();
  await expect(pipeline).toHaveCount(0);

  // The Gears stage is the outline's rows over the artifact's own
  // items: collapsed on their IDs, one expanding to its body.
  await stage("Gears").click();
  const firstRow = pipeline.getByRole("listitem").first();
  await expect(firstRow).toBeVisible();
  const firstToggle = pipeline.locator("[data-testid^='item-toggle-']").first();
  await expect(firstToggle).toHaveAccessibleName(/^code-\d+: /);
  await expect(firstToggle).toHaveAttribute("aria-expanded", "false");
  await firstToggle.click();
  await expect(firstToggle).toHaveAttribute("aria-expanded", "true");
  await stage("Gears").click();
  await expect(pipeline).toHaveCount(0);

  // The open stage's artifact sits in a frame the reader sets: the
  // grip names the stage it caps, drags the box taller, and the height
  // stands after a reload (DR-030).
  await stage("Source").click();
  const stageBox = code.getByTestId("stage-box-code");
  const grip = code.getByTestId("stage-box-code-grip");
  const heightOf = (el: HTMLElement) => el.getBoundingClientRect().height;
  await expect(grip).toHaveAttribute("aria-label", "Resize the Source stage");
  await expect(grip).toHaveAttribute("aria-valuenow", "24");
  const capped = await stageBox.evaluate(heightOf);
  await grip.hover();
  const handle = (await grip.boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.down();
  await page.mouse.move(x, y + 64, { steps: 8 });
  await page.mouse.up();
  await expect(grip).toHaveAttribute("aria-valuenow", "28");
  expect(await stageBox.evaluate(heightOf)).toBeCloseTo(capped + 64, 0);

  await page.reload();
  await projectTab(page, "Packages");
  await stage("Source").click();
  await expect(grip).toHaveAttribute("aria-valuenow", "28");
  await stage("Source").click();
  await expect(pipeline).toHaveCount(0);

  // The rail's Playbooks entry opens the global page: the global spec
  // packages, each with the playbooks it places beneath it, "Add…", the
  // Authoring section's "New playbook", and no project's playbook or
  // name (playbook-library-122).
  const surface = await playbooksSurface(page);
  const global_ = packagesSection(page, "global");
  await expect(global_.getByRole("heading", { name: "Playbooks", exact: true })).toBeVisible();
  await expect(global_.getByRole("button", { name: "Add…", exact: true })).toHaveCount(1);
  const codeRow = packageRow(global_, CODE);
  await expect(codeRow).toBeVisible();
  const placed = (id: string) => playbookCard(surface.getByTestId(`surface-playbooks-sublang/${id}`), id);
  for (const id of DEFAULTS) await expect(placed(id)).toHaveCount(1);
  await expect(global_.getByRole("button", { name: "Update", exact: true })).toBeVisible();
  await expect(packageRow(global_, NOTES)).toHaveCount(0);
  await expect(surface.getByRole("heading", { name: "Authoring" })).toBeVisible();
  await expect(surface.getByTestId("draft-row-global-notes")).toBeVisible();
  await expect(surface.getByTestId("draft-row-local-notes")).toHaveCount(0);
  await expect(surface.getByTestId("new-playbook")).toBeVisible();
  await expect(surface).not.toContainText(PROJECT);
  for (const words of ["Enable", "Disable", "Available", "Personal", "built in"]) {
    await expect(surface).not.toContainText(words);
  }
  // ✎ there writes the global config — the first edit of a playbook on
  // its default binding writing its entry — the project's config
  // unchanged (playbook-library-4).
  expect(parse(app.readConfig()).playbooks.branch).toBeUndefined();
  const projectBefore = app.readProjectConfig();
  await expect(placed("branch").getByTestId("role-binding-branch-coder")).toHaveAttribute("title", /^dev\.coder · /);
  await placed("branch").getByTestId("role-bind-branch-coder").click();
  const surfaceEditor = page.getByTestId("binding-editor-coder");
  await expect(surfaceEditor.getByTestId("binding-player").locator("option").first()).not.toHaveText("Same as global");
  await surfaceEditor.getByTestId("binding-player").selectOption("dev.reviewer");
  await surfaceEditor.getByTestId("binding-save").click();
  await expect(surfaceEditor).toBeHidden();
  await expect.poll(() => parse(app.readConfig()).playbooks.branch?.roles).toEqual({ coder: "dev.reviewer" });
  await expect(placed("branch").getByTestId("role-binding-branch-coder")).toHaveAttribute("title", /^dev\.reviewer · /);
  expect(app.readProjectConfig()).toBe(projectBefore);

  // Remove in a package row's overflow carries its consequence as its
  // tooltip (playbook-library-92, playbook-library-26); Escape leaves
  // the package where it is.
  const remove = await rowAct(codeRow, "Remove");
  await expect(remove).toHaveAttribute("title", `Removes ${CODE} from spex.yaml and uninstalls it. Conversations started with its playbooks stay readable but cannot continue without it.`);
  await page.keyboard.press("Escape");
  await expect(codeRow.getByRole("menu")).toHaveCount(0);
  await expect(codeRow).toBeVisible();
});

test("playbook-library-41: the Captain home's slash menu offers a placed playbook no entry binds", async ({
  page,
  app,
}) => {
  // The home's slash menu lists the project's composed catalog: a
  // placed playbook runs on its default binding, nothing enabled
  // (playbook-library-34, core-service-2).
  expect(parse(app.readConfig()).playbooks.decide).toBeUndefined();
  await open(page, app);
  const tab = await projectTab(page, "Packages");
  await expect(tab.getByRole("heading", { name: "New playbook" })).toBeVisible();
  await expect(tab.getByRole("heading", { name: "Authoring" })).toHaveCount(0);
  await newTaskTab(page);
  await page.getByTestId("start-composer").fill("/");
  await expect(page.getByRole("listbox")).toContainText("/decide", { timeout: 5_000 });
  await expect(page.getByRole("listbox")).toContainText("/review");
  await page.getByTestId("slash-new-playbook").click();
  await expect(projectTabControl(page, "Packages")).toHaveAttribute("aria-selected", "true");
  await expect(tab.getByTestId("new-playbook-id")).toBeFocused();
  await expect(tab.getByTestId("new-playbook-id")).toBeInViewport();
});

test.describe("a project's playbook taking a global playbook's command", () => {
  // An authored playbook added to the project with the command /inspect,
  // its spec package requested by path from the working folder
  // (playbook-library-7): compiled by the passing stub, as the authoring
  // journeys compile.
  test.use({
    appOptions: {
      project: true,
      authoring: { slc: "ok", phaseDelayMs: 50, script: { fallback: { deltas: ["Compiled."], result: "Compiled." } } },
    },
  });

  test("playbook-library-94: the global /inspect stands aside for the project's, and lists with its roles once the package is removed", async ({
    page,
    app,
  }) => {
    test.setTimeout(120_000);
    const projectId = app.projectId!;
    const org = projectId.split("/")[0]!;
    const id = "check";
    const name = `${org}/${id}`;
    const { instance } = await app.core.command("draft.create", { projectId, draftId: id, org, license: "Apache-2.0" });
    await app.core.command("draft.source.write", { projectId, draftId: id, instance: instance!, content: AUTHORING_SOURCE.replaceAll("<id>", id) });
    await app.core.command("draft.compile", { projectId, draftId: id, instance: instance! });
    await expect
      .poll(async () => (await app.core.command("draft.list", {})).find((draft) => draft.id === id)?.state, { timeout: 60_000 })
      .toBe("compiled");
    await app.core.command("draft.register", {
      projectId,
      draftId: id,
      instance: instance!,
      command: "inspect",
      intent: "Check a change against the house rules",
      bindings: { Triager: "dev.coder", Verifier: "dev.reviewer" },
    });
    await open(page, app);
    const tab = await projectTab(page, "Packages");

    // The project's playbook lists under its package with its roles; the
    // global /inspect reads that it stands aside, naming
    // the package whose playbook takes the command, in place of its
    // roles (playbook-library-1, core-service-2).
    const row = packageRow(packagesSection(page, "project"), name);
    const check = playbookCard(row, id);
    await expect(check).toContainText("/inspect");
    await expect(check.getByTestId(`playbook-from-${id}`)).toHaveText(new RegExp(`^from\\s*${name} 0\\.1\\.0$`));
    await expect(check.getByTestId(`role-binding-${id}-Triager`)).toHaveAttribute("title", /^dev\.coder · /);
    const inspect = playbookCard(page.getByTestId("playbooks-global"), "inspect");
    await expect(inspect.getByTestId("playbook-aside-inspect")).toHaveText(`Stands aside · /inspect is ${name}'s`);
    await expect(inspect.getByTestId("role-binding-inspect-inspector")).toHaveCount(0);
    for (const words of ["Enabled", "Available", "Personal", `in ${PROJECT}`, "built in"]) await expect(tab).not.toContainText(words);

    // Removing the package restores /inspect and leaves the written
    // entry for the project to remove separately (playbook-library-2).
    const globalBefore = app.readConfig();
    await (await rowAct(row, "Remove")).click();
    await expect(row).toHaveCount(0);
    const issues = tab.getByTestId("playbook-issues");
    await expect(issues.getByTestId(`playbook-aside-${id}`)).toContainText("Stands aside");
    await issues.getByTestId(`playbook-remove-${id}`).click();
    await expect.poll(() => parse(app.readProjectConfig() || "{}")?.playbooks?.[id]).toBeUndefined();
    expect(app.readConfig()).toBe(globalBefore);
    await expect(issues).toHaveCount(0);
    await expect(playbookCard(tab, id)).toHaveCount(0);
    await expect(inspect.getByTestId("playbook-aside-inspect")).toHaveCount(0);
    await expect(inspect.getByTestId("role-binding-inspect-inspector")).toHaveAttribute("title", /^dev\.inspector · /);
  });
});
