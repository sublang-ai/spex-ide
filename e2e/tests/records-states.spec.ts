// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What a sync leaves to the reader (DR-275): a deletion a quiet sync
// found, a record too large to send, a repository that refuses one, and
// a project two computers began apart — all over a real core and a
// local bare repository.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  SESSION_TITLE, clonePath, expect, git, nav, open, ownKey, runTurn, startApp, surfaceEntry, test,
} from "../src/harness";
import {
  BRANCH, actOf, connectThroughPage, filesOn, firstSyncThroughPage, openRepository, phraseOf, rowSync, showRecords,
} from "../src/records";

const RETIRED = "Retire the legacy sessions";

test.describe("deletions", () => {
  test.use({ appOptions: { records: "bare", project: true, recordsQuietMs: 300 } });

  test("space-166: a deletion made elsewhere waits for the reader's own Sync; one made here goes with it", async ({ page, app }) => {
    test.setTimeout(120_000);
    const key = app.projectId!;
    const kept = await app.core.command("session.create", { projectId: key });
    await runTurn(app, kept.id, SESSION_TITLE);
    const retired = await app.core.command("session.create", { projectId: key });
    await runTurn(app, retired.id, RETIRED);
    await open(page, app);
    await showRecords(page);
    await connectThroughPage(page, app);
    await firstSyncThroughPage(page, key);
    const clone = clonePath(app.dataDir, key);
    const held = `sessions/${retired.id}.json`;
    expect(filesOn(app.recordsUrl!)).toContain(held);

    // Both stand open in tabs.
    await page.getByTestId(`sidebar-session-${kept.id}`).click();
    await page.getByTestId(`sidebar-session-${retired.id}`).click();
    const retiredTab = page.getByRole("tab", { name: new RegExp(RETIRED) });
    await expect(retiredTab).toHaveAttribute("aria-selected", "true");
    await showRecords(page);

    // Another computer deletes one session and queues an intent; a turn
    // here brings a quiet sync, which applies neither.
    const tip = await app.peerPush(BRANCH, (dir) => {
      for (const name of readdirSync(join(dir, "sessions"))) {
        if (name.startsWith(retired.id)) rmSync(join(dir, "sessions", name), { recursive: true });
      }
      mkdirSync(join(dir, "intents"), { recursive: true });
      const id = "0b6f4a34-6d0c-4d1e-8d43-4d0a5e4f7a11";
      writeFileSync(join(dir, "intents", `${id}.json`), JSON.stringify({ format: 1, id, text: "Queued elsewhere", createdAt: Date.now() }));
    });
    await runTurn(app, kept.id, "Look once more");
    await expect(phraseOf(page, key)).toHaveText("Deletions waiting", { timeout: 30_000 });
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records — waiting for you");
    await expect(actOf(page, key)).toHaveText("Details");
    await expect(page.getByTestId(`sidebar-session-${retired.id}`)).toBeVisible();
    expect(existsSync(join(clone, held)), "nothing is deleted here yet").toBe(true);
    expect(git(app.recordsUrl!, "rev-parse", BRANCH), "and nothing is sent").toBe(tip);

    // The panel names what would go, and Sync is what takes it.
    await actOf(page, key).click();
    const tab = page.getByTestId("records-sync-tab");
    const card = tab.getByTestId("records-deletions");
    await expect(card).toContainText("Records marked deleted below go from both sides");
    const row = tab.getByTestId("records-incoming-list").getByTestId(`records-unit-remote-sessions/${retired.id}`);
    await expect(row).toContainText(RETIRED);
    await expect(row).toContainText("deleted");
    await card.getByTestId("records-sync").click();
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    await expect(card).toHaveCount(0);
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records");
    await expect(page.getByTestId(`sidebar-session-${retired.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`sidebar-session-${kept.id}`)).toBeVisible();
    expect(existsSync(join(clone, held))).toBe(false);
    expect(git(app.recordsUrl!, "rev-parse", BRANCH)).toBe(git(clone, "rev-parse", "spex"));

    // Its tab closes with it.
    await nav(page, "Projects").click();
    await expect(page.getByRole("tab", { name: new RegExp(SESSION_TITLE) })).toBeVisible();
    await expect(retiredTab).toHaveCount(0);
    await showRecords(page);

    // Deleting a session here, in the sidebar, goes with the next Sync.
    const mine = page.getByTestId(`sidebar-session-${kept.id}`);
    await mine.hover();
    await page.getByTestId(`sidebar-delete-${kept.id}`).click();
    await page.getByTestId(`sidebar-delete-confirm-${kept.id}`).getByRole("button", { name: "Delete" }).click();
    await expect(mine).toHaveCount(0);
    await expect(phraseOf(page, key)).toHaveText("1 record to sync", { timeout: 15_000 });
    await rowSync(page, key);
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    expect(filesOn(app.recordsUrl!).filter((file) => file.startsWith("sessions/"))).toEqual([]);
  });
});

test.describe("size", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  test("space-166: a record too large stays here and is named, the rest synced; a repository's own size refusal is told with Retry", async ({ page, app }) => {
    test.setTimeout(120_000);
    const key = app.projectId!;
    const bare = app.recordsUrl!;
    const large = await app.core.command("session.create", { projectId: key });
    await runTurn(app, large.id, "Record the talk");
    const small = await app.core.command("session.create", { projectId: key });
    await runTurn(app, small.id, SESSION_TITLE);
    const assets = join(clonePath(app.dataDir, key), "sessions", `${large.id}.assets`);
    mkdirSync(assets, { recursive: true, mode: 0o700 });
    const talk = join(assets, "talk.bin");
    writeFileSync(talk, "", { mode: 0o600 });
    truncateSync(talk, 60 * 1024 * 1024);

    await open(page, app);
    await showRecords(page);
    await connectThroughPage(page, app);
    await actOf(page, key).click();
    await page.getByTestId("records-first-sync").click();
    await expect(phraseOf(page, key)).toHaveText("1 record too large to sync", { timeout: 30_000 });
    await expect(phraseOf(page, key)).toHaveAttribute("title", "Record the talk · 60 MB");
    expect(filesOn(bare)).toContain(`sessions/${small.id}.json`);
    expect(filesOn(bare).filter((file) => file.includes(large.id)), "no part of it is sent").toEqual([]);
    await actOf(page, key).click();
    const card = page.getByTestId("records-too-large");
    await expect(card).toContainText("They stay on this computer; everything else syncs");
    await expect(card.getByRole("listitem")).toHaveText(/^Record the talk\s*60 MB$/);
    // Too large is no question: nothing waits for the reader.
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records");

    // Smaller, it goes with the rest; Sync all takes every branch.
    rmSync(assets, { recursive: true });
    await page.getByTestId("records-sync-all").click();
    await expect(card).toHaveCount(0, { timeout: 30_000 });
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    expect(filesOn(bare)).toContain(`sessions/${large.id}.json`);

    // A repository with a smaller limit of its own.
    const hook = join(bare, "hooks", "pre-receive");
    mkdirSync(join(bare, "hooks"), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\necho 'You are attempting to check in one or more blobs which exceed the 10MiB limit' >&2\nexit 1\n", { mode: 0o755 });
    await runTurn(app, small.id, "Look once more");
    await expect(phraseOf(page, key)).toHaveText("1 record to sync", { timeout: 15_000 });
    await rowSync(page, key);
    const stopped = page.getByTestId("records-stopped");
    await expect(stopped).toContainText(/^Sending stopped — .*10MiB/, { timeout: 30_000 });
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records — waiting for you");
    rmSync(hook);
    await stopped.getByTestId("records-retry").click();
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    expect(git(bare, "rev-parse", BRANCH)).toBe(git(clonePath(app.dataDir, key), "rev-parse", "spex"));
  });
});

test.describe("begun apart", () => {
  test.use({ appOptions: { records: "bare", project: true } });

  test("space-166: a project both computers already had syncs with the branch already there, combined once the reader says so", async ({ page, app }) => {
    test.setTimeout(180_000);
    const key = app.projectId!;
    const mine = await app.core.command("session.create", { projectId: key });
    await runTurn(app, mine.id, SESSION_TITLE);
    await app.connectRecords();
    await app.firstSync();

    const second = await startApp({ records: { share: app.recordsUrl! }, project: true });
    try {
      const theirs = second.projectId!;
      const session = await second.core.command("session.create", { projectId: theirs });
      await runTurn(second, session.id, "Review the redirect");
      await open(page, second);
      await showRecords(page);
      await connectThroughPage(page, second);
      await expect(phraseOf(page, ownKey(second.dataDir))).toHaveText("Started separately", { timeout: 30_000 });
      const tip = git(app.recordsUrl!, "rev-parse", BRANCH);

      // The branch of the same name is chosen already; a new branch of
      // that name is refused, the branch there left as it is.
      await actOf(page, theirs).click();
      const form = page.getByTestId(`records-first-${theirs}`);
      const existing = form.getByTestId("records-branch-existing");
      await expect(existing).toBeChecked();
      await expect(form.getByTestId("records-branch-pick")).toHaveValue(BRANCH);
      await form.getByTestId("records-branch-new").check();
      await expect(form.getByTestId("records-branch-name")).toHaveValue(BRANCH);
      await form.getByTestId("records-first-sync").click();
      await expect(phraseOf(page, theirs)).toContainText(`The records repository has ${BRANCH} already`, { timeout: 30_000 });
      expect(git(app.recordsUrl!, "rev-parse", BRANCH)).toBe(tip);

      // The branch there: two histories, combined on the reader's word.
      await actOf(page, theirs).click();
      await expect(existing).toBeChecked();
      await form.getByTestId("records-first-sync").click();
      await expect(phraseOf(page, theirs)).toHaveText("Started separately", { timeout: 30_000 });
      expect(git(app.recordsUrl!, "rev-parse", BRANCH)).toBe(tip);
      await openRepository(page, theirs);
      const combine = page.getByTestId("records-unrelated");
      await combine.getByTestId("records-combine").click();
      await expect(combine.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Escape");
      await combine.getByTestId("records-combine").click();
      await page.getByTestId("records-combine-confirm").click();
      await expect(phraseOf(page, theirs)).toHaveText("Synced just now", { timeout: 30_000 });
      await expect(page.getByTestId(`sidebar-session-${session.id}`)).toBeVisible();
      await expect(page.getByTestId(`sidebar-session-${mine.id}`)).toBeVisible();
      expect(filesOn(app.recordsUrl!)).toEqual(expect.arrayContaining([`sessions/${mine.id}.json`, `sessions/${session.id}.json`]));

      // The first computer takes the combined records as any others.
      const state = await app.settleSync();
      expect(state.sync.phase).toBe("done");
      expect(readFileSync(join(clonePath(app.dataDir, key), "sessions", `${session.id}.json`), "utf8")).toContain(session.id);
    } finally {
      await second.close();
    }
  });
});
