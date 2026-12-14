// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkDependencyClosure, resolvePackage } from "./dependency-closure.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("the installed app dependency closure matches its lock and required peers", () => {
  checkDependencyClosure(root);
});

for (const shell of ["desktop", "server"]) {
  const shellEntry = join(root, "apps", shell, "dist/main.js");

  test(`${shell} loads the locked agent SDKs and starts their bundled executables`, async (t) => {
    const manifest = JSON.parse(readFileSync(join(root, "apps", shell, "package.json"), "utf8"));
    const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
    const core = resolvePackage(shellEntry, "@sublang/spex-core");
    const cligent = resolvePackage(core.entry, "@sublang/cligent");
    const { locateAgentExecutable } = await import(pathToFileURL(cligent.entry).href);
    const { loadAgentAdapter } = await import(pathToFileURL(join(core.directory, "dist/agent-runtime.js")).href);
    // Even --version can create CLI state, including Codex's PATH aliases.
    const home = mkdtempSync(join(tmpdir(), "spex-agent-supply-"));
    t.after(() => rmSync(home, { recursive: true, force: true }));

    for (const [agent, name] of [
      ["claude", "@anthropic-ai/claude-agent-sdk"],
      ["codex", "@openai/codex-sdk"],
      ["opencode", "@opencode-ai/sdk"],
    ]) {
      assert.equal(manifest.dependencies[name], "*", `${shell} must supply ${name}`);
      const sdk = resolvePackage(cligent.entry, name, agent === "opencode" ? `${name}/v2` : name);
      const key = relative(root, sdk.directory).replaceAll("\\", "/");
      assert.ok(lock.packages[key]?.version, `unlocked SDK at ${key}`);
      assert.equal(sdk.manifest.version, lock.packages[key].version, key);
      const Adapter = await loadAgentAdapter(agent);
      // Managed OpenCode also probes a CLI supplied by the operator.
      const adapter = agent === "opencode" ? new Adapter({ mode: "external" }) : new Adapter();
      assert.ok(await adapter.isAvailable(), `${agent} cannot use ${key}`);
      t.diagnostic(`${name} ${sdk.manifest.version}`);
      if (agent === "opencode") continue;

      const executable = locateAgentExecutable(agent);
      assert.equal(executable.state, "present", JSON.stringify(executable));
      const path = relative(root, realpathSync(executable.path));
      assert.ok(!isAbsolute(path) && !path.startsWith(".."), `outside installation: ${path}`);
      const version = execFileSync(executable.path, ["--version"], {
        cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: home, CLAUDE_CONFIG_DIR: home },
        encoding: "utf8", timeout: 15_000, windowsHide: true,
      }).trim();
      assert.match(version, /\d+\.\d+\.\d+/, path);
      t.diagnostic(`${agent} executable: ${version}`);
    }
  });

  test(`${shell} compiler definitions and bundled artifact execute with the core's actual engine`, async (t) => {
    const core = resolvePackage(shellEntry, "@sublang/spex-core");
    const { moduleDirectoriesAbove, suppliedCompiler, provisionEngineLinks, bundleRegistryModule } = await import(pathToFileURL(join(core.directory, "dist/compile.js")).href);
    const modulePaths = moduleDirectoriesAbove(pathToFileURL(shellEntry).href);
    const compiler = suppliedCompiler(modulePaths);
    assert.ok(compiler, "the shell supplies its actual compiler");
    const engine = resolvePackage(core.entry, "@sublang/playbook");
    assert.equal(resolvePackage(compiler.cli, "@sublang/playbook").directory, engine.directory);
    assert.equal(resolvePackage(compiler.cli, "@sublang/playbook", "@sublang/playbook/slc/link.md").directory, engine.directory, "compiler definitions belong to the same Playbook as the engine");
    for (const name of ["@sublang/cligent", "xstate"]) {
      assert.equal(resolvePackage(compiler.cli, name).directory, resolvePackage(core.entry, name).directory, `${name} has the same identity from compiler and core`);
    }

    const directory = mkdtempSync(join(tmpdir(), `spex ${shell} artifact engine `));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const source = join(directory, "closure.registry.ts");
    writeFileSync(source, `
import * as engine from "@sublang/playbook/xstate-runtime";
import { createFailClosedHostCapabilities } from "@sublang/playbook/host-capabilities";
import { createMachine } from "xstate";
export { engine, createMachine };
const terminal: string = "complete";
const machine = createMachine({ id: "closure", initial: "ready", states: {
  ready: { tags: ["playbook.parked"], meta: { playbook: { stateId: "ready", description: "Ready." } }, on: { RUN: terminal } },
  complete: { type: "final", meta: { playbook: { stateId: terminal, description: "The engine closure ran.", terminal: "success" } } },
} });
const factory = engine.createXStatePlaybookRuntime(machine, {
  label: "closure", compat: { artifactSchema: 3, runtimeAbi: engine.RUNTIME_ABI },
  entryEvent: { type: "RUN", textField: "text" }, snapshotOptions: () => ({}),
  roleStates: {}, outcomeAuthority: { governedPlayerStates: {} },
});
export async function run(): Promise<unknown> {
  const runtime = factory({ configuredOptions: {}, hostCapabilities: createFailClosedHostCapabilities() });
  const unexpected = async () => { throw new Error("The roleless artifact must not call an agent."); };
  try {
    await runtime.init({
      sessionId: "30000000-0000-4000-8000-000000000001", rootSessionId: "30000000-0000-4000-8000-000000000001",
      playbookId: "closure", depth: 0,
      ports: { callPlayer: unexpected, callCaptain: unexpected, callJudge: unexpected, callPlaybook: unexpected,
        emitStatus: async () => {}, emitTelemetry: async () => {} },
    });
    return await runtime.handleBossInput({ text: "Run the artifact.", signal: new AbortController().signal });
  } finally {
    await runtime.dispose();
  }
}
`);
    provisionEngineLinks(directory, modulePaths);
    const output = join(directory, "closure.registry.mjs");
    writeFileSync(output, await bundleRegistryModule(source, modulePaths));
    const artifact = await import(pathToFileURL(output).href);
    const hostEngine = await import(pathToFileURL(engine.entry).href);
    const hostXstate = await import("xstate");
    assert.strictEqual(artifact.engine, hostEngine, "the emitted module imports the exact engine module loaded by the core");
    assert.strictEqual(artifact.createMachine, hostXstate.createMachine, "the emitted machine uses the app's XState instance");
    assert.equal(resolvePackage(output, "@sublang/playbook").directory, engine.directory);
    assert.equal(resolvePackage(output, "xstate").directory, resolvePackage(core.entry, "xstate").directory);
    const result = await artifact.run();
    assert.equal(result.outcome, "terminal", "the bundled TypeScript artifact executes through the actual Playbook factory");
    assert.equal(result.state.status, "done");
    assert.deepEqual(result.terminal, { stateId: "complete", kind: "success", description: "The engine closure ran." });
  });
}
