// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import AxeBuilder from "@axe-core/playwright";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  LOCAL_PROJECT_CONFIG, PEER_PROJECT_CONFIG, SESSION_TITLE, arrangeRecordsPeer, clonePath, expect, git,
  open, openTranslated, ownKey, repositoryOf, runTurn, surfaceEntry, test, type App,
} from "../src/harness";
import { BRANCH, actOf, branchesOf, openRepository, phraseOf, showRecords } from "../src/records";
import {
  HEIGHTS, OPEN_RAIL_MIN_WIDTH, SHORT, TALL, WIDTHS, compareNames,
  expectSurfaceGuttersToScroll, measure, record, setRail,
} from "../src/fit";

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

/** The narrowest pane: a 320px window beside the collapsed sidebar
 * leaves the surface no more than its 280px floor (DR-041). */
const PANE_FLOOR = 280;

for (const locale of ["en-US", "zh-CN"]) {
  test.describe(`fit of what waits for the reader (${locale})`, () => {
    test.use({ locale, appOptions: { records: "bare", project: true } });

    test(`space-43: every form, question and stop fits the narrowest pane and a wide one (${locale})`, async ({ page, app }, testInfo) => {
      test.setTimeout(180_000);
      const key = app.projectId!;
      const bare = app.recordsUrl!;
      const zh = locale === "zh-CN";
      if (zh) await app.core.command("language.set", { language: "zh" });
      const session = await app.core.command("session.create", { projectId: key });
      await runTurn(app, session.id, "Fix the login redirect that loses its return address when a session expires");
      const containers = [
        '[data-testid="records-connect"] > div',
        '[data-testid="records-confirm"] > span',
        '[data-testid="records-connected"] > div',
        '[data-testid^="records-row-"] > div',
        '[data-testid^="records-elsewhere-"] > div',
        '[data-testid^="records-first-"] > div',
        '[data-testid="records-sync-tab"] > div',
      ];
      const defects: string[] = [];
      const look = async (state: string): Promise<void> => {
        for (const [width, height] of [[320, TALL], [320, SHORT], [1280, TALL]] as const) {
          await page.setViewportSize({ width, height });
          if (width === 320) {
            const box = (await page.getByTestId("records-surface").boundingBox())!;
            expect(box.width, "the pane is at its floor").toBeLessThanOrEqual(PANE_FLOOR);
          }
          record(`${state} · ${width}×${height}`, await measure(page, containers), defects);
          // A field holds a readable part of a path or a branch, and a
          // row's menu stays beside its act.
          defects.push(...await page.getByTestId("records-surface").evaluate((surface, at) => {
            const found: string[] = [];
            for (const field of surface.querySelectorAll<HTMLElement>("input:not([type=radio]), select")) {
              const { width } = field.getBoundingClientRect();
              if (width < 120) found.push(`${at}: ${field.dataset.testid} is ${Math.round(width)}px wide`);
            }
            for (const act of surface.querySelectorAll<HTMLElement>('[data-testid^="records-row-act-"]')) {
              const more = act.parentElement!.querySelector<HTMLElement>('[data-testid^="records-row-more-"]')!;
              const [one, two] = [act.getBoundingClientRect(), more.getBoundingClientRect()];
              if (two.top >= one.bottom) found.push(`${at}: ${more.dataset.testid} stands below ${act.textContent}`);
            }
            return found;
          }, `${state} · ${width}×${height}`));
        }
        await page.setViewportSize({ width: 320, height: TALL });
        await page.screenshot({ path: testInfo.outputPath(`${state.replaceAll(" ", "-")}-${locale}.png`) });
        await page.setViewportSize({ width: 1280, height: TALL });
      };

      await openTranslated(page, app);
      await setRail(page, false);
      await surfaceEntry(page, "Records").click();
      await expect(page.getByTestId("records-surface")).toHaveAttribute("aria-label", zh ? "记录" : "Records");
      await expect(page.getByTestId("records-not-connected")).toContainText(zh
        ? "能访问此仓库的人都能读到每一段会话。" : "Everyone with access to this repository can read every conversation.");
      await look("not connected");

      const address = page.getByTestId("records-address");
      await address.fill(join(app.home, "a-long-folder-name-that-goes-on", "nowhere.git"));
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("records-connect-refused-command")).toBeVisible({ timeout: 30_000 });
      await look("refused");

      // Branches of someone else's, long names and other scripts.
      git(app.projectDir, "push", "-q", bare, ...["main", "feature/a-branch-whose-name-goes-on-and-on-20261224", "发布", "work"].map((name) => `HEAD:refs/heads/${name}`));
      await address.fill(bare);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("records-confirm")).toBeVisible({ timeout: 30_000 });
      await look("asked first");
      await page.getByTestId("records-connect-confirm").click();
      await expect(page.getByTestId("records-url")).toHaveText(bare, { timeout: 30_000 });
      await expect(phraseOf(page, ownKey(app.dataDir))).toHaveAttribute("data-tone", "idle", { timeout: 30_000 });
      await expect(page.getByTestId("records-sync-all")).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId("records-change").click();
      await look("change");
      await page.getByTestId("records-connect-cancel").click();
      await page.getByTestId("records-disconnect").click();
      await look("disconnect");
      await page.getByTestId("records-disconnect-keep").click();

      // A first sync beside projects this computer lacks.
      for (const name of ["project/a-project-named-at-some-length-by-its-author", "project/演示项目"]) {
        git(app.projectDir, "push", "-q", bare, `HEAD:refs/heads/${name}`);
      }
      await page.getByTestId("records-refresh").click();
      const elsewhere = page.getByTestId("records-elsewhere-project/演示项目");
      await expect(elsewhere).toBeVisible({ timeout: 30_000 });
      await elsewhere.getByRole("button").click();
      await expect(page.getByTestId("records-open-project/演示项目-path")).toBeFocused();
      await actOf(page, key).click();
      const form = page.getByTestId(`records-first-${key}`);
      await expect(form.getByRole("radiogroup")).toBeVisible();
      await look("first sync");
      await form.getByTestId("records-branch-existing").check();
      await look("first sync with a branch there");
      await form.getByTestId("records-branch-new").check();
      await form.getByTestId("records-first-sync").click();
      await expect(form).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(() => branchesOf(bare), { timeout: 30_000 }).toContain(BRANCH);
      await openRepository(page, key);

      /** Sync from the opened row until its state is the one named. */
      const settle = async (phase: string): Promise<void> => {
        const state = await app.settleSync();
        expect(state.sync.phase, JSON.stringify(state.sync)).toBe(phase);
      };
      await expect.poll(async () => repositoryOf(await app.core.command("records.get", {}), key).sync.phase, { timeout: 30_000 }).toBe("done");

      // Both sides changed the settings.
      await app.peerPush(BRANCH, (dir) => {
        mkdirSync(join(dir, "config"), { recursive: true });
        writeFileSync(join(dir, "config", "playbook.config.yaml"), PEER_PROJECT_CONFIG);
      });
      app.writeProjectConfig(LOCAL_PROJECT_CONFIG);
      await settle("choices");
      const picker = page.getByTestId("records-picker");
      await expect(picker).toBeVisible();
      await picker.getByTestId("records-all-remote").click();
      await picker.getByTestId("records-apply").click();
      await look("choice");
      await page.getByTestId("records-apply-confirm").click();
      await expect(picker).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(async () => repositoryOf(await app.core.command("records.get", {}), key).sync.phase, { timeout: 30_000 }).toBe("done");

      // Too large to send.
      const large = join(clonePath(app.dataDir, key), "a-recording-with-a-long-name-of-the-whole-talk.bin");
      writeFileSync(large, "");
      truncateSync(large, 60 * 1024 * 1024);
      await settle("done");
      await expect(page.getByTestId("records-too-large")).toBeVisible();
      await look("too large");
      rmSync(large);

      // The branch replaced by records begun apart.
      const tip = git(bare, "rev-parse", BRANCH);
      git(bare, "update-ref", `refs/heads/${BRANCH}`, git(bare, "commit-tree", `${tip}^{tree}`, "-m", "Begun apart"));
      await settle("unrelated");
      await page.getByTestId("records-combine").click();
      await look("started separately");

      // The branch gone.
      git(bare, "update-ref", "-d", `refs/heads/${BRANCH}`);
      await settle("removed");
      await expect(page.getByTestId("records-removed")).toBeVisible();
      await look("removed");
      await page.getByTestId("records-push-again").click();
      await expect(page.getByTestId("records-removed")).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(async () => repositoryOf(await app.core.command("records.get", {}), key).sync.phase, { timeout: 30_000 }).toBe("done");

      // The repository out of reach: the stop, and the last Refresh's.
      renameSync(bare, `${bare}.away`);
      await settle("stopped");
      await expect(page.getByTestId("records-stopped-command")).toBeVisible();
      await page.getByTestId("records-refresh").click();
      await expect(page.getByTestId("records-check-failed")).toBeVisible({ timeout: 30_000 });
      await look("stopped");
      expect(defects, defects.join("\n")).toEqual([]);
    });
  });
}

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
