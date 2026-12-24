// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Connecting the records repository (DR-275): what the page refuses,
// what it asks first, a change of repository, and the whole of it by
// keyboard.

import type { Page } from "@playwright/test";
import { renameSync } from "node:fs";
import { join } from "node:path";
import { SESSION_TITLE, expect, git, open, ownKey, runTurn, test } from "../src/harness";
import {
  BRANCH, actOf, branchesOf, filesOn, firstSyncThroughPage, phraseOf, showRecords,
} from "../src/records";

/** An empty bare repository beside the arranged one. */
function bareAt(beside: string, name: string): string {
  const bare = join(beside, "..", name);
  git(join(beside, ".."), "init", "-q", "--bare", bare);
  return bare;
}

const address = (page: Page) => page.getByTestId("records-address");

/** Try an address and read the refusal, the address kept and focused. */
async function refusedWith(page: Page, url: string, message: string | RegExp): Promise<void> {
  await address(page).fill(url);
  await page.keyboard.press("Enter");
  const refusal = page.getByTestId("records-connect-refused");
  await expect(refusal.getByRole("alert")).toHaveText(message, { timeout: 30_000 });
  await expect(address(page)).toHaveValue(url);
  await expect(address(page)).toBeFocused();
  await expect(address(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("records-not-connected")).toBeVisible();
}

test.describe("refusals", () => {
  test.use({ appOptions: { records: "bare", project: true, codeRemote: true } });

  test("space-164: an unsafe address, a project's code and a repository out of reach are refused in place, nothing connected", async ({ page, app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: app.origin });
    await open(page, app);
    await showRecords(page);
    const card = page.getByTestId("records-not-connected");
    await expect(card).toContainText("Create an empty private repository first");
    await expect(card).toContainText("Everyone with access to this repository can read every conversation.");
    await expect(page.getByTestId("records-connect-submit")).toBeDisabled();

    await refusedWith(page, "http://git.example.test/me/records.git", "http:// sends your records unprotected — use the https:// or SSH address");
    await refusedWith(page, "git://git.example.test/me/records.git", "git:// sends your records unprotected — use the https:// or SSH address");
    await refusedWith(page, "https://me:s3cret-token@git.example.test/me/records.git", /^No credential in the URL/);
    await expect(page.getByTestId("records-connect-refused")).not.toContainText("s3cret-token");
    await refusedWith(page, "my records", /malformed/);
    await refusedWith(page, "records.git", "The address is malformed: use https://, ssh://, git@host:path or an absolute local path");
    await refusedWith(page, app.codeOrigin!, "This repository holds the code of demo-project — create one for your records alone");

    // Out of reach: one command to run, which copies.
    const nowhere = join(app.home, "nowhere.git");
    await refusedWith(page, nowhere, /\S/);
    const refusal = page.getByTestId("records-connect-refused");
    await expect(refusal.getByTestId("records-connect-refused-command")).toHaveText(`git ls-remote ${nowhere}`);
    await refusal.getByRole("button", { name: "Copy command" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`git ls-remote ${nowhere}`);
    await expect(page.getByTestId("records-live")).toHaveText(`Copied git ls-remote ${nowhere}`);

    // Another address clears the refusal; no row offers a sync yet.
    await address(page).fill(app.recordsUrl!);
    await expect(refusal).toHaveCount(0);
    await expect(actOf(page, app.projectId!)).toHaveCount(0);
    expect((await app.core.command("records.get", {})).repository).toBeNull();
    expect(branchesOf(app.recordsUrl!)).toEqual([]);
  });
});

test.describe("a public repository", () => {
  test.use({ appOptions: { records: "bare", publicRecords: true } });

  test("space-164: a repository anyone can read is refused, and nothing is sent to it", async ({ page, app }) => {
    await open(page, app);
    await showRecords(page);
    await refusedWith(page, app.recordsUrl!, "Anyone can read this repository — make it private, then Connect");
    expect(branchesOf(app.recordsUrl!)).toEqual([]);
  });
});

test.describe("what is asked first", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  test("space-164: another's branches and a change of repository are confirmed first; disconnecting deletes nothing", async ({ page, app }) => {
    test.setTimeout(120_000);
    const key = app.projectId!;
    const session = await app.core.command("session.create", { projectId: key });
    await runTurn(app, session.id, SESSION_TITLE);
    const first = app.recordsUrl!;
    git(app.projectDir, "push", "-q", first, "HEAD:refs/heads/main", "HEAD:refs/heads/release");
    const others = git(first, "for-each-ref", "refs/heads");
    await open(page, app);
    await showRecords(page);

    // Someone else's branches: Cancel is the safe default, and gives the
    // address back.
    const confirm = page.getByTestId("records-confirm");
    await address(page).fill(first);
    await page.getByTestId("records-connect-submit").click();
    await expect(confirm).toContainText("This repository already holds other branches: main, release. Spex leaves them alone.");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(address(page)).toBeFocused();
    await expect(address(page)).toHaveValue(first);
    expect(git(first, "for-each-ref", "refs/heads")).toBe(others);
    await page.keyboard.press("Enter");
    await confirm.getByRole("button", { name: "Use it" }).click();
    await expect(page.getByTestId("records-url")).toHaveText(first, { timeout: 30_000 });
    await expect(phraseOf(page, ownKey(app.dataDir))).toHaveText("Synced just now", { timeout: 30_000 });
    await firstSyncThroughPage(page, key);
    expect(branchesOf(first)).toEqual(["main", BRANCH, "release", "spex"]);
    expect(git(first, "for-each-ref", "refs/heads/main", "refs/heads/release")).toBe(others);
    const sent = git(first, "for-each-ref", "refs/heads");

    // A change of repository says what goes there, then sends it.
    const second = bareAt(first, "second.git");
    await page.getByTestId("records-change").click();
    await expect(address(page)).toBeFocused();
    await expect(address(page)).toHaveValue(first);
    await page.keyboard.press("Escape");
    await expect(address(page)).toHaveCount(0);
    await expect(page.getByTestId("records-change")).toBeFocused();
    await page.keyboard.press("Enter");
    await address(page).fill(second);
    await page.keyboard.press("Enter");
    await expect(confirm).toContainText("Your global records and 1 synced project will be sent to it.");
    await confirm.getByRole("button", { name: "Use it" }).click();
    await expect(page.getByTestId("records-url")).toHaveText(second, { timeout: 30_000 });
    await expect.poll(() => branchesOf(second), { timeout: 30_000 }).toEqual([BRANCH, "spex"]);
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    expect(filesOn(second)).toContain(`sessions/${session.id}.json`);
    expect(git(first, "for-each-ref", "refs/heads"), "the former repository stays as it was").toBe(sent);

    // Out of reach, Refresh says so and what to run; back, it clears.
    renameSync(second, `${second}.away`);
    await page.getByTestId("records-refresh").click();
    const failed = page.getByTestId("records-check-failed");
    await expect(failed.getByTestId("records-check-failed-command")).toHaveText(`git ls-remote ${second}`, { timeout: 30_000 });
    renameSync(`${second}.away`, second);
    await page.getByTestId("records-refresh").click();
    await expect(failed).toHaveCount(0, { timeout: 30_000 });

    // Disconnecting keeps both copies.
    const kept = git(second, "for-each-ref", "refs/heads");
    await page.getByTestId("records-disconnect").click();
    const ask = page.getByTestId("records-connected");
    await expect(ask).toContainText("Stop syncing? Nothing is deleted here or in the repository");
    await expect(page.getByTestId("records-disconnect-keep")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("records-disconnect")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.getByTestId("records-disconnect-confirm").click();
    await expect(page.getByTestId("records-not-connected")).toBeVisible();
    await expect(phraseOf(page, key)).toHaveCount(0);
    expect(git(second, "for-each-ref", "refs/heads")).toBe(kept);
    await expect(page.getByTestId(`sidebar-session-${session.id}`)).toBeVisible();

    // The same repository again: the project still has its branch, so it
    // is asked for, and nothing is lost.
    await address(page).fill(second);
    await page.keyboard.press("Enter");
    await expect(confirm).toContainText("Your global records and 1 synced project will be sent to it.");
    await confirm.getByRole("button", { name: "Use it" }).click();
    await expect(page.getByTestId("records-url")).toHaveText(second, { timeout: 30_000 });
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
  });
});

test.describe("keyboard", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  test("space-165: connect, a first sync, its panel and Stop syncing by keyboard alone, the focus never lost", async ({ page, app }) => {
    test.setTimeout(90_000);
    const key = app.projectId!;
    const session = await app.core.command("session.create", { projectId: key });
    await runTurn(app, session.id, SESSION_TITLE);
    await open(page, app);
    await showRecords(page);
    const inside = () => page.getByTestId("records-surface").evaluate((surface) => surface.contains(document.activeElement));
    /** Tab until the control is reached, as a reader would. */
    const tabTo = async (testId: string, back = false): Promise<void> => {
      for (let step = 0; step < 40; step += 1) {
        if (await page.evaluate((id) => document.activeElement?.getAttribute("data-testid") === id, testId)) return;
        await page.keyboard.press(back ? "Shift+Tab" : "Tab");
      }
      throw new Error(`${testId} is not reached by Tab`);
    };

    await tabTo("records-address");
    await page.keyboard.type(app.recordsUrl!);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("records-url")).toHaveText(app.recordsUrl!, { timeout: 30_000 });
    await expect(page.getByTestId("records-live")).toHaveText(/\S/);
    await expect(phraseOf(page, ownKey(app.dataDir))).toHaveText("Synced just now", { timeout: 30_000 });
    await expect.poll(inside, "connecting keeps the focus on the surface").toBe(true);

    // The branch is the reader's to change; Escape gives the row back.
    await tabTo(`records-row-act-${key}`);
    await page.keyboard.press("Enter");
    const branch = page.getByTestId("records-branch-name");
    await expect(branch).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(actOf(page, key)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(branch).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("project/bad..name");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("records-first-refused").getByRole("alert")).toBeVisible();
    await expect(branch).toBeFocused();
    await expect(branch).toHaveValue("project/bad..name");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("project/演示");
    await page.keyboard.press("Enter");
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    await expect.poll(inside, "the first sync keeps the focus on the surface").toBe(true);
    expect(branchesOf(app.recordsUrl!).filter((name) => name !== "spex")).toEqual(["project/演示"]);

    // The row's panel takes the focus and gives it back; its tabs move
    // with the arrows.
    await tabTo(`records-repo-${key}`, true);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("records-repository")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("records-tab-sync")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("records-tab-explore")).toBeFocused();
    await expect(page.getByRole("tree", { name: "Files in demo-project" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("records-repository")).toHaveCount(0);
    await expect(page.getByTestId(`records-repo-${key}`)).toBeFocused();

    // Its menu stops the project's sync; both copies stay.
    await tabTo(`records-row-more-${key}`);
    await page.keyboard.press("Enter");
    const stop = page.getByTestId(`records-row-stop-${key}`);
    for (let step = 0; step < 5 && !(await stop.evaluate((entry) => entry === document.activeElement)); step += 1) await page.keyboard.press("ArrowDown");
    await expect(stop).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(phraseOf(page, key)).toHaveText("On this computer only");
    await expect.poll(inside, "the menu's act keeps the focus on the surface").toBe(true);
    expect(branchesOf(app.recordsUrl!)).toContain("project/演示");
  });
});
