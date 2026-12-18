// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Dashboard controls against the real shell (DR-039). The socket tap only
// delays delivery while a control is pending; the core supplies every reply.
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import type { ParkedRun, ParkedRunAction } from "@sublang/spex-core";
import { ASKING } from "@sublang/spex-core/testing";

import { test, expect, git, surfaceEntry, openTranslated, send, type App } from "../src/harness";
import { setRail } from "../src/fit";

const languages = [
  { locale: "en", name: "English", retry: "Retry", retrying: "Retrying…", investigate: "Investigate",
    options: "More options", end: "End run", reply: "Reply", keep: "Keep", earlier: "Earlier step",
    retained: "Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.", finality: "This run cannot resume.",
    linkedFinality: "This run cannot resume. The linked intent will close as dropped.",
    abandon: "Abandoning ends this engagement without recording a verdict." },
  { locale: "zh-CN", name: "Simplified Chinese", retry: "重试", retrying: "重试中…", investigate: "排查",
    options: "更多选项", end: "结束运行", reply: "回复", keep: "保留", earlier: "之前的步骤",
    retained: "你的提交、分支和对话都会保留。结束运行不会关闭拉取请求，也不会取消自动合并。", finality: "此运行将无法继续。",
    linkedFinality: "此运行将无法继续。关联意图将记为已放弃并关闭。",
    abandon: "终止本次尝试后，当前任务将结束，不会记录裁定。" },
] as const;

async function controlGate(page: Page) {
  let defer = false;
  let release: (() => void) | undefined;
  let ready: Promise<void> = Promise.resolve();
  let markReady: (() => void) | undefined;
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((raw) => {
      if (defer && JSON.parse(String(raw)).type === "session.control") {
        defer = false;
        release = () => { server.send(raw); release = undefined; };
        markReady?.();
      } else server.send(raw);
    });
  });
  return {
    deferNext: () => {
      defer = true;
      ready = new Promise<void>((resolve) => { markReady = resolve; });
    },
    wait: () => ready,
    release: () => {
      if (!release) throw new Error("the browser has not submitted its deferred command");
      release();
    },
  };
}

// This reads fixture identities advertised by the real shell; behavior is
// asserted and activated through the page, including each historical Boss turn.
async function publishedPark(app: App): Promise<{ id: string; parked: ParkedRun }> {
  const session = (await app.core.command("session.list", {})).find((entry) => entry.projectId === app.projectId && entry.parked);
  if (!session?.parked) throw new Error("the shell did not publish a parked run");
  return { id: session.id, parked: session.parked };
}

function recovery(card: Locator, action: ParkedRunAction) {
  return card.getByTestId("failed-workflow-action").and(card.locator(`[data-action-id="${action.id}"]`));
}

async function showDashboard(page: Page) {
  await surfaceEntry(page, "Dashboard").click();
  await setRail(page, false);
  await page.setViewportSize({ width: 320, height: 800 });
}

async function queueAndSend(page: Page, title: string, projectId: string): Promise<string> {
  await surfaceEntry(page, "Dashboard").click();
  const field = page.getByTestId(`add-intent-${projectId}`);
  await field.fill(title);
  await field.press("Enter");
  const queued = page.getByTestId(/^upnext-row-/).filter({ hasText: title });
  await expect(queued).toBeVisible();
  const id = (await queued.getAttribute("data-intent-id"))!;
  await page.getByTestId("all-clear-start").click();
  await page.getByTestId("start-send").click();
  return id;
}

async function expectCardContext(card: Locator, title: string, command = "/code") {
  await expect(card).toHaveAccessibleName(title);
  await expect(card.getByTestId("attention-title")).toHaveText(title);
  await expect(card.getByRole("button").first()).toHaveAccessibleName(new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await expect(card.getByTestId("attention-project")).toHaveText("demo-project");
  await expect(card.getByTestId("attention-command")).toHaveText(command);
  await expect(card.getByTestId("attention-reason")).toBeVisible();
  await expect(card.getByTestId("attention-age")).toBeVisible();
  await expect(card.getByTestId("attention-age")).toHaveAttribute("title", /\S/);
  await expect(card.getByTestId("attention-summary")).toBeVisible();
}

async function expectCardFit(page: Page, card: Locator) {
  await card.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const fit = await card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const row = element.querySelector<HTMLElement>('[data-testid="failed-workflow-row"]')!;
    const buttons = [...row.querySelectorAll("button")];
    const boxes = buttons.map((button) => button.getBoundingClientRect());
    const inside = (item: DOMRect) => item.left >= box.left - 1 && item.right <= box.right + 1;
    const metadata = ["title", "summary", "reason", "project", "command", "age"].map((part) =>
      element.querySelector<HTMLElement>(`[data-testid="attention-${part}"]`)!).filter(Boolean);
    const summary = element.querySelector<HTMLElement>('[data-testid="attention-summary"]')!;
    const summaryLines = summary.getBoundingClientRect().height / parseFloat(getComputedStyle(summary).lineHeight);
    const list = element.querySelector<HTMLElement>('[data-testid="failed-workflow-choices"]');
    return {
      firstPairFits: boxes.length < 2 || Math.abs(boxes[0].top - boxes[1].top) <= 0.5,
      equal: boxes.every((item) => Math.abs(item.width - boxes[0].width) <= 0.5 && Math.abs(item.height - boxes[0].height) <= 0.5),
      inside: boxes.every(inside),
      labelsFit: buttons.every((button) => button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1),
      metadata: metadata.every((part) => inside(part.getBoundingClientRect()) && part.scrollWidth <= part.clientWidth + 1),
      summaryLines,
      listInside: !list || element.contains(list) && inside(list.getBoundingClientRect()) && getComputedStyle(list).position !== "absolute",
      sideways: element.scrollWidth > element.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(fit).toEqual({ firstPairFits: true, equal: true, inside: true, labelsFit: true, metadata: true,
    summaryLines: expect.any(Number), listInside: true, sideways: false });
  expect(fit.summaryLines).toBeGreaterThanOrEqual(0.9);
  expect(fit.summaryLines).toBeLessThanOrEqual(2.1);
}

for (const language of languages) for (const linked of [false, true]) {
  test.describe(`dashboard-68: ${language.name} ${linked ? "linked" : "standalone"} retry from a failure card`, () => {
    test.use({ locale: language.locale, appOptions: { project: true, failPlayer: true } });
    test("dashboard-68: one targeted Retry stays working through settlement and another failure keeps its opening work", async ({ page, app }) => {
      test.setTimeout(150_000);
      const gate = await controlGate(page);
      await openTranslated(page, app);
      const title = `Repair the session store while preserving every archived conversation ${"carefully ".repeat(8)}`.trim();
      const bounded = `${Array.from(title).slice(0, 79).join("")}…`;
      const intentId = linked ? await queueAndSend(page, title, app.projectId!) : undefined;
      if (!linked) await send(page, title);
      await expect(page.getByTestId("failed-workflow-options")).toBeEnabled({ timeout: 60_000 });
      const why = await page.getByTestId("failed-workflow-why").innerText();
      const { id: sessionId, parked } = await publishedPark(app);
      await page.getByTestId("boss-composer").fill("Keep my unsent draft.");
      await showDashboard(page);
      const card = page.getByTestId(`attention-${intentId ?? sessionId}-failure`);
      await expectCardContext(card, bounded);
      await expect(card.getByTestId("attention-summary")).toHaveText(why);
      const onset = (await card.getByTestId("attention-age").getAttribute("title"))!;
      const retry = parked.actions.find((action) => action.id.startsWith("retry:"));
      if (!retry) throw new Error("the shell did not advertise Retry");
      await expect(card.getByTestId("failed-workflow-row").getByRole("button")).toHaveText([
        language.retry, ...(parked.investigation ? [language.investigate] : []), language.options, language.end,
      ]);
      // Opening the failure leads to its own controls without submitting a turn.
      await card.getByTestId("attention-summary").click();
      await expect(page.getByTestId("failed-workflow-row").getByRole("button").first()).toBeFocused();
      await expect(page.getByTestId("boss-bubble")).toHaveCount(1);
      await showDashboard(page);
      const options = card.getByTestId("failed-workflow-options");
      await options.click();
      const choices = card.getByTestId("failed-workflow-choices");
      const earlier = parked.actions.filter((action) => action.id.startsWith("jump:"));
      await expect(choices.getByTestId("failed-workflow-action")).toHaveText(earlier.map((action) => action.label));
      for (const action of earlier) {
        await expect(recovery(card, action).locator("xpath=ancestor::li[1]")).toContainText(language.earlier);
        await expect(recovery(card, action)).toHaveAccessibleDescription(new RegExp(language.earlier));
      }
      await expectCardFit(page, card);
      await page.keyboard.press("Escape");
      await expect(choices).toHaveCount(0);
      await expect(options).toBeFocused();
      app.holdPlayer("dev.coder");
      gate.deferNext();
      await recovery(card, retry).click();
      await gate.wait();
      await expect(recovery(card, retry)).toHaveText(language.retrying);
      await expectCardFit(page, card);
      for (const button of await card.getByTestId("failed-workflow-row").getByRole("button").all()) await expect(button).toBeDisabled();
      await recovery(card, retry).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      gate.release();
      await expect(card).toHaveCount(0);
      const running = page.getByTestId(`running-session-${sessionId}`);
      await expect(running).toBeVisible();
      await expect(running).toContainText(title);
      await expect(page.getByTestId(`now-session-${app.projectId}`)).toContainText(title);
      await expect(page.getByTestId("nav-attention-badge")).toHaveCount(0);
      await expect(page.getByTestId("attention-all-clear")).toBeFocused();
      // Opening the live lane proves the existing intent is still Working,
      // and the accepted recovery contributes exactly one historical turn.
      await running.click();
      if (intentId) {
        await expect(page.getByTestId("working-line")).toContainText(title);
        await expect(page.getByTestId("working-line")).toContainText(language.locale === "en" ? "Working:" : "正在处理：");
      }
      await expect(page.getByTestId("boss-bubble")).toHaveCount(2);
      await expect(page.getByTestId("boss-bubble").last()).toHaveText(retry.label);
      await showDashboard(page);
      app.releasePlayer("dev.coder");
      await expect(card).toBeVisible({ timeout: 60_000 });
      await expect(running).toHaveCount(0);
      await expect(page.getByTestId("nav-attention-badge")).toHaveText("1");
      await expectCardContext(card, bounded);
      await expect(card.getByTestId("attention-age")).not.toHaveAttribute("title", onset);
      await expect(page.getByTestId(`now-session-${app.projectId}`)).toContainText(title);

      const fresh = (await publishedPark(app)).parked;
      const investigate = card.getByTestId("failed-workflow-investigate");
      if (fresh.investigation) {
        gate.deferNext();
        await investigate.click();
        await gate.wait();
        await expect(investigate).toBeDisabled();
        await expectCardFit(page, card);
        gate.release();
        await expect(page.getByTestId("captain-pane")).toContainText("The provider refused the coder's call before any files changed.");
        await expect(page.getByTestId("boss-composer")).toHaveValue("Keep my unsent draft.");
        await showDashboard(page);
        await expectCardContext(card, bounded);
        await expect(page.getByTestId("nav-attention-badge")).toHaveText("1");
        await expect(page.getByTestId(`now-session-${app.projectId}`)).toContainText(title);
      } else await expect(investigate).toHaveCount(0);
      await card.getByTestId("failed-workflow-drop").click();
      await expect(card.getByTestId("failed-workflow-confirm-ask")).toHaveText(intentId ? language.linkedFinality : language.finality);
      await expect(card).toContainText(language.retained);
      await card.getByTestId("failed-workflow-drop-confirm").click();
      await expect(card).toHaveCount(0, { timeout: 60_000 });
      if (intentId) await expect(page.getByTestId(`history-row-${intentId}`)).toHaveAttribute("data-verdict", "dropped");
      await page.getByTestId(`now-session-${app.projectId}`).click();
      await expect(page.getByTestId("boss-composer")).toHaveValue("Keep my unsent draft.");
      await expect(page.getByTestId("boss-bubble")).toHaveCount(fresh.investigation ? 4 : 3);
      await expect(page.getByTestId("boss-bubble").last()).toHaveText("Stop /code");
    });
  });
}

for (const language of languages) {
  test.describe(`dashboard-68: ${language.name} at 320px`, () => {
    test.use({ locale: language.locale });
    test.describe("a repository effect needing reconciliation", () => {
      test.use({ appOptions: { project: true, park: true } });
      test("dashboard-68: abandonment stays inside the card and sends one named recovery after confirmation", async ({ page, app }) => {
        test.setTimeout(150_000);
        const path = join(app.projectDir, "work.txt");
        await writeFile(path, "baseline\n");
        git(app.projectDir, "add", "work.txt");
        git(app.projectDir, "commit", "-q", "-m", "Seed work.txt");
        await unlink(path);
        await openTranslated(page, app);
        await send(page, "Add a line to work.txt");
        await expect(page.getByTestId("failed-workflow-options")).toBeEnabled({ timeout: 60_000 });
        const why = await page.getByTestId("failed-workflow-why").innerText();
        const { id, parked } = await publishedPark(app);
        await page.getByTestId("boss-composer").fill("Preserve my draft through abandonment.");
        await showDashboard(page);
        const card = page.getByTestId(`attention-${id}-failure`);
        await expectCardContext(card, "Add a line to work.txt");
        await expect(card.getByTestId("attention-summary")).toHaveText(why);
        await expect(card).toContainText(language.retained);
        await card.getByTestId("failed-workflow-options").click();
        const choices = card.getByTestId("failed-workflow-choices");
        await expect(choices.getByTestId("failed-workflow-action")).toHaveText(parked.actions.map((action) => action.label));
        await expectCardFit(page, card);
        const abandon = parked.actions.find((action) => action.id === "abandon:unresolved-effect");
        if (!abandon) throw new Error("the shell did not advertise abandonment");
        await recovery(card, abandon).click();
        await expect(card.getByTestId("failed-workflow-abandon-ask")).toHaveText(language.abandon);
        await expect(card.getByTestId("failed-workflow-abandon-keep")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(recovery(card, abandon)).toBeFocused();
        await expect(choices).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(card.getByTestId("failed-workflow-options")).toBeFocused();
        await expect(choices).toHaveCount(0);
        await card.getByTestId("failed-workflow-options").click();
        await recovery(card, abandon).click();
        await card.getByTestId("failed-workflow-abandon-confirm").click();
        await expect(card).toHaveCount(0, { timeout: 60_000 });
        await page.getByTestId(`now-session-${app.projectId}`).click();
        await expect(page.getByTestId("boss-bubble")).toHaveCount(2);
        await expect(page.getByTestId("boss-bubble").last()).toHaveText(abandon.label);
        await expect(page.getByTestId("boss-composer")).toHaveValue("Preserve my draft through abandonment.");
      });
    });

    test.describe("a narrated park with no engagement to restore", () => {
      test.use({ appOptions: { project: true, agentDelayMs: 1, systemLanguages: [language.locale] } });
      test("dashboard-68: a genuine ending refusal and unsent draft survive disconnection without duplicate submission", async ({ page, app }) => {
        test.setTimeout(90_000);
        const gate = await controlGate(page);
        await openTranslated(page, app);
        await send(page, "Fail the token refresh patch");
        await expect(page.getByTestId("failed-workflow-drop")).toBeEnabled();
        // The ledger records this failure, but the narrated run has no cached controls.
        await page.getByTestId("boss-composer").fill("Keep this exact unsent draft.");
        await showDashboard(page);
        const card = page.getByTestId(/^attention-.*-failure$/);
        await expectCardContext(card, "Fail the token refresh patch");
        await expectCardFit(page, card);
        const end = card.getByTestId("failed-workflow-drop");
        await expect(end).toHaveText(language.end);
        await end.click();
        await expect(card.getByTestId("failed-workflow-confirm-ask")).toHaveText(language.finality);
        await expect(card.getByTestId("failed-workflow-drop-keep")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(end).toBeFocused();
        gate.deferNext();
        await end.click();
        const confirm = card.getByTestId("failed-workflow-drop-confirm");
        await confirm.click();
        await gate.wait();
        await expect(end).toBeDisabled();
        await expectCardFit(page, card);
        await end.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
        gate.release();
        const error = card.getByTestId("failed-workflow-error");
        await expect(error).toHaveText(/\S/);
        await expect(end).toBeFocused();
        const refusal = await error.innerText();
        // The card identifies the recorded park, so the core refuses the
        // missing target before trying an ending on another engagement.
        expect(refusal).toContain(language.locale === "en"
          ? "This session is no longer waiting on the selected run."
          : "此会话已不再等待所选运行。");
        await expect(card).toBeVisible();
        await app.stop();
        await expect(page.getByText(language.locale === "en" ? /reconnecting to the spex core/i : /正在重新连接 Spex 核心/).first()).toBeVisible();
        await expect(end).toBeDisabled();
        await end.evaluate((button: HTMLButtonElement) => button.click());
        await expect(error).toHaveText(refusal);
        await app.start();
        await expect(end).toBeEnabled({ timeout: 20_000 });
        await expect(error).toHaveText(refusal);
        await card.getByTestId("attention-summary").click();
        await expect(page.getByTestId("boss-composer")).toHaveValue("Keep this exact unsent draft.");
        await expect(page.getByTestId("boss-bubble")).toHaveCount(1);
      });
    });
  });
}

for (const language of languages) for (const linked of [false, true]) {
  test.describe(`dashboard-68: ${language.name} a real ${linked ? "linked" : "standalone"} question`, () => {
    test.use({ locale: language.locale, appOptions: { project: true, ask: true } });
    test("dashboard-68: Reply only focuses the question and confirmed End run performs one ending", async ({ page, app }) => {
      test.setTimeout(150_000);
      await openTranslated(page, app);
      const intentId = linked ? await queueAndSend(page, ASKING.request, app.projectId!) : undefined;
      if (!linked) await send(page, ASKING.request);
      await expect(page.getByTestId("failed-workflow-drop")).toBeEnabled({ timeout: 60_000 });
      await expect(page.getByTestId("question-bubble")).toBeVisible();
      const { id } = await publishedPark(app);
      await page.getByTestId("boss-composer").fill("Still deciding; keep this draft.");
      await showDashboard(page);
      const card = page.getByTestId(`attention-${intentId ?? id}-question`);
      await expectCardContext(card, ASKING.request);
      await expect(card.getByTestId("attention-summary")).toHaveText(ASKING.relay);
      await expect(card.getByTestId("failed-workflow-action")).toHaveCount(0);
      await expect(card.getByTestId("failed-workflow-options")).toHaveCount(0);
      await expect(card.getByTestId("failed-workflow-investigate")).toHaveCount(0);
      await expect(card.getByTestId("attention-reply")).toHaveText(language.reply);
      await expectCardFit(page, card);
      await card.getByTestId("attention-reply").click();
      await expect(page.getByTestId("boss-composer")).toBeFocused();
      await expect(page.getByTestId("boss-composer")).toHaveValue("Still deciding; keep this draft.");
      await expect(page.getByTestId("question-bubble")).toBeInViewport();
      await expect(page.getByTestId("boss-bubble")).toHaveCount(1);
      await showDashboard(page);
      const end = card.getByTestId("failed-workflow-drop");
      await end.click();
      await expect(card.getByTestId("failed-workflow-confirm-ask")).toHaveText(linked ? language.linkedFinality : language.finality);
      await expect(card).toContainText(language.retained);
      await expect(card.getByTestId("failed-workflow-drop-keep")).toBeFocused();
      await card.getByTestId("failed-workflow-drop-keep").click();
      await expect(end).toBeFocused();
      await end.click();
      await card.getByTestId("failed-workflow-drop-confirm").click();
      await expect(card).toHaveCount(0, { timeout: 60_000 });
      await expect.poll(() => page.evaluate(() =>
        !!document.activeElement?.closest('[data-testid="attention-queue"]'))).toBe(true);
      if (intentId) await expect(page.getByTestId(`history-row-${intentId}`)).toHaveAttribute("data-verdict", "dropped");
      await page.getByTestId(`now-session-${app.projectId}`).click();
      await expect(page.getByTestId("boss-composer")).toHaveValue("Still deciding; keep this draft.");
      await expect(page.getByTestId("boss-bubble")).toHaveCount(2);
      await expect(page.getByTestId("boss-bubble").last()).toHaveText("Stop /code");
    });
  });
}
