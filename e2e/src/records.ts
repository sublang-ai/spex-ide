// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Records surface as the reader works it (DR-275), shared by the
// records journeys: its rows, their one phrase and one act, and the
// form that connects the repository.

import type { Locator, Page } from "@playwright/test";

import { expect, git, nav, type App } from "./harness";

/** The branch the demo project's name suggests. */
export const BRANCH = "project/demo-project";

export async function showRecords(page: Page): Promise<void> {
  await nav(page, "Records").click();
  await expect(page.getByTestId("records-projects")).toBeVisible();
}

/** Open a row's panel, if it is not open. */
export async function openRepository(page: Page, key: string): Promise<void> {
  const name = page.getByTestId(`records-repo-${key}`);
  await expect(name).toBeVisible();
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  await expect(page.getByTestId("records-repository")).toBeVisible();
}

export const phraseOf = (page: Page, key: string): Locator => page.getByTestId(`records-row-state-${key}`);
export const actOf = (page: Page, key: string): Locator => page.getByTestId(`records-row-act-${key}`);

export async function rowAct(page: Page, key: string, action: "sync" | "explore" | "stop"): Promise<void> {
  await page.getByTestId(`records-row-more-${key}`).click();
  await page.getByTestId(`records-row-${action}-${key}`).click();
}

/** Sync from the row, whichever control offers it. */
export async function rowSync(page: Page, key: string): Promise<void> {
  const act = actOf(page, key);
  if ((await act.count()) > 0) await act.click();
  else await rowAct(page, key, "sync");
}

/** Enter the repository's address in the page. */
export async function connectThroughPage(page: Page, app: App): Promise<void> {
  await page.getByTestId("records-address").fill(app.recordsUrl!);
  await page.getByTestId("records-connect-submit").click();
  await expect(page.getByTestId("records-url")).toHaveText(app.recordsUrl!, { timeout: 30_000 });
}

/** A project's first sync, its branch taken as suggested. */
export async function firstSyncThroughPage(page: Page, key: string): Promise<void> {
  await actOf(page, key).click();
  await page.getByTestId("records-first-sync").click();
  await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
}

/** The branches a bare repository holds. */
export const branchesOf = (bare: string): string[] =>
  git(bare, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").filter(Boolean);

/** The files on a branch of the records repository. */
export const filesOn = (bare: string, branch = BRANCH): string[] =>
  git(bare, "ls-tree", "-r", "--name-only", branch).split("\n").filter(Boolean);
