// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The failed-workflow round trip (run-view-132, DR-062, DR-075): a
// workflow parked in its recoverable failure state used to offer
// nothing but prose in the composer. The notice now draws one control
// per action the session summary publishes for that run, plus End run,
// and none asks a model to read prose. This file proves both shapes
// against the served page (run-view-149, run-view-132):
//
// - a run the real shell parked on real repository evidence (DR-241),
//   which really advertises its two controls — the reconciliation a
//   complete receipt makes a no-op, disabled with its reason, and the
//   abandonment that runs as a named turn;
// - a run the real shell parked on its coder's failure (DR-117), whose
//   resume from an earlier step folds behind one control beside the
//   retry and opens whole in place (run-view-165);
// - the fallback with End run alone, for a session whose controls were never
//   captured: the notice appearing and standing through settlement,
//   naming the composer as the way on, refusing an ending the opened
//   run cannot satisfy with its cause and leaving the page intact,
//   backing out of End run's confirm having sent nothing, and no
//   control's busy form widening it at 320 pixels.

import type { Page } from "@playwright/test";

import { test, expect, open, openTranslated, send } from "../src/harness";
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
    const retained = "你的提交、分支和对话都会保留。";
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
  await expect(notice).toContainText("Your commits, branch and conversation stay.");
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

  await checkEndingFit(page, "Your commits, branch and conversation stay.");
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
  await expect(notice).toBeVisible();
  await expect(captain).toContainText("workflow failed; awaiting Boss recovery.");
  await expect(page.getByTestId("boss-composer")).toBeEnabled();

  // The confirm is a guardrail, not a formality: Keep backs out having
  // sent nothing (DR-010 §4).
  await page.getByTestId("failed-workflow-drop").click();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveText("This run cannot resume.");
  await expect(notice).toContainText("Your commits, branch and conversation stay.");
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
  await expect(notice).toContainText("Your commits, branch and conversation stay.");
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
  await expect(notice).toContainText("Your commits, branch and conversation stay.");
  await expect(page.getByTestId("failed-workflow-drop-keep")).toBeFocused();
  await page.getByTestId("failed-workflow-drop-keep").click();
  await expect(page.getByTestId("failed-workflow-drop")).toBeFocused();
  await expect(page.getByTestId("failed-workflow-confirm-ask")).toHaveCount(0);
  await page.getByTestId("failed-workflow-drop").click();
  await page.getByTestId("failed-workflow-drop-confirm").click();
  await expect(page.getByTestId("failed-workflow-error")).toContainText(
    "no way to end its run",
  );
  await expect(notice).toBeVisible();
  await expect(page.getByTestId("question-bubble")).toBeVisible();

  // Answering leaves the park, and the way out goes with it.
  await box.fill("Yes, migrate them too");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByTestId("captain-pane")).toContainText("/code finished");
  await expect(notice).toHaveCount(0);
});

// The published-control path, over a run the real shell really parked
// (run-view-149, DR-241): the Captain's decision starts the real /code
// root, its coder commits the phase and leaves a stray file behind, and
// Playbook fences the run over the residual — so what the notice draws
// is what the runtime advertised, standings and all.
test.describe("a run parked on real repository evidence", () => {
  test.use({ appOptions: { project: true, park: true } });

  test("run-view-149: the notice draws one control per advertised action, and a named one runs", async ({
    page,
    app,
  }) => {
    await open(page, app);
    await send(page, "Add a line to work.txt");

    const notice = page.getByTestId("failed-workflow");
    await expect(notice).toBeVisible({ timeout: 120_000 });
    await expect(notice).toHaveAttribute("data-reason", "failure");
    await expect(page.getByTestId("failed-workflow-what")).toHaveText(
      "/code failed at first phase",
    );
    // Why, in the catalogue's phrase for the cause the runtime
    // attached — the residual commit, with the path it left behind.
    await expect(page.getByTestId("failed-workflow-why")).toContainText(
      "left uncommitted changes: stray-1.txt.",
    );

    // One control per advertised action, in the run's own labels: the
    // reconciliation a complete receipt makes pointless, and the
    // abandonment beside it.
    const controls = page.getByTestId("failed-workflow-action");
    await expect(controls).toHaveCount(2);
    const control = (id: string) =>
      page.locator(
        `[data-testid="failed-workflow-action"][data-action-id="${id}"]`,
      );
    const reconcile = control("reconcile:unresolved-effect");
    const abandon = control("abandon:unresolved-effect");
    // The no-op stays visible and disabled, its reason a phrase in its
    // tooltip — nothing is chosen for the Boss and nothing hidden.
    await expect(reconcile).toBeDisabled();
    await expect(reconcile).toHaveAttribute(
      "title",
      "Retry unresolved effect reconciliation: nothing has changed since it failed",
    );
    await expect(page.getByTestId("failed-workflow-next")).toContainText(
      "nothing has changed since it failed",
    );
    await expect(abandon).toBeEnabled();
    // End run names the ending without changing its stored Boss label.
    await expect(page.getByTestId("failed-workflow-drop")).toHaveAttribute(
      "title",
      "End run",
    );

    // The labels here are the runtime's own, and a runtime's label runs
    // as long as its state description (DR-041, run-view-128): at the
    // reflow floor each control still sits under the words and inside
    // the notice's box, its label ellipsing at the control's width
    // rather than the control growing past the notice and taking End run
    // out of it with it. run-view-132 measures this over End run alone;
    // only here are the advertised controls real. A simulated document
    // cannot measure layout, so the evidence is here.
    await setRail(page, false);
    await page.setViewportSize({ width: 320, height: 800 });
    await settleLayout(page);
    expect(
      await notice.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const words = el
          .querySelector('[data-testid="failed-workflow-what"]')!
          .getBoundingClientRect();
        const controls = [...el.querySelectorAll("button")].map((button) =>
          button.getBoundingClientRect(),
        );
        return {
          // Both advertised controls and End run, every one of them
          // measured: a control left unweighed is one free to stray.
          count: controls.length,
          under: controls.every((c) => c.top >= words.bottom - 1),
          inside: controls.every(
            (c) => c.left >= box.left - 1 && c.right <= box.right + 1,
          ),
          clipped: el.scrollWidth > el.clientWidth + 1,
        };
      }),
    ).toEqual({ count: 3, under: true, inside: true, clipped: false });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await setRail(page, true);
    await settleLayout(page);

    // Activating one runs it as the next turn, which lands in the
    // thread under the action's own Boss-facing label, and the run
    // leaves its park with the notice.
    await abandon.click();
    await expect(page.getByTestId("captain-pane")).toContainText(
      "Abandon unresolved workflow attempt",
      { timeout: 120_000 },
    );
    await expect(notice).toHaveCount(0, { timeout: 120_000 });
    await expect(page.getByTestId("failed-workflow-error")).toHaveCount(0);
  });
});

// The resumes folded (run-view-165, DR-117): a run the real shell
// parked on its coder's failure advertises a retry of that step and a
// resume from an earlier one, each labelled with the step's own
// description. The row keeps the retry and End run; the resume stands
// behind one control that opens it, whole, in place.
test.describe("a run parked on a player's failure", () => {
  test.use({ appOptions: { project: true, failPlayer: true } });

  test("run-view-165: the resumes fold behind one control, open whole in place, and fit at 320px", async ({
    page,
    app,
  }) => {
    await open(page, app);
    await send(page, "Add a line to work.txt");

    const notice = page.getByTestId("failed-workflow");
    await expect(notice).toBeVisible({ timeout: 120_000 });
    await expect(notice).toHaveAttribute("data-reason", "failure");

    // Folded: the retry in the runtime's own label, one door to the
    // resumes, End run — and no resume drawn.
    const drawn = page.getByTestId("failed-workflow-action");
    await expect(drawn).toHaveCount(1);
    await expect(drawn.first()).toHaveAttribute("data-action-id", /^retry:/);
    await expect(drawn.first()).toHaveText(/^Retry: /);
    const door = page.getByTestId("failed-workflow-resumes");
    await expect(door).toHaveText("Resume from an earlier step…");
    await expect(door).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("failed-workflow-resume-list")).toHaveCount(0);
    await expect(page.getByTestId("failed-workflow-drop")).toBeVisible();

    // Opened in place: the resume in the runtime's own label.
    await door.click();
    await expect(door).toHaveAttribute("aria-expanded", "true");
    const resumes = page
      .getByTestId("failed-workflow-resume-list")
      .getByTestId("failed-workflow-action");
    await expect(resumes).toHaveCount(1);
    const resume = resumes.first();
    await expect(resume).toHaveAttribute("data-action-id", /^jump:/);
    await expect(resume).toHaveText(/^Resume from: /);
    const label = (await resume.textContent()) ?? "";

    // At the reflow floor, the list open: every control under the
    // words and inside the notice's box, the resume's label wrapping
    // whole within its row rather than clipped (run-view-128, DR-041).
    // A simulated document cannot measure layout, so the evidence is
    // here.
    await setRail(page, false);
    await page.setViewportSize({ width: 320, height: 800 });
    await settleLayout(page);
    expect(
      await notice.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const words = el
          .querySelector('[data-testid="failed-workflow-what"]')!
          .getBoundingClientRect();
        const controls = [...el.querySelectorAll("button")].map((button) =>
          button.getBoundingClientRect(),
        );
        const labels = [
          ...el.querySelectorAll(
            '[data-testid="failed-workflow-resume-list"] [data-testid="failed-workflow-action"] > span',
          ),
        ];
        return {
          // The retry, the door, End run and the resume: every one weighed.
          count: controls.length,
          under: controls.every((c) => c.top >= words.bottom - 1),
          inside: controls.every(
            (c) => c.left >= box.left - 1 && c.right <= box.right + 1,
          ),
          whole: labels.every(
            (span) =>
              span.scrollWidth <= span.clientWidth + 1 &&
              span.scrollHeight <= span.clientHeight + 1 &&
              getComputedStyle(span).textOverflow !== "ellipsis",
          ),
          wrapped: labels.every(
            (span) => span.getBoundingClientRect().height > parseFloat(getComputedStyle(span).lineHeight) * 1.5,
          ),
          clipped: el.scrollWidth > el.clientWidth + 1,
        };
      }),
    ).toEqual({ count: 4, under: true, inside: true, whole: true, wrapped: true, clipped: false });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await setRail(page, true);
    await settleLayout(page);

    // The folded resume is a control of its own: it runs as the next
    // turn, landing in the thread under its own label (run-view-129).
    await resume.click();
    await expect(page.getByTestId("captain-pane")).toContainText(label, {
      timeout: 120_000,
    });
    await expect(page.getByTestId("failed-workflow-error")).toHaveCount(0);
  });
});
