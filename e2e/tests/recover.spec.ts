// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Parked questions and failures through the served interface. The
// scripted Captain supplies older parks without captured controls.
// A real shell over a disposable project supplies the actions (DR-263).

import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import type { ParkedRun, ParkedRunAction } from "@sublang/spex-core";

import { test, expect, git, open, openTranslated, send, type App } from "../src/harness";
import { setRail } from "../src/fit";

test.use({ appOptions: { project: true, agentDelayMs: 3000 } });

/** Two frames, so a container query has answered a resize before the
 * layout is measured. */
async function settleLayout(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

// The explanation must fit too, even in the narrower translated view.
async function checkEndingFit(page: Page, retained: string) {
  await setRail(page, false);
  await page.setViewportSize({ width: 320, height: 800 });
  await settleLayout(page);
  const notice = page.getByTestId("failed-workflow");
  const line = notice.getByText(retained, { exact: true });
  await expect(line).toBeVisible();
  const box = (await notice.boundingBox())!;
  const heading = (await page.getByTestId("failed-workflow-what").boundingBox())!;
  const button = (await page.getByTestId("failed-workflow-drop").boundingBox())!;
  const text = (await line.boundingBox())!;
  for (const item of [button, text]) {
    expect(item.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
    expect(item.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(item.x + item.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(item.y + item.height).toBeLessThanOrEqual(box.y + box.height + 1);
  }
  expect(text.y >= button.y + button.height - 1 || text.x >= button.x + button.width - 1).toBe(true);
  expect(await notice.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe("Simplified Chinese", () => {
  test.use({ locale: "zh-CN" });

  test("run-view-132: End run and the retained work fit at 320px", async ({ page, app }) => {
    await openTranslated(page, app);
    await send(page, "Fail the token refresh patch");
    const end = page.getByTestId("failed-workflow-drop");
    await expect(end).toHaveText("结束运行");
    await expect(end).toBeEnabled();
    await expect(page.getByTestId("failed-workflow-what")).toHaveText("/code 在 first phase 失败");
    const retained = "你的提交、分支和对话都会保留。结束运行不会关闭拉取请求，也不会取消自动合并。";
    await checkEndingFit(page, retained);
    await end.click();
    await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveText("此运行将无法继续。");
    await expect(page.getByTestId("failed-workflow")).toContainText(retained);
    const keep = page.getByTestId("failed-workflow-drop-keep");
    await expect(keep).toHaveText("保留");
    await expect(keep).toBeFocused();
    await keep.press("Escape");
    await expect(end).toBeFocused();
  });
});

test("run-view-132: the failed workflow's notice stands, refuses with its cause, and fits at 320px", async ({
  page,
  app,
}) => {
  await open(page, app);
  await send(page, "Fail the token refresh patch");

  // The run parks in its failure state: the notice stands between the
  // pane and the composer, naming the workflow by its command and
  // saying what its control does.
  const captain = page.getByTestId("captain-pane");
  await expect(captain).toContainText("workflow failed; awaiting Boss recovery.");
  const notice = page.getByTestId("failed-workflow");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(
    "/code failed at first phase",
  );
  // No action is published for this run, so none is drawn and the
  // notice names the door that does work (run-view-128, DR-075).
  await expect(page.getByTestId("failed-workflow-action")).toHaveCount(0);
  await expect(notice).toContainText(
    "Send a message to continue.",
  );
  await expect(notice).toHaveAttribute("title", "playbook: code · state: failed");

  // The turn settled and left the notice standing, so the way out is
  // there when the reader comes back to it.
  const drop = page.getByTestId("failed-workflow-drop");
  await expect(drop).toBeEnabled();
  await expect(drop).toHaveText("End run");
  await expect(notice).toContainText("Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.");
  await expect(page.getByTestId("boss-composer")).toBeEnabled();

  // The chip beside the thread says what the notice says (run-view-59,
  // DR-061): the Captain shell's own controller reported its rest
  // state last, on the very topic the leaf used, so only the run's
  // frames can still answer for the run.
  const chip = page.getByTestId("state-chip");
  await expect(chip).toHaveText("failed");
  await expect(chip).toHaveClass(/red/);
  await expect(chip).toHaveAttribute("title", "state: failed");

  // The busy form never widens the control (DR-041 §2). The reserved
  // width is a layout fact, so it is measured here against the real
  // fonts and rules rather than inferred from a class name: the busy
  // word is put in the control's own box and the box is measured.
  // Every control the notice draws is weighed, not just the one this
  // journey presses: a reserve that holds one busy word and not
  // another is the reflow DR-041 forbids, and it differs by platform
  // font.
  const widths = await notice.evaluate((el) => {
    const words: Record<string, string> = {
      "End run": "Ending…",
      Keep: "Keep",
    };
    return [...el.querySelectorAll("button")].map((button) => {
      const rest = button.getBoundingClientRect().width;
      // A copy carries the busy word, so the control the reader is
      // about to press is never touched.
      const probe = button.cloneNode(true) as HTMLElement;
      probe.textContent = words[button.textContent?.trim() ?? ""] ?? "Working…";
      button.parentElement!.append(probe);
      const busy = probe.getBoundingClientRect().width;
      probe.remove();
      return { label: button.textContent?.trim() ?? "", rest, busy };
    });
  });
  expect(widths.length).toBeGreaterThan(0);
  for (const control of widths) {
    expect(
      control.busy,
      `${control.label}: busy ${control.busy} > rest ${control.rest}`,
    ).toBeLessThanOrEqual(control.rest + 0.5);
  }

  await checkEndingFit(page, "Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.");
  await setRail(page, true);
  await settleLayout(page);

  // Activating a control the opened run cannot satisfy refuses with its
  // cause and costs neither the transcript nor the draft (run-view-130).
  // The scripted Captain narrates this park without engaging a run, so
  // nothing is restored for the ending to reach — the round trip over a
  // run that really advertises its controls is run-view-149's below.
  await drop.click();
  await page.getByTestId("failed-workflow-drop-confirm").click();
  await expect(page.getByTestId("failed-workflow-error")).toContainText(
    "no way to end its run",
  );
  await expect(drop).toBeFocused();
  await expect(notice).toBeVisible();
  await expect(captain).toContainText("workflow failed; awaiting Boss recovery.");
  await expect(page.getByTestId("boss-composer")).toBeEnabled();

  // The confirm is a guardrail, not a formality: Keep backs out having
  // sent nothing (DR-010 §4).
  await page.getByTestId("failed-workflow-drop").click();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveText("This run cannot resume.");
  await expect(notice).toContainText("Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.");
  await expect(page.getByTestId("failed-workflow-drop-keep")).toBeFocused();
  await page.getByTestId("failed-workflow-drop-keep").click();
  await expect(page.getByTestId("failed-workflow-drop")).toBeFocused();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveCount(0);
  await expect(notice).toBeVisible();
});

// Every parked run has the same door (run-view-128, DR-073): a run
// waiting for the Boss's answer carries End run, and no Retry — no
// recovery answers a question. The harness continues a session with no
// engagement restored, so what this lane proves is that the notice
// stands with the right controls beside the composer and that its
// refusal is reported where it was taken.
test("run-view-146: a run parked on a question carries End run, and the composer answers it", async ({
  page,
  app,
}) => {
  await open(page, app);
  await send(page, "ask before migrating");

  const notice = page.getByTestId("failed-workflow");
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute("data-reason", "question");
  await expect(notice).toContainText(
    "The /code workflow is waiting for your answer.",
  );
  await expect(notice).toContainText("Answer below.");
  await expect(notice).toContainText("Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.");
  await expect(notice).toHaveAttribute("title", "playbook: code · state: awaitBossReply");
  // A question advertises no recovery, so nothing offers one.
  await expect(page.getByTestId("failed-workflow-action")).toHaveCount(0);

  // The composer is the other door, and it still names the waiting
  // player (run-view-9).
  const box = page.getByTestId("boss-composer");
  await expect(box).toBeEnabled();
  await expect(box).toHaveAttribute("placeholder", /reply to coder/i);
  await expect(
    notice.evaluate(
      (el, id) =>
        Boolean(
          el.compareDocumentPosition(
            document.querySelector(`[data-testid="${id}"]`)!,
          ) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      "boss-composer",
    ),
  ).resolves.toBe(true);

  // End run asks first, and a refused ending is reported with the
  // transcript and the question intact (run-view-130).
  await page.getByTestId("failed-workflow-drop").click();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveText("This run cannot resume.");
  await expect(notice).toContainText("Your commits, branch and conversation stay. Ending the run won't close pull requests or cancel auto-merge.");
  await expect(page.getByTestId("failed-workflow-drop-keep")).toBeFocused();
  await page.getByTestId("failed-workflow-drop-keep").click();
  await expect(page.getByTestId("failed-workflow-drop")).toBeFocused();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveCount(0);
  await page.getByTestId("failed-workflow-drop").click();
  await page.getByTestId("failed-workflow-drop-confirm").click();
  await expect(page.getByTestId("failed-workflow-error")).toContainText(
    "no way to end its run",
  );
  await expect(page.getByTestId("failed-workflow-drop")).toBeFocused();
  await expect(notice).toBeVisible();
  await expect(page.getByTestId("question-bubble")).toBeVisible();

  // Answering leaves the park, and the way out goes with it.
  await box.fill("Yes, migrate them too");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByTestId("captain-pane")).toContainText("/code finished");
  await expect(notice).toHaveCount(0);
});

// Read the real shell's published controls as fixture data. All assertions
// and activations below go through the served page.
async function publishedPark(app: App): Promise<ParkedRun> {
  const session = (await app.core.command("session.list", {})).find(
    (entry) => entry.projectId === app.projectId && entry.parked,
  );
  if (!session?.parked) throw new Error("the real shell did not publish a parked run");
  return session.parked;
}

const languages = [
  {
    locale: "en", name: "English", retry: "Retry", investigate: "Investigate",
    options: "More options", end: "End run", keep: "Keep", earlier: "Earlier step",
    retrying: "Retrying…", investigating: "Investigating…", ending: "Ending…", working: "Working…",
    unchanged: "nothing has changed since it failed",
    abandon: "Abandoning ends this engagement without recording a verdict.",
  },
  {
    locale: "zh-CN", name: "Simplified Chinese", retry: "重试", investigate: "排查",
    options: "更多选项", end: "结束运行", keep: "保留", earlier: "之前的步骤",
    retrying: "重试中…", investigating: "排查中…", ending: "结束中…", working: "执行中…",
    unchanged: "自失败以来没有任何变化",
    abandon: "终止本次尝试后，当前任务将结束，不会记录裁定。",
  },
] as const;
type Language = (typeof languages)[number];

function recovery(page: Page, action: ParkedRunAction): Locator {
  return page.getByTestId("failed-workflow-action").and(
    page.locator(`[data-action-id="${action.id}"]`),
  );
}

async function openOptions(page: Page): Promise<Locator> {
  const opener = page.getByTestId("failed-workflow-options");
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  await expect(opener).toHaveAttribute("aria-expanded", "true");
  const choices = page.getByTestId("failed-workflow-choices");
  await expect(choices).toBeVisible();
  await expect(choices).toHaveJSProperty("tagName", "UL");
  return choices;
}

async function expectChoices(page: Page, actions: ParkedRunAction[], language: Language) {
  const choices = await openOptions(page);
  await expect(choices.getByTestId("failed-workflow-action")).toHaveText(actions.map((action) => action.label));
  await expect(choices.getByTestId("failed-workflow-action")).toHaveCount(actions.length);
  for (const action of actions) {
    const button = recovery(page, action);
    await expect(button).toHaveAttribute("data-action-id", action.id);
    await expect(button).toHaveText(action.label);
    const item = button.locator("xpath=ancestor::li[1]");
    if (action.id.startsWith("jump:")) {
      await expect(item).toContainText(language.earlier);
      await expect(button).toHaveAccessibleDescription(new RegExp(language.earlier));
    }
    if (action.standing === "no-op" || action.standing === "blocked") {
      await expect(button).toBeDisabled();
      // The fixture's reconciliation is a no-op: the reason is readable
      // before selection, as well as in the disabled button's tooltip.
      await expect(item).toContainText(language.unchanged);
      const separator = language.locale === "en" ? ": " : "：";
      await expect(button).toHaveAttribute("title", `${action.label}${separator}${language.unchanged}`);
    } else {
      await expect(button).toBeEnabled();
    }
  }
  const enabled = choices.locator("button:enabled");
  if (await enabled.count()) await expect(enabled.first()).toBeFocused();
  else await expect(choices).toBeFocused();
  return choices;
}

async function expectRow(page: Page, park: ParkedRun, language: Language) {
  const retry = park.actions.filter((action) => action.id.startsWith("retry:"));
  // This fixture offers exactly one retry, or none on unresolved effects.
  if (retry.length > 1) throw new Error("this journey needs the shell's single-retry fixture");
  const row = page.getByTestId("failed-workflow-row");
  await expect(row.getByRole("button")).toHaveText([
    ...(retry.length ? [language.retry] : []),
    ...(park.investigation ? [language.investigate] : []),
    language.options,
    language.end,
  ]);
  await expect(row.locator('[data-primary="true"]')).toHaveCount(retry.length);
  if (retry.length) {
    const button = recovery(page, retry[0]);
    await expect(button).toHaveAttribute("data-primary", "true");
    await expect(button).toHaveAttribute("title", retry[0].label);
    await expect(page.getByTestId("failed-workflow-retry-description")).toHaveText(retry[0].label);
  } else {
    await expect(page.getByTestId("failed-workflow-retries")).toHaveCount(0);
    await expect(page.getByTestId("failed-workflow-retry-description")).toHaveCount(0);
  }
  const investigate = page.getByTestId("failed-workflow-investigate");
  await expect(investigate).toHaveCount(park.investigation ? 1 : 0);
}

// The browser, fonts and real container queries decide fit. Measure the
// actual row, then its busy labels in an otherwise identical copied row:
// a model-free ending can settle before Playwright sees its busy state.
async function expectRecoveryFit(page: Page, language: Language, requireWrap = true) {
  await settleLayout(page);
  const notice = page.getByTestId("failed-workflow");
  const result = await notice.evaluate((element, words) => {
    const row = element.querySelector<HTMLElement>('[data-testid="failed-workflow-row"]')!;
    const buttons = [...row.querySelectorAll("button")];
    const rowBoxes = buttons.map((button) => button.getBoundingClientRect());
    const box = element.getBoundingClientRect();
    const heading = element.querySelector('[data-testid="failed-workflow-what"]')!.getBoundingClientRect();
    const choices = element.querySelector<HTMLElement>('[data-testid="failed-workflow-choices"]')!;
    const list = choices.getBoundingClientRect();
    const listStyle = getComputedStyle(choices);
    const allButtons = [...element.querySelectorAll("button")];
    const boxes = allButtons.map((button) => button.getBoundingClientRect());
    const overlaps = boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
    const labels = [...choices.querySelectorAll<HTMLElement>('[data-testid="failed-workflow-action"]')];
    const whole = labels.every((button) => [button, ...button.querySelectorAll<HTMLElement>("span")].every((label) =>
      label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1 &&
      getComputedStyle(label).textOverflow !== "ellipsis"));
    const wrapped = labels.some((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1;
    });
    const probe = row.cloneNode(true) as HTMLElement;
    const busy: Record<string, string> = {
      [words.retry]: words.retrying, [words.investigate]: words.investigating, [words.end]: words.ending,
    };
    probe.querySelectorAll("button").forEach((button) => {
      button.textContent = busy[button.textContent?.trim() ?? ""] ?? button.textContent;
      button.disabled = true;
    });
    row.after(probe);
    const busyBoxes = [...probe.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
    const busyFits = busyBoxes.every((busyBox, index) =>
      Math.abs(busyBox.width - rowBoxes[index].width) <= 0.5 &&
      Math.abs(busyBox.height - rowBoxes[index].height) <= 0.5 &&
      busyBox.left >= box.left - 1 && busyBox.right <= box.right + 1);
    const busyLabelsFit = [...probe.querySelectorAll("button")].every((button) =>
      button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1);
    probe.remove();
    const choiceBusyFits = labels.every((button) => {
      const rest = button.getBoundingClientRect().width;
      const copy = button.cloneNode(true) as HTMLElement;
      copy.textContent = words.working;
      button.after(copy);
      const width = copy.getBoundingClientRect().width;
      copy.remove();
      return width <= rest + 0.5;
    });
    const column = element.closest('[data-testid="captain-column"]')!.getBoundingClientRect();
    return {
      equal: rowBoxes.every((item) => Math.abs(item.width - rowBoxes[0].width) <= 0.5 &&
        Math.abs(item.height - rowBoxes[0].height) <= 0.5),
      // Even at 320px the first pair fits side by side, keeping the
      // actions close to the failure rather than a column of buttons.
      firstPairFits: Math.abs(rowBoxes[0].top - rowBoxes[1].top) <= 1,
      ordered: rowBoxes.every((item, i) => i === 0 || item.top > rowBoxes[i - 1].top + 1 ||
        (Math.abs(item.top - rowBoxes[i - 1].top) <= 1 && item.left >= rowBoxes[i - 1].right - 1)),
      inside: boxes.every((item) => item.left >= box.left - 1 && item.right <= box.right + 1 && item.top >= heading.bottom - 1),
      overlaps, whole, wrapped, busyFits, busyLabelsFit, choiceBusyFits,
      listBelow: list.top >= row.getBoundingClientRect().bottom - 1,
      bounded: Number.isFinite(parseFloat(listStyle.maxHeight)) && list.height <= column.height + 1,
      scrollable: ["auto", "scroll"].includes(listStyle.overflowY),
      sideways: element.scrollWidth > element.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth,
      pageTooTall: document.documentElement.scrollHeight > window.innerHeight + 1,
    };
  }, language);
  const { wrapped, ...fit } = result;
  expect(fit).toEqual({
    equal: true, firstPairFits: true, ordered: true, inside: true, overlaps: false, whole: true,
    busyFits: true, busyLabelsFit: true, choiceBusyFits: true, listBelow: true, bounded: true, scrollable: true,
    sideways: false, pageTooTall: false,
  });
  if (requireWrap) expect(wrapped).toBe(true);
  // In a short window the Captain chrome may scroll. Each real button
  // still has a reachable pointer target inside the column and window.
  for (const button of await notice.getByRole("button").all()) {
    await button.scrollIntoViewIfNeeded();
    expect(await button.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const column = element.closest('[data-testid="captain-column"]')!.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.top >= Math.max(0, column.top) - 1 &&
        box.bottom <= Math.min(window.innerHeight, column.bottom) + 1 && !!hit && element.contains(hit);
    })).toBe(true);
  }
}

async function recoveryLayouts(page: Page, language: Language, captainFloor: boolean) {
  await setRail(page, false);
  await page.setViewportSize({ width: 320, height: 800 });
  await openOptions(page);
  await expectRecoveryFit(page, language);
  await page.setViewportSize({ width: 800, height: 400 });
  await openOptions(page);
  await expectRecoveryFit(page, language, false);
  if (captainFloor) {
    await page.setViewportSize({ width: 1280, height: 800 });
    const divider = page.getByTestId("captain-divider");
    await expect(divider).toBeVisible();
    const minimum = Number(await divider.getAttribute("aria-valuemin"));
    while (Number(await divider.getAttribute("aria-valuenow")) > minimum) await divider.press("ArrowLeft");
    await settleLayout(page);
    const column = await page.getByTestId("captain-column").boundingBox();
    expect(column!.width).toBeGreaterThanOrEqual(279);
    expect(column!.width).toBeLessThanOrEqual(281);
    await openOptions(page);
    await expectRecoveryFit(page, language);
  }
}

for (const language of languages) {
  test.describe(`${language.name}: a run parked on real repository evidence`, () => {
    test.use({ locale: language.locale, appOptions: { project: true, park: true } });

    async function failPhase(page: Page, app: App) {
      await openTranslated(page, app);
      await send(page, "Add a line to work.txt");
      const notice = page.getByTestId("failed-workflow");
      await expect(notice).toHaveAttribute("data-reason", "failure");
      await expect(page.getByTestId("failed-workflow-drop")).toBeEnabled();
      await expect(page.getByTestId("failed-workflow-what")).toHaveText(
        language.locale === "en" ? "/code failed at first phase" : "/code 在 first phase 失败",
      );
      return notice;
    }

    test("run-view-149: the cause names the file left uncommitted", async ({ page, app }) => {
      await failPhase(page, app);
      // A continuing call can have more than one exchange. The last
      // exchange leaves the file the failure must name.
      const stray = git(app.projectDir, "ls-files", "--others", "--exclude-standard")
        .split("\n").find((name) => /^stray-\d+\.txt$/.test(name));
      if (!stray) throw new Error("the coder left no residual file");
      const why = page.getByTestId("failed-workflow-why");
      await expect(why).toContainText(stray);
      await expect(why).toHaveText(language.locale === "en"
        ? /^The step (?:created commit [a-f0-9]{8} but )?left uncommitted changes: stray-\d+\.txt\.$/
        : /^该步骤(?:创建了提交 [a-f0-9]{8}，但仍有|留下了)未提交的更改：stray-\d+\.txt。$/);
    });

    test("run-view-149: published choices, abandonment confirmation and a named recovery fit", async ({ page, app }) => {
      // As in core-service-99, the coder undoes a pending deletion.
      // This requires reconciliation even on a shell that can retry a
      // call with residual files alone.
      const path = join(app.projectDir, "work.txt");
      await writeFile(path, "baseline\n");
      git(app.projectDir, "add", "work.txt");
      git(app.projectDir, "commit", "-q", "-m", "Seed work.txt");
      await unlink(path);
      const notice = await failPhase(page, app);
      await expect(page.getByTestId("failed-workflow-options")).toBeEnabled();
      await expect(page.getByTestId("failed-workflow-why")).toHaveText(language.locale === "en"
        ? "Existing uncommitted changes were lost: work.txt."
        : "原有的未提交更改已丢失：work.txt。");
      const park = await publishedPark(app);
      await expectRow(page, park, language);
      await expect(page.getByTestId("failed-workflow-action")).toHaveCount(0);
      const choices = await expectChoices(page, park.actions, language);
      expect(await choices.getByTestId("failed-workflow-action").evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("data-action-id")),
      )).toEqual(["reconcile:unresolved-effect", "abandon:unresolved-effect"]);
      const abandon = recovery(page, park.actions[1]);
      await abandon.press("ArrowUp");
      // A ready reconciliation precedes abandonment. If it is a no-op,
      // the arrows wrap around the only enabled choice.
      await expect(choices.locator("button:enabled").first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(abandon).toBeFocused();
      await recoveryLayouts(page, language, false);

      const bubbles = page.getByTestId("captain-pane").getByTestId("boss-bubble");
      const before = await bubbles.count();
      const draft = "Keep this draft while I decide.";
      const composer = page.getByTestId("boss-composer");
      await composer.fill(draft);
      await openOptions(page);
      const ask = page.getByTestId("failed-workflow-abandon-ask");
      const keep = page.getByTestId("failed-workflow-abandon-keep");
      const confirm = page.getByTestId("failed-workflow-abandon-confirm");
      await abandon.click();
      await expect(ask).toHaveText(language.abandon);
      await expect(confirm).toHaveText(park.actions[1].label);
      await expect(keep).toHaveText(language.keep);
      await expect(keep).toBeFocused();
      await keep.click();
      await expect(abandon).toBeFocused();
      await expect(ask).toHaveCount(0);
      await expect(bubbles).toHaveCount(before);
      await abandon.press("Enter");
      await expect(keep).toBeFocused();
      await keep.press("Escape");
      await expect(ask).toHaveCount(0);
      await expect(abandon).toBeFocused();
      await expect(choices).toBeVisible();
      await expect(bubbles).toHaveCount(before);
      await abandon.press("Escape");
      await expect(choices).toHaveCount(0);
      const opener = page.getByTestId("failed-workflow-options");
      await expect(opener).toBeFocused();
      await expect(composer).toHaveValue(draft);

      // Opening End run dismisses the choices before its own guardrail.
      await openOptions(page);
      const end = page.getByTestId("failed-workflow-drop");
      await end.click();
      await expect(choices).toHaveCount(0);
      await expect(page.getByTestId("failed-workflow-drop-keep")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(end).toBeFocused();
      await expect(bubbles).toHaveCount(before);
      await openOptions(page);
      await abandon.click();
      await confirm.click();
      await expect(bubbles).toHaveCount(before + 1, { timeout: 120_000 });
      await expect(bubbles.last()).toHaveText(park.actions[1].label);
      await expect(notice).toHaveCount(0, { timeout: 120_000 });
      await expect(bubbles).toHaveCount(before + 1);
      await expect(page.getByTestId("failed-workflow-error")).toHaveCount(0);
    });
  });

  test.describe(`${language.name}: a run parked on a player's failure`, () => {
    test.use({ locale: language.locale, appOptions: { project: true, failPlayer: true } });

    test("run-view-165: the shared row and earlier-step choices fit, and a resume runs once", async ({ page, app }) => {
      await (language.locale === "en" ? open(page, app) : openTranslated(page, app));
      await send(page, "Add a line to work.txt");
      const notice = page.getByTestId("failed-workflow");
      await expect(notice).toBeVisible({ timeout: 120_000 });
      await expect(page.getByTestId("failed-workflow-options")).toBeEnabled();
      await expect(notice).toHaveAttribute("data-reason", "failure");
      const park = await publishedPark(app);
      await expect(page.getByTestId("failed-workflow-action")).toHaveCount(1);
      await expect(page.getByTestId("failed-workflow-action")).toHaveAttribute("data-action-id", /^retry:/);
      const resumes = park.actions.filter((action) => !action.id.startsWith("retry:"));
      await expectRow(page, park, language);
      await expect(page.getByTestId("failed-workflow-choices")).toHaveCount(0);
      await expectChoices(page, resumes, language);
      for (const button of await page.getByTestId("failed-workflow-choices").getByRole("button").all()) {
        await expect(button).toHaveAttribute("data-action-id", /^jump:/);
      }
      await recoveryLayouts(page, language, true);

      const opener = page.getByTestId("failed-workflow-options");
      await opener.click();
      await expect(page.getByTestId("failed-workflow-choices")).toHaveCount(0);
      await expect(opener).toBeFocused();
      await openOptions(page);
      await page.getByTestId("boss-composer").click();
      await expect(page.getByTestId("failed-workflow-choices")).toHaveCount(0);
      await expect(page.getByTestId("boss-composer")).toBeFocused();
      await expectChoices(page, resumes, language);
      const enabled = resumes.filter((action) => !action.standing || action.standing === "ready");
      if (!enabled.length) throw new Error("the real shell published no enabled earlier-step resume");
      const resume = recovery(page, enabled[0]);
      await resume.press("ArrowDown");
      await expect(recovery(page, enabled[enabled.length > 1 ? 1 : 0])).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(resume).toBeFocused();
      const bubbles = page.getByTestId("captain-pane").getByTestId("boss-bubble");
      const before = await bubbles.count();
      await resume.press("Enter");
      await expect(bubbles).toHaveCount(before + 1, { timeout: 120_000 });
      await expect(bubbles.last()).toHaveText(enabled[0].label);
      // This coder fails again. Settlement retains the same way back,
      // without another Boss turn or an invented success outcome.
      await expect(page.getByTestId("failed-workflow-options")).toBeEnabled({ timeout: 120_000 });
      await expect(notice).toBeVisible();
      await expect(bubbles).toHaveCount(before + 1);
      await expect(page.getByTestId("failed-workflow-error")).toHaveCount(0);
    });
  });
}

test.describe("the shell's read-only diagnosis", () => {
  test.use({ appOptions: { project: true, failPlayer: true } });

  test("run-view-206: only an advertised investigation can diagnose a failed run", async ({ page, app }) => {
    await open(page, app);
    await send(page, "Add a line to work.txt");
    const notice = page.getByTestId("failed-workflow");
    await expect(notice).toHaveAttribute("data-reason", "failure");
    await expect(notice.getByRole("button", { name: "Retry", exact: true })).toBeEnabled();
    const { investigation } = await publishedPark(app);
    const investigate = notice.getByRole("button", { name: "Investigate", exact: true });
    if (!investigation) {
      await expect(investigate).toHaveCount(0);
      return;
    }

    const bubbles = page.getByTestId("boss-bubble");
    const before = await bubbles.count();
    const draft = page.getByTestId("boss-composer");
    await draft.fill("Keep this draft");
    await investigate.click();
    await expect(page.getByTestId("captain-pane")).toContainText(
      "The provider refused the coder's call before any files changed.",
    );
    await expect(investigate).toBeEnabled();
    await expect(notice).toHaveAttribute("data-reason", "failure");
    await expect(bubbles).toHaveCount(before + 1);
    await expect(bubbles.last()).toHaveText(investigation.label);
    await expect(draft).toHaveValue("Keep this draft");
  });
});
