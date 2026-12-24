// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { clonePath, createRecordsHarness, projectBranch, repositoryOf } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { scratch, git, gitFolder, addFolder, bareRepo, connect, firstSync, startHome } = fixture;
test.after(() => fixture.dispose());

test("space-129: Sync publishes a code remote added after registration, and refuses one no other home could use", async (t) => {
  const home = await startHome("remote-refresh", { project: false });
  t.after(() => home.stop());
  const folder = gitFolder("published-later");
  git(folder, "-c", "user.name=Test", "-c", "user.email=test@example.test", "commit", "--allow-empty", "-m", "Initial code");
  const { key } = await addFolder(home, folder);
  const bare = bareRepo();
  await connect(home, bare);
  let row = await firstSync(home, key);
  assert.equal(row.sync.phase, "done", JSON.stringify(row.sync));
  const file = () => join(clonePath(home.dataDir, key), "project.json");
  const project = () => JSON.parse(readFileSync(file(), "utf8"));
  assert.equal(project().remote, null);
  assert.equal(git(folder, "rev-parse", "--is-inside-work-tree"), "true");
  assert.deepEqual([row.code, row.codeKind], [null, "none"], "a Git folder without origin reads as missing a code remote");

  const remote = join(scratch, "published-code.git");
  mkdirSync(remote);
  git(remote, "init", "--bare", "-q");
  git(folder, "remote", "add", "origin", remote);
  git(folder, "push", "-u", "origin", "HEAD");
  await home.client.expectOk("records.get", {});
  await home.client.expectOk("project.status", { projectId: key });
  assert.equal(project().remote, null, "reads do not change records");
  const sync = () => home.client.sync(key);
  row = await sync();
  assert.equal(row.sync.phase, "done", JSON.stringify(row.sync));
  assert.deepEqual(project(), { format: 1, name: "published-later", remote });
  assert.equal(JSON.parse(git(bare, "show", `${projectBranch(key)}:project.json`)).remote, remote);
  assert.deepEqual([row.code, row.codeKind], [remote, "remote"]);

  const second = join(scratch, "changed-code.git");
  mkdirSync(second);
  git(second, "init", "--bare", "-q");
  git(folder, "remote", "set-url", "origin", second);
  git(folder, "push", "origin", "HEAD");
  assert.equal((await sync()).sync.phase, "done");
  assert.equal(project().remote, second);
  const previous = readFileSync(file(), "utf8");
  git(folder, "remote", "set-url", "origin", "https://user:secret@example.test/code.git");
  const refused = await sync();
  assert.equal(refused.sync.phase, "stopped");
  assert.equal(readFileSync(file(), "utf8"), previous, "credential-bearing values never reach records");
  git(folder, "remote", "set-url", "origin", "relative-code.git");
  assert.equal((await sync()).sync.phase, "stopped");
  assert.equal(readFileSync(file(), "utf8"), previous, "malformed values preserve records");
  const config = join(folder, ".git", "config");
  const configBefore = readFileSync(config, "utf8");
  writeFileSync(config, "[broken config\n");
  assert.equal((await sync()).sync.phase, "stopped");
  assert.equal(readFileSync(file(), "utf8"), previous, "failed Git reads do not mean origin was removed");
  writeFileSync(config, configBefore);
  git(folder, "remote", "remove", "origin");
  assert.equal((await sync()).sync.phase, "done");
  assert.equal(project().remote, null);
  assert.equal(JSON.parse(git(bare, "show", `${projectBranch(key)}:project.json`)).remote, null);
  const afterRemoval = repositoryOf(await home.client.expectOk("records.get", {}), key);
  assert.deepEqual([afterRemoval.code, afterRemoval.codeKind], [null, "none"], "removing origin restores the informational status without claiming the folder stopped being a Git repository");
  git(folder, "remote", "add", "origin", second);
  const moved = `${folder}-away`;
  renameSync(folder, moved);
  assert.equal((await sync()).sync.phase, "done");
  assert.equal(project().remote, null, "an unavailable folder does not overwrite metadata");
  renameSync(moved, folder);
  renameSync(join(folder, ".git"), join(scratch, "saved-code-git"));
  assert.equal((await sync()).sync.phase, "done");
  assert.equal(project().remote, null, "a folder without its Git root does not overwrite metadata");
});
