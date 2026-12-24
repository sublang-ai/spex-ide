// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRecordsHarness } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { git, gitFolder, addFolder, startHome } = fixture;
test.after(() => fixture.dispose());

const SSH = "git@github.com:acme/public.git";
const HTTPS = "https://github.com/acme/public.git";

test("storage-3, space-1, projects-44: canonical and earlier uppercase GitHub code addresses read as the same code", async (t) => {
  const home = await startHome("public-code", { project: false, env: { GIT_SSH_COMMAND: "false" } });
  t.after(() => home.stop());
  const work = gitFolder("public");
  git(work, "remote", "add", "origin", SSH);
  const { key, clone } = await addFolder(home, work);
  const file = join(clone, "project.json");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { format: 1, name: "public", remote: HTTPS });
  const shown = async () => { const row = await home.client.repository(key); return [row.code, row.codeKind]; };
  assert.deepEqual(await shown(), [HTTPS, "remote"]);
  assert.equal(git(work, "config", "--local", "--get", "remote.origin.url"), SSH);

  // An earlier Spex wrote the address as the folder spelled it.
  writeFileSync(file, JSON.stringify({ format: 1, name: "public", remote: "git@GITHUB.COM:ACME/PUBLIC.git" }));
  assert.deepEqual(await shown(), [HTTPS, "remote"]);
});
