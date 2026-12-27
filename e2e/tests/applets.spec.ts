// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// An applet in the IDE (applets-8, DR-161, DR-172): a release holding an
// applet whose page lists the working folder through `~/` and shows its
// README is added to the project or globally. After Specs, Overview
// and Packages, its tab's "from <package> <version>" returns to the
// package even with an authoring session open. The frame it
// shows is sandboxed and confined — a navigation of the frame off the
// endpoint's origin refused — Reload reads the README again, and Remove
// in the package row's overflow takes the tab away.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { APPLET_ID, APPLET_PACKAGE, APPLET_VERSION, publishAppletRelease } from "@sublang/spex-core/testing";

import {
  addPackages,
  expect,
  open,
  packageRow,
  packagesSection,
  playbooksSurface,
  projectTab,
  projectTabControl,
  rowAct,
  surfaceEntry,
  test,
  uiDist,
} from "../src/harness";

test.use({ appOptions: { project: true, host: { registry: true }, independentRegistry: true } });

for (const scope of ["project", "global"] as const) test(`applets-8: a ${scope} applet opens its package over a draft, reloads in a confined frame and leaves with its package`, async ({ page, app }) => {
  test.setTimeout(180_000);
  const registry = app.registry;
  if (!registry) throw new Error("a stand-in registry is required");
  await publishAppletRelease(join(app.home, "applet-release"), registry);
  const readme = "Applet journey: the first README.\n";
  writeFileSync(join(app.projectDir, "README.md"), readme);
  mkdirSync(join(app.projectDir, "notes"), { recursive: true });
  writeFileSync(join(app.projectDir, "notes", "today.md"), "A note.\n");
  // The served page's policy refusing a frame says so on the console.
  const refusals: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|frame-src/i.test(message.text())) refusals.push(message.text());
  });

  await open(page, app);
  if (scope === "project") await projectTab(page, "Packages");
  else await playbooksSurface(page);
  const packages = await addPackages(packagesSection(page, scope), "Registry");
  await packages.getByTestId("registry-query").fill("report-kit");
  const result = packages.getByTestId(`registry-result-${APPLET_PACKAGE}`);
  await expect(result).toBeVisible();
  await result.getByTestId(`registry-add-${APPLET_PACKAGE}`).click();
  const row = packageRow(packages, APPLET_PACKAGE);
  await expect(row.getByTestId(`env-installed-${APPLET_PACKAGE}`)).toHaveText("Installed");
  await expect(row).toContainText("1 applet");

  // Leave a draft open where the package is installed (applets-2).
  const command = page.getByTestId("new-playbook-id");
  await command.fill("report-draft");
  await command.press("Enter");
  await expect(page.getByTestId("authoring-workspace")).toBeVisible();
  if (scope === "global") await surfaceEntry(page, "Workspace").click();

  // The applet follows the three pinned tabs (applets-1, run-view-58).
  const strip = page.getByRole("tablist", { name: "Sessions and project views" });
  const tab = strip.getByRole("tab", { name: APPLET_ID, exact: true });
  await expect(tab).toBeVisible();
  await expect(tab).toHaveAttribute("title", `Applet from ${APPLET_PACKAGE} ${APPLET_VERSION}`);
  const views = await strip.getByRole("tab").evaluateAll((tabs) =>
    tabs.map((each) => each.getAttribute("data-testid") ?? "").filter((id) => id.startsWith("workspace-tab-")),
  );
  expect(views).toEqual([
    "workspace-tab-specs",
    "workspace-tab-overview",
    "workspace-tab-packages",
    await tab.getAttribute("data-testid"),
  ]);

  // Shown, it fills the pane with a sandboxed frame under the line
  // "from <package> <version>" (applets-2), whose page lists the
  // working folder and shows the README read through the core
  // (applets-4).
  await tab.click();
  await expect(page.getByTestId("applet-source")).toHaveText(`from ${APPLET_PACKAGE} ${APPLET_VERSION}`);
  const iframe = page.locator("iframe[sandbox]");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-downloads");
  await expect(iframe).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(iframe).toHaveAttribute("src", /^http:\/\/127\.0\.0\.1:\d+\/applets\/[A-Za-z0-9_-]{43}\/$/);
  const frame = page.frameLocator("iframe[sandbox]");
  await expect(frame.locator("#readme")).toHaveText(readme.trim());
  await expect(frame.locator('#listing li[data-kind="file"]', { hasText: "README.md" })).toBeVisible();
  await expect(frame.locator('#listing li[data-kind="folder"]', { hasText: "notes" })).toBeVisible();

  // The page's origin is opaque: it reaches neither the IDE's document
  // nor any storage (applets-2, applets-5).
  const applet = page.frames().find((candidate) => /\/applets\//.test(candidate.url()));
  if (!applet) throw new Error("the applet's frame is not loaded");
  expect(await applet.evaluate(() => {
    try {
      return window.parent.document ? "reached" : "none";
    } catch {
      return "threw";
    }
  })).toBe("threw");
  expect(await applet.evaluate(() => {
    try {
      window.localStorage.setItem("probe", "1");
      return "reached";
    } catch {
      return "threw";
    }
  })).toBe("threw");
  // Sent no referrer, the page learns nothing of the IDE page's address
  // (applets-2) — on the served shell the frame's address shares that
  // page's origin, so a referrer would carry its whole address.
  expect(await applet.evaluate(() => document.referrer)).toBe("");

  // The frame navigates nowhere but the endpoint's origin (applets-9):
  // the page's own script sending its frame to a sink at another
  // loopback port, the README's text in the URL, is refused — the sink
  // hears nothing, no frame stands at the sink's origin, the page's
  // console names `frame-src`, and the Reload that follows brings the
  // page back. Chromium commits its own refusal page in the frame.
  expect(refusals).toEqual([]);
  const hits: string[] = [];
  const sink = createServer((req, res) => {
    hits.push(req.url ?? "");
    res.end("ok");
  });
  await new Promise<void>((resolve) => sink.listen(0, "127.0.0.1", resolve));
  try {
    const sinkPort = (sink.address() as AddressInfo).port;
    await applet.evaluate((port) => {
      location.assign(`http://127.0.0.1:${port}/?d=${encodeURIComponent(document.getElementById("readme")?.textContent ?? "")}`);
    }, sinkPort).catch(() => undefined);
    await page.waitForTimeout(1500);
    expect(hits).toEqual([]);
    expect(page.frames().map((candidate) => candidate.url())).not.toContainEqual(expect.stringContaining(`127.0.0.1:${sinkPort}`));
    expect(refusals.some((line) => /frame-src/.test(line))).toBe(true);
  } finally {
    sink.close();
  }

  // After an edit to the README, Reload shows the new text (applets-2).
  const edited = "Applet journey: the README after an edit.\n";
  writeFileSync(join(app.projectDir, "README.md"), edited);
  await page.getByTestId("applet-reload").click();
  await expect(frame.locator("#readme")).toHaveText(edited.trim());

  // The served page's policy frames `'self'` alone (applets-9), and the
  // staged bundle's page — the desktop's `file://` copy as built —
  // the loopback origins (applets-6).
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(policy).toMatch(/frame-src 'self'$/);
  const built = readFileSync(join(uiDist, "index.html"), "utf8");
  expect(built).toContain("frame-src 'self' http://127.0.0.1:* http://localhost:*");

  // The explicit destination wins over the workspace, and the draft
  // still opens from the list (applets-2, playbook-library-52).
  await page.getByTestId("applet-source").click();
  if (scope === "project") await expect(projectTabControl(page, "Packages")).toHaveAttribute("aria-selected", "true");
  else await expect(surfaceEntry(page, "Playbooks")).toHaveAttribute("aria-current", "page");
  await expect(row).toBeInViewport();
  await page.getByTestId("draft-open-report-draft").click();
  await expect(page.getByTestId("authoring-workspace")).toBeVisible();
  await page.getByTestId("workspace-back").click();

  // Remove in the package row's overflow — no other package requiring
  // it, so with no confirm — takes the tab away (applets-1,
  // playbook-library-92).
  await (await rowAct(row, "Remove")).click();
  await expect(row).toHaveCount(0);
  if (scope === "global") await surfaceEntry(page, "Workspace").click();
  await expect(strip.getByRole("tab", { name: "Overview" })).toBeVisible();
  await expect(strip.getByRole("tab", { name: APPLET_ID, exact: true })).toHaveCount(0);
  await expect(page.locator("iframe[sandbox]")).toHaveCount(0);
});
