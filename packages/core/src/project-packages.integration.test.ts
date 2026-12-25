// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What a real core reads from the shared library about a project's own
// packages: the playbook names its lock provides, what a placement left
// alone (environments-62), and a file another process holds.

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeRelease } from "@sublang/spex/testing";
import { ARTIFACT_SCHEMAS } from "./config.js";
import { environmentsSettled } from "./testing/environments-settled.js";
import { createRecordsHarness, OWN_KEY } from "./testing/records-harness.js";

const harness = createRecordsHarness();
test.after(() => harness.dispose());

/** A home with the default playbooks installed, and one project. */
async function project(t: TestContext, name: string) {
  const home = await harness.startHome(name, { project: false });
  t.after(() => home.stop());
  const folder = harness.gitFolder(name);
  const { key } = await harness.addFolder(home, folder);
  await environmentsSettled(home.service);
  const list = () => home.client.expectOk("environment.playbooks", { projectId: key });
  return { home, folder, key, list };
}

/** A package providing a playbook `inspect` with a role no default one has. */
const auditor = (folder: string): Promise<unknown> => makeRelease(folder, {
  format: 3, org: "acme", name: "audit", version: "0.1.0", license: "MIT", main: ["playbooks/inspect"],
}, {
  "playbooks/inspect/inspect.md": "# Inspect\n\nRoles:\n\n- Auditor\n",
  "playbooks/inspect/inspect.registry.mjs": `export default {
  id: "inspect", command: "inspect", intent: "Audit", artifactSchema: ${ARTIFACT_SCHEMAS.at(-1)},
  requiredRoleIds: ["auditor"], validateOptions: value => value ?? {}, createRuntime() {},
};\n`,
});

const TIDY_SPEC = "# tidy: Tidying\n\n## Intent\n\nTidy.\n\n## External Behavior\n\n### tidy-1\n\nThe tidier shall tidy.\n\n## Verification\n\n### tidy-2\n\nWhen it tidies, the suite shall assert it [[tidy-1](#tidy-1)].\n";

test("environments-62: a name the project's lock provides stays the project's while its files are missing, by default and by a written entry, an unknown version left out and no Remove offered before its installation", { timeout: 180_000 }, async (t) => {
  const { home, folder, key, list } = await project(t, "owned-name");
  const [work, bare] = [join(harness.scratch, "audit-work"), join(harness.scratch, "audit.git")];
  harness.git(harness.scratch, "init", "-q", "--bare", "-b", "main", bare);
  harness.git(harness.scratch, "init", "-q", "-b", "main", work);
  await auditor(work);
  harness.git(work, "add", "-A");
  harness.git(work, "commit", "-q", "-m", "Release");
  harness.git(work, "push", "-q", bare, "main");
  assert.ok((await list()).own.some((row) => row.id === "inspect" && row.runs), "the global one runs while the project provides none");

  await home.client.expectOk("environment.request", { repository: key, name: "acme/audit", request: { kind: "git", git: bare, rev: "main" }, wait: true });
  const installed = (await list()).project?.find((row) => row.id === "inspect");
  assert.ok(installed?.runs && installed.present && installed.version === "0.1.0", JSON.stringify(installed));

  // Neither the files nor their source are on this computer any more.
  for (const gone of [bare, join(folder, ".spex"), join(home.dataDir, "store"), join(home.dataDir, "cache")]) rmSync(gone, { recursive: true, force: true });
  const missing = async (step: string) => {
    const lists = await list();
    const row = lists.project?.find((entry) => entry.id === "inspect");
    assert.ok(row && !row.present && !row.runs, step);
    assert.equal("version" in row, false, step);
    const global = lists.own.find((entry) => entry.id === "inspect");
    assert.ok(global?.present && !global.runs, `${step}: the global one takes no part`);
    assert.equal(lists.invalid, undefined, `${step}: its installation is still awaited`);
  };
  await missing("on its default binding");
  await home.client.expectOk("config.edit", { repository: key, op: { kind: "playbook.add", playbookId: "inspect", roles: { auditor: "dev.coder" } } });
  await missing("with a written entry");
  await home.client.expectError("playbook.artifacts", { playbookId: "inspect", repository: key }, "not_found");
});

test("environments-62: a path source not compiled or missing keeps its name too, a written entry of a missing one standing aside", { timeout: 180_000 }, async (t) => {
  const { home, folder, key, list } = await project(t, "owned-path");
  const tools = join(folder, "tools", "audit");
  await auditor(tools);
  await home.client.expectOk("environment.request", { repository: key, name: "acme/audit", request: { kind: "path", path: "tools/audit" }, wait: true });
  const compiled = join(tools, "playbooks", "inspect", "inspect.registry.mjs");
  const bytes = readFileSync(compiled);
  rmSync(compiled);
  const source = await list();
  assert.deepEqual([source.project, source.own].map((rows) => rows?.find((row) => row.id === "inspect")?.runs), [false, false], "not compiled, neither runs");
  writeFileSync(compiled, bytes);
  await home.client.expectOk("config.edit", { repository: key, op: { kind: "playbook.add", playbookId: "inspect", roles: { auditor: "dev.coder" } } });
  assert.ok((await list()).project?.some((row) => row.id === "inspect" && row.runs));
  rmSync(join(folder, "tools"), { recursive: true });
  const lists = await list();
  assert.ok(lists.project?.some((row) => row.id === "inspect" && !row.present && !row.runs));
  assert.equal(lists.own.find((row) => row.id === "inspect")?.runs, false);
  assert.deepEqual(lists.invalid?.map(({ config, playbook, aside }) => ({ config, playbook, aside })), [{ config: "project", playbook: "inspect", aside: true }]);
});

test("environments-62: links that lead out of the project take no skill, spec or line-ending rules, and the state names each", { timeout: 180_000 }, async (t) => {
  const { home, folder, key } = await project(t, "outside");
  const outside = join(harness.scratch, "outside-the-project");
  for (const name of ["skills", "packages"]) mkdirSync(join(outside, name), { recursive: true });
  for (const name of [".claude", "specs"]) mkdirSync(join(folder, name), { recursive: true });
  symlinkSync(join(outside, "skills"), join(folder, ".claude", "skills"), "junction");
  symlinkSync(join(outside, "packages"), join(folder, "specs", "packages"), "junction");
  // A link to a file needs a privilege on Windows.
  const rules = process.platform === "win32" ? [] : [".gitattributes"];
  for (const name of rules) {
    writeFileSync(join(outside, name), "* text\n");
    rmSync(join(folder, name), { force: true });
    symlinkSync(join(outside, name), join(folder, name));
  }
  await makeRelease(join(folder, "tools", "tidy"), { format: 3, org: "acme", name: "tidy", version: "0.1.0", license: "MIT", language: "en", main: ["skills/tidy", "spec"] }, {
    "skills/tidy/SKILL.md": "---\nname: tidy\ndescription: Tidy up.\n---\n\nTidy up.\n",
    "spec/tidy.md": TIDY_SPEC,
  });
  await home.client.expectOk("environment.request", { repository: key, name: "acme/tidy", request: { kind: "path", path: "tools/tidy" }, wait: true });
  const state = await home.client.expectOk("environment.get", { repository: key });
  assert.deepEqual(state.unexported, { skipped: [], outside: [".claude/skills"], missing: [] });
  assert.deepEqual(state.packages.find((pkg) => pkg.name === "acme/tidy")?.placement?.spec, { state: "blocked", path: "specs/packages", outside: true, waiting: [] });
  assert.ok(existsSync(join(folder, ".agents", "skills", "tidy", "SKILL.md")), "the folder inside the project took it");
  for (const name of ["skills", "packages"]) assert.deepEqual(readdirSync(join(outside, name)), []);
  for (const name of rules) assert.equal(readFileSync(join(outside, name), "utf8"), "* text\n");
  assert.equal((await home.client.expectOk("environment.get", { repository: OWN_KEY })).unexported, undefined);
});

test("storage-14: a file another Spex process holds refuses the change busy, in the library's words, and leaves it as it was", { timeout: 120_000 }, async (t) => {
  const { home, folder, key } = await project(t, "held");
  await auditor(join(folder, "tools", "audit"));
  const file = join(folder, "spex.yaml");
  const before = readFileSync(file);
  const holder = spawn(process.execPath, ["--input-type=module", "-e", `
    const { withFileLock } = await import(process.argv[1]);
    const { writeSync } = await import("node:fs");
    withFileLock(process.argv[2], () => { writeSync(1, "held"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000); });
  `, import.meta.resolve("@sublang/spex/files"), file], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => holder.kill("SIGKILL"));
  await once(holder.stdout, "data");
  const add = { repository: key, name: "acme/audit", request: { kind: "path", path: "tools/audit" }, wait: true } as const;
  await home.client.expectError("environment.request", add, "busy", /Another Spex process is changing .*spex\.yaml/);
  assert.deepEqual(readFileSync(file), before);
  holder.kill("SIGKILL");
  await once(holder, "close");
  await home.client.expectOk("environment.request", add);
});
