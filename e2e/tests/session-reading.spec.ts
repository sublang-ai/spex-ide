// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { join } from "node:path";
import { mock } from "node:test";
import { seedDemoProject } from "@sublang/spex-core/testing";
import { pauseValidation } from "../../packages/core/dist/testing/session-reader.js";
import { expect, open, runTurn, test } from "../src/harness";

test.use({ appOptions: { project: true } });

test("run-view-217: a conversation arriving during startup leaves the reader in place", async ({ page, app }) => {
  // The core reads repositories in key order, demo-project before later-project.
  const path = join(app.projectDir, "..", "later-project");
  seedDemoProject(path);
  const later = await app.core.command("project.register", { path });
  const ready = await app.core.command("session.create", { projectId: app.projectId! });
  await runTurn(app, ready.id, "Check the login form");
  const pending = await app.core.command("session.create", { projectId: later.id });
  await runTurn(app, pending.id, "Review the expiry tests");
  await app.stop();

  const cleanup: (() => void)[] = [];
  const gate = pauseValidation({ mock, after: (release) => cleanup.push(release) }, pending.id, "before");
  try {
    await app.start();
    await gate.reached;
    await open(page, app);

    const laterProject = page.getByTestId(`sidebar-project-${later.id}`);
    const readyProject = page.getByTestId(`sidebar-project-${app.projectId}`);
    await laterProject.click();
    await expect(laterProject).toHaveAttribute("aria-selected", "true");
    await readyProject.click();
    await expect(readyProject).toHaveAttribute("aria-selected", "true");
    for (const row of [laterProject, readyProject]) {
      if (await row.getAttribute("aria-expanded") === "false") {
        await row.getByRole("button", { name: /^Show sessions in/ }).click();
      }
    }

    const tree = page.getByRole("tree", { name: "Projects and sessions" });
    const reading = tree.getByText("Reading sessions…", { exact: true });
    const arriving = page.getByTestId(`sidebar-session-${pending.id}`);
    const available = page.getByTestId(`sidebar-session-${ready.id}`);
    await available.click();
    await expect(page.getByTestId("captain-pane")).toContainText("Check the login form");
    const draft = page.getByTestId("boss-composer");
    await draft.fill("Keep this draft");
    await expect(draft).toBeFocused();
    await expect(reading).toBeVisible();
    await expect(arriving).toHaveCount(0);

    gate.release();
    await expect(arriving).toContainText("Review the expiry tests");
    await expect(arriving).toBeVisible();
    await expect(reading).toHaveCount(0);
    await expect(readyProject).toHaveAttribute("aria-selected", "true");
    await expect(available).toHaveAttribute("aria-selected", "true");
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("Keep this draft");
  } finally {
    for (const release of cleanup) release();
    mock.restoreAll();
  }
});
