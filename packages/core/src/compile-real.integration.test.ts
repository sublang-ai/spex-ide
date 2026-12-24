// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The app's own compiler, run by the compile job itself with no agent
// (playbook-library-134): `slc playbook <source> --complete` checks a
// retained bundle and emits its verification files and its entry, so
// everything the runner and the compiler agree on — the Node floor,
// who prepares `<id>.playbook/`, the entry's name — is the installed
// compiler's own, where a stub can only repeat what its author read.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { checkToolchain, compilePlaybook, MIN_NODE_MAJOR, MIN_NODE_MINOR } from "./compile.js";
import { LINKED_ID, writeLinkedFixture } from "./testing/linked-artifact.js";
import { scratchDir } from "./testing/scratch.js";

/** A stand-in for the agent alone: it places the retained bundle the
 * agent-driven phases would have written, then hands the runner's own
 * arguments to the app's compiler with `--complete`. */
function completingCompiler(compiler: string[], bundle: string): string {
  return `
import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import { basename, dirname, join } from "node:path";
const COMPILER = ${JSON.stringify(compiler)};
const args = process.argv.slice(2);
const source = args.at(-1);
cpSync(${JSON.stringify(bundle)}, join(dirname(source), basename(source, ".md") + ".playbook"), { recursive: true });
const run = spawnSync(COMPILER[0], [...COMPILER.slice(1), ...args, "--complete"], { stdio: "inherit" });
process.exit(run.status ?? 1);
`;
}

test("the app's own compiler compiles a retained bundle through the compile job (playbook-library-134)", async (t) => {
  const { SPEX_SLC: _slc, ...env } = process.env;
  const toolchain = await checkToolchain(env);
  if (!toolchain.node.ok || !toolchain.slc.ok) {
    // A lane set up to run this test must not pass by skipping it.
    assert.notEqual(process.env.SPEX_COMPILE_REAL, "required", toolchain.node.guidance ?? toolchain.slc.guidance ?? "no compiler toolchain");
    t.skip(`needs a Node >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} for the compiler: ${toolchain.node.guidance ?? toolchain.slc.guidance}`);
    return;
  }
  const scratch = scratchDir("spex-compile-real-");
  const fixture = writeLinkedFixture(join(scratch, "fixture"));
  const wrapper = join(scratch, "complete.mjs");
  writeFileSync(wrapper, completingCompiler(toolchain.slc.command, join(fixture, `${LINKED_ID}.playbook`)));
  const options = (libraryDir: string, progress: string[]) => ({
    playbookId: LINKED_ID, source: { text: readFileSync(join(fixture, `${LINKED_ID}.md`), "utf8") },
    roles: ["coder", "reviewer"], command: LINKED_ID, intent: "Review a change", libraryDir,
    env: { ...env, ...toolchain.node.env, ...toolchain.slc.env, SPEX_SLC: `${toolchain.node.command} ${wrapper}` },
    onProgress: (line: string) => { progress.push(line); },
  });
  const compilerManifest = (folder: string): Record<string, unknown> =>
    JSON.parse(readFileSync(join(folder, `${LINKED_ID}.playbook`, "package.json"), "utf8")) as Record<string, unknown>;

  await t.test("a new folder", async () => {
    const libraryDir = join(scratch, "new");
    const folder = join(libraryDir, LINKED_ID);
    const progress: string[] = [];
    const compiled = await compilePlaybook(options(libraryDir, progress)).catch((error: unknown) => {
      assert.fail(`${String(error)}\n${progress.join("\n")}`);
    });
    assert.equal(progress.at(-1), "compile complete");
    // The entry is this run's emission, under the compiler's own name.
    assert.match(readFileSync(join(folder, `${LINKED_ID}.mjs`), "utf8"), /^\/\/ @sublang\/slc-build-manifest /);
    // The generated directory's manifest is the compiler's.
    assert.equal(compilerManifest(folder).sublangArtifactEnvironment, 1);
    const entry = (await import(pathToFileURL(compiled.from).href)).default as { id: string; command: string; requiredRoleIds: string[] };
    assert.equal(entry.id, LINKED_ID);
    assert.equal(entry.command, LINKED_ID);
    assert.deepEqual(entry.requiredRoleIds, ["coder", "reviewer"]);
    // The compiler's runtime links are gone, and it compiles the
    // folder again without them.
    assert.equal(existsSync(join(folder, `${LINKED_ID}.playbook`, "node_modules")), false);
    await compilePlaybook(options(libraryDir, progress)).catch((error: unknown) => {
      assert.fail(`${String(error)}\n${progress.join("\n")}`);
    });
    assert.equal(existsSync(join(folder, `${LINKED_ID}.playbook`, "node_modules")), false);
  });

  await t.test("a folder an earlier Spex and compiler left", async () => {
    const libraryDir = join(scratch, "earlier");
    const folder = join(libraryDir, LINKED_ID);
    mkdirSync(join(folder, `${LINKED_ID}.playbook`), { recursive: true });
    writeFileSync(join(folder, `${LINKED_ID}.playbook`, "package.json"), '{\n  "type": "module"\n}\n');
    writeFileSync(join(folder, `${LINKED_ID}.ts`), "// Generated by slc (DR-014): the registry entry exposing the compiled\nexport default {};\n");
    const progress: string[] = [];
    const compiled = await compilePlaybook(options(libraryDir, progress)).catch((error: unknown) => {
      assert.fail(`${String(error)}\n${progress.join("\n")}`);
    });
    assert.equal(compilerManifest(folder).sublangArtifactEnvironment, 1);
    assert.equal(existsSync(join(folder, `${LINKED_ID}.ts`)), false, "the earlier compiler's entry is gone");
    assert.equal(((await import(pathToFileURL(compiled.from).href)).default as { id: string }).id, LINKED_ID);
  });
});
