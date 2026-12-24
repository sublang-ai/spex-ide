// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Whose stopped work a new conversation takes up (DR-275, DR-134): the
// clone of a synced project holds other computers' conversations beside
// this one's. The core, Playbook's shell, its store and the CODE playbook
// are real; the provider alone is not.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRecordsHarness } from "./testing/records-harness.js";
import { failingScript } from "./testing/demo.js";
import { fakeAdapterImports } from "./testing/fake-adapter.js";
import { readSessionManifest } from "./testing/session-storage.js";

const { git, addFolder, startHome, runTurn, snapshot, dispose } = createRecordsHarness();
test.after(() => dispose());

/** Playbook asks which session a new one may take over from the release
 * after 21.0.0, its declarations naming the question; an earlier one takes
 * over any. */
const asks = readFileSync(fileURLToPath(import.meta.resolve("@sublang/playbook/session-store")).replace(/\.js$/, ".d.ts"), "utf8").includes("mayAdoptFrom");

const start = (name: string, dataDir?: string) => startHome(name, {
  playbooks: "real",
  ...(dataDir !== undefined ? { dataDir, project: false } : {}),
  extra: { captainFactory: undefined, adapterImports: fakeAdapterImports(failingScript()).imports },
});

for (const { whose, skip } of [
  { whose: "this computer's", skip: false as const },
  { whose: "another computer's", skip: asks ? false as const : "the installed Playbook takes over any session: raise its floor to the release whose session host asks mayAdoptFrom" },
]) {
  test(`space-162: a new conversation meets ${whose} stopped work`, { skip }, async (t) => {
    const first = await start("takeover");
    t.after(() => first.stop());
    git(first.projectDir, "commit", "-q", "--allow-empty", "-m", "baseline");
    const { key, clone } = await addFolder(first, first.projectDir);
    const stopped = await runTurn(first, key, "/code Rename the helper");
    const manifest = async (id: string) => await readSessionManifest(join(clone, "sessions", `${id}.json`)) as { retainedGenerations?: Record<string, unknown> };
    assert.deepEqual(Object.keys((await manifest(stopped)).retainedGenerations ?? {}), ["code"]);
    await first.stop();
    // Its conversations now name a computer that is not this one.
    if (whose !== "this computer's") {
      const home = join(first.dataDir, "home.yaml");
      writeFileSync(home, readFileSync(home, "utf8").replace(/^device: .*$/m, "device: 00000000-0000-4000-8000-0000000000bb"));
    }
    const files = (): string[] => [...snapshot(join(clone, "sessions"))].filter(([name]) => name.startsWith(stopped))
      .map(([name, bytes]) => `${name} ${createHash("sha256").update(bytes).digest("hex")}`).sort();
    const before = files();
    const again = await start("takeover-again", first.dataDir);
    t.after(() => again.stop());
    const next = await runTurn(again, key, "/code Something else");
    assert.notEqual(next, stopped);
    if (whose === "this computer's") assert.deepEqual((await manifest(stopped)).retainedGenerations, {}, "taken over");
    else {
      assert.deepEqual(files(), before, "left as the other computer wrote it");
      const listed = (await again.client.expectOk("session.list", {})).find((session) => session.id === stopped);
      assert.ok(listed?.runsOn && !listed.continuable, JSON.stringify(listed));
    }
  });
}
