// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A new home whose registry cannot be reached (playbook-library-133,
// DR-271): the app opens, a project's Packages tab leads to what
// is missing, and the default playbooks show once the registry answers.

import { expect, open, packageRow, packagesSection, playbookCard, projectTab, surfaceEntry, test } from "../src/harness";

const SEVEN = ["branch", "code", "decide", "dev", "inspect", "pr", "review"];

test.use({ appOptions: { config: "none", fresh: true, registryDown: true, project: true } });

test("playbook-library-133: a new home opens without its registry and installs the default playbooks once it answers", async ({ page, app }) => {
  await open(page, app);
  // The project's tab says why nothing is listed by leading there
  // (playbook-library-1).
  const empty = (await projectTab(page, "Packages")).getByTestId("playbooks-empty");
  await expect(empty).toContainText("No playbooks yet");
  await expect(page.getByTestId("playbooks-global")).toHaveCount(0);
  await empty.getByRole("button", { name: "Open Playbooks" }).press("Enter");
  await expect(surfaceEntry(page, "Playbooks")).toHaveAttribute("aria-current", "page");
  // The tab left with its button, and focus followed (run-view-50).
  await expect(page.getByRole("main")).toBeFocused();
  const surface = page.getByTestId("playbooks-surface");
  const global = packagesSection(page, "global");
  await expect(global.getByTestId("environment-unresolved")).toHaveText("spex.sublang.ai could not be reached — Spex keeps trying");
  await expect(global.getByTestId(/^env-installed-/)).toHaveText(SEVEN.map(() => "Not installed"));
  for (const id of SEVEN) await expect(packageRow(global, `sublang/${id}`)).toBeVisible();
  // The new home's config names all seven already, and none reads as
  // failing (playbook-library-2).
  expect(app.readConfig()).toContain("review:");
  await expect(surface.getByTestId(/^playbook-(invalid|aside)-/)).toHaveCount(0);

  app.answerRegistry();
  for (const id of SEVEN) {
    const name = `sublang/${id}`;
    const row = packageRow(global, name);
    await expect(row.getByTestId(`env-installed-${name}`)).toHaveText("Installed", { timeout: 30_000 });
    await expect(row.getByTestId(`env-version-${name}`)).toHaveText("1.0.0");
    await expect(playbookCard(surface.getByTestId(`surface-playbooks-${name}`), id)).toBeVisible();
  }
  await expect(global.getByTestId("environment-unresolved")).toHaveCount(0);
});
