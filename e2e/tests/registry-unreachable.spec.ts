// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A new home whose registry cannot be reached (playbook-library-133,
// DR-271): the app opens, says what is missing, and shows the default
// playbooks once the registry answers.

import { expect, open, packageRow, packagesSection, playbookCard, playbooksSurface, test } from "../src/harness";

const SEVEN = ["branch", "code", "decide", "dev", "inspect", "pr", "review"];

test.use({ appOptions: { config: "none", fresh: true, registryDown: true } });

test("playbook-library-133: a new home opens without its registry and installs the default playbooks once it answers", async ({ page, app }) => {
  await open(page, app);
  const surface = await playbooksSurface(page);
  const global = packagesSection(page, "global");
  await expect(global.getByTestId("environment-unresolved")).toHaveText("spex.sublang.ai could not be reached — Spex keeps trying");
  await expect(global.getByTestId(/^env-installed-/)).toHaveText(SEVEN.map(() => "Not installed"));
  for (const id of SEVEN) await expect(packageRow(global, `sublang/${id}`)).toBeVisible();
  // The new home's config names all seven already, and none reads as
  // failing (playbook-library-2).
  expect(app.readConfig()).toContain("review:");
  await expect(surface.getByTestId(/^playbook-invalid-/)).toHaveCount(0);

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
