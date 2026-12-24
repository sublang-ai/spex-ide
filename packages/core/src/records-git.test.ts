// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { classifyTransportFailure, publicAddress, RecordsGit, repositoryIdentity, validateRemoteUrl, withoutProgress } from "./records-git.js";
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

test("space-32: a transport's limit counts its silence, not how long it takes", async () => {
  const git = new RecordsGit(tmpdir(), process.env, { transportTimeoutMs: 2_000 });
  const moving = await git.run(["-c", "alias.move=!for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do echo step >&2; sleep 0.2; done", "move"], { transport: true });
  assert.equal(moving.killed, undefined, "one that keeps reporting outlives the limit");
  assert.equal(moving.code, 0);
  const silent = await git.run(["-c", "alias.stall=!echo step >&2; sleep 20", "stall"], { transport: true });
  assert.equal(silent.killed, "timeout", "one that goes quiet is ended");
});

test("space-15: a transport's progress never reaches its failure's words", () => {
  assert.equal(withoutProgress([
    "Cloning into '/home/ada/.proj.spex-open'...",
    "Enumerating objects: 5, done.",
    "Counting objects:  20% (1/5)\rCounting objects: 100% (5/5), done.",
    "Delta compression using up to 4 threads",
    "Writing objects:  50% (2/4), 1.20 MiB | 40.00 KiB/s\rWriting objects: 100% (4/4), 2.40 MiB | 41.00 KiB/s, done.",
    "Total 4 (delta 0), reused 0 (delta 0), pack-reused 0",
    "remote: Resolving deltas:  50% (1/2)\rremote: Resolving deltas: 100% (2/2), done.        ",
    "Uploading LFS objects:  50% (1/2), 1.0 MB | 40 KB/s",
    "remote: Largest file: 104857600",
    "remote: error: File big.bin is 60.00 MB; the limit is 50 MB        ",
    "Writing objects:  25% (1/4)\rfatal: the remote end hung up unexpectedly",
    "",
  ].join("\n")), [
    "remote: Largest file: 104857600",
    "remote: error: File big.bin is 60.00 MB; the limit is 50 MB        ",
    "fatal: the remote end hung up unexpectedly",
    "",
  ].join("\n"));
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

test("space-5: a records repository's address is one of the forms named, code's any Git reaches, and neither has a host SSH would read as an option", () => {
  const refusal = (url: string, records = true, platform: NodeJS.Platform = "linux"): string => {
    const checked = validateRemoteUrl(url, records, platform);
    return checked.ok ? "" : checked.reason;
  };
  const accepted = [
    "https://git.example.com/a/b.git", "https://git.example.com:8443/b", "ssh://git@git.example.com:2222/b.git", "ssh://git.example.com/~/b.git",
    "git@git.example.com:a/b.git", "file:///srv/git/b.git", "file:///C:/git/b.git", "/srv/git/b.git",
  ];
  for (const url of accepted) for (const records of [true, false]) assert.equal(refusal(url, records), "", url);
  for (const url of ["http://git.example.com/b.git", "git://git.example.com/b.git", "GIT://git.example.com/b.git"]) {
    assert.equal(refusal(url), `${url.slice(0, url.indexOf("/") + 2).toLowerCase()} sends your records unprotected — use the https:// or SSH address`);
    assert.equal(refusal(url, false), "", url);
  }
  const malformed = "The address is malformed: use https://, ssh://, git@host:path or an absolute local path";
  for (const url of [
    "ftp://example.com/a.git", "ftps://x/y", "foo://bar/baz", "git+ssh://git@host/p", "ext::sh", "records.git", "host:path.git",
    "https://", "https://git.example.com", "https:///b.git", "ssh://git@", "file://", "git@host:",
  ]) assert.equal(refusal(url), malformed, url);
  for (const url of [
    "git@-host:path", "git@-oProxyCommand=evil:path", "-oProxyCommand=evil@host:path", "ssh://-oProxyCommand=evil/path", "ssh://git@-oProxyCommand=evil/path",
    "ssh://%2doProxyCommand=evil/path", "https://-host/path",
  ]) for (const records of [true, false]) assert.match(refusal(url, records), /malformed/, url);
  // A folder is named as the computer at hand names one.
  for (const url of ["C:\\git\\b.git", "C:/git/b.git", "\\\\server\\share\\b.git"]) {
    assert.equal(refusal(url, true, "win32"), "", url);
    assert.equal(refusal(url), malformed, url);
  }
  // A token travels in no address, and nothing unseen in one that is typed.
  for (const url of ["https://git.example.com/b.git?private_token=s3cret", "https://git.example.com/b.git#s3cret"]) {
    assert.equal(refusal(url), "The address carries more than the repository — remove everything from the ? or # on");
  }
  assert.match(refusal("https://git.example.com/b\u200b.git"), /malformed/);
  assert.equal(refusal("/srv/نامه\u200cها.git"), "", "a folder's name may hold a joiner");
});

test("space-50: a folder on Windows is told as a folder, not as a host", () => {
  const failure = classifyTransportFailure({ code: 128, stdout: Buffer.alloc(0), stderr: "fatal: 'C:\\git\\b.git' does not appear to be a git repository" }, "C:\\git\\b.git");
  assert.equal(failure.message, "No repository this computer can see at C:\\git\\b.git");
  assert.match(failure.guidance, /^Check the path/);
});

test("space-168: a transport keeps the reader's own SSH command, told to ask nothing only where it is OpenSSH", { skip: process.platform === "win32" }, async () => {
  const dir = scratchDir("records-git-ssh");
  const program = (name: string): { path: string; calls: () => string } => {
    const [path, log] = [join(dir, name), join(dir, `${name}.log`)];
    writeFileSync(path, `#!/bin/sh\necho "$*" >> "${log}"\necho 'Permission denied (publickey).' >&2\nexit 255\n`, { mode: 0o755 });
    return { path, calls: () => (existsSync(log) ? readFileSync(log, "utf8") : "") };
  };
  const [openssh, wrapper, plink, named] = [program("ssh"), program("wrapper"), program("plink"), program("named")];
  const read = async (env: Record<string, string>, sshCommand?: string): Promise<void> => {
    const run = await new RecordsGit(dir, {
      PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
      ...(sshCommand ? { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.sshCommand", GIT_CONFIG_VALUE_0: sshCommand } : {}), ...env,
    }).run(["ls-remote", "ssh://git@git.example.test/r.git"], { transport: true });
    assert.match(run.stderr, /Permission denied/);
  };
  // Configured as OpenSSH, quoted and with its own options.
  await read({}, `"${openssh.path}" -i "my key"`);
  assert.match(openssh.calls(), /-i my key -oBatchMode=yes/);
  // A script of the reader's own runs as it stands, whatever it takes.
  await read({}, wrapper.path);
  assert.match(wrapper.calls(), /git\.example\.test/);
  assert.doesNotMatch(wrapper.calls(), /BatchMode/);
  // GIT_SSH names a program; Git's own order puts the configuration first.
  await read({ GIT_SSH: plink.path });
  assert.match(plink.calls(), /git\.example\.test/);
  const before = plink.calls();
  await read({ GIT_SSH: plink.path }, wrapper.path);
  assert.equal(plink.calls(), before);
  // The environment's command comes before both, untouched.
  await read({ GIT_SSH_COMMAND: named.path, GIT_SSH: plink.path }, wrapper.path);
  assert.match(named.calls(), /git\.example\.test/);
  assert.doesNotMatch(named.calls(), /BatchMode/);
  // With none named, the computer's own ssh asks nothing.
  await read({ PATH: `${dir}:${process.env.PATH ?? ""}` });
  assert.match(openssh.calls().trim().split("\n").pop()!, /^-oBatchMode=yes/);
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
