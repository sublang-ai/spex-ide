// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The smoke's plan (release-20, release-22): which stages a run takes,
// in which order, and which resumptions it refuses — read through
// `--dry-run`, which validates the arguments as a run does and then
// runs nothing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { droppedOptionals } from "./dropped-optionals.mjs";

const smoke = fileURLToPath(new URL("./smoke.mjs", import.meta.url));

function plan(...args) {
  const result = spawnSync(process.execPath, [smoke, ...args], { encoding: "utf-8" });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

test("the smoke's three stages run in order, and --live appends the live stage", () => {
  assert.deepEqual(plan("--dry-run"), {
    code: 0,
    out: "smoke: --dry-run: build → lint → fresh-install\n",
    err: "",
  });
  assert.deepEqual(plan("--live", "--dry-run"), {
    code: 0,
    out: "smoke: --dry-run: build → lint → fresh-install → live\n",
    err: "",
  });
  assert.equal(
    plan("--live", "--from=fresh-install", "--dry-run").out,
    "smoke: --dry-run: fresh-install → live\n",
  );
});

test("a live run resumes only where the fresh install's clone is made", () => {
  const refused = plan("--live", "--from=live", "--dry-run");
  assert.equal(refused.code, 1);
  assert.equal(refused.out, "");
  assert.match(refused.err, /smoke FAILED at arguments: the live stage runs inside the fresh install's clone/);
  const stageless = plan("--from=live", "--dry-run");
  assert.equal(stageless.code, 1);
  assert.match(stageless.err, /--from must name a stage: build, lint, fresh-install\n/);
});

test("an unknown argument is refused, and --help names --live", () => {
  const unknown = plan("--desktop", "--dry-run");
  assert.equal(unknown.code, 1);
  assert.match(unknown.err, /unknown argument --desktop; the smoke takes --live/);
  const help = plan("--live", "--help");
  assert.equal(help.code, 0);
  assert.match(help.out, /^Usage: npm run smoke/);
  assert.match(help.out, /--live {11}add the live stage/);
});

test("only an optional dependency meant for this platform counts as lost", () => {
  const lock = {
    packages: {
      "node_modules/fsevents": { os: ["darwin"] },
      "node_modules/oxide-wasm32": { cpu: ["wasm32"] },
      "node_modules/sdk-linux-x64": { os: ["linux"], cpu: ["x64"], libc: ["glibc"] },
      "node_modules/sdk-linux-x64-musl": { os: ["linux"], cpu: ["x64"], libc: ["musl"] },
      "node_modules/vite/node_modules/css-linux-x64": { os: ["linux"], cpu: ["x64"] },
      "node_modules/not-windows": { os: ["!win32"] },
    },
  };
  const log = [...Object.keys(lock.packages), "node_modules/unlisted"]
    .map((path, i) => `${i} verbose reify failed optional dependency /tmp/a b/spex/${path}\n`)
    .join("");
  const linux = { os: "linux", cpu: "x64", libc: "glibc" };
  assert.deepEqual(droppedOptionals(log, lock, linux), [
    "node_modules/sdk-linux-x64",
    "node_modules/vite/node_modules/css-linux-x64",
    "node_modules/not-windows",
    "node_modules/unlisted",
  ]);
  assert.deepEqual(droppedOptionals(log, lock, { os: "darwin", cpu: "arm64" }), [
    "node_modules/fsevents",
    "node_modules/not-windows",
    "node_modules/unlisted",
  ]);
  assert.deepEqual(droppedOptionals("20 http fetch GET 200\n", lock, linux), []);
});
