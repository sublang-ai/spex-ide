// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { compilePlaybook, defaultSpawner, type LineSpawner } from "./compile.js";
import { LINKED_ID, writeLinkedFixture } from "./testing/linked-artifact.js";
import { scratchDir } from "./testing/scratch.js";
import { stubSlcScriptedSource } from "./testing/stub-slc.js";

const slc = dirname(createRequire(import.meta.url).resolve("@sublang/slc"));
const strictCheck = pathToFileURL(join(slc, "verify-typescript.js")).href;
const nativeLoad = pathToFileURL(join(slc, "verify.js")).href;

/** The manifest an earlier Spex wrote into `<id>.playbook/`. */
const EARLIER_SPEX_MANIFEST = '{\n  "type": "module"\n}\n';

/** Whether a manifest is the one the engine's artifact environment
 * writes for the compiler: its own mark, private, ESM. */
function compilerManifest(file: string): boolean {
  const value = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  return value.sublangArtifactEnvironment === 1 && value.type === "module" && value.private === true;
}

test("the compiler's own ESM scope isolates real SLC loading and registry packaging from project module settings (playbook-library-126)", async (t) => {
  for (const scope of ["absent", "inherited-commonjs", "commonjs", "module"]) {
    await t.test(scope, async () => {
      const parent = scratchDir("spex-module-scope-");
      const project = join(parent, "用户项目 with spaces");
      mkdirSync(project);
      const projectManifest = join(project, "package.json");
      const ancestorManifest = join(parent, "package.json");
      if (scope === "inherited-commonjs") writeFileSync(ancestorManifest, '{ "type": "commonjs", "private": true }\n');
      if (scope === "commonjs" || scope === "module") writeFileSync(projectManifest, JSON.stringify({ type: scope, custom: "keep" }));
      const original = [ancestorManifest, projectManifest].map(file => existsSync(file) ? readFileSync(file) : null);
      const fixture = writeLinkedFixture(join(parent, "fixture"));
      const stub = join(parent, "slc.cjs");
      writeFileSync(stub, stubSlcScriptedSource(["ok"], "['coder', 'reviewer']", { fixtureDir: fixture }));
      const folder = join(project, "library", LINKED_ID);
      const generated = join(folder, `${LINKED_ID}.playbook`);
      const manifest = join(generated, "package.json");
      const probe = join(parent, "probe.mjs");
      writeFileSync(probe, `
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { checkFsmTypeScript } from ${JSON.stringify(strictCheck)};
import { loadFsmModule } from ${JSON.stringify(nativeLoad)};
const fsm = ${JSON.stringify(join(generated, `${LINKED_ID}.fsm.ts`))};
assert.deepEqual(await checkFsmTypeScript(fsm), []);
assert.ok(Object.keys(await loadFsmModule(fsm)).length);
assert.equal(typeof (await import(pathToFileURL(${JSON.stringify(join(generated, `${LINKED_ID}.playbook.ts`))}))).default, "function");
const invalid = ${JSON.stringify(join(generated, "invalid.fsm.ts"))};
writeFileSync(invalid, 'import { setup } from "xstate"; export default setup({ types: { context: {} as { result: string } } }).createMachine({ context: { result: 42 }, initial: "done", states: { done: { type: "final" } } });');
assert.ok((await checkFsmTypeScript(invalid)).some(line => line.includes("TS2322")));
console.log("real SLC strict checks, native FSM and linked runtime imports passed");
`);
      let compilerCalls = 0;
      let expectCompiled = true;
      let compilerWritesNothing = false;
      const lines: string[] = [];
      const spawner: LineSpawner = async (command, args, cwd, onLine, signal, env) => {
        // The generation stub advertises a supported compiler runtime,
        // as in compile.test.ts; checking/loading below still uses real Node.
        if (args[0] === "--version") { onLine("v26.1.0"); return 0; }
        compilerCalls++;
        if (compilerWritesNothing) return 0;
        // The scope is the compiler's to prepare: as it starts, the
        // runner has written no manifest and left none of an earlier
        // Spex's in its way.
        assert.ok(!existsSync(manifest) || readFileSync(manifest, "utf8") !== EARLIER_SPEX_MANIFEST, "no Spex manifest as the compiler starts");
        const code = await defaultSpawner(command, args, cwd, line => { lines.push(line); onLine(line); }, signal, env);
        if (!expectCompiled) return code;
        assert.equal(code, 0, lines.join("\n"));
        assert(existsSync(join(generated, `${LINKED_ID}.fsm.ts`)), JSON.stringify({ command, args, cwd, generated, lines }, null, 2));
        // Only generation is stubbed; use SLC's real checker and native
        // loader in a fresh Node so cached package scopes cannot hide bugs.
        const checked = spawnSync(process.execPath, [probe], { cwd: project, encoding: "utf8", timeout: 60_000 });
        assert.equal(checked.status, 0, checked.stderr + checked.stdout);
        return code;
      };
      const options = {
        playbookId: LINKED_ID, source: { text: readFileSync(join(fixture, `${LINKED_ID}.md`), "utf8") },
        roles: ["coder", "reviewer"], command: LINKED_ID, intent: "Review", libraryDir: join(project, "library"),
        env: {
          ...process.env,
          SPEX_SLC: `${process.execPath} ${stub}`,
          // The configured compiler is a Node script, also when this
          // integration test is driven by the signed Electron runtime.
          ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
        }, spawner,
      };
      // A new folder: the runner writes no manifest, the compiler its own.
      let compiled = await compilePlaybook(options);
      assert.equal((await import(pathToFileURL(compiled.from).href)).default.id, LINKED_ID);
      assert.ok(compilerManifest(manifest), "the compiler's manifest stands after a compile");
      // The compiler's own runtime links go once it has ended: a
      // records repository refuses a folder holding a link.
      assert.equal(existsSync(join(generated, "node_modules")), false, "no compiler link is left behind");
      const prepared = readFileSync(manifest, "utf8");
      // A recompile keeps the compiler's manifest as it is.
      await compilePlaybook({ ...options, source: {} });
      assert.equal(readFileSync(manifest, "utf8"), prepared, "the compiler's manifest survives a recompile");
      // A folder an earlier Spex and compiler left: Spex's manifest —
      // its line endings turned by a checkout in one scope — beside
      // runtime links standing without the compiler's manifest, as a
      // killed run or a checkout over ignored files leaves them, and an
      // earlier compiler's `<id>.ts` entry beside a file of the
      // person's own. It recompiles untouched by hand: manifest and
      // entry give way, and only they.
      writeFileSync(manifest, scope === "module" ? EARLIER_SPEX_MANIFEST.replaceAll("\n", "\r\n") : EARLIER_SPEX_MANIFEST);
      mkdirSync(join(generated, "node_modules"));
      symlinkSync(tmpdir(), join(generated, "node_modules", "xstate"), process.platform === "win32" ? "junction" : "dir");
      const earlierEntry = join(folder, `${LINKED_ID}.ts`);
      writeFileSync(earlierEntry, "// SPDX-License-Identifier: Apache-2.0\n//\n// Generated by slc (DR-014): the registry entry exposing the compiled\nexport default {};\n");
      compiled = await compilePlaybook({ ...options, source: {} });
      assert.equal((await import(pathToFileURL(compiled.from).href)).default.id, LINKED_ID);
      assert.ok(compilerManifest(manifest), "an earlier Spex's manifest gives way to the compiler's");
      assert.equal(existsSync(join(generated, "node_modules")), false, "stale links are gone, none left behind");
      assert.equal(existsSync(earlierEntry), false, "the earlier compiler's entry is removed");
      // A `<id>.ts` that is not a compiler's entry is the person's.
      const own = "export const mine = true;\n";
      writeFileSync(earlierEntry, own);
      await compilePlaybook({ ...options, source: {} });
      assert.equal(readFileSync(earlierEntry, "utf8"), own, "a file the compiler did not emit stays");
      // Only a run that wrote `<id>.mjs` supersedes an earlier entry:
      // a compiler that ends well without writing one leaves it.
      const generatedEntry = "// Generated by slc (DR-014): the registry entry exposing the compiled\nexport default {};\n";
      writeFileSync(earlierEntry, generatedEntry);
      compilerWritesNothing = true;
      await compilePlaybook({ ...options, source: {} });
      compilerWritesNothing = false;
      assert.equal(readFileSync(earlierEntry, "utf8"), generatedEntry, "no entry written, none superseded");
      rmSync(earlierEntry);
      // Any other manifest is the compiler's to judge, even one that
      // declares ESM: it refuses in its own words, the file as it was.
      const foreign = '{\n  "private": true, "type": "module", "custom": { "keep": 1 }\n}\n';
      writeFileSync(manifest, foreign);
      expectCompiled = false;
      lines.length = 0;
      await assert.rejects(compilePlaybook({ ...options, source: {} }), /slc playbook failed with exit code 1/);
      assert.ok(lines.some(line => line.startsWith("environment: foreign package metadata: ")), lines.join("\n"));
      assert.equal(readFileSync(manifest, "utf8"), foreign, "a manifest that is not Spex's is never rewritten");
      assert.equal(existsSync(join(generated, "node_modules")), false, "a refused compile leaves no link either");
      expectCompiled = true;
      assert.equal(compilerCalls, 6);
      // Repackaging runs no compiler and touches no manifest: absent
      // stays absent, an earlier Spex's stays as it is.
      for (const earlier of [null, EARLIER_SPEX_MANIFEST]) {
        if (earlier === null) rmSync(manifest);
        else writeFileSync(manifest, earlier);
        const packaged = await compilePlaybook({ ...options, source: {}, skipSlc: true });
        assert.equal((await import(pathToFileURL(packaged.from).href)).default.id, LINKED_ID);
        assert.equal(existsSync(manifest) ? readFileSync(manifest, "utf8") : null, earlier, "repackaging leaves the manifest alone");
      }
      assert.equal(compilerCalls, 6, "repackaging runs no compiler");
      for (const [index, file] of [ancestorManifest, projectManifest].entries()) {
        assert.deepEqual(existsSync(file) ? readFileSync(file) : null, original[index], "project/ancestor configuration untouched");
      }
    });
  }
});

test("a manifest that is not the compiler's fails the compile in the compiler's words, nothing overwritten (playbook-library-126)", async (t) => {
  for (const kind of ["commonjs", "missing-type", "invalid-json", "null", "directory", "symlink", "dangling-symlink"]) {
    await t.test(kind, async (caseTest) => {
      const project = scratchDir("spex-module-conflict-");
      const folder = join(project, "library", "demo");
      const generated = join(folder, "demo.playbook");
      mkdirSync(generated, { recursive: true });
      const outside = join(project, "outside");
      mkdirSync(outside);
      writeFileSync(join(outside, "package.json"), '{ "type": "module", "keep": true }');
      const manifest = join(generated, "package.json");
      const bytes = kind === "commonjs" ? '{ "type": "commonjs" }' : kind === "missing-type" ? '{}' : kind === "null" ? 'null' : '{broken';
      if (kind === "directory") mkdirSync(manifest);
      else if (kind === "symlink" || kind === "dangling-symlink") {
        // Windows file symlinks require Developer Mode or elevation.
        try { symlinkSync(join(outside, kind === "symlink" ? "package.json" : "absent.json"), manifest, "file"); }
        catch (error) { if (process.platform === "win32" && (error as NodeJS.ErrnoException).code === "EPERM") { caseTest.skip("file symlink privilege unavailable"); return; } throw error; }
      } else writeFileSync(manifest, bytes);
      const before = readFileSync(join(outside, "package.json"));
      const stub = join(project, "slc.cjs");
      writeFileSync(stub, stubSlcScriptedSource(["ok"]));
      const lines: string[] = [];
      // The stub prepares the directory through the engine's own
      // artifact environment, as the compiler does, so the refusal is
      // the engine's.
      await assert.rejects(compilePlaybook({
        playbookId: "demo", source: { text: "source" }, roles: [], command: "demo", intent: "Demo",
        libraryDir: join(project, "library"),
        env: { ...process.env, SPEX_SLC: `${process.execPath} ${stub}`, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
        spawner: async (command, args, cwd, onLine, signal, env) => {
          if (args[0] === "--version") { onLine("v26.1.0"); return 0; }
          return defaultSpawner(command, args, cwd, line => { lines.push(line); onLine(line); }, signal, env);
        },
      }), /slc playbook failed with exit code 1/);
      assert.ok(lines.some(line => line.startsWith("environment: ")), lines.join("\n"));
      assert.equal(existsSync(join(generated, "demo.fsm.ts")), false, "the compiler placed nothing");
      assert.deepEqual(readFileSync(join(outside, "package.json")), before);
      if (["commonjs", "missing-type", "invalid-json", "null"].includes(kind)) assert.equal(readFileSync(manifest, "utf8"), bytes);
      if (kind.includes("symlink")) assert.ok(lstatSync(manifest).isSymbolicLink());
      if (kind === "directory") assert.ok(lstatSync(manifest).isDirectory());
    });
  }
});

test("the compiler's runtime links go however its run ended, and only through plain directories (playbook-library-126)", async () => {
  const project = scratchDir("spex-module-links-");
  const generated = join(project, "library", "demo", "demo.playbook");
  const stub = join(project, "slc.cjs");
  writeFileSync(stub, stubSlcScriptedSource(["fail:gears2fsm"]));
  let linksDuringRun = false;
  const compile = (): Promise<unknown> => compilePlaybook({
    playbookId: "demo", source: { text: "source" }, roles: [], command: "demo", intent: "Demo",
    libraryDir: join(project, "library"),
    env: { ...process.env, SPEX_SLC: `${process.execPath} ${stub}`, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
    spawner: async (command, args, cwd, onLine, signal, env) => {
      if (args[0] === "--version") { onLine("v26.1.0"); return 0; }
      const code = await defaultSpawner(command, args, cwd, onLine, signal, env);
      linksDuringRun = lstatSync(join(generated, "node_modules", "xstate"), { throwIfNoEntry: false })?.isSymbolicLink() === true;
      return code;
    },
  });
  // A run that fails after the compiler prepared the directory.
  await assert.rejects(compile(), /slc playbook failed with exit code 1/);
  assert.equal(linksDuringRun, true, "the compiler made its links");
  assert.equal(existsSync(join(generated, "node_modules")), false, "a failed run leaves no link");
  // A `node_modules` that is itself a link leads to another tree: the
  // compiler refuses it, and nothing behind it is removed.
  const other = join(project, "other", "node_modules");
  mkdirSync(join(other, "@sublang"), { recursive: true });
  for (const name of ["xstate", join("@sublang", "playbook")]) symlinkSync(tmpdir(), join(other, name), process.platform === "win32" ? "junction" : "dir");
  symlinkSync(other, join(generated, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(compile(), /slc playbook failed with exit code 1/);
  for (const name of ["xstate", join("@sublang", "playbook")]) assert.ok(lstatSync(join(other, name)).isSymbolicLink(), `${name} stands in the other tree`);
});

test("a generated directory reached through a link refuses compilation and repackaging before any write (playbook-library-126)", async () => {
  const project = scratchDir("spex-module-conflict-");
  const folder = join(project, "library", "demo");
  const generated = join(folder, "demo.playbook");
  mkdirSync(folder, { recursive: true });
  const outside = join(project, "outside");
  mkdirSync(outside);
  writeFileSync(join(outside, "package.json"), EARLIER_SPEX_MANIFEST);
  symlinkSync(outside, generated, process.platform === "win32" ? "junction" : "dir");
  let compilerCalled = false;
  for (const skipSlc of [false, true]) {
    await assert.rejects(compilePlaybook({
      playbookId: "demo", source: { text: "source" }, roles: [], command: "demo", intent: "Demo",
      libraryDir: join(project, "library"), skipSlc,
      env: { SPEX_SLC: process.execPath },
      spawner: async (_command, args, _cwd, onLine) => {
        if (args[0] === "--version") { onLine("v26.1.0"); return 0; }
        compilerCalled = true;
        return 0;
      },
    }), /unsafe destination parent/);
  }
  assert.equal(compilerCalled, false);
  assert.equal(existsSync(join(folder, "demo.md")), false, "refusal precedes source write");
  assert.equal(readFileSync(join(outside, "package.json"), "utf8"), EARLIER_SPEX_MANIFEST, "nothing behind the link is removed");
});
