// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { applyStorageSelection, planStorageMerge, StorageWriteRefused, validateStorageSnapshot } from "./storage-git.js";
import { createRecordsHarness, projectBranch, repositoryOf } from "./testing/records-harness.js";

const fixture = createRecordsHarness();
const { addFolder, bareRepo, connect, firstSync, git, gitFolder, holdingGit, pointAt, startHome } = fixture;
test.after(() => fixture.dispose());
const base = Buffer.alloc(65_578, 17), incoming = Buffer.alloc(65_578, 29);
const oid = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
function filters(dir: string) {
  git(dir, "config", "filter.lfs.clean", "git-lfs clean -- %f");
  git(dir, "config", "filter.lfs.smudge", "git-lfs smudge -- %f");
  git(dir, "config", "filter.lfs.process", "git-lfs filter-process");
  git(dir, "config", "filter.lfs.required", "true");
}
function commit(dir: string) { git(dir, "add", "."); git(dir, "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"); }
function object(dir: string, bytes: Buffer) { const id = oid(bytes); return join(dir, "lfs", "objects", id.slice(0, 2), id.slice(2, 4), id); }

/** A synced project whose branch at the records repository then gained a
 * large file from another computer, its object held there alone. */
async function coldReader(t: TestContext, name: string, env: Record<string, string> = {}) {
  const home = await startHome(name, { env });
  t.after(() => home.stop());
  const { key, clone } = await addFolder(home, home.projectDir);
  const bare = bareRepo();
  await connect(home, bare);
  assert.equal((await firstSync(home, key)).sync.phase, "done");
  filters(clone);
  const peer = fixture.peerClone(bare, projectBranch(key)); filters(peer);
  writeFileSync(join(peer, ".gitattributes"), "*.bin filter=lfs diff=lfs merge=lfs -text\n");
  writeFileSync(join(peer, "asset.bin"), incoming); commit(peer);
  git(peer, "push", "-q", "origin", `HEAD:refs/heads/${projectBranch(key)}`);
  const stored = object(bare, incoming); mkdirSync(join(stored, ".."), { recursive: true });
  if (!existsSync(stored)) cpSync(object(join(peer, ".git"), incoming), stored);
  assert.equal(existsSync(object(join(clone, ".git"), incoming)), false);
  // Path exclusions must not omit the bytes the branch names.
  git(clone, "config", "lfs.fetchexclude", "*");
  return { home, key, clone, bare };
}

test("space-37: an LFS Check hydrates a cold reader before the local Apply, and a large file added here reaches the records repository", async (t) => {
  const { home, key, clone, bare } = await coldReader(t, "lfs-reader");
  const away = `${bare}-away`;
  home.hooks.beforeStep = ({ step, repository }) => {
    if (repository !== key || (step !== "apply" && step !== "push")) return;
    // Out of reach through the Apply, which reads this clone alone.
    if (step === "apply") { assert.ok(existsSync(object(join(clone, ".git"), incoming))); renameSync(bare, away); }
    else if (existsSync(away)) renameSync(away, bare);
  };
  const result = await home.client.sync(key);
  assert.equal(result.sync.phase, "done", JSON.stringify(result.sync));
  assert.deepEqual(readFileSync(join(clone, "asset.bin")), incoming);
  assert.match(git(clone, "show", "HEAD:asset.bin"), /^version https:\/\/git-lfs.github.com\/spec\/v1/);
  home.hooks.beforeStep = undefined;
  git(clone, "lfs", "install", "--local");
  writeFileSync(join(clone, "added.bin"), base);
  const sent = await home.client.sync(key);
  assert.ok(sent.sync.phase === "done" && sent.sync.pushed, JSON.stringify(sent.sync));
  assert.deepEqual(readFileSync(object(bare, base)), base);
});

test("space-142: Stop ends a held LFS Check before Apply", async (t) => {
  const shim = holdingGit("lfs fetch");
  t.after(() => shim.release());
  const { home, key, clone } = await coldReader(t, "lfs-stop", { PATH: shim.path });
  const head = git(clone, "rev-parse", "HEAD"), index = git(clone, "ls-files", "-s");
  let applied = false;
  home.hooks.beforeStep = ({ step, repository }) => { if (step === "apply" && repository === key) applied = true; };
  shim.hold();
  const from = home.client.mark();
  await home.client.expectOk("records.sync", { repository: key });
  await shim.held();
  await home.client.waitRepository(from, key, row => row.sync.phase === "running" && row.sync.step === "check" && row.sync.cancelable);
  assert.deepEqual(await home.client.expectOk("records.cancel", { repository: key }), { stopped: true });
  const stopped = await home.client.waitRepository(from, key, row => row.sync.phase === "stopped");
  assert.ok(stopped.sync.phase === "stopped" && stopped.sync.step === "check" && stopped.sync.cause === "stopped", JSON.stringify(stopped.sync));
  assert.equal(applied, false);
  assert.equal(existsSync(join(clone, "asset.bin")), false);
  assert.equal(existsSync(object(join(clone, ".git"), incoming)), false);
  assert.equal(git(clone, "rev-parse", "HEAD"), head);
  assert.equal(git(clone, "ls-files", "-s"), index);
});

test("space-142: an SSH records Check authenticates and downloads through Git LFS", { skip: process.platform === "win32" }, async (t) => {
  const authorization = "Bearer external-lfs-fixture";
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    request.resume();
    if (request.headers.authorization !== authorization) {
      response.writeHead(403).end();
    } else if (request.method === "POST" && request.url === "/records.git/info/lfs/objects/batch") {
      response.writeHead(200, { "content-type": "application/vnd.git-lfs+json" }).end(JSON.stringify({
        transfer: "basic", objects: [{
          oid: oid(incoming), size: incoming.length, authenticated: true,
          actions: { download: { href: `${origin}/asset`, header: { Authorization: authorization } } },
        }],
      }));
    } else if (request.method === "GET" && request.url === "/asset") {
      response.writeHead(200, { "content-type": "application/octet-stream" }).end(incoming);
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const ssh = join(fixture.scratch, "lfs-ssh.sh");
  const url = "ssh://git@127.0.0.1:1/records.git";
  const { home, key, clone, bare } = await coldReader(t, "lfs-ssh", { GIT_SSH_COMMAND: `"${ssh}"`, GIT_SSH_VARIANT: "ssh" });
  const authenticated = join(fixture.scratch, "lfs-ssh-authenticated");
  const commandLog = join(fixture.scratch, "lfs-ssh-commands");
  // Real Git and Git LFS call the SSH transport. The fixture answers the
  // remote commands locally, without a machine SSH account or keys.
  const auth = JSON.stringify({ href: `${origin}/records.git/info/lfs`, header: { Authorization: authorization } });
  writeFileSync(ssh, [
    "#!/bin/sh",
    `printf '%s\\n' "$*" >> "${commandLog}"`,
    'case " $* " in',
    `  *" git-upload-pack "*) exec git-upload-pack "${bare}" ;;`,
    `  *" git-lfs-authenticate "*" download"*) touch "${authenticated}"; printf '%s\\n' '${auth}' ;;`,
    "  *) exit 1 ;;",
    "esac",
    "",
  ].join("\n"), { mode: 0o755 });
  git(clone, "config", "lfs.transfer.maxretries", "0");

  pointAt(home, url);
  const state = await home.client.refresh();
  assert.equal(state.repository?.check.phase, "idle", JSON.stringify({
    check: state.repository?.check, requests,
    commands: existsSync(commandLog) ? readFileSync(commandLog, "utf8") : "",
  }));
  assert.ok(repositoryOf(state, key).incoming.some((unit) => unit.unit === "asset.bin"));
  assert.ok(existsSync(authenticated), "Git LFS requested its download credential over SSH");
  assert.deepEqual(requests, ["POST /records.git/info/lfs/objects/batch", "GET /asset"]);
  assert.deepEqual(readFileSync(object(join(clone, ".git"), incoming)), incoming);
});

function selected() {
  const dir = gitFolder("lfs-selection"); filters(dir); git(dir, "checkout", "-qb", "spex");
  writeFileSync(join(dir, ".gitattributes"), "*.bin filter=lfs diff=lfs merge=lfs -text\n*.txt text eol=crlf\n");
  writeFileSync(join(dir, "asset.bin"), base); writeFileSync(join(dir, "note.txt"), "base\r\n"); commit(dir);
  git(dir, "checkout", "-qb", "incoming");
  writeFileSync(join(dir, "asset.bin"), incoming); writeFileSync(join(dir, "note.txt"), "incoming\r\n"); commit(dir);
  git(dir, "checkout", "-q", "spex");
  return { dir, plan: planStorageMerge(dir, "HEAD", "incoming") };
}

test("storage-16: local selection writes validated LFS and ordinary filtered bytes with version guards", async () => {
  const { dir, plan } = selected();
  const index = git(dir, "ls-files", "-s");
  await assert.rejects(applyStorageSelection(dir, plan, {}, { beforeWrite: () => writeFileSync(join(dir, "asset.bin"), Buffer.from("concurrent")) }),
    error => error instanceof StorageWriteRefused && error.reason === "changed");
  assert.equal(readFileSync(join(dir, "asset.bin"), "utf8"), "concurrent");
  assert.equal(git(dir, "ls-files", "-s"), index);
  writeFileSync(join(dir, "asset.bin"), base);
  const result = await applyStorageSelection(dir, plan, {});
  assert.deepEqual(readFileSync(join(dir, "asset.bin")), incoming);
  assert.equal(readFileSync(join(dir, "note.txt"), "utf8"), "incoming\r\n");
  assert.equal(git(dir, "write-tree"), result.tree);
});

test("storage-16: a missing LFS object or incoming symlink refuses before any live write", async (t) => {
  const { dir, plan } = selected();
  // Apply runs synchronous Git children: an independent HTTP process can
  // answer even an incorrect smudge download, and records every attempt.
  const contacted = join(dir, ".git", "unexpected-lfs-request");
  const trap = spawn(process.execPath, ["-e", `const http = require('node:http'), fs = require('node:fs');
    const server = http.createServer((req, res) => { fs.writeFileSync(process.argv[1], 'contacted'); res.writeHead(401, {'www-authenticate':'Basic realm="fixture"'}).end(); });
    server.listen(0, '127.0.0.1', () => process.send(server.address().port));`, contacted], { stdio: ["ignore", "ignore", "ignore", "ipc"] });
  t.after(async () => { const exited = once(trap, "exit"); trap.kill(); await exited; });
  const [port] = await once(trap, "message");
  const remote = `http://127.0.0.1:${port}/fixture.git`;
  git(dir, "remote", "add", "origin", remote);
  git(dir, "config", "lfs.url", `${remote}/info/lfs`);
  git(dir, "config", "lfs.activitytimeout", "1");
  git(dir, "config", "lfs.transfer.maxretries", "0");
  rmSync(object(join(dir, ".git"), incoming));
  const index = git(dir, "ls-files", "-s"); let writes = false;
  await assert.rejects(applyStorageSelection(dir, plan, {}, { beforeWrite: () => { writes = true; } }));
  assert.equal(writes, false);
  assert.deepEqual(readFileSync(join(dir, "asset.bin")), base);
  assert.equal(git(dir, "ls-files", "-s"), index);
  assert.equal(existsSync(contacted), false, "a cold local Apply never contacts even its reachable remote");
  writeFileSync(object(join(dir, ".git"), incoming), base); // Same length, wrong SHA-256.
  await assert.rejects(applyStorageSelection(dir, plan, {}, { beforeWrite: () => { writes = true; } }), /materialized content does not match/);
  assert.equal(writes, false);
  assert.deepEqual(readFileSync(join(dir, "asset.bin")), base);
  assert.equal(git(dir, "ls-files", "-s"), index);
  assert.equal(existsSync(contacted), false, "a corrupt cache object also refuses locally");
  const canary = join(fixture.scratch, "lfs-canary"); writeFileSync(canary, "outside");
  rmSync(join(dir, "asset.bin")); symlinkSync(canary, join(dir, "asset.bin")); git(dir, "add", "asset.bin");
  const tree = git(dir, "write-tree");
  await assert.rejects(validateStorageSnapshot(dir, tree), /tracked storage entries must be regular files/);
  assert.equal(readFileSync(canary, "utf8"), "outside");
});

test("storage-16: recognized noncanonical LFS pointers refuse instead of being installed as ordinary bytes", async () => {
  for (const version of ["http://git-media.io/v/2", "https://hawser.github.com/spec/v1", "https://git-lfs.github.com/spec/v1"]) {
    const { dir } = selected();
    git(dir, "checkout", "-q", "incoming");
    const pointer = git(dir, "show", "HEAD:asset.bin").replace("https://git-lfs.github.com/spec/v1", version);
    writeFileSync(join(dir, "asset.bin"), `\n${pointer}\n\n`);
    const blob = git(dir, "hash-object", "-w", "--no-filters", "asset.bin");
    git(dir, "update-index", "--cacheinfo", `100644,${blob},asset.bin`);
    git(dir, "-c", "commit.gpgsign=false", "commit", "-qm", "noncanonical fixture");
    git(dir, "checkout", "-qf", "spex");
    const index = git(dir, "ls-files", "-s"); let writes = false;
    await assert.rejects(applyStorageSelection(dir, planStorageMerge(dir, "HEAD", "incoming"), {}, { beforeWrite: () => { writes = true; } }), /materialized content does not match/);
    assert.equal(writes, false);
    assert.deepEqual(readFileSync(join(dir, "asset.bin")), base);
    assert.equal(git(dir, "ls-files", "-s"), index);
  }
});
