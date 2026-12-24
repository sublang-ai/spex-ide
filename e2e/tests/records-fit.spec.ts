// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { appendFileSync, copyFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  SESSION_TITLE, arrangeRecordsPeer, clonePath, expect, git, nav, open, runTurn,
  surfaceEntry, test, type App,
} from "../src/harness";
import {
  HEIGHTS, OPEN_RAIL_MIN_WIDTH, TALL, WIDTHS, compareNames,
  expectSurfaceGuttersToScroll, measure, record, setRail,
} from "../src/fit";

async function showRecords(page: Page): Promise<void> {
  await nav(page, "Records").click();
  await expect(page.getByTestId("records-projects")).toBeVisible();
}

async function openRepository(page: Page, key: string): Promise<void> {
  const row = page.getByTestId(`records-repo-${key}`);
  await expect(row).toBeVisible();
  if (await row.getAttribute("aria-expanded") !== "true") await row.click();
  await expect(page.getByTestId("records-repository")).toBeVisible();
}

/**
 * Changes to send of every kind on top of the two-computer arrangement,
 * and a sync ended in choices: the surface at its fullest (space-43,
 * space-44) — a session of this computer's own, queued intents, an
 * authoring session, the environment's requests, the code remote, the
 * sync rules and a stray file, beside the Settings and session choices.
 */
async function arrangeChoices(app: App): Promise<void> {
  await arrangeRecordsPeer(app);
  const projectId = app.projectId!;
  const clone = clonePath(app.dataDir, projectId);
  const own = await app.core.command("session.create", { projectId });
  await runTurn(app, own.id, "Retire the legacy sessions");
  for (const text of ["Add a README badge", "Tighten the expiry tests", "Retire the legacy sessions"]) {
    await app.core.command("intent.queue", { projectId, text });
  }
  await app.core.command("draft.create", { projectId, draftId: "triage", org: "acme", license: "Apache-2.0" });
  // The clone still holding the project's environment, as one the
  // environment migration has not reached does (storage-24), its
  // requests changed on this computer.
  for (const file of ["spex.yaml", "spex.lock"]) {
    if (existsSync(join(app.projectDir, file))) copyFileSync(join(app.projectDir, file), join(clone, file));
  }
  appendFileSync(join(clone, "spex.yaml"), "# Local request note\n");
  // Save captures the paired code folder's actual remote. A direct edit
  // of project.json would be replaced by that capture before Sync.
  const hasOrigin = git(app.projectDir, "remote").split(/\r?\n/).includes("origin");
  git(app.projectDir, "remote", ...(hasOrigin ? ["set-url", "origin"] : ["add", "origin"]), "git@example.com:acme/demo-project.git");
  appendFileSync(join(clone, ".gitignore"), "# authored\n/scratch/\n");
  writeFileSync(join(clone, "notes.txt"), "a stray note\n");
  const state = await app.settleSync({ repository: projectId });
  if (state.sync.phase !== "choices") {
    throw new Error(`the arranged sync ended ${JSON.stringify(state.sync)}`);
  }
  expect(state.local.some((unit) => unit.kind === "code")).toBe(true);
}

test.describe("fit", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  test("space-43: project names and opening actions align above readable code captions", async ({ page, app }, testInfo) => {
    test.setTimeout(90_000);
    const key = app.projectId!;
    const plain = join(app.home, "plain-project");
    git(app.home, "init", "-q", plain);
    const plainKey = (await app.core.command("project.register", { path: plain })).id;
    git(app.projectDir, "remote", "add", "origin", "https://code.example/team/a-long-repository-name-20261104-with-more-words.git");
    await app.connectRecords();
    await app.firstSync();
    await open(page, app);
    await showRecords(page);
    const title = page.getByTestId(`records-repo-${key}`);
    const state = page.getByTestId(`records-row-state-${key}`);
    const code = page.getByTestId(`records-row-code-${key}`);
    await expect(code).toHaveText(/^Code: https:\/\/code\.example\/team\//);
    await expect(title).toHaveAttribute("title", "demo-project");
    await expect(page.getByTestId(`records-row-${plainKey}`).getByText(/^Code:/)).toHaveCount(0);

    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await setRail(page, true);
      await expect(code).toBeVisible();
      await expect(code.locator("svg, .sr-only")).toHaveCount(0);
      const nameBounds = (await title.boundingBox())!;
      const stateBounds = (await state.boundingBox())!;
      const codeBounds = (await code.boundingBox())!;
      // The line under the name opens with the row's state; the caption
      // follows on it.
      expect(Math.abs(nameBounds.x - stateBounds.x), `${theme}: the state aligns with its name`).toBeLessThanOrEqual(1);
      expect(codeBounds.y, `${theme}: the caption is below its name`).toBeGreaterThanOrEqual(nameBounds.y + nameBounds.height - 1);
      // The row with a code caption and its neighbor without one both
      // align their action with the name.
      for (const each of [key, plainKey]) {
        const rowTitle = page.getByTestId(`records-repo-${each}`);
        await rowTitle.scrollIntoViewIfNeeded();
        const titleBox = (await rowTitle.boundingBox())!;
        const actionBox = (await page.getByTestId(`records-row-open-${each}`).boundingBox())!;
        const titleCenter = titleBox.y + titleBox.height / 2;
        const actionCenter = actionBox.y + actionBox.height / 2;
        expect(Math.abs(titleCenter - actionCenter), `${theme}: ${each} aligns its name and action`).toBeLessThanOrEqual(1);
      }
      await title.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`row-alignment-${theme}-1280.png`) });
      await setRail(page, false);
      await page.setViewportSize({ width: 320, height: 400 });
      await expect(code).toBeHidden();
      const fit = await measure(page);
      expect({ overflow: fit.overflow, vertical: fit.vertical, overlap: fit.overlap }, `${theme}: the compact row fits`).toEqual({ overflow: [], vertical: [], overlap: [] });
      await page.screenshot({ path: testInfo.outputPath(`row-alignment-${theme}-320.png`) });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
  });

  test("space-43: records expand beneath their project and both gutters scroll the bounded Records content", async ({ page, app }, testInfo) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1600, height: 400 });
    await open(page, app);
    await setRail(page, true);
    await page.setViewportSize({ width: 1600, height: 400 });
    await showRecords(page);
    await openRepository(page, app.projectId!);
    const surface = page.getByTestId("records-surface");
    const records = page.getByTestId("records-repository");
    const attachment = await records.evaluate((panel) => {
      const row = panel.parentElement!;
      const summary = panel.previousElementSibling!;
      return {
        owner: row.getAttribute("data-testid"),
        endsRow: row.lastElementChild === panel,
        gap: panel.getBoundingClientRect().top - summary.getBoundingClientRect().bottom,
      };
    });
    expect(attachment.owner).toBe(`records-row-${app.projectId!}`);
    expect(attachment.endsRow).toBe(true);
    expect(attachment.gap, "records follow their row").toBeGreaterThanOrEqual(0);
    expect(attachment.gap, "records stay attached to their row").toBeLessThanOrEqual(8);
    await expect(records).toHaveCount(1);
    await expect(records.getByTestId("records-repository-close")).toBeInViewport();
    await expectSurfaceGuttersToScroll(page, surface, surface.getByTestId("records-content"));

    for (const language of ["en", "zh"] as const) {
      await surfaceEntry(page, "Settings").click();
      await page.getByTestId("language-select").selectOption(language);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await surfaceEntry(page, "Records").click();
      await openRepository(page, app.projectId!);
      for (const theme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: theme });
        for (const width of [1600, 320]) {
          await setRail(page, width === 1600);
          await page.setViewportSize({ width, height: TALL });
          await records.getByTestId("records-repository-close").scrollIntoViewIfNeeded();
          const fit = await measure(page);
          expect({ overflow: fit.overflow, vertical: fit.vertical, overlap: fit.overlap }, `${language}/${theme} at ${width}px`).toEqual({ overflow: [], vertical: [], overlap: [] });
          await page.screenshot({ path: testInfo.outputPath(`records-context-${language}-${theme}-${width}.png`) });
        }
      }
    }
  });

  test("space-43: personal projects and the Sync and Explore tabs fit at every width, in both sidebar states", async ({
    page,
    app,
  }) => {
    test.setTimeout(300_000);
    await arrangeChoices(app);
    const projectKey = app.projectId!;
    await page.setViewportSize({ width: 1280, height: TALL });
    await open(page, app);
    await showRecords(page);
    await openRepository(page, projectKey);
    const tab = page.getByTestId("records-sync-tab");
    await expect(tab.getByTestId("records-picker")).toBeVisible();
    // Every kind of change to send stands listed (space-7).
    const local = tab.getByTestId("records-local-list");
    for (const kind of ["Sessions", "Intents", "Authoring", "Packages", "Code", "Sync rules", "Other"]) {
      await expect(local.getByRole("heading", { name: kind, exact: true })).toBeVisible();
    }
    // A diff open in the picker, so the diff canvas is measured too.
    const settingsGroup = tab.getByRole("radiogroup", { name: "Settings changed" });
    await settingsGroup.getByRole("button", { name: "View diff" }).first().click();
    await expect(tab.getByTestId("records-diff-mine-config/playbook.config.yaml")).toContainText("Changes on this computer");

    const defects: string[] = [];
    const containers = [
      '[data-testid="records-connected"]',
      '[data-testid="records-connected"] > div',
      '[data-testid="records-elsewhere"]',
      '[data-testid^="records-row-"]',
      '[data-testid^="records-unit-"]',
      '[data-testid="records-picker"]',
      '[role="radiogroup"]',
      '[data-testid="records-repository"] > div',
    ];
    const views: { name: string; show: () => Promise<void>; ready: () => Promise<void> }[] = [
      {
        name: "Sync",
        show: () => page.getByTestId("records-tab-sync").click(),
        ready: async () => {
          await expect(tab.getByTestId("records-picker")).toBeVisible();
          await expect(page.getByTestId(`records-repo-${projectKey}`)).toBeVisible();
        },
      },
      {
        name: "Explore",
        show: async () => {
          await page.getByTestId("records-tab-explore").click();
          const tree = page.getByRole("tree", { name: "Files in demo-project" });
          await tree.getByTestId("records-node-sessions").click();
          await tree.getByTestId(`records-node-session:${app.sessionId}`).click();
          await tree.getByTestId(`records-node-sessions/${app.sessionId}.json`).click();
          await expect(page.getByTestId("records-preview-text")).toContainText('"sessionId"');
          const privacy = page.getByTestId("records-privacy-toggle");
          if ((await privacy.getAttribute("aria-expanded")) !== "true") await privacy.click();
        },
        ready: async () => {
          await expect(page.getByRole("tree", { name: "Files in demo-project" })).toBeVisible();
          await expect(page.getByTestId("records-preview-text")).toBeVisible();
        },
      },
    ];
    for (const view of views) {
      await page.setViewportSize({ width: 1280, height: TALL });
      await view.show();
      for (const railOpen of [false, true]) {
        await setRail(page, railOpen);
        let reference: string[] | undefined;
        for (const width of WIDTHS) {
          if (railOpen && width < OPEN_RAIL_MIN_WIDTH) continue;
          for (const height of HEIGHTS) {
            await page.setViewportSize({ width, height });
            await view.ready();
            const where = `Records ${view.name} · sidebar ${railOpen ? "open" : "collapsed"} · ${width}×${height}`;
            const attachment = await page.getByTestId("records-repository").evaluate((panel) => ({
              owner: panel.parentElement?.getAttribute("data-testid"),
              endsRow: panel.parentElement?.lastElementChild === panel,
              gap: panel.getBoundingClientRect().top - panel.previousElementSibling!.getBoundingClientRect().bottom,
              endInsideRow: panel.lastElementChild!.getBoundingClientRect().bottom <= panel.parentElement!.getBoundingClientRect().bottom + 1,
            }));
            expect(attachment.owner, where).toBe(`records-row-${projectKey}`);
            expect(attachment.endsRow, where).toBe(true);
            expect(attachment.gap, `${where}: records follow their row`).toBeGreaterThanOrEqual(0);
            expect(attachment.gap, `${where}: records stay attached to their row`).toBeLessThanOrEqual(8);
            expect(attachment.endInsideRow, `${where}: the owning row contains the whole panel`).toBe(true);
            if (view.name === "Explore") {
              const panesInside = await page.getByTestId("records-preview").evaluate((preview) => {
                const split = preview.parentElement!;
                const bounds = split.getBoundingClientRect();
                return [split.firstElementChild!, preview].every((pane) => {
                  const box = pane.getBoundingClientRect();
                  return box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
                });
              });
              expect(panesInside, `${where}: the tree and preview stay inside their shared viewport`).toBe(true);
            }
            const found = await measure(page, containers);
            record(where, found, defects);
            reference = compareNames(where, found, reference, defects);
          }
        }
      }
    }
    expect(defects, defects.join("\n")).toEqual([]);

    // The narrow preview keeps its wrapped header and the full file in
    // one native scroll viewport, including in a short window.
    await setRail(page, false);
    await page.setViewportSize({ width: 320, height: 400 });
    const preview = page.getByTestId("records-preview");
    await preview.scrollIntoViewIfNeeded();
    await preview.evaluate((element) => { element.scrollTop = 0; });
    expect(await preview.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0);
    const box = (await preview.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // A session's manifest file can run past one turn of the wheel at
    // this width, so the wheel turns until each end is reached.
    await expect.poll(async () => {
      await page.mouse.wheel(0, 10_000);
      return preview.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);
    }, "the preview's file end is reachable").toBeLessThanOrEqual(1);
    await expect.poll(async () => {
      await page.mouse.wheel(0, -10_000);
      return preview.evaluate((element) => element.scrollTop);
    }, "the preview header is reachable again").toBe(0);
  });
});

test.describe("accessibility", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  for (const theme of ["light", "dark"] as const) {
    test(`space-44: no serious or critical violation with the picker standing (${theme})`, async ({
      page,
      app,
    }) => {
      test.setTimeout(120_000);
      await arrangeChoices(app);
      const projectKey = app.projectId!;
      await page.emulateMedia({ colorScheme: theme });
      await open(page, app);
      await showRecords(page);
      const scan = async (where: string): Promise<string[]> => {
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        return results.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map(
            (v) =>
              `${where}: [${v.impact}] ${v.id} — ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? "" : "s"}; e.g. ${v.nodes[0]?.target.join(" ")} :: ${v.nodes[0]?.html.slice(0, 160)})`,
          );
      };
      const found: string[] = [];

      await expect(page.getByTestId(`records-row-${projectKey}`)).toBeVisible();
      await expect(page.getByRole("button", { name: "demo-project", exact: true })).toHaveAttribute("aria-expanded", "false");
      found.push(...(await scan("Records · list")));
      await openRepository(page, projectKey);

      // The picker's radio groups and the tabs are named (space-17).
      const tab = page.getByTestId("records-sync-tab");
      await expect(tab.getByTestId("records-picker")).toBeVisible();
      await expect(tab.getByRole("radiogroup", { name: SESSION_TITLE })).toBeVisible();
      await expect(tab.getByRole("radiogroup", { name: "Settings changed" })).toBeVisible();
      await expect(page.getByRole("tablist", { name: "Views of demo-project" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Sync" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tab", { name: "Explore" })).toBeVisible();
      found.push(...(await scan("Records · Sync")));

      // The tree is named (space-23).
      await page.getByTestId("records-tab-explore").click();
      const tree = page.getByRole("tree", { name: "Files in demo-project" });
      await expect(tree).toBeVisible();
      await tree.getByTestId("records-node-sessions").click();
      await tree.getByTestId(`records-node-session:${app.sessionId}`).click();
      await tree.getByTestId(`records-node-sessions/${app.sessionId}.json`).click();
      await expect(page.getByTestId("records-preview-text")).toBeVisible();
      found.push(...(await scan("Records · Explore")));

      expect(found, found.join("\n")).toEqual([]);
    });
  }
});
