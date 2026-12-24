// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The registry a project's packages come from (playbook-library-120,
// DR-168, DR-172): the "Packages" heading's "Registry: <registry>"
// chooser offers the public registry and the one spex.yaml names, and
// takes another origin through "Other…", the account there signs in and
// out, and publishing setup suggests that account's publishing names.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUTHORING_SOURCE } from "@sublang/spex-core/testing";

import {
  HOST_LOGIN,
  test,
  expect,
  open,
  chooseRegistry,
  chosenEntry,
  orgSuggestions,
  packagesSection,
  projectTab,
  registryAddress,
  registryChooser,
  registryEntries,
} from "../src/harness";

test.use({ appOptions: {
  project: true,
  host: { registry: true },
  independentRegistry: true,
  authoring: { slc: "ok", phaseDelayMs: 30, script: { fallback: { deltas: ["Compiled."], result: "Compiled." } } },
} });

test("playbook-library-120: the registry chooser, its account and org suggestions", async ({ page, app }) => {
  test.setTimeout(120_000);
  const host = app.host!;
  host.script.deviceInterval = 0;
  app.registry!.script.setOrgs(host.url, [{ name: "acme", path: "acme", role: "Owner" }, { name: "other", path: "unrelated", role: "Owner" }]);
  const key = app.projectId!;
  await open(page, app);
  // Local authoring asks for the command alone; publishing names and
  // account guidance belong to publishing, when a playbook exists.
  await projectTab(page, "Playbooks");
  await expect(page.getByTestId("new-playbook-id")).toBeVisible();
  await expect(page.getByTestId("new-playbook-org")).toHaveCount(0);
  await expect(page.getByTestId("new-playbook-license")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Claim an org" })).toHaveCount(0);
  // The "Packages" heading carries its registry as "Registry:
  // <registry>", a chooser offering the public registry by its display
  // name, the registry the project's spex.yaml names where that is
  // another, and a last entry "Other…" revealing the field for an
  // address, and the account there, "Sign in" while none
  // (playbook-library-119).
  await projectTab(page, "Packages");
  const packages = packagesSection(page, "project");
  const chooser = registryChooser(packages);
  await expect(chooser).toBeVisible();
  await expect(chooser).toContainText("Registry:");
  const signIn = packages.getByTestId("registry-signin");
  await expect(signIn).toHaveText("Sign in");
  await expect(signIn).toHaveAttribute("title", "For publishing and private packages");
  // The project's spex.yaml names the public registry, which answers
  // here as the stand-in: it stands alone, checked, before "Other…".
  const initial = (await app.core.command("environment.get", { repository: key })).registry?.origin;
  expect(initial).not.toBe(host.url);
  await expect.poll(() => registryEntries(packages)).toEqual(["Stand-in registry", "Other…"]);
  const publicEntry = packages.getByTestId(`registry-choice-${initial}`);
  await expect(publicEntry).toHaveAttribute("aria-checked", "true");
  await expect(registryAddress(packages)).toBeHidden();
  // Another origin chosen through "Other…" is written as the
  // registry of the project's spex.yaml; the chooser reads its display
  // name and lists it, checked, after the public registry — the two read
  // alike here, so each is picked by its own origin.
  await chooseRegistry(packages, "Other…", host.url);
  await expect.poll(async () => (await app.core.command("environment.get", { repository: key })).registry?.origin).toBe(host.url);
  await expect.poll(() => chosenEntry(chooser)).toContain("Stand-in registry");
  await expect.poll(() => registryEntries(packages)).toEqual(["Stand-in registry", "Stand-in registry", "Other…"]);
  const listed = packages.getByTestId(`registry-choice-${host.url}`);
  await expect(listed).toHaveAttribute("aria-checked", "true");
  await expect(publicEntry).toHaveAttribute("aria-checked", "false");
  // The public registry picked takes its place again, and the other
  // origin, named by the spex.yaml no longer, leaves the list.
  await publicEntry.click();
  await expect.poll(async () => (await app.core.command("environment.get", { repository: key })).registry?.origin).toBe(initial);
  await expect.poll(() => registryEntries(packages)).toEqual(["Stand-in registry", "Other…"]);
  await chooseRegistry(packages, "Other…", host.url);
  await expect.poll(async () => (await app.core.command("environment.get", { repository: key })).registry?.origin).toBe(host.url);
  await expect.poll(() => chosenEntry(chooser)).toContain("Stand-in registry");
  // Sign-in there runs in place, cancellable, and ends in the account's
  // login beside Sign out.
  await signIn.click();
  await expect(packages.getByTestId("registry-cancel")).toHaveText("Cancel");
  const state = await app.core.command("registry.get", { origin: host.url });
  expect(state.signIn.phase).toBe("running");
  if (state.signIn.phase !== "running" || state.signIn.flow !== "device") throw new Error("Expected a device registry sign-in");
  host.script.approveDevice(state.signIn.userCode);
  const signOut = packages.getByTestId("registry-signout");
  await expect(signOut).toHaveText("Sign out");
  await expect(packages.getByTestId("registry-login")).toHaveText(`@${HOST_LOGIN}`);
  // A real local playbook is created without publishing metadata,
  // then compiled from pasted source. Only Publish opens the account's
  // publishing-name suggestions and rights guidance.
  await projectTab(page, "Playbooks");
  await page.getByTestId("new-playbook-id").fill("registry-flow");
  await page.getByTestId("new-playbook-id").press("Enter");
  await expect(page.getByTestId("authoring-workspace")).toBeVisible();
  await page.getByRole("button", { name: "Paste", exact: true }).click();
  await page.getByTestId("paste-text").fill(AUTHORING_SOURCE.replaceAll("<id>", "registry-flow"));
  await page.getByTestId("paste-use").click();
  await page.getByTestId("compile-button").click();
  await expect(page.getByTestId("draft-chip")).toContainText("Compiled", { timeout: 30_000 });
  await page.getByRole("tablist", { name: "Draft artifacts" }).getByRole("tab", { name: "Add", exact: true }).click();
  app.registry!.script.delayOrgs(1_500);
  app.registry!.script.unavailable(1);
  await page.getByTestId("publish-button").click();
  const form = page.getByTestId("publish-setup");
  const org = page.getByTestId("publish-org");
  const note = page.getByTestId("publish-org-note");
  const retry = page.getByTestId("publish-orgs-retry");
  await expect(form).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(page.getByRole("link", { name: "Claim an org" })).toHaveAttribute("href", `${host.url}/account/orgs?scope=registry`);
  await retry.click();
  await expect(note).toHaveText("Loading…");
  await expect.poll(() => orgSuggestions(page)).toEqual(["acme", "other"]);
  app.registry!.script.delayOrgs(0);
  await org.fill("other");
  await expect(form).not.toContainText("not yours to publish to");
  await expect(page.getByTestId("publish-org-guidance")).toBeHidden();
  await org.fill("elsewhere");
  await expect(form).toContainText("not yours to publish to");
  await expect(page.getByRole("link", { name: "Claim an org" })).toHaveAttribute("href", `${host.url}/account/orgs?scope=registry`);
  await expect(org).toHaveValue("elsewhere");
  await org.fill("other");
  await expect(form).not.toContainText("not yours to publish to");
  await expect(org).toHaveValue("other");
  // A successful empty read still explains where to claim a name.
  await page.getByTestId("publish-setup-cancel").click();
  app.registry!.script.setOrgs(host.url, []);
  await page.getByTestId("publish-button").click();
  await expect(note).toHaveText("No orgs to publish to");
  await expect(page.getByRole("link", { name: "Claim an org" })).toHaveAttribute("href", `${host.url}/account/orgs?scope=registry`);
  await page.getByTestId("publish-setup-cancel").click();
  // Signed out, the chooser offers Sign in again.
  await projectTab(page, "Packages");
  await signOut.click();
  await expect(signIn).toHaveText("Sign in");
});

test.describe("a project whose spex.yaml still names a Space", () => {
  test.use({ appOptions: {
    project: true,
    independentRegistry: true,
    host: { registry: true, displayName: "Public package registry" },
    authoring: { slc: "ok", phaseDelayMs: 30, script: { fallback: { deltas: ["Compiled."], result: "Compiled." } } },
  } });

  test("package views read the registry and never that address", async ({ page, app }) => {
    test.setTimeout(120_000);
    const registryOrigin = "https://spex.sublang.ai";
    const registryHost = app.host!;
    registryHost.script.deviceInterval = 0;
    app.registry!.script.setOrgs(registryHost.url, [{ name: "publisher", path: "publisher", role: "Owner" }]);
    const key = app.projectId!;
    // An earlier version wrote this key. Reading it must not rewrite the
    // manifest, and it selects no registry.
    const legacy = "format: 2\nspace: https://spex.sublang.xyz\npackages: {}\n";
    writeFileSync(join(app.projectDir, "spex.yaml"), legacy);
    await open(page, app);
    await projectTab(page, "Playbooks");
    await expect(page.getByTestId("new-playbook-org")).toHaveCount(0);
    await expect(page.getByTestId("new-playbook-license")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Claim an org" })).toHaveCount(0);
    await expect(page.getByTestId("new-playbook")).not.toContainText("spex.sublang.xyz");
    expect((await app.core.command("environment.get", { repository: key })).registry?.origin).toBe(registryOrigin);
    expect(readFileSync(join(app.projectDir, "spex.yaml"), "utf8")).toBe(legacy);
    expect((await app.core.command("registry.get", { repository: key })).account).toBeNull();

    await projectTab(page, "Packages");
    const packages = packagesSection(page, "project");
    await expect(packages).not.toContainText("spex.sublang.xyz");
    await expect(packages.getByTestId("registry-signin")).toBeVisible();
    await packages.getByTestId("registry-signin").click();
    await packages.getByTestId("registry-cancel").click();
    await packages.getByTestId("registry-signin").click();
    const pending = await app.core.command("registry.get", { origin: registryOrigin });
    if (pending.signIn.phase !== "running" || pending.signIn.flow !== "device") throw new Error("Expected registry sign-in");
    registryHost.script.approveDevice(pending.signIn.userCode);
    await expect(packages.getByTestId("registry-login")).toHaveText(`@${HOST_LOGIN}`);
    await projectTab(page, "Playbooks");
    // Local authoring needs no publishing name. The registry-only
    // default and suggestions appear only after compilation and Publish.
    await page.getByTestId("new-playbook-id").fill("registry-context");
    await page.getByTestId("new-playbook-id").press("Enter");
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    await page.getByRole("button", { name: "Paste", exact: true }).click();
    await page.getByTestId("paste-text").fill(AUTHORING_SOURCE.replaceAll("<id>", "registry-context"));
    await page.getByTestId("paste-use").click();
    await page.getByTestId("compile-button").click();
    await expect(page.getByTestId("draft-chip")).toContainText("Compiled", { timeout: 30_000 });
    await page.getByTestId("tab-add").click();
    await page.getByTestId("publish-button").click();
    const setup = page.getByTestId("publish-setup");
    await expect.poll(() => orgSuggestions(page)).toEqual(["publisher"]);
    await expect(page.getByTestId("publish-org")).toHaveValue("publisher");
    await expect(setup).not.toContainText("spex.sublang.xyz");
    expect((await app.core.command("draft.list", {}))[0]?.package).toBe("local/registry-context");

    expect((await app.core.command("registry.get", { origin: registryOrigin })).account?.login).toBe(HOST_LOGIN);
    await page.getByTestId("publish-setup-cancel").click();
    await projectTab(page, "Packages");
    await expect(packages.getByTestId("registry-login")).toHaveText(`@${HOST_LOGIN}`);
    await packages.getByTestId("registry-signout").click();
    await expect(packages.getByTestId("registry-signin")).toBeVisible();
    await projectTab(page, "Playbooks");
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    await page.getByTestId("tab-add").click();
    await expect(page.getByTestId("publish").getByRole("button", { name: "Sign in to publish", exact: true })).toBeVisible();
    await expect(page.getByTestId("publish-setup")).toHaveCount(0);
    await expect(page.getByTestId("publish-org")).toHaveCount(0);
  });
});
