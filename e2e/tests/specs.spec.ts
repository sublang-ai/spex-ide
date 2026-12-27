// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Reading specs (spec-view-46): the seeded example's tree in the
// Specs tab — outline, expansion, a citation jump, the filter, and
// the graph toggle. Previewing a citation (spec-view-62): the card at
// hand on a settled hover and on keyboard focus, where it lies, and
// what dismisses it. Editing them (spec-view-54): a record from the
// decisions branch through the editor, its preview, an axe scan of
// both editor modes, the save landing on disk, in the reader, and in
// the outline, and an item's Edit landing the caret on its heading.
// Guards (spec-view-78): one approved guard written into the example,
// read through the page — the lens, the chip and the package count,
// the `guarded by` row and its jump, the guard's block with a case
// opened, a model file in the reader, the chip after the rule's text
// changes on disk, and an axe scan with the block open; the guard's
// committed check record reads checked, then model changed since check;
// the commands with their folder, what the approval covers with a source
// opened, and the request an unguarded rule offers.

import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { seedGuardFixture } from "@sublang/spex-core/testing";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { test, expect, open, GUARD_CHECK_VERSIONS, GUARD_FIXTURE } from "../src/harness";

test.use({ appOptions: { project: true } });

/** Serious and critical WCAG 2.1 AA violations on the page, as the
 * accessibility journey words them (run-view-102). */
async function scan(page: Page, surface: string): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${surface}: [${v.impact}] ${v.id} — ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? "" : "s"}; e.g. ${v.nodes[0]?.target.join(" ")} :: ${v.nodes[0]?.html.slice(0, 160)})`,
    );
}

test("spec-view-54: a record edits through the page, and an item's Edit lands on its heading", async ({
  page,
  app,
}) => {
  await open(page, app);
  await page.getByRole("tab", { name: "Specs" }).click();
  await expect(page.getByTestId("specv-live")).toBeVisible();

  // DR-000 from the decision records' list, then its reader's Edit.
  await page.getByTestId("records-decisions").click();
  await page.getByTestId("record-DR-000").click();
  const reader = page.getByTestId("record-reader");
  await expect(reader).toContainText("Product Scope");
  await page.getByTestId("reader-edit").click();
  const editor = page.getByTestId("spec-editor");
  await expect(editor).toContainText("decisions/000-product-scope.md");
  const field = page.getByRole("textbox", {
    name: "Edit decisions/000-product-scope.md",
  });
  await expect(field).toBeFocused();
  await expect(page.getByTestId("editor-save")).toBeDisabled();

  // One changed line: the title.
  const before = await field.inputValue();
  const after = before.replace(
    "# DR-000: Product Scope",
    "# DR-000: Product Scope, Edited",
  );
  expect(after).not.toBe(before);
  await field.fill(after);
  await expect(page.getByTestId("editor-save")).toBeEnabled();
  await expect(page.getByTestId("specs-tab-unsaved")).toBeVisible();
  const found = await scan(page, "Editor");

  // Preview shows the change; every link in it stays inert.
  await page.getByTestId("editor-preview").click();
  await expect(page.getByTestId("editor-preview")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const preview = page.getByTestId("editor-preview-pane");
  await expect(preview).toContainText("Product Scope, Edited");
  await preview.getByRole("link").first().click();
  await expect(editor).toBeVisible();
  found.push(...(await scan(page, "Preview")));
  expect(found, found.join("\n")).toEqual([]);

  // Save: the bytes on disk are what was typed, the reader shows the
  // change, and the outline's decisions title follows the re-read.
  await page.getByTestId("editor-save").click();
  await expect(reader).toContainText("Product Scope, Edited");
  expect(
    readFileSync(
      join(app.projectDir, "specs", "decisions", "000-product-scope.md"),
      "utf8",
    ),
  ).toBe(after);
  await expect(page.getByTestId("specs-tab-unsaved")).toHaveCount(0);
  await page.getByRole("button", { name: "← Back to decision records" }).click();
  await expect(page.getByTestId("record-DR-000")).toContainText(
    "Product Scope, Edited",
  );
  await page.getByTestId("records-back").click();

  // From an expanded item: the package file opens with the caret on
  // the item's heading line, scrolled into view, and a clean Cancel
  // closes at once. The last item of the demo's longest package sits
  // below many soft-wrapped lines, so a landing that counted logical
  // lines would leave it out of the box.
  await page.getByTestId("file-toggle-platform-services").click();
  await page.getByTestId("item-toggle-platform-services-9").click();
  const itemId = "platform-services-9";
  const itemEdit = page.getByTestId(`item-edit-${itemId}`);
  await itemEdit.click();
  const packageField = page.getByRole("textbox", { name: /^Edit packages\// });
  await expect(packageField).toBeFocused();
  const landing = await packageField.evaluate((element) => {
    const area = element as HTMLTextAreaElement;
    const { value, selectionStart, scrollTop, clientHeight } = area;
    const style = getComputedStyle(area);
    const lineHeight = parseFloat(style.lineHeight);
    const paddingBottom = parseFloat(style.paddingBottom) || 0;
    // The heading's rendered offset from the scroll origin, soft wraps
    // counted: the field briefly holds only the text before it with
    // its box collapsed.
    const { height, overflow } = area.style;
    area.value = value.slice(0, Math.max(0, selectionStart - 1));
    area.style.height = "0";
    area.style.overflow = "hidden";
    const top = selectionStart === 0 ? 0 : area.scrollHeight - paddingBottom;
    area.style.height = height;
    area.style.overflow = overflow;
    area.value = value;
    area.setSelectionRange(selectionStart, selectionStart);
    area.scrollTop = scrollTop;
    return {
      caretLine: value.slice(0, selectionStart).split("\n").length - 1,
      top,
      bottom: top + lineHeight,
      scrollTop,
      viewBottom: scrollTop + clientHeight,
    };
  });
  const lines = (await packageField.inputValue()).split("\n");
  expect(lines[landing.caretLine]).toMatch(
    new RegExp(`^#{3,4}\\s+${itemId}\\s*$`, "i"),
  );
  expect(landing.top).toBeGreaterThanOrEqual(landing.scrollTop);
  expect(landing.bottom).toBeLessThanOrEqual(landing.viewBottom);
  await page.getByTestId("editor-cancel").click();
  await expect(page.getByTestId("spec-editor")).toHaveCount(0);
  await expect(page.getByTestId(/^item-edit-/).first()).toBeVisible();
});

test("spec-view-62: a citation previews at hand", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("tab", { name: "Specs" }).click();

  // admin-bootstrap-1 cites five peers, in its body and its cites row.
  await page.getByTestId("file-toggle-admin-bootstrap").click();
  await page.getByTestId("item-toggle-admin-bootstrap-1").click();
  const card = page.getByTestId("citation-preview");
  const entry = page.getByTestId("link-admin-bootstrap-1-delivery-4");

  // The pointer settles on an outbound entry: the card answers well
  // inside the native tooltip's delay, naming the cited item.
  await entry.hover();
  await expect(card).toContainText("delivery-4", { timeout: 400 });
  await expect(card).toContainText("shall");
  await expect(entry).toHaveAttribute("aria-describedby", "specv-citation-preview");

  // It lies inside the box the outline scrolls in, and the page
  // scrolls in neither direction while it stands (DR-041 §9).
  const placed = await card.evaluate((element) => {
    const box = (element as HTMLElement).offsetParent as HTMLElement | null;
    if (!box) return "no scrolling box";
    const at = element.getBoundingClientRect();
    const within = box.getBoundingClientRect();
    const clipped = getComputedStyle(box).overflowY !== "visible";
    const inside =
      at.left >= within.left - 1 &&
      at.right <= within.right + 1 &&
      at.top >= within.top - 1 &&
      at.top <= within.bottom + 1;
    return clipped && inside
      ? "inside"
      : `${clipped ? "" : "uncontained "}${Math.round(at.left)}..${Math.round(at.right)} of ${Math.round(within.left)}..${Math.round(within.right)}`;
  });
  expect(placed).toBe("inside");
  const page_ = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    down: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(page_.sideways).toBeLessThanOrEqual(1);
  expect(page_.down).toBeLessThanOrEqual(1);

  // The pointer leaves: the card goes with it.
  await page.getByTestId("item-toggle-admin-bootstrap-1").hover();
  await expect(card).toHaveCount(0);

  // Keyboard focus on an inline citation in the body answers at once,
  // and Escape dismisses it.
  const inline = page
    .getByTestId("item-admin-bootstrap-1")
    .getByRole("link", { name: "web-shell-2" })
    .first();
  await inline.focus();
  await expect(card).toContainText("web-shell-2");
  await expect(inline).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});

test("spec-view-46: the Specs tab reads the seeded tree", async ({ page, app }) => {
  await open(page, app);
  await page.getByRole("tab", { name: "Specs" }).click();

  // The outline holds the packages; the decision records stand in the
  // footer's reference line.
  const outline = page.getByTestId("specv-live");
  await expect(outline).toBeVisible();
  await expect(page.getByTestId("records-decisions")).toBeVisible();
  const files = page.getByTestId(/^file-/);
  await expect(files.first()).toBeVisible();
  const count = await files.count();
  expect(count).toBeGreaterThan(3);

  // Expand a package: its items appear.
  await page.getByTestId(/^file-toggle-/).first().click();
  const items = page.getByTestId(/^item-toggle-/);
  await expect(items.first()).toBeVisible();

  // The filter narrows with a match count, and clears.
  const filter = page.getByLabel("Filter items by ID or text");
  await filter.fill("shall");
  await expect(page.getByTestId("match-count")).toContainText(/\d+/);
  const narrowed = await page.getByTestId("match-count").innerText();
  await filter.fill("zzzz-no-such-text");
  await expect(page.getByTestId("match-count")).toContainText(/^0\b|no match/i);
  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(filter).toHaveValue("");
  void narrowed;

  // The graph toggle removes the picture and adds it back beside the
  // outline (it is on by default at this width).
  const toggle = page.getByTestId("view-graph");
  const split = page.getByTestId("graph-split");
  const on = (await toggle.getAttribute("aria-pressed")) === "true";
  if (on) await expect(split).toBeVisible();
  await toggle.click();
  if (on) await expect(split).toHaveCount(0);
  else await expect(split).toBeVisible();
  await toggle.click();
  if (on) await expect(split).toBeVisible();
  else await expect(split).toHaveCount(0);
});

test.describe("with a guard", () => {
  test.use({ appOptions: { project: true, guard: true } });

  test("spec-view-77: choose a guard by keyboard from a narrow row", async ({ page, app }) => {
    // Point the fixture's second guard at the same rule as the first.
    const { rule, guard, second, secondRule, paths, spec } = GUARD_FIXTURE;
    seedGuardFixture(app.projectDir, { guards: [second], approve: false });
    writeFileSync(
      join(app.projectDir, paths.spec),
      spec.replace(`on [[${secondRule}](#${secondRule})]`, `on [[${rule}](#${rule})]`),
    );
    await open(page, app);
    await page.getByRole("tab", { name: "Specs" }).click();
    await page.getByTestId("file-toggle-lock").click();
    await page.getByRole("button", { name: "Collapse the sidebar" }).click();
    await page.setViewportSize({ width: 320, height: 800 });
    const chip = page.getByTestId(`guard-chip-${rule}`);
    await chip.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: new RegExp(second) })).toBeFocused();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: new RegExp(guard) })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId(`item-${guard}`)).toBeFocused();
    await expect(page.getByTestId(`item-toggle-${rule}`)).toHaveAttribute("aria-expanded", "false");
  });

  for (const [layout, width, height] of [
    ["alone", 1024, 520],
    ["stacked", 1024, 520],
    ["beside", 1440, 520],
    ["beside", 1100, 320],
  ] as const) {
    test(`spec-view-87: jump to a tall guard and retrace both jumps (${layout}, ${width}×${height})`, async ({ page, app }) => {
      const { rule, guard } = GUARD_FIXTURE;
      await page.setViewportSize({ width, height });
      await open(page, app);
      await page.getByRole("tab", { name: "Specs" }).click();
      const graph = page.getByTestId("view-graph");
      if ((await graph.getAttribute("aria-pressed")) !== String(layout !== "alone")) await graph.click();
      await expect(page.getByTestId("graph-split")).toBeVisible({ visible: layout === "beside" });
      if (layout === "beside") await page.getByTestId("filter-guarded").click();
      else await page.getByTestId("file-toggle-lock").click();

      // Check before click() can scroll a control into view. A pinned
      // header can cover a row that is fully inside the viewport.
      const exposed = async (control: Locator) => {
        await expect(control).toBeInViewport({ ratio: 1 });
        expect(await control.evaluate((el) => {
          const { left, width, top, bottom } = el.getBoundingClientRect();
          return [top + 1, bottom - 1].every((y) =>
            el.contains(document.elementFromPoint(left + width / 2, y)),
          );
        }), `${control} is unobscured`).toBe(true);
      };
      const back = page.getByTestId("jump-back");
      const landed = async (id: string, origin?: string) => {
        await expect(page.getByTestId(`item-${id}`)).toBeFocused();
        await exposed(page.getByRole("button", { name: `Copy ${id}`, exact: true }));
        await exposed(page.getByTestId(`item-toggle-${id}`).locator("span[title]"));
        if (origin) {
          await expect(back).toContainText(`back to ${origin}`);
          await exposed(back);
        } else {
          await expect(back).toHaveCount(0);
        }
      };

      await page.getByTestId(`guard-chip-${rule}`).click();
      await landed(guard, rule);
      expect((await page.getByTestId(`item-${guard}`).boundingBox())!.height).toBeGreaterThan(height);
      // With only the pair showing, returning to the collapsed last row
      // can scroll the outer split as well as the outline inside it.
      if (layout === "beside") await page.getByTestId(`item-toggle-${guard}`).click();
      await page.getByTestId(`guard-chip-${guard}`).click();
      await landed(rule, guard);
      await back.click();
      await landed(guard, rule);
      await back.click();
      await landed(rule);
    });
  }

  test("spec-view-78: guards read through the page", async ({ page, app }) => {
    const { guard, rule } = GUARD_FIXTURE;
    await open(page, app);
    await page.getByRole("tab", { name: "Specs" }).click();
    await expect(page.getByTestId("specv-live")).toBeVisible();

    // The lens, with the tree's one guard, off at first; pressed, it
    // leaves only the rule and the guard item, their package expanded.
    const lens = page.getByRole("button", { name: /Guarded only/ });
    await expect(lens).toBeVisible();
    await expect(lens).toHaveAttribute("aria-pressed", "false");
    await expect(lens.getByLabel("1 guard")).toHaveText("1");
    await lens.click();
    await expect(lens).toHaveAttribute("aria-pressed", "true");
    const shown = page.getByTestId(/^item-toggle-/);
    await expect(shown).toHaveCount(2);
    await expect(page.getByTestId(`item-toggle-${rule}`)).toBeVisible();
    await expect(page.getByTestId(`item-toggle-${guard}`)).toBeVisible();
    await expect(page.getByTestId(/^file-toggle-/)).toHaveCount(1);
    await lens.click();
    await expect(lens).toHaveAttribute("aria-pressed", "false");

    // The rule's row carries `Guarded`; its package counts one guard.
    await page.getByTestId("file-toggle-lock").click();
    const chipName = `Guarded by ${guard} — approved, checked. Go to ${guard}`;
    const chip = page.getByRole("button", { name: chipName, exact: true });
    const guardChip = page.getByTestId(`guard-chip-${guard}`);
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute("title", chipName);
    await expect(chip).toHaveText("Guarded", { useInnerText: true });
    await expect(guardChip).toHaveText("Guard", { useInnerText: true });
    const count = page.getByTestId("guard-count-lock");
    await expect(count).toHaveText("Guards (1)");
    await expect(count).toHaveAttribute("aria-label", "1 guard: 1 approved");

    // Below 28rem the shields alone distinguish the two roles.
    const viewport = page.viewportSize()!;
    await page.getByRole("button", { name: "Collapse the sidebar" }).click();
    await page.setViewportSize({ ...viewport, width: 320 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const mark of [chip, guardChip]) {
        await expect(mark).toHaveText("", { useInnerText: true });
        const shield = mark.locator("svg path");
        await expect(shield).toBeVisible();
        const ink = await mark.evaluate((el) => getComputedStyle(el).color);
        await expect(shield).toHaveCSS("stroke", ink);
        await expect(shield).toHaveCSS("fill", mark === chip ? "none" : ink);
      }
    }
    await page.emulateMedia({ colorScheme: null });
    await page.setViewportSize(viewport);

    // Follow the chip and return without ever opening the rule.
    const ruleToggle = page.getByTestId(`item-toggle-${rule}`);
    const guardItem = page.getByTestId(`item-${guard}`);
    await expect(ruleToggle).toHaveAttribute("aria-expanded", "false");
    await chip.click();
    await expect(guardItem).toBeFocused();
    await expect(page.getByTestId(`item-toggle-${guard}`)).toHaveAttribute("aria-expanded", "true");
    await expect(ruleToggle).toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("jump-back").click();
    await expect(page.getByTestId(`item-${rule}`)).toBeFocused();
    await expect(ruleToggle).toHaveAttribute("aria-expanded", "false");

    // Opening the rule reveals the separate link in its guarded by row.
    await ruleToggle.click();
    const guardedBy = page.getByTestId(`guarded-by-${rule}`);
    await expect(guardedBy).toContainText("guarded by");
    const entry = page.getByTestId(`guard-entry-${guard}`);
    await expect(entry).toContainText("approved");
    await expect(page.getByTestId(`guard-entry-check-${guard}`)).toHaveText("checked");
    await expect(entry).toContainText("2 permitted · 1 forbidden");
    await entry.getByRole("button", { name: guard }).click();
    await expect(guardItem).toBeFocused();
    await expect(page.getByTestId(`item-toggle-${guard}`)).toHaveAttribute("aria-expanded", "true");

    // The guard item's block: its cases, closed at first; one opened
    // shows its numbered steps.
    const block = page.getByRole("group", { name: `Guard ${guard}` });
    await expect(block).toBeVisible();
    await expect(block).toContainText("approved");
    // The committed check record: checked, with the versions that
    // checked the model.
    await expect(page.getByTestId(`guard-check-${guard}`)).toContainText("check record");
    await expect(page.getByTestId(`guard-check-phrase-${guard}`)).toHaveText("checked");
    await expect(page.getByTestId(`guard-check-versions-${guard}`)).toHaveText(
      `Spex ${GUARD_CHECK_VERSIONS.spex} · TLC ${GUARD_CHECK_VERSIONS.tlc} · proofs ${GUARD_CHECK_VERSIONS.proofs}`,
    );
    // The commands to run in a terminal, with their folder; no approval
    // is due.
    await expect(page.getByTestId(`guard-folder-${guard}`)).toHaveText(app.projectDir);
    await expect(page.getByTestId(`guard-verify-${guard}`)).toHaveText(`spex verify ${guard}`);
    await expect(page.getByTestId(`guard-verify-all-${guard}`)).toHaveText("spex verify");
    await expect(page.getByTestId(`guard-command-${guard}`)).toHaveCount(0);
    // What the approval covers: the rule's text in place, as a preview,
    // and its source in the reader with the rule's heading in view.
    await page.getByRole("button", { name: `rule ${rule}`, exact: true }).click();
    await expect(page.getByTestId(`guard-covered-text-${guard}-${rule}`)).toContainText("[[lock-4](#lock-4)] orders them");
    const source = page.getByRole("button", { name: `source of ${rule}`, exact: true });
    await source.click();
    await expect(page.getByTestId("guard-file-reader").getByRole("heading", { name: GUARD_FIXTURE.paths.spec })).toBeVisible();
    const fromRule = page.getByTestId("guard-file-text").locator("span");
    await expect(fromRule).toHaveText(new RegExp(`^### ${rule}\\n`), { useInnerText: false });
    await expect(fromRule).toBeInViewport();
    // The text from the heading on starts within the box, not above it.
    expect((await fromRule.boundingBox())!.y).toBeGreaterThanOrEqual(
      (await page.getByTestId("guard-file-text").boundingBox())!.y,
    );
    await page.getByRole("button", { name: "← Back to specs" }).click();
    await expect(source).toBeFocused();
    const cases = page.getByTestId(`guard-cases-${guard}`);
    await expect(cases.getByRole("button")).toHaveCount(3);
    const waits = cases.getByRole("button", { name: `permitted ${GUARD_FIXTURE.waits}` });
    await expect(waits).toHaveAttribute("aria-expanded", "false");
    await waits.click();
    await expect(waits).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId(new RegExp(`^guard-words-${guard}-`))).toContainText("ann takes the free lock");
    const steps = page.getByTestId(new RegExp(`^guard-steps-${guard}-`));
    await expect(steps).toContainText("1. take who=ann -> granted=true");
    await expect(steps).toContainText("2. take who=bob -> granted=false holder=ann waiting=[bob]");
    await expect(page.getByTestId(`guard-model-${guard}`)).toContainText("a.tla");
    await expect(page.getByTestId(`guard-binding-${guard}`)).toContainText("binding.yaml");

    // Accessibility with the guard's block open, a case and the
    // requests open.
    await block.getByRole("button", { name: "Copy a request for an agent" }).click();
    await expect(page.getByTestId(`guard-requests-${guard}-text-resume`)).toContainText(`Resume guard ${guard}`);
    const found = await scan(page, "Guard block");
    expect(found, found.join("\n")).toEqual([]);

    // A model file opens in the reader, headed by its path, its text as
    // written; Back returns to the guard item and the link's focus.
    const modelLink = page.getByTestId(`guard-model-${guard}`).getByRole("button", { name: "a.tla" });
    await modelLink.click();
    const reader = page.getByTestId("guard-file-reader");
    await expect(reader.getByRole("heading", { name: GUARD_FIXTURE.paths.a })).toBeVisible();
    await expect(page.getByTestId("guard-file-text")).toHaveText(GUARD_FIXTURE.translationA, {
      useInnerText: false,
    });
    await expect(reader.getByRole("button", { name: /Edit/ })).toHaveCount(0);
    await page.getByRole("button", { name: "← Back to specs" }).click();
    await expect(reader).toHaveCount(0);
    await expect(modelLink).toBeFocused();
    await expect(block).toBeVisible();

    // The rule's text changes on disk; at the refresh the rule's row
    // carries `Guard changed`.
    const specPath = join(app.projectDir, ...GUARD_FIXTURE.paths.spec.split("/"));
    const text = readFileSync(specPath, "utf8");
    const edited = text.replace("refuse the taker", "refuse the taker at once");
    expect(edited).not.toBe(text);
    writeFileSync(specPath, edited);
    await block.getByRole("button", { name: "Refresh specs" }).click();
    const changedName = `Guarded by ${guard} — changed since approval, model changed since check. Go to ${guard}`;
    const changed = page.getByTestId(`guard-chip-${rule}`);
    await expect(changed).toHaveText("Guard changed");
    await expect(changed).toHaveAccessibleName(changedName);
    await expect(changed).toHaveAttribute("title", changedName);
    await expect(guardChip).toHaveText("Guard changed");
    // The rule is part of the model, so the check record no longer
    // holds of it: the row says so, and an
    // approval is due for the rule as it now reads.
    await expect(page.getByTestId(`guard-check-phrase-${guard}`)).toHaveText("model changed since check");
    await expect(page.getByTestId(`guard-change-${guard}-${rule}`)).toHaveText("changed");
    await expect(page.getByTestId(`guard-command-${guard}`)).toHaveText(`spex approve ${guard}`);

    // An unguarded behavior item says how to begin.
    const unguarded = GUARD_FIXTURE.secondRule;
    await page.getByTestId(`item-toggle-${unguarded}`).click();
    await page.getByRole("button", { name: "Guard this rule" }).click();
    await expect(page.getByTestId(`guard-start-${unguarded}-text-draft`)).toContainText(
      `Draft a guard for the rule ${unguarded} in ${GUARD_FIXTURE.paths.spec}`,
    );
  });
});
