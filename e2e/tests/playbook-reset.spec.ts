// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { DEVELOP_RUN } from "@sublang/spex-core/testing";
import { builtinPackage } from "../../packages/core/dist/builtins.js";
import { clonePath, expect, open, send, surfaceEntry, test } from "../src/harness";

test.use({ appOptions: { project: true, host: { registry: true }, independentRegistry: true, seed: true, develop: {}, agentDelayMs: 1 } });

test("playbook-library-130: explicitly reset an earlier global environment offline", async ({ page, app }) => {
  test.setTimeout(120_000);
  await app.core.command("draft.create", { projectId: app.ownKey, draftId: "reset-draft", org: "acme", license: "MIT" });
  await app.stop();
  const root = clonePath(app.dataDir, app.ownKey);
  const requestsPath = join(root, "spex.yaml");
  const lockPath = join(root, "spex.lock");
  const earlierRequests = "# Keep until explicitly reset\nformat: 1\npackages:\n  legacy/notes:\n    version: ^1.0.0\n";
  const earlierLock = "# Keep this lock too\nformat: 1\npackages: {}\n";
  writeFileSync(requestsPath, earlierRequests);
  writeFileSync(lockPath, earlierLock);
  rmSync(join(root, ".spex", "packages"), { recursive: true, force: true });
  // The registry seam routes the canonical registry to this host too.
  // Both are closed before this boot, including the reset and real run.
  await app.registry!.close();
  await app.host!.close();
  await app.start();

  await open(page, app);
  // The home opens on the explanation, which leads to the reset.
  const explanation = "Your global playbooks were set up by an earlier version of Spex. “Reset to built-in playbooks” on the Playbooks page restores the built-in playbooks and replaces every other global package request.";
  const band = page.getByTestId("global-reset-banner");
  await expect(band).toContainText(explanation);
  await band.getByRole("button", { name: "Open Playbooks", exact: true }).click();
  const surface = page.getByTestId("playbooks-surface");
  await expect(surfaceEntry(page, "Playbooks")).toHaveAttribute("aria-current", "page");
  await expect(band).toHaveCount(0);
  await expect(surface.getByTestId("environment-error")).toHaveText(explanation);
  await expect(surface.getByTestId("registry-account")).toHaveCount(0);
  const reset = surface.getByRole("button", { name: "Reset to built-in playbooks", exact: true });
  await expect(reset).toHaveCount(1);
  await expect(reset).toHaveAccessibleDescription(explanation);
  await expect(surface.getByTestId("add-open")).toHaveCount(0);
  await expect(surface.getByTestId("drafts-section")).toHaveCount(0);
  await expect(surface.getByTestId("new-playbook")).toHaveCount(0);
  await expect(surface.getByTestId(/^playbook-card-/)).toHaveCount(0);
  expect((await app.core.command("library.builtins", {})).builtins).toEqual([]);
  expect(readFileSync(requestsPath, "utf8")).toBe(earlierRequests);
  expect(readFileSync(lockPath, "utf8")).toBe(earlierLock);

  await reset.click();
  await expect(reset).toHaveCount(0);
  await expect(surface.getByTestId("environment-error")).toHaveCount(0);
  await expect(surface.getByTestId("playbook-card-dev")).toBeVisible();
  const registry = await app.core.command("registry.get", { repository: app.ownKey });
  expect(registry.origin).toBe("https://spex.sublang.ai");
  expect(registry.account).toBeNull();
  await expect(surface.getByTestId("registry-chooser")).toHaveText(`Registry: ${registry.displayName}`);
  await expect(surface.getByTestId("registry-signin")).toHaveText("Sign in");
  await expect(surface.getByTestId("add-open")).toBeVisible();
  await expect(surface.getByTestId("drafts-section")).toContainText("reset-draft");
  await expect(surface.getByRole("heading", { name: "Authoring", exact: true })).toBeVisible();
  await expect(surface.getByTestId("new-playbook")).toBeVisible();
  const shipped = builtinPackage().version;
  expect(parse(readFileSync(requestsPath, "utf8"))).toEqual({
    format: 2,
    registry: "https://spex.sublang.ai",
    packages: { "sublang/playbooks": { version: `^${shipped}` } },
  });
  const lock = parse(readFileSync(lockPath, "utf8"));
  expect(lock.format).toBe(2);
  expect(Object.keys(lock.packages)).toEqual(["sublang/playbooks"]);
  expect(lock.packages["sublang/playbooks"].source.version).toBe(shipped);
  expect((await app.core.command("environment.get", { repository: app.ownKey })).packages)
    .toMatchObject([{ name: "sublang/playbooks", version: shipped, installed: true }]);
  const current = [readFileSync(requestsPath), readFileSync(lockPath)];
  await expect(app.core.command("environment.reset", { repository: app.ownKey }))
    .rejects.toThrow("invalid_request Only an earlier-format global environment can be reset.");
  expect([readFileSync(requestsPath), readFileSync(lockPath)]).toEqual(current);

  for (const name of ["Dashboard", "Space", "Settings", "Workspace"] as const) {
    await surfaceEntry(page, name).click();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(band).toHaveCount(0);
  }
  await send(page, `/dev ${DEVELOP_RUN.request}`);
  await expect(page.getByTestId("captain-pane")).toContainText(DEVELOP_RUN.closing, { timeout: 60_000 });
});
