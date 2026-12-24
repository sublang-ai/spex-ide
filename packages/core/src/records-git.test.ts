// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { publicAddress, RecordsGit, repositoryIdentity } from "./records-git.js";
import { scratchDir } from "./testing/scratch.js";

test("a large input to a Git command that exits early returns its failure", async () => {
  const missing = join(scratchDir("records-git-epipe"), "gone");
  // Well past a pipe's buffer, so the write is still pending when Git exits.
  const input = Array.from({ length: 10_000 }, (_, i) => i.toString(16).padStart(40, "0")).join("\n") + "\n";
  const run = await new RecordsGit(missing, process.env).run(["cat-file", "--batch"], { input });
  assert.notEqual(run.code, 0);
  assert.match(run.stderr, /gone/);
});

test("space-16, space-32: Stop releases a Git helper that holds stderr after Git exits", async (t) => {
  const dir = scratchDir("records-git-helper");
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const helper = join(dir, "helper.cjs");
  writeFileSync(helper, [
    'process.on("SIGTERM", () => {});',
    `require("node:net").connect(${(server.address() as AddressInfo).port}, "127.0.0.1").resume();`,
  ].join("\n"));
  // Git runs outside the scratch directory: Windows refuses to remove a
  // folder while a killed process that worked in it is still ending.
  const git = new RecordsGit(tmpdir(), { ...process.env, HELPER_NODE: process.execPath, HELPER_SCRIPT: helper });
  // The foreground shell exits on TERM; its helper inherits Git's stderr
  // and holds the connection until it exits or the test releases it.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const connection = once(server, "connection", { signal: AbortSignal.timeout(10_000) });
  const run = git.run(["-c", 'alias.hold=!"$HELPER_NODE" "$HELPER_SCRIPT" >&2 & wait', "hold"], { transport: true });
  t.after(() => { git.cancel(); });
  const [socket] = await connection as [Socket];
  // Killing the helper can reset its TCP connection on Windows. Observe
  // errors before Stop and wait for close even when the peer sends a reset.
  let socketError: Error | undefined;
  socket.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "ECONNRESET") socketError = error;
  });
  const closed = new Promise<void>((resolve) => socket.once("close", () => resolve()));
  socket.resume();
  t.after(() => { socket.destroy(); });
  assert.ok(git.cancel());
  assert.equal((await run).killed, "stopped");
  if (process.platform !== "win32") assert.equal(socket.destroyed, false, "Stop returns before the helper's grace expires");
  t.mock.timers.tick(5_000);
  await Promise.race([
    closed,
    once(AbortSignal.timeout(10_000), "abort").then(() => assert.fail("the Git helper still holds its connection")),
  ]);
  if (socketError) throw socketError;
});

test("one repository has one identity, and one address for strangers, however its address is spelled", () => {
  const same = [
    "https://github.com/Alice/records.git", "https://github.com/alice/records/", "ssh://git@github.com/alice/records.git",
    "ssh://git@ssh.github.com:443/alice/records.git", "git@github.com:alice/records", "github.com:alice/records.git",
  ];
  assert.deepEqual([...new Set(same.map(repositoryIdentity))], ["github.com/alice/records"]);
  assert.notEqual(repositoryIdentity("git@gitlab.com:alice/records"), repositoryIdentity(same[0]!));
  assert.deepEqual([
    "git@github.com:alice/records.git", "ssh://git@ssh.github.com:443/alice/records.git", "ssh://git@git.example.com:2222/r.git",
    "https://alice:secret@git.example.com:8443/r.git", "/srv/git/r.git", "file:///srv/git/r.git", "C:\\git\\r.git",
  ].map(publicAddress), [
    "https://github.com/alice/records.git", "https://github.com/alice/records.git", "https://git.example.com/r.git",
    "https://git.example.com:8443/r.git", null, null, null,
  ]);
});

test("space-52: what Git prints never carries a password its own settings put in an address", async () => {
  const dir = scratchDir("records-git-password");
  const run = await new RecordsGit(dir, {
    ...process.env, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "url.http://alice:secret@127.0.0.1:1/.insteadOf", GIT_CONFIG_VALUE_0: "http://records.test/",
  }).run(["ls-remote", "http://records.test/r.git"], { transport: true });
  assert.notEqual(run.code, 0);
  assert.match(run.stderr, /127\.0\.0\.1/);
  assert.doesNotMatch(run.stderr, /secret/);
});
