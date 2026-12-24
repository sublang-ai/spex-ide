// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Records in the reader's Git repository (DR-275): the page over a real
// core and a local bare repository, on one computer and on two.

import type { Page } from "@playwright/test";
import { Home } from "@sublang/spex-core";
import { seedDemoProject } from "@sublang/spex-core/testing";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  LOCAL_PROJECT_CONFIG, LOCAL_TURN, PEER_PROJECT_CONFIG, PEER_TURN, SESSION_TITLE,
  arrangeRecordsPeer, clonePath, expect, git, nav, open, ownKey,
  repositoryOf, runTurn, startApp, surfaceEntry, test, type App,
} from "../src/harness";

const BRANCH = "project/demo-project";
const SETTINGS = "config/playbook.config.yaml";

async function showRecords(page: Page): Promise<void> {
  await nav(page, "Records").click();
  await expect(page.getByTestId("records-surface")).toBeVisible();
}

async function openRepository(page: Page, key: string): Promise<void> {
  const name = page.getByTestId(`records-repo-${key}`);
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  await expect(page.getByTestId("records-repository")).toBeVisible();
}

const phraseOf = (page: Page, key: string) => page.getByTestId(`records-row-state-${key}`);
const actOf = (page: Page, key: string) => page.getByTestId(`records-row-act-${key}`);

async function rowAct(page: Page, key: string, action: "sync" | "explore" | "stop"): Promise<void> {
  await page.getByTestId(`records-row-more-${key}`).click();
  await page.getByTestId(`records-row-${action}-${key}`).click();
}

/** Sync from the row, whichever control offers it. */
async function rowSync(page: Page, key: string): Promise<void> {
  const act = actOf(page, key);
  if ((await act.count()) > 0) await act.click();
  else await rowAct(page, key, "sync");
}

/** Enter the repository's address in the page. */
async function connectThroughPage(page: Page, app: App): Promise<void> {
  await page.getByTestId("records-address").fill(app.recordsUrl!);
  await page.getByTestId("records-connect-submit").click();
  await expect(page.getByTestId("records-url")).toHaveText(app.recordsUrl!, { timeout: 30_000 });
}

const GIT_WORDS = /\b(ours|theirs|HEAD|MERGE_HEAD|rebase|refs)\b|origin\/|records\/spex/;
const SERVICE_WORDS = /\b(Space|instance|placement|namespace|seat)s?\b/i;

async function scanVocabulary(page: Page, where: string, found: string[]): Promise<void> {
  const text = await page.getByTestId("records-surface").innerText();
  for (const words of [GIT_WORDS, SERVICE_WORDS]) {
    const hit = words.exec(text);
    if (hit) found.push(`${where}: "${hit[0]}" in "${text.slice(Math.max(0, hit.index - 40), hit.index + 40)}"`);
  }
}

test.describe("daily sync", () => {
  test.use({ appOptions: { project: true, records: "bare" } });

  test("space-41: Refresh, keyboard conflict choices, diffs, and confirmed sync", async ({ page, app }) => {
    test.setTimeout(180_000);
    await arrangeRecordsPeer(app);
    const key = app.projectId!;
    const clone = clonePath(app.dataDir, key);
    const sessionUnit = `sessions/${app.sessionId}`;
    const words: string[] = [];
    await open(page, app);
    await showRecords(page);
    await openRepository(page, key);
    const tab = page.getByTestId("records-sync-tab");

    // Refresh lists what the other computer sent, the records changed on
    // both sides marked (space-8).
    await page.getByTestId("records-connected").getByTestId("records-refresh").click();
    const incoming = tab.getByTestId("records-incoming-list");
    const incomingSession = incoming.getByTestId(`records-unit-remote-${sessionUnit}`);
    await expect(incomingSession).toContainText(SESSION_TITLE);
    await expect(incomingSession.getByTestId(`records-choose-${sessionUnit}`)).toBeVisible();
    await expect(incoming.getByTestId(`records-unit-remote-${SETTINGS}`).getByTestId(`records-choose-${SETTINGS}`)).toBeVisible();
    await expect(incoming.locator('[data-testid^="records-unit-remote-intents/"]')).toContainText("Queued on the other laptop");
    await expect(tab.getByRole("heading", { name: "To receive (3)", exact: true })).toBeVisible();
    await expect(tab.locator('[data-testid^="records-unit-mine-"]')).toHaveCount(0);
    await scanVocabulary(page, "after Refresh", words);

    // A draft typed in the session before the apply survives the history
    // the sync replaces.
    await page.getByRole("tree", { name: "Projects and sessions" })
      .getByRole("treeitem", { name: new RegExp(SESSION_TITLE, "i") }).click();
    const sessionTab = page.getByRole("tab", { name: new RegExp(SESSION_TITLE, "i") });
    await expect(sessionTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("captain-pane")).toContainText(LOCAL_TURN);
    const draft = "Draft kept across the sync";
    await page.getByTestId("boss-composer").fill(draft);
    await showRecords(page);
    await openRepository(page, key);

    // Sync ends in choices, Apply disabled until each is made (space-14,
    // space-17); the row and the navigation say the reader is awaited.
    await rowSync(page, key);
    const picker = tab.getByTestId("records-picker");
    await expect(picker.getByTestId("records-chosen")).toHaveText("0 of 2 chosen", { timeout: 30_000 });
    await expect(picker.getByTestId("records-apply")).toBeDisabled();
    await expect(picker.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(phraseOf(page, key)).toHaveText("Changed here and in the repository");
    await expect(actOf(page, key)).toHaveText("Resolve");
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records — waiting for you");
    await scanVocabulary(page, "choices", words);

    // Each side's diff opens and closes (space-10).
    const settingsGroup = picker.getByRole("radiogroup", { name: "Settings changed" });
    const mineDiff = tab.getByTestId(`records-diff-mine-${SETTINGS}`);
    const remoteDiff = tab.getByTestId(`records-diff-remote-${SETTINGS}`);
    await settingsGroup.getByRole("button", { name: "View diff" }).first().click();
    await expect(mineDiff).toContainText("Changes on this computer");
    await settingsGroup.getByRole("button", { name: "View diff" }).last().click();
    await expect(remoteDiff).toContainText("Changes in the repository");
    await scanVocabulary(page, "the repository's diff", words);
    await settingsGroup.getByRole("button", { name: "Hide diff" }).click();
    await expect(remoteDiff).toHaveCount(0);

    // Each row is a radio group named by its record, arrow keys moving
    // within it (space-17).
    const sessionGroup = picker.getByRole("radiogroup", { name: SESSION_TITLE });
    const keep = /Keep this computer's/;
    const take = /Take the repository's/;
    await expect(sessionGroup).toContainText(/Keep this computer's\s+updated/);
    await expect(sessionGroup).toContainText(/Take the repository's\s+updated/);
    await sessionGroup.getByRole("radio", { name: keep }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(sessionGroup.getByRole("radio", { name: take })).toBeChecked();
    await expect(sessionGroup.getByRole("radio", { name: take })).toBeFocused();
    await expect(picker.getByTestId("records-chosen")).toHaveText("1 of 2 chosen");
    await settingsGroup.getByRole("radio", { name: take }).focus();
    await page.keyboard.press("ArrowUp");
    await expect(settingsGroup.getByRole("radio", { name: keep })).toBeChecked();
    await expect(picker.getByTestId("records-chosen")).toHaveText("2 of 2 chosen");

    // Apply asks once, Cancel focused; Escape keeps the choices
    // (space-18).
    await picker.getByTestId("records-apply").click();
    const confirm = picker.getByTestId("records-apply-confirm").locator("..");
    await expect(confirm).toContainText("Take the repository's version of 1 record?");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(picker.getByTestId("records-chosen")).toHaveText("2 of 2 chosen");
    await picker.getByTestId("records-apply").click();
    await confirm.getByRole("button", { name: "Apply" }).click();
    await expect(tab.getByTestId("records-last-sync")).toHaveText(/^Synced just now · 1 sent · 2 received$/, { timeout: 30_000 });
    await expect(picker).toHaveCount(0);
    await expect(phraseOf(page, key)).toHaveText("Synced just now");
    await expect(surfaceEntry(page, "Records")).toHaveAccessibleName("Records");
    await scanVocabulary(page, "synced", words);
    expect(git(app.recordsUrl!, "rev-parse", BRANCH)).toBe(git(clone, "rev-parse", "spex"));
    expect(readFileSync(join(clone, SETTINGS), "utf8")).toBe(LOCAL_PROJECT_CONFIG);
    expect(git(app.recordsUrl!, "show", `${BRANCH}:${SETTINGS}`) + "\n").toBe(LOCAL_PROJECT_CONFIG);
    expect(words, words.join("\n")).toEqual([]);

    // The session's tab shows the other computer's turns, the composer's
    // draft kept (space-20).
    await nav(page, "Projects").click();
    await expect(sessionTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("captain-pane")).toContainText(PEER_TURN);
    await expect(page.getByTestId("captain-pane")).not.toContainText(LOCAL_TURN);
    await expect(page.getByTestId("boss-composer")).toHaveValue(draft);
  });
});

test.describe("exploring", () => {
  // The demo project's records synced once, so its
  // session's files are committed and read "Shared".
  test.use({ appOptions: { project: true, records: "bare" } });

  test("space-42: the tree, the previews, what stays on this computer, and Copy path", async ({
    page,
    app,
    context,
  }) => {
    test.setTimeout(90_000);
    const key = app.projectId!;
    const clone = clonePath(app.dataDir, key);
    // A finished session committed by a sync, then its hints file, so
    // the manifest reads Shared and the hints Stays here.
    const session = await app.core.command("session.create", { projectId: key });
    await runTurn(app, session.id, SESSION_TITLE);
    await app.connectRecords();
    await app.firstSync();
    writeFileSync(join(app.sharedSessionsDir, `${session.id}.hints.json`), "{}\n");
    const sessionRoot = `sessions/${session.id}.json`;
    const replayDirectory = `sessions/${session.id}.replay`;
    const segmentNames = readdirSync(join(clone, replayDirectory)).sort();
    expect(segmentNames.length).toBeGreaterThan(0);
    expect(segmentNames.every((name) => /^[0-9]{12}\.jsonl$/.test(name))).toBe(true);
    const savedFiles = [sessionRoot, ...segmentNames.map((name) => `${replayDirectory}/${name}`)]
      .map((path) => ({ path, bytes: readFileSync(join(clone, path)) }));
    for (const file of savedFiles) expect(file.bytes.length).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(JSON.parse(savedFiles[0]!.bytes.toString())).toMatchObject({ schemaVersion: 9, kind: "captain-session-storage", sessionId: session.id });
    const firstSegment = savedFiles[1]!.bytes.toString().split("\n")[0]!;
    expect(JSON.parse(firstSegment)).toMatchObject({ v: 1, seq: 1 });
    // intents/ with nothing queued yet: a tracked kind, nothing committed.
    mkdirSync(join(clone, "intents"), { recursive: true });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: app.origin });

    await open(page, app);
    await showRecords(page);
    await openRepository(page, key);
    await page.getByTestId("records-tab-explore").click();
    const explore = page.getByTestId("records-explore-tab");
    const tree = explore.getByRole("tree", { name: "Files in demo-project" });
    await expect(tree).toBeVisible();
    // The tree is the records' clone (space-23).
    await expect(explore).toContainText(join("workspace", ...key.split("/")));

    // The session's files group under one node titled by its first
    // turn: its manifest file and replay Shared, hints Stays here, and
    // owned files offering Open session (space-23).
    const sessionsDir = tree.getByTestId("records-node-sessions");
    await expect(sessionsDir).toContainText("sessions/");
    await sessionsDir.click();
    const sessionNode = tree.getByTestId(`records-node-session:${session.id}`);
    await expect(sessionNode).toContainText(SESSION_TITLE);
    await sessionNode.click();
    const manifest = tree.getByTestId(`records-node-sessions/${session.id}.json`);
    const records = tree.getByTestId(`records-node-${replayDirectory}`);
    const hints = tree.getByTestId(`records-node-sessions/${session.id}.hints.json`);
    await expect(manifest).toContainText("session file");
    await expect(manifest).not.toContainText("manifest");
    await expect(manifest).toContainText("Shared");
    await expect(manifest.locator("[data-sync]")).toHaveAttribute("data-sync", "shared");
    await expect(records).toContainText("transcript");
    await expect(records).toContainText("Shared");
    await expect(records.locator("[data-sync]")).toHaveAttribute("data-sync", "shared");
    await expect(hints).toContainText("provider hints");
    await expect(hints).toContainText("Stays here");
    await expect(hints.locator("[data-sync]")).toHaveAttribute("data-sync", "local");
    await expect(tree.getByTestId("records-node-.git")).toContainText("Git data");
    await expect(tree.getByTestId("records-node-.git")).not.toHaveAttribute("aria-expanded", /.*/);
    // An empty directory of a tracked kind — intents/ before any queued
    // intent — reads not yet shared, never "Stays here" (space-23).
    const intents = tree.getByTestId("records-node-intents");
    await expect(intents).toContainText("intents");
    await expect(intents).toContainText("0 entries");
    await expect(intents).toContainText("Not yet shared");
    await expect(intents).not.toContainText("Stays here");
    await expect(intents.locator("[data-sync]")).toHaveAttribute("data-sync", "pending");

    // The manifest file previews as pretty-printed JSON; its replay
    // segments stay shared and offer Open session, and hints are withheld.
    const preview = explore.getByTestId("records-preview");
    await manifest.click();
    await expect(preview).toContainText("session file");
    await expect(preview.getByTestId("records-preview-owner")).toHaveText(`"${SESSION_TITLE}"`);
    const json = preview.getByTestId("records-preview-text");
    await expect(json).toContainText('"sessionId"');
    expect((await json.textContent())!.startsWith('{\n  "')).toBe(true);
    await records.click();
    const segment = tree.getByTestId(`records-node-${replayDirectory}/${segmentNames[0]}`);
    await expect(segment.locator("[data-sync]")).toHaveAttribute("data-sync", "shared");
    await segment.click();
    await expect(preview.getByTestId("records-preview-owner")).toHaveText(`"${SESSION_TITLE}"`);
    const openFromRecords = preview.getByTestId("records-preview-jsonl").getByRole("button", { name: "Open session", exact: true });
    await expect(openFromRecords).toBeVisible();
    await hints.click();
    await expect(preview.getByTestId("records-preview-withheld")).toContainText("May hold provider tokens — not shown");
    await expect(preview.getByTestId("records-preview-text")).toHaveCount(0);
    // The tree is one focus stop; arrow keys move within it, from the
    // hints file down to the manifest file listed after it.
    await hints.focus();
    await page.keyboard.press("ArrowDown");
    await expect(manifest).toBeFocused();
    expect(await tree.locator('[role="treeitem"][tabindex="0"]').count()).toBe(1);

    // "Stays on this computer" names the eight families with their
    // reasons (space-25).
    const privacy = explore.getByTestId("records-privacy");
    const toggle = privacy.getByTestId("records-privacy-toggle");
    await expect(toggle).toContainText("Stays on this computer");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const families: [string, RegExp][] = [
      ["provider hints", /resume tokens for this computer's agent conversations; they work nowhere else/],
      ["in-use files", /which process is writing right now/],
      ["installed packages and skills for agents", /copies installed from spex\.lock; every computer installs its own/],
      ["where projects live", /where your project folders are on this computer, in the home file/],
      ["preferences", /where you last stopped reading in each session/],
      ["credentials", /this computer's sign-in to package registries/],
      ["migration receipts and inputs", /original files kept from an upgrade/],
      ["temporary files", /copies made while writing/],
    ];
    const list = privacy.locator("#records-privacy-list");
    await expect(list.locator("dt")).toHaveCount(8);
    for (const [family, reason] of families) {
      await expect(list.locator("dt", { hasText: new RegExp(`^${family}$`) })).toHaveCount(1);
      await expect(list).toContainText(reason);
    }
    // Folded state is chrome preference: it survives a reload.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.reload();
    await showRecords(page);
    await openRepository(page, key);
    await page.getByTestId("records-tab-explore").click();
    await expect(page.getByTestId("records-privacy-toggle")).toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("records-privacy-toggle").click();

    // The served page offers Copy path beside the records and no reveal
    // control, and acknowledges the copy in words (space-26).
    await expect(page.getByRole("button", { name: /Show in (Finder|folder)/ })).toHaveCount(0);
    const copy = page.getByTestId("records-clone-path-copy");
    await expect(copy).toHaveAccessibleName("Copy path");
    await copy.click();
    await expect(page.getByTestId("records-repository")).toContainText("Copied");
    await expect(page.getByTestId("records-live")).toHaveText(`Copied ${clone}`);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(clone);
    await expect(page.getByTestId("records-repository")).not.toContainText("Copied");

    // Opening the conversation navigates without rewriting its manifest
    // file or its replay (space-23).
    if ((await sessionsDir.getAttribute("aria-expanded")) !== "true") await sessionsDir.click();
    if ((await sessionNode.getAttribute("aria-expanded")) !== "true") await sessionNode.click();
    if ((await records.getAttribute("aria-expanded")) !== "true") await records.click();
    await segment.click();
    await openFromRecords.click();
    await expect(page.getByRole("tab", { name: new RegExp(SESSION_TITLE, "i") })).toHaveAttribute("aria-selected", "true");
    for (const file of savedFiles) expect(readFileSync(join(clone, file.path))).toEqual(file.bytes);
    expect(readdirSync(join(clone, replayDirectory)).sort()).toEqual(segmentNames);
  });
});

test.describe("two computers", () => {
  // The code has a remote of its own, so the second computer can fetch it.
  test.use({ appOptions: { records: "bare", project: true, codeRemote: true } });

  test("space-36: connect, a first sync, opened on a second computer, a quiet sync, a choice, and a removed branch", async ({ page, app, browser }, testInfo) => {
    test.setTimeout(240_000);
    const key = app.projectId!;
    const own = ownKey(app.dataDir);
    const shot = (on: Page, name: string) => on.screenshot({ path: testInfo.outputPath(`${name}.png`) });
    const work = await app.core.command("session.create", { projectId: key });
    await runTurn(app, work.id, SESSION_TITLE);
    const intent = await app.core.command("intent.queue", { projectId: key, text: "Document the login redirect" });

    // Connecting sends the global records; the project waits for its
    // branch.
    await open(page, app);
    await showRecords(page);
    await expect(page.getByTestId("records-not-connected")).toContainText("Create an empty private repository first");
    await shot(page, "01-not-connected");
    await connectThroughPage(page, app);
    await expect(phraseOf(page, own)).toHaveText("Synced just now", { timeout: 30_000 });
    await expect(phraseOf(page, key)).toHaveText("On this computer only");
    await shot(page, "02-connected");

    // The first sync names the branch.
    await actOf(page, key).click();
    await expect(page.getByTestId("records-branch-name")).toHaveValue(BRANCH);
    await shot(page, "03-first-sync");
    await page.getByTestId("records-first-sync").click();
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    expect(git(app.recordsUrl!, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n")).toEqual([BRANCH, "spex"]);

    const second = await startApp({ records: { share: app.recordsUrl! }, recordsQuietMs: 400 });
    const context = await browser.newContext({ locale: "en-US" });
    const there = await context.newPage();
    try {
      // The second computer connects, its own global records combined
      // with the first's once the reader says so.
      await open(there, second);
      await there.getByTestId("home-open-records").click();
      await connectThroughPage(there, second);
      const theirs = ownKey(second.dataDir);
      await expect(phraseOf(there, theirs)).toHaveText("Started separately", { timeout: 30_000 });
      await actOf(there, theirs).click();
      await shot(there, "04-started-separately");
      await there.getByTestId("records-combine").click();
      await there.getByTestId("records-combine-confirm").click();
      await expect(phraseOf(there, theirs)).toHaveText("Synced just now", { timeout: 30_000 });
      await there.getByTestId("records-repository-close").click();

      // The project opens in a folder here: its records, then its code.
      const elsewhere = there.getByTestId(`records-elsewhere-${BRANCH}`);
      await elsewhere.getByRole("button", { name: "Open demo-project" }).click();
      const folder = join(second.home, "demo-project");
      await there.getByTestId(`records-open-${BRANCH}-path`).fill(folder);
      await shot(there, "05-open-here");
      await there.keyboard.press("Enter");
      await expect(phraseOf(there, key)).toHaveText("Synced just now", { timeout: 45_000 });
      await expect(elsewhere).toHaveCount(0);
      await expect(there.getByTestId(`records-row-code-${key}`)).toHaveText(`Code: ${app.codeOrigin}`);
      const project = there.getByTestId(`sidebar-project-${key}`);
      if (await project.getAttribute("aria-expanded") === "false") await project.getByRole("button", { name: /Show sessions in / }).click();
      await expect(there.getByTestId(`sidebar-session-${work.id}`)).toBeVisible();
      expect(realpathSync(repositoryOf(await second.core.command("records.get", {}), key).folder!)).toBe(realpathSync(folder));
      expect(existsSync(join(folder, "README.md"))).toBe(true);
      expect(git(folder, "remote", "get-url", "origin")).toBe(app.codeOrigin);
      await shot(there, "06-opened");
      await there.getByTestId(`records-row-open-${key}`).click();
      await there.getByRole("tab", { name: "Overview" }).click();
      await expect(there.getByTestId("overview-tab")).toContainText(intent.text);
      await showRecords(there);

      // A turn here brings a quiet sync: the first computer's later
      // session arrives and this one's leaves, nothing pressed.
      const later = await app.core.command("session.create", { projectId: key });
      await runTurn(app, later.id, "Retire the legacy sessions");
      await actOf(page, key).click();
      await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
      const reply = await second.core.command("session.create", { projectId: key });
      await runTurn(second, reply.id, "Review the redirect");
      await expect(there.getByTestId(`sidebar-session-${later.id}`)).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => git(app.recordsUrl!, "ls-tree", "-r", "--name-only", BRANCH).split("\n"), { timeout: 30_000 })
        .toEqual(expect.arrayContaining([`sessions/${work.id}.json`, `sessions/${later.id}.json`, `sessions/${reply.id}.json`]));
      await expect(phraseOf(there, key)).toHaveText("Synced just now");

      // Both change the project's settings: the quiet sync applies
      // nothing and asks.
      app.projectId = key;
      second.projectId = key;
      app.writeProjectConfig(PEER_PROJECT_CONFIG);
      await rowSync(page, key);
      await expect.poll(() => git(app.recordsUrl!, "ls-tree", "-r", "--name-only", BRANCH)).toContain(SETTINGS);
      second.writeProjectConfig(LOCAL_PROJECT_CONFIG);
      await runTurn(second, reply.id, "Look once more");
      await expect(phraseOf(there, key)).toHaveText("Changed here and in the repository", { timeout: 30_000 });
      await expect(surfaceEntry(there, "Records")).toHaveAccessibleName("Records — waiting for you");
      expect(second.readProjectConfig()).toBe(LOCAL_PROJECT_CONFIG);
      await actOf(there, key).click();
      const group = there.getByRole("radiogroup", { name: "Settings changed" });
      await group.getByRole("button", { name: "View diff" }).last().click();
      await shot(there, "07-choice");
      await group.getByRole("radio", { name: /Take the repository's/ }).check();
      await there.getByTestId("records-apply").click();
      await there.getByTestId("records-apply-confirm").click();
      await expect(phraseOf(there, key)).toHaveText("Synced just now", { timeout: 30_000 });
      expect(second.readProjectConfig()).toBe(PEER_PROJECT_CONFIG);
      await shot(there, "08-chosen");

      // The branch goes: the records stay, and the reader sends them
      // again or stops.
      git(app.recordsUrl!, "update-ref", "-d", `refs/heads/${BRANCH}`);
      await there.getByTestId("records-sync").click();
      await expect(phraseOf(there, key)).toHaveText("Removed from the repository", { timeout: 30_000 });
      await expect(there.getByTestId("records-removed")).toContainText("The records are still on this computer");
      await shot(there, "09-removed");
      await there.getByTestId("records-push-again").click();
      await expect(phraseOf(there, key)).toHaveText("Synced just now", { timeout: 30_000 });
      expect(git(app.recordsUrl!, "rev-parse", BRANCH)).toBe(git(clonePath(second.dataDir, key), "rev-parse", "spex"));
      await rowSync(page, key);
      await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
      await expect(page.getByTestId(`sidebar-session-${reply.id}`)).toBeVisible();

      // Stopping keeps both copies.
      await rowAct(there, key, "stop");
      await expect(phraseOf(there, key)).toHaveText("On this computer only");
      expect(git(app.recordsUrl!, "rev-parse", "--verify", BRANCH)).toBeTruthy();
    } finally {
      await context.close();
      await second.close();
    }
  });
});

test.describe("saved conversations", () => {
  test.use({ appOptions: { records: "bare" } });

  test("space-40: a project added, created and synced from the page; its conversations read once its folder is gone", async ({ page, app }) => {
    test.setTimeout(120_000);
    seedDemoProject(app.projectDir);
    await open(page, app);
    await page.getByTestId("home-add-project").click();
    const palette = page.getByTestId("project-palette");
    await palette.getByTestId("palette-path").fill(app.projectDir);
    await palette.getByTestId("palette-add").click();
    // A successful local add returns straight to the project task.
    await expect(palette).toBeHidden();
    await expect(page.getByTestId("captain-home")).toContainText("demo-project");
    await page.getByTestId("sidebar-palette").click();
    await palette.getByTestId("palette-create-start").click();
    const folder = join(app.home, "created-project");
    await palette.getByTestId("palette-new-path").fill(folder);
    await palette.getByTestId("palette-create").click();
    await expect(palette).toBeHidden();
    await expect(page.getByTestId("captain-home")).toContainText("created-project");
    expect(existsSync(join(folder, ".git"))).toBe(true);
    const projects = await app.core.command("project.list", {});
    const key = projects.find((project) => project.path === app.projectDir)!.id;
    const created = projects.find((project) => project.path === folder)!.id;
    const work = await app.core.command("session.create", { projectId: key });
    await runTurn(app, work.id, SESSION_TITLE);

    await showRecords(page);
    await connectThroughPage(page, app);
    await actOf(page, key).click();
    await page.getByTestId("records-first-sync").click();
    await expect(phraseOf(page, key)).toHaveText("Synced just now", { timeout: 30_000 });
    // Syncing one project syncs no other.
    await expect(phraseOf(page, created)).toHaveText("On this computer only");

    await app.stop();
    renameSync(app.projectDir, join(app.home, "relocated-project"));
    const home = Home.load(app.dataDir);
    home.unpair(key);
    home.save();
    await app.start();
    await open(page, app);
    await showRecords(page);
    await page.getByTestId("records-disconnect").click();
    await page.getByTestId("records-disconnect-confirm").click();
    await expect(page.getByTestId("records-not-connected")).toBeVisible();
    await page.getByTestId("records-issues").click();
    await page.getByRole("button", { name: SESSION_TITLE, exact: true }).click();
    await expect(page.getByTestId("saved-conversation-reader")).toContainText(SESSION_TITLE);
  });
});
