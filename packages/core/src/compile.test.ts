// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// PBLIB coverage: the compile pipeline with a stubbed slc that emits
// fixture artifacts, exercised through esbuild packaging to a
// runnable registry; toolchain guidance when prerequisites are
// missing (PBLIB-17/18/19).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  type LineSpawner,
  checkToolchain,
  compilePlaybook,
  compilerAgentEnv,
  defaultSpawner,
  deriveStateIds,
  prepareArtifactEngine,
  provisionEngineLinks,
  suppliedCompiler,
  emptyCompilerConfig,
  MIN_NODE_MAJOR,
  MIN_NODE_MINOR,
} from "./compile.js";
import { RUNTIME_ABI } from "@sublang/playbook/xstate-runtime";
import { adapterNameSchema } from "./protocol.js";
import { parse as parseYaml } from "yaml";

import type { RegistryEntryLike } from "./config.js";
import { ARTIFACT_SCHEMAS, composeConfig, RegistryError } from "./config.js";
import { speak } from "./i18n.js";
import { APP_ENGINE_URL, APP_XSTATE_URL, importsOf, LINKED_ID, recordingResolutions, writeLinkedFixture } from "./testing/linked-artifact.js";
import { stubSlcScriptedSource, stubSlcSource } from "./testing/stub-slc.js";
import { scratchDir } from "./testing/scratch.js";

const STUB_SLC = stubSlcSource();

/** Spawner that fakes a modern node for --version and otherwise
 * delegates to the real spawner (which runs the stub slc). Records
 * each slc invocation's argv and environment when given a sink. */
interface SlcCall {
  argv: string[];
  env?: NodeJS.ProcessEnv;
}

function testSpawner(
  nodeVersion = "v26.1.0",
  slcCalls?: SlcCall[],
): LineSpawner {
  return async (command, args, cwd, onLine, signal, env) => {
    if (args[0] === "--version") {
      onLine(nodeVersion);
      return 0;
    }
    slcCalls?.push({ argv: [command, ...args], ...(env ? { env } : {}) });
    return defaultSpawner(command, args, cwd, onLine);
  };
}

test("compile pipeline: stub slc to a runnable bundled registry", async () => {
  const dir = scratchDir("spex-compile-");
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, STUB_SLC);

  const progress: string[] = [];
  const slcCalls: SlcCall[] = [];
  const result = await compilePlaybook({
    playbookId: "demo",
    source: { text: "# Demo\n\nA one-player demo workflow.\n" },
    roles: ["helper"],
    command: "demo",
    intent: "demo workflow for tests",
    libraryDir: join(dir, "library"),
    env: { SPEX_SLC: `${process.execPath} ${stubPath}` },
    spawner: testSpawner("v26.1.0", slcCalls),
    onProgress: (line) => progress.push(line),
  });

  // The engine resolves from the playbook's own directory
  // (playbook-library-12): the app's xstate and @sublang/playbook are
  // linked into its node_modules before the compiler runs.
  for (const name of ["xstate", "@sublang/playbook"]) {
    const link = join(dir, "library", "demo", "node_modules", name);
    assert.ok(lstatSync(link).isSymbolicLink(), `${name} is linked into the draft directory`);
    assert.ok(existsSync(join(link, "package.json")), `${name} link resolves to the app's copy`);
  }

  // Bare invocation (DR-019): slc >= 0.2 links against the installed
  // runtime contract by default, so the argv carries no --link.
  assert.equal(slcCalls.length, 1);
  assert.deepEqual(slcCalls[0].argv, [
    process.execPath,
    stubPath,
    "playbook",
    join(dir, "library", "demo", "demo.md"),
  ]);
  // The agent-driven phases outlast slc's ten-minute silence default, so
  // the runner grants the longer stall budget (PBLIB-12).
  assert.equal(slcCalls[0].env?.SLC_STALL_TIMEOUT, "2400");

  assert.equal(result.idleStateId, "ready");
  assert.equal(result.finalStateId, "done");
  assert.deepEqual(result.parkStateIds, ["failed", "awaitBossReply"]);
  // Derived from the slc-emitted entry verbatim: under artifact schema
  // 2 a role is a playbook-local slot a user binds to a player, not a
  // host player id, so its casing survives (DR-032).
  assert.deepEqual(result.roles, ["Helper"]);
  assert.ok(progress.some((line) => line.includes("stub slc: compiled demo")));

  const moduleValue = (await import(pathToFileURL(result.from).href)) as {
    default: RegistryEntryLike;
  };
  const entry = moduleValue.default;
  assert.equal(entry.id, "demo");
  assert.equal(entry.command, "demo");
  assert.equal(entry.intent, "demo workflow for tests");
  assert.deepEqual(entry.requiredRoleIds, ["Helper"]);
  // The manifest advertises the artifact format the shared factory
  // checks; a wrapper that dropped it would fail at construction.
  assert.equal(entry.artifactSchema, ARTIFACT_SCHEMAS[0]);

  // The wrapper hands captainOptions through the entry's own
  // validateOptions and interposes on nothing else: what the host
  // passes reaches the runtime untouched.
  const runtime = entry.createRuntime({
    captainOptions: { cwd: "/tmp/project" },
    players: [{ id: "dev.helper", adapter: "claude", model: "claude-test" }],
  }) as {
    options: Record<string, unknown>;
    init(session: unknown): Promise<void>;
    session?: { ports: { callPlayer(id: string): unknown } };
  };
  assert.equal(runtime.options.cwd, "/tmp/project");

  const seenIds: string[] = [];
  await runtime.init({
    sessionId: "s1",
    ports: {
      callPlayer: (playerId: string) => {
        seenIds.push(playerId);
        return Promise.resolve();
      },
    },
  });
  // No seam rewrites the id any more: the runtime's own call is what
  // the host port sees.
  runtime.session?.ports.callPlayer("Helper");
  assert.deepEqual(seenIds, ["Helper"]);

  assert.throws(
    () => entry.validateOptions({ mystery: 1 }),
    /unknown option "mystery"/,
  );
});

// --- The registry module imports the engine (playbook-library-47) ---------

test("a compiled registry module imports the app's engine rather than carrying one (playbook-library-47)", async () => {
  const dir = scratchDir("spex-compile-linked-");
  // A stub slc placing an artifact as slc links it: Playbook's own
  // review, its machine importing xstate and its runtime the engine,
  // with the entry the installed compiler's own emission wrote.
  const fixture = writeLinkedFixture(join(dir, "fixture"));
  // [playbook-library-14] the installed compiler names its entry
  // <id>.mjs, the file the compile runner reads.
  assert.deepEqual(
    readdirSync(fixture).filter((name) => ![`${LINKED_ID}.md`, `${LINKED_ID}.playbook`, "capture.json", "node_modules"].includes(name)),
    [`${LINKED_ID}.mjs`],
    "[playbook-library-14] the installed compiler emits its entry as <id>.mjs",
  );
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, stubSlcScriptedSource(["ok"], "['coder', 'reviewer']", { fixtureDir: fixture }));
  const libraryDir = join(dir, "library");
  const module = join(libraryDir, LINKED_ID, `${LINKED_ID}.registry.mjs`);

  // The compile's own fail-closed import is the module's first load, so
  // what its imports resolved to is recorded there.
  const { value: result, resolutions } = await recordingResolutions(() => compilePlaybook({
    playbookId: LINKED_ID,
    source: { text: readFileSync(join(fixture, `${LINKED_ID}.md`), "utf8") },
    roles: ["coder", "reviewer"],
    command: LINKED_ID,
    intent: "Review a change",
    libraryDir,
    env: { SPEX_SLC: `${process.execPath} ${stubPath}` },
    spawner: testSpawner(),
  }));

  // [playbook-library-14] the module carries the wrapper, the entry and
  // the linked artifact, and imports the engine rather than carrying it.
  assert.equal(result.from, module);
  assert.deepEqual(result.roles, ["coder", "reviewer"]);
  const text = readFileSync(module, "utf8");
  assert.match(text, /^import \{[^}]*\} from "xstate";$/m, "[playbook-library-14] the machine imports xstate");
  assert.match(text, /\} from "@sublang\/playbook\/xstate-runtime";$/m, "[playbook-library-14] the runtime imports the engine");
  assert.doesNotMatch(text, /\bRUNTIME_ABI\s*=/, "[playbook-library-14] no engine declares its runtime ABI inside the module");
  assert.doesNotMatch(text, /node_modules\/@sublang\/playbook\//, "[playbook-library-14] no engine source is inlined");
  assert.match(text, /^\/\/ review\.playbook\/review\.playbook\.ts$/m, "[playbook-library-14] the linked artifact is inlined");
  // [playbook-library-14] the module's engine is the app's own, through
  // the folder's engine links: the very module the app runs.
  const imports = importsOf(resolutions, module);
  assert.equal(imports.get("@sublang/playbook/xstate-runtime"), APP_ENGINE_URL);
  assert.equal(imports.get("xstate"), APP_XSTATE_URL);

  // [playbook-library-14] an entry standing only under another name —
  // the `<id>.ts` an earlier compiler emitted — is not read: the
  // repackaging is refused naming <id>.mjs, the module as it was.
  const entry = join(libraryDir, LINKED_ID, `${LINKED_ID}.mjs`);
  renameSync(entry, join(libraryDir, LINKED_ID, `${LINKED_ID}.ts`));
  // A refusal after any write would show: the intent differs, so a
  // rewritten wrapper or module would differ, and the introspection
  // bundle, the packaging's first write, is gone beforehand.
  const wrapper = join(libraryDir, LINKED_ID, `${LINKED_ID}.registry.ts`);
  const wrapperText = readFileSync(wrapper, "utf8");
  const fsmBundle = join(libraryDir, LINKED_ID, `${LINKED_ID}.fsm.bundle.mjs`);
  rmSync(fsmBundle, { force: true });
  await assert.rejects(
    compilePlaybook({
      playbookId: LINKED_ID, source: {}, roles: ["coder", "reviewer"], command: LINKED_ID, intent: "Review another change",
      libraryDir, skipSlc: true,
    }),
    (error: Error) => error.message.includes(`expected registry entry missing: ${entry}`) && error.message.includes("recompile the playbook"),
  );
  assert.equal(readFileSync(module, "utf8"), text, "[playbook-library-14] the registry module is unchanged");
  assert.equal(readFileSync(wrapper, "utf8"), wrapperText, "[playbook-library-14] the wrapper is unchanged");
  assert.equal(existsSync(fsmBundle), false, "[playbook-library-14] the refusal precedes the packaging's first write");
});

test("required runtime options survive compilation and repackaging without a configuration (playbook-library-112)", async (t) => {
  const dir = scratchDir("spex-compile-required-options-");
  const fixture = writeLinkedFixture(join(dir, "fixture"));
  const eventsKey = `spex-required-options-${dir}`;
  const globals = globalThis as unknown as Record<string, unknown>;
  const events: string[] = [];
  globals[eventsKey] = events;
  t.after(() => { delete globals[eventsKey]; });
  // The entry as the installed compiler emits it, its validator and
  // runtime construction instrumented in place.
  const entryPath = join(fixture, `${LINKED_ID}.mjs`);
  const originalEntry = readFileSync(entryPath, "utf8");
  const validatorSentinel = `import createPlaybookRuntime, { validateOptions } from "./${LINKED_ID}.playbook/${LINKED_ID}.playbook.ts";`;
  const runtimeSentinel = "    return createPlaybookRuntime({ configuredOptions: validateOptions(configuredOptions), hostCapabilities });";
  assert.equal(originalEntry.split(validatorSentinel).length - 1, 1, "exactly one validator fixture sentinel");
  assert.equal(originalEntry.split(runtimeSentinel).length - 1, 1, "exactly one runtime fixture sentinel");
  writeFileSync(entryPath, originalEntry
    .replace(validatorSentinel, `import createPlaybookRuntime, { validateOptions as linkedValidateOptions } from "./${LINKED_ID}.playbook/${LINKED_ID}.playbook.ts";
const validateOptions = (value) => {
  globalThis[${JSON.stringify(eventsKey)}].push('validate');
  if (!value || typeof value !== 'object') {
    throw new TypeError('catalog is required');
  }
  const { catalog, ...options } = value;
  if (!Array.isArray(catalog)) throw new TypeError('catalog is required');
  if (catalog.length !== 1 || catalog[0] !== 'review') throw new TypeError('catalog must name review');
  return linkedValidateOptions(options);
};`)
    .replace(runtimeSentinel, `    globalThis[${JSON.stringify(eventsKey)}].push('runtime');
${runtimeSentinel}`));
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, stubSlcScriptedSource(["ok"], "['coder', 'reviewer']", { fixtureDir: fixture }));
  const options = {
    playbookId: LINKED_ID,
    source: { text: readFileSync(join(fixture, `${LINKED_ID}.md`), "utf8") },
    roles: ["coder", "reviewer"], command: LINKED_ID, intent: "Review a change",
    libraryDir: join(dir, "library"),
    env: { SPEX_SLC: `${process.execPath} ${stubPath}` }, spawner: testSpawner(),
  };
  const compiled = await compilePlaybook(options);
  const compiledBytes = readFileSync(compiled.from);
  const packaged = await compilePlaybook({ ...options, source: {}, skipSlc: true });
  assert.equal(packaged.from, compiled.from);
  assert.deepEqual(readFileSync(packaged.from), compiledBytes, "compilation and repackaging preserve the same module bytes");
  assert.equal(events.length, 0, "[playbook-library-14] packaging calls neither option validation nor runtime construction");
  const { default: entry } = await import(pathToFileURL(packaged.from).href) as { default: RegistryEntryLike };
  assert.deepEqual(entry.requiredRoleIds, ["coder", "reviewer"]);
  assert.throws(() => entry.validateOptions(undefined), /catalog is required/);
  assert.throws(() => entry.validateOptions({ catalog: ["wrong"] }), /catalog must name review/);
  assert.doesNotThrow(() => entry.validateOptions({ catalog: ["review"] }));
  const top = {
    captain: { adapter: "codex" },
    players: { coder: { adapter: "codex" }, reviewer: { adapter: "codex" } },
    playbooks: { review: { roles: { coder: "coder", reviewer: "reviewer" } } },
  };
  const composition = { cwd: dir, modules: {
    repository: "fixture/fixture-spex",
    find: () => ({ module: packaged.from }),
  } };
  await assert.rejects(composeConfig(top, undefined, join(dir, "config.yaml"), composition), /playbooks\.review: catalog is required/);
  await assert.rejects(composeConfig({ ...top, playbooks: { review: { ...top.playbooks.review, catalog: ["wrong"] } } }, undefined, join(dir, "config.yaml"), composition), /playbooks\.review: catalog must name review/);
  const valid = await composeConfig({ ...top, playbooks: { review: { ...top.playbooks.review, catalog: ["review"] } } }, undefined, join(dir, "config.yaml"), composition);
  assert.deepEqual(valid.captainOptions.playbooks.review?.options, { catalog: ["review"] });
  assert.equal(events.includes("runtime"), false, "[playbook-library-15] validation constructs no workflow runtime");
});

test("the artifact schema alone decides whether a module runs, whoever compiled it (playbook-library-91)", async () => {
  const dir = scratchDir("spex-compile-schema-");
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, STUB_SLC);
  const { from: compiled } = await compilePlaybook({
    playbookId: "demo",
    source: { text: "# Demo\n\nA one-player demo workflow.\n" },
    roles: ["helper"], command: "demo", intent: "demo workflow for tests",
    libraryDir: join(dir, "library"),
    env: { SPEX_SLC: `${process.execPath} ${stubPath}` }, spawner: testSpawner(),
  });
  // A module compiled elsewhere exports its registry entry and no more.
  const packaged = (artifactSchema: number): string => {
    const path = join(dir, `schema-${artifactSchema}.registry.mjs`);
    writeFileSync(path, `export default {
  id: "demo", command: "demo", intent: "Compiled elsewhere", artifactSchema: ${artifactSchema},
  requiredRoleIds: ["Helper"], validateOptions: value => value ?? {}, createRuntime() {},
};\n`);
    return path;
  };
  const supported = packaged(Math.max(...ARTIFACT_SCHEMAS));
  const unsupported = packaged(Math.max(...ARTIFACT_SCHEMAS) + 1);
  const compose = (module: string, environment: "project" | "own") => composeConfig({
    captain: { adapter: "codex" },
    players: { helper: { adapter: "codex" } },
    playbooks: { demo: { roles: { Helper: "helper" } } },
  }, undefined, join(dir, "config.yaml"), {
    cwd: dir,
    // The same written binding can load a project module or the global one.
    modules: { repository: "fixture/fixture-spex", find: () => ({ module, environment }) },
  });
  try {
    for (const [language, environment, destination] of [
      ["en", "project", "the project's Packages tab"],
      ["en", "own", "the global Playbooks page"],
      ["zh", "project", "项目的“规约包”标签页"],
      ["zh", "own", "全局“规程”页面"],
    ] as const) {
      speak(language);
      await assert.rejects(compose(unsupported, environment), (error: Error) => {
        assert.ok(error instanceof RegistryError);
        assert.equal(error.kind, "stale");
        assert.equal(error.message, language === "en"
          ? `playbooks.demo: its module "${unsupported}" is not compatible with this version of Spex — open ${destination} to update its package or compile its source`
          : `playbooks.demo：其模块“${unsupported}”与此版本的 Spex 不兼容 — 请打开${destination}，更新其规约包或编译其源文本`);
        return true;
      });
      for (const module of [supported, compiled]) assert.equal((await compose(module, environment)).playbooks[0]?.from, module);
    }
  } finally { speak("en"); }
});

test("a playbook folder gone before its preparation takes no link and is not made again (playbook-library-46)", async () => {
  // A sync moved the clone while an earlier artifact's module bundled:
  // the folder listed for preparation is gone, so nothing of the old
  // place comes back.
  const gone = join(mkdtempSync(join(tmpdir(), "spex-gone-")), "clone", "packages", "org", "pkg", "playbooks", "en", "x");
  assert.deepEqual(provisionEngineLinks(gone), []);
  assert.equal(existsSync(dirname(dirname(gone))), false, "no ancestor of the gone folder is recreated");
  assert.equal(await prepareArtifactEngine(gone, "x"), null);
  assert.equal(existsSync(gone), false);
});

test("an environment-set stall budget is left alone", async () => {
  const dir = scratchDir("spex-compile-");
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, STUB_SLC);

  const slcCalls: SlcCall[] = [];
  await compilePlaybook({
    playbookId: "demo",
    source: { text: "# Demo\n\nA one-player demo workflow.\n" },
    roles: ["helper"],
    command: "demo",
    intent: "demo workflow for tests",
    libraryDir: join(dir, "library"),
    env: {
      SPEX_SLC: `${process.execPath} ${stubPath}`,
      SLC_STALL_TIMEOUT: "900",
    },
    spawner: testSpawner("v26.1.0", slcCalls),
  });

  assert.equal(slcCalls.length, 1);
  assert.equal(slcCalls[0].env?.SLC_STALL_TIMEOUT, "900");
});

test("an entry with no derived roles compiles with an empty role list", async () => {
  // A roleless playbook is legal: the Captain runs every step (DR-032).
  const dir = scratchDir("spex-compile-");
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, stubSlcSource("[]"));

  const progress: string[] = [];
  const result = await compilePlaybook({
    playbookId: "demo",
    source: { text: "# Demo\n\nA zero-role workflow.\n" },
    roles: [],
    command: "demo",
    intent: "demo workflow for tests",
    libraryDir: join(dir, "library"),
    env: { SPEX_SLC: `${process.execPath} ${stubPath}` },
    spawner: testSpawner(),
    onProgress: (line) => progress.push(line),
  });

  assert.deepEqual(result.roles, []);
  assert.ok(progress.includes("derived roles: "));
  assert.equal(progress.at(-1), "compile complete");
});

test("toolchain guidance: old node refuses with instructions", async () => {
  const status = await checkToolchain({}, testSpawner("v20.11.0"));
  assert.equal(status.node.ok, false);
  assert.match(status.node.guidance ?? "", /Node >= 25\.5/);

  await assert.rejects(
    compilePlaybook({
      playbookId: "demo",
      source: { text: "x" },
      roles: ["r"],
      command: "demo",
      intent: "x",
      libraryDir: scratchDir("spex-compile-"),
      env: {},
      spawner: testSpawner("v20.11.0"),
    }),
    /Node >= 25\.5/,
  );
});

test("configured SPEX_SLC wins toolchain resolution", async () => {
  const status = await checkToolchain(
    { SPEX_SLC: "/opt/slc/bin/slc" },
    testSpawner(),
  );
  assert.equal(status.slc.ok, true);
  assert.deepEqual(status.slc.command, ["/opt/slc/bin/slc"]);
});

test("deriveStateIds requires initial and final states", () => {
  assert.throws(
    () => deriveStateIds({ config: { states: { a: {} } } }),
    /no initial state/,
  );
  assert.throws(
    () => deriveStateIds({ config: { initial: "a", states: { a: {} } } }),
    /no final state/,
  );
});

// --- Toolchain resolution (playbook-library-11, -18, -79, -82; DR-081) ------

/** The preload the Electron command carries, beside compile.js. */
const ELECTRON_PRELOAD = new URL("./compile-preload.js", import.meta.url).href;

/** The engine the app runs, as a fake compiler's nested engine declares it. */
const APP_ENGINE = { runtimeAbi: RUNTIME_ABI, artifactSchemas: [...ARTIFACT_SCHEMAS] };

/** A node_modules directory holding a fake `@sublang/slc`, bin and all,
 * with its own nested playbook engine — the app's by default, another
 * on request, or none at all. */
function fakeCompilerTree(
  engine: { runtimeAbi: number; artifactSchemas: number[] } | null = APP_ENGINE,
): { modulePath: string; cli: string } {
  const modulePath = scratchDir("spex-modules-");
  const packageDir = join(modulePath, "@sublang", "slc");
  mkdirSync(join(packageDir, "dist"), { recursive: true });
  writeFileSync(
    join(packageDir, "package.json"),
    JSON.stringify({ name: "@sublang/slc", bin: { slc: "dist/cli.js" } }),
  );
  const cli = join(packageDir, "dist", "cli.js");
  writeFileSync(cli, "");
  if (engine) {
    const nested = join(packageDir, "node_modules", "@sublang", "playbook");
    mkdirSync(nested, { recursive: true });
    writeFileSync(
      join(nested, "package.json"),
      JSON.stringify({
        name: "@sublang/playbook",
        exports: { "./xstate-runtime": { default: "./xstate-runtime.mjs" } },
      }),
    );
    writeFileSync(
      join(nested, "xstate-runtime.mjs"),
      `export const RUNTIME_ABI = ${engine.runtimeAbi};\nexport const SUPPORTED_ARTIFACT_SCHEMAS = ${JSON.stringify(engine.artifactSchemas)};\n`,
    );
  }
  return { modulePath, cli };
}

/** A probe answering each command with its own version, absent
 * commands failing as a missing executable does; every probe and the
 * environment it ran with are recorded. */
function versionSpawner(
  versions: Record<string, string>,
  probes: { command: string; env?: NodeJS.ProcessEnv }[] = [],
): LineSpawner {
  return async (command, args, _cwd, onLine, _signal, env) => {
    assert.deepEqual(args, ["--version"], "only Node is probed");
    probes.push({ command, ...(env ? { env } : {}) });
    const version = versions[command];
    if (!version) throw new Error(`${command}: not found`);
    onLine(version);
    return 0;
  };
}

test("the desktop runs the supplied compiler on its Electron as Node (playbook-library-82)", async () => {
  const { modulePath, cli } = fakeCompilerTree();
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const status = await checkToolchain(
    { HOME: "/home/reader" },
    versionSpawner({ "/apps/Spex/Electron": "v26.2.0" }, probes),
    { execPath: "/apps/Spex/Electron", electron: true, modulePaths: [modulePath] },
  );
  assert.equal(status.node.ok, true);
  assert.equal(status.node.version, "v26.2.0");
  assert.equal(status.node.command, "/apps/Spex/Electron");
  assert.deepEqual(status.node.env, { ELECTRON_RUN_AS_NODE: "1" });
  // The probe ran the binary as Node in the caller's environment.
  assert.deepEqual(probes, [
    { command: "/apps/Spex/Electron", env: { HOME: "/home/reader", ELECTRON_RUN_AS_NODE: "1" } },
  ]);
  // The compiler runs behind the preload that drops the variable, which
  // travels with this command alone.
  assert.deepEqual(status.slc, {
    ok: true,
    command: ["/apps/Spex/Electron", "--import", ELECTRON_PRELOAD, cli],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  });
});

test("an own runtime below the floor yields to a PATH node that meets it (playbook-library-82)", async () => {
  const { modulePath, cli } = fakeCompilerTree();
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const status = await checkToolchain(
    {},
    versionSpawner({ "/usr/local/bin/node": "v22.19.0", node: "v26.1.0" }, probes),
    { execPath: "/usr/local/bin/node", electron: false, modulePaths: [modulePath] },
  );
  assert.deepEqual(
    probes.map(({ command }) => command),
    ["/usr/local/bin/node", "node"],
  );
  assert.equal(status.node.ok, true);
  assert.equal(status.node.command, "node");
  assert.equal(status.node.env, undefined);
  assert.deepEqual(status.slc.command, ["node", cli]);
  // An Electron whose Node is below the floor, as Electron 44's 24.18
  // is, yields the same way: probed as Node first, then the PATH Node
  // runs the app's copy, with no preload and no variable.
  const desktopProbes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const desktop = await checkToolchain(
    { HOME: "/home/reader" },
    versionSpawner({ "/apps/Spex/Electron": "v24.18.1", node: "v25.5.0" }, desktopProbes),
    { execPath: "/apps/Spex/Electron", electron: true, modulePaths: [modulePath] },
  );
  assert.deepEqual(desktopProbes, [
    { command: "/apps/Spex/Electron", env: { HOME: "/home/reader", ELECTRON_RUN_AS_NODE: "1" } },
    { command: "node" },
  ]);
  assert.deepEqual(desktop.node, { ok: true, version: "v25.5.0", command: "node" });
  assert.deepEqual(desktop.slc, { ok: true, command: ["node", cli] });
});

test("a configured SPEX_NODE is the only Node probed (playbook-library-82)", async () => {
  const { modulePath, cli } = fakeCompilerTree();
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const status = await checkToolchain(
    { SPEX_NODE: "/opt/node/bin/node" },
    versionSpawner({ "/opt/node/bin/node": "v26.0.0", "/apps/Spex/Electron": "v26.2.0" }, probes),
    { execPath: "/apps/Spex/Electron", electron: true, modulePaths: [modulePath] },
  );
  assert.deepEqual(probes, [{ command: "/opt/node/bin/node" }]);
  assert.deepEqual(status.slc.command, ["/opt/node/bin/node", cli]);
});

test("no Node at the floor names the version found and starts nothing (playbook-library-18)", async () => {
  const { modulePath } = fakeCompilerTree();
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const spawner = versionSpawner({ "/usr/local/bin/node": "v22.19.0" }, probes);
  const status = await checkToolchain({}, spawner, {
    execPath: "/usr/local/bin/node",
    electron: false,
    modulePaths: [modulePath],
  });
  assert.equal(status.node.ok, false);
  assert.match(status.node.guidance ?? "", /Node >= 25\.5 .*found v22\.19\.0/);
  assert.equal(status.slc.ok, false);
  assert.match(status.slc.guidance ?? "", /Install Node >= 25\.5 first/);
  await assert.rejects(
    compilePlaybook({
      playbookId: "demo",
      source: { text: "x" },
      roles: ["r"],
      command: "demo",
      intent: "x",
      libraryDir: scratchDir("spex-compile-"),
      env: {},
      spawner,
      runtime: { execPath: "/usr/local/bin/node", electron: false, modulePaths: [modulePath] },
    }),
    /Node >= 25\.5 .*found v22\.19\.0/,
  );
});

test("a tree without the supplied compiler is unavailable with restore guidance (playbook-library-18)", async () => {
  const empty = scratchDir("spex-modules-");
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const spawner = versionSpawner({ "/usr/local/bin/node": "v26.1.0" }, probes);
  const status = await checkToolchain({}, spawner, {
    execPath: "/usr/local/bin/node",
    electron: false,
    modulePaths: [empty],
  });
  assert.equal(status.node.ok, true);
  assert.equal(status.slc.ok, false);
  assert.deepEqual(status.slc.command, []);
  assert.match(status.slc.guidance ?? "", /@sublang\/slc is missing; run npm ci/);
  const before = probes.length;
  await assert.rejects(
    compilePlaybook({
      playbookId: "demo",
      source: { text: "x" },
      roles: ["r"],
      command: "demo",
      intent: "x",
      libraryDir: scratchDir("spex-compile-"),
      env: {},
      spawner,
      runtime: { execPath: "/usr/local/bin/node", electron: false, modulePaths: [empty] },
    }),
    /run npm ci/,
  );
  // Only Node was probed again; no compiler ran.
  assert.equal(probes.length, before + 1);
});

test("a compiler whose engine the app cannot run is unavailable with update guidance (playbook-library-18)", async () => {
  const probes: { command: string; env?: NodeJS.ProcessEnv }[] = [];
  const spawner = versionSpawner({ "/usr/local/bin/node": "v26.1.0" }, probes);
  const runtime = { execPath: "/usr/local/bin/node", electron: false };
  // A nested engine on another ABI, and one on the same ABI: only the
  // latter compiles.
  const other = fakeCompilerTree({ runtimeAbi: 2, artifactSchemas: [4] });
  const refused = await checkToolchain({}, spawner, { ...runtime, modulePaths: [other.modulePath] });
  assert.equal(refused.node.ok, true);
  assert.equal(refused.slc.ok, false);
  assert.match(
    refused.slc.guidance ?? "",
    new RegExp(
      `compiler targets playbook engine ABI 2, schemas 4 while the app runs ABI ${RUNTIME_ABI}, schemas ${ARTIFACT_SCHEMAS.join("/")}`,
    ),
  );
  const none = fakeCompilerTree(null);
  const unreadable = await checkToolchain({}, spawner, { ...runtime, modulePaths: [none.modulePath] });
  assert.equal(unreadable.slc.ok, false);
  assert.match(unreadable.slc.guidance ?? "", /compiler targets playbook engine unreadable while the app runs/);
  const same = fakeCompilerTree();
  const accepted = await checkToolchain({}, spawner, { ...runtime, modulePaths: [same.modulePath] });
  assert.deepEqual(accepted.slc, { ok: true, command: ["/usr/local/bin/node", same.cli] });
  const before = probes.length;
  await assert.rejects(
    compilePlaybook({
      playbookId: "demo",
      source: { text: "x" },
      roles: ["r"],
      command: "demo",
      intent: "x",
      libraryDir: scratchDir("spex-compile-"),
      env: {},
      spawner,
      runtime: { ...runtime, modulePaths: [other.modulePath] },
    }),
    /update @sublang\/slc and @sublang\/playbook together/,
  );
  assert.equal(probes.length, before + 1);
});

test("the checkout's own compiler loads the app's agent SDK (playbook-library-79)", async () => {
  // A fresh machine's global or npx compiler fails exactly here: its
  // nested cligent cannot find the agent SDK, an optional peer nothing
  // installed. The checkout's compiler resolves the SDKs the app
  // shells declare (DR-024, DR-081).
  const supplied = suppliedCompiler();
  assert.ok(supplied, "the checkout supplies @sublang/slc");
  const { cli } = supplied;
  assert.ok(
    cli.includes(join("node_modules", "@sublang", "slc")),
    `the app's copy: ${cli}`,
  );
  // [playbook-library-11] the floor the resolver enforces is the one
  // that copy declares: a compiler bump that moves it fails here.
  const { engines } = JSON.parse(readFileSync(join(supplied.packageDir, "package.json"), "utf8")) as { engines: { node: string } };
  assert.equal(engines.node, `>=${MIN_NODE_MAJOR}.${MIN_NODE_MINOR}.0`);
  // A probe answering a modern Node keeps the assertion on every lane.
  const status = await checkToolchain({}, testSpawner("v26.1.0"));
  assert.deepEqual(status.slc, { ok: true, command: [process.execPath, cli] });
  const loaded = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'const adapter = await import("@sublang/cligent/adapters/claude-code"); await adapter.loadClaudeAgentSdk(); console.log("claude sdk loaded");',
    ],
    { cwd: dirname(cli), encoding: "utf8" },
  );
  assert.equal(loaded.status, 0, loaded.stderr);
  assert.match(loaded.stdout, /claude sdk loaded/);
});

test("a compile on Electron spawns the copy behind the preload with the variable; a configured compiler runs without it (playbook-library-82)", async () => {
  const { modulePath, cli } = fakeCompilerTree();
  const calls: SlcCall[] = [];
  const recorder: LineSpawner = async (command, args, _cwd, onLine, _signal, env) => {
    if (args[0] === "--version") {
      onLine("v26.2.0");
      return 0;
    }
    calls.push({ argv: [command, ...args], ...(env ? { env } : {}) });
    return 0;
  };
  const libraryDir = scratchDir("spex-compile-");
  const electron = { execPath: "/apps/Spex/Electron", electron: true, modulePaths: [modulePath] };
  // The recorder runs nothing, so no artifact appears: the run stops
  // right after the spawn it recorded.
  await assert.rejects(
    compilePlaybook({
      playbookId: "demo",
      source: { text: "# Demo\n" },
      roles: ["Helper"],
      command: "demo",
      intent: "demo",
      libraryDir,
      env: { HOME: "/home/reader" },
      spawner: recorder,
      runtime: electron,
    }),
    /expected artifacts missing/,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].argv, [
    "/apps/Spex/Electron",
    "--import",
    ELECTRON_PRELOAD,
    cli,
    "playbook",
    join(libraryDir, "demo", "demo.md"),
  ]);
  assert.equal(calls[0].env?.ELECTRON_RUN_AS_NODE, "1");
  assert.equal(calls[0].env?.HOME, "/home/reader");
  assert.equal(calls[0].env?.SLC_STALL_TIMEOUT, "2400");

  await assert.rejects(
    compilePlaybook({
      playbookId: "named",
      source: { text: "# Named\n" },
      roles: ["Helper"],
      command: "named",
      intent: "named",
      libraryDir,
      env: { HOME: "/home/reader", SPEX_SLC: "/usr/local/bin/slc" },
      spawner: recorder,
      runtime: electron,
    }),
    /expected artifacts missing/,
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].argv, ["/usr/local/bin/slc", "playbook", join(libraryDir, "named", "named.md")]);
  assert.equal(calls[1].env?.ELECTRON_RUN_AS_NODE, undefined);
});

// --- The compile's agent (playbook-library-42, -81; DR-081) ----------------

test("the empty configuration is named where a compiler on any Node reads it (playbook-library-81)", () => {
  // In a checkout the core's own copy is the file.
  assert.ok(existsSync(emptyCompilerConfig()), emptyCompilerConfig());
  // [playbook-library-42] a packaged core lies in the archive, which a
  // PATH Node cannot read: the asar-unpacked copy is the one named.
  const app = scratchDir("spex-packaged-");
  const unpacked = join(app, "app.asar.unpacked", "node_modules", "@sublang", "spex-core");
  mkdirSync(join(unpacked, "assets", "slc"), { recursive: true });
  writeFileSync(join(unpacked, "assets", "slc", "empty.config.yaml"), "");
  const archived = pathToFileURL(join(app, "app.asar", "node_modules", "@sublang", "spex-core", "dist", "compile.js")).href;
  assert.equal(emptyCompilerConfig(archived), join(unpacked, "assets", "slc", "empty.config.yaml"));
});

test("the compile's agent reaches slc unless the environment configures it (playbook-library-81)", async () => {
  const captain = { adapter: "claude", model: "claude-opus-5", effort: "high", fastMode: false };
  assert.deepEqual(compilerAgentEnv({}, captain), {
    SLC_AGENT: "claude-code",
    SLC_MODEL: "claude-opus-5",
    SLC_EFFORT: "high",
    SLC_FAST_MODE: "false",
  });
  assert.deepEqual(compilerAgentEnv({}, { adapter: "codex" }), { SLC_AGENT: "codex" });
  assert.deepEqual(compilerAgentEnv({}, { adapter: "codex", fastMode: true }), {
    SLC_AGENT: "codex",
    SLC_FAST_MODE: "true",
  });
  // An environment that configures slc at all is left alone.
  assert.deepEqual(compilerAgentEnv({ SLC_AGENT: "opencode" }, captain), {});
  assert.deepEqual(compilerAgentEnv({ SLC_MODEL: "gpt-5" }, captain), {});
  assert.deepEqual(compilerAgentEnv({ SLC_EFFORT: "low" }, captain), {});
  assert.deepEqual(compilerAgentEnv({ SLC_SUBAGENT_MODEL: "child" }, captain), {});
  assert.deepEqual(compilerAgentEnv({ SLC_FAST_MODE: "true" }, captain), {});
  assert.deepEqual(compilerAgentEnv({ SLC_ULTRACODE: "false" }, captain), {});
  assert.deepEqual(compilerAgentEnv({}, { adapter: "claude", effort: "high", ultracode: false }), { SLC_AGENT: "claude-code", SLC_EFFORT: "high", SLC_ULTRACODE: "false" });
  // Every supported runtime adapter reaches the compiler.
  const compilerAdapters: readonly string[] = adapterNameSchema.options;
  for (const adapter of compilerAdapters) {
    assert.deepEqual(compilerAgentEnv({}, { adapter }), {
      SLC_AGENT: adapter === "claude" ? "claude-code" : adapter,
    });
  }
  const unsupported = ["gemini", "kimi", "unavailable", "constructor"];
  for (const adapter of unsupported) {
    assert.deepEqual(compilerAgentEnv({}, { adapter, model: "unused" }), {});
  }
  assert.deepEqual(compilerAgentEnv({}, undefined), {});

  const dir = scratchDir("spex-compile-");
  const stubPath = join(dir, "stub-slc.cjs");
  writeFileSync(stubPath, STUB_SLC);
  const stub = `${process.execPath} ${stubPath}`;
  const lines: string[] = [];
  let argv: string[] = [];
  const compileWith = async (
    id: string,
    env: NodeJS.ProcessEnv,
    agent: Parameters<typeof compilePlaybook>[0]["agent"],
  ): Promise<NodeJS.ProcessEnv> => {
    const slcCalls: SlcCall[] = [];
    lines.length = 0;
    await compilePlaybook({
      playbookId: id,
      source: { text: "# Demo\n" },
      roles: ["Helper"],
      command: id,
      intent: id,
      libraryDir: join(dir, "library"),
      env: { SPEX_SLC: stub, ...env },
      agent,
      spawner: testSpawner("v26.1.0", slcCalls),
      onProgress: (line) => lines.push(line),
    });
    assert.equal(slcCalls.length, 1);
    argv = slcCalls[0].argv;
    return slcCalls[0].env ?? {};
  };
  const pick = (env: NodeJS.ProcessEnv) => ({
    SLC_AGENT: env.SLC_AGENT,
    SLC_MODEL: env.SLC_MODEL,
    SLC_EFFORT: env.SLC_EFFORT,
    SLC_FAST_MODE: env.SLC_FAST_MODE,
    SLC_ULTRACODE: env.SLC_ULTRACODE,
    SLC_STALL_TIMEOUT: env.SLC_STALL_TIMEOUT,
  });
  // The block reaches the compiler: codex at medium, nothing else, the
  // log naming the agent and its source ahead of the compiler.
  assert.deepEqual(pick(await compileWith("codex", {}, { adapter: "codex", effort: "medium" })), {
    SLC_AGENT: "codex",
    SLC_MODEL: undefined,
    SLC_EFFORT: "medium",
    SLC_FAST_MODE: undefined,
    SLC_ULTRACODE: undefined,
    SLC_STALL_TIMEOUT: "2400",
  });
  assert.ok(
    lines.indexOf("agent: codex from the block") < lines.findIndex((line) => line.startsWith("running:")),
    lines.join("\n"),
  );
  // The block is the whole agent: slc is handed an empty configuration
  // ahead of its command, so it discovers none of its own.
  const configAt = argv.indexOf("--config");
  assert.ok(configAt > 0 && configAt < argv.indexOf("playbook"), argv.join(" "));
  const emptyConfig = argv[configAt + 1];
  assert.ok(isAbsolute(emptyConfig) && existsSync(emptyConfig), emptyConfig);
  const configText = readFileSync(emptyConfig, "utf8");
  assert.ok(
    configText.split("\n").every((line) => line.trim() === "" || line.trimStart().startsWith("#")),
    "the configuration is only comments",
  );
  assert.equal(parseYaml(configText), null, "slc reads it as an empty configuration");
  // An environment naming an agent configures slc itself: the block stays out.
  assert.deepEqual(
    pick(await compileWith("preset", { SLC_AGENT: "opencode" }, { adapter: "codex", effort: "medium" })),
    {
      SLC_AGENT: "opencode",
      SLC_MODEL: undefined,
      SLC_EFFORT: undefined,
      SLC_FAST_MODE: undefined,
      SLC_ULTRACODE: undefined,
      SLC_STALL_TIMEOUT: "2400",
    },
  );
  assert.ok(lines.includes("agent: opencode from the environment"), lines.join("\n"));
  // The environment configures slc, whose own configuration then stands.
  assert.ok(!argv.includes("--config"), argv.join(" "));
  for (const adapter of compilerAdapters) {
    const selected = await compileWith(`selected-${adapter}`, {}, { adapter });
    assert.equal(selected.SLC_AGENT, adapter === "claude" ? "claude-code" : adapter);
  }
  // Unavailable and unsupported adapters are refused before slc runs,
  // and guidance names exactly this installation's compiler choices.
  for (const adapter of unsupported) {
    const refusedCalls: SlcCall[] = [];
    const refusedLines: string[] = [];
    await assert.rejects(
      compilePlaybook({
        playbookId: `refused-${adapter}`,
        source: { text: "# Demo\n" },
        roles: ["Helper"],
        command: `refused-${adapter}`,
        intent: `refused-${adapter}`,
        libraryDir: join(dir, "library"),
        env: { SPEX_SLC: stub },
        agent: { adapter, model: "unused" },
        spawner: testSpawner("v26.1.0", refusedCalls),
        onProgress: (line) => refusedLines.push(line),
      }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        const choices = new Intl.ListFormat("en", { type: "disjunction" }).format(compilerAdapters);
        assert.equal(error.message, `The compile's agent runs on ${adapter}, which the compiler cannot drive; choose an agent on ${choices}, or set SLC_AGENT.`);
        return true;
      },
    );
    assert.equal(refusedCalls.length, 0, "no compiler ran");
    assert.ok(!refusedLines.some((line) => line.startsWith("running:")));
    // An explicit environment still configures slc wholesale, even when
    // the block names an adapter unavailable in this installation.
    const override = await compileWith(`override-${adapter}`, { SLC_MODEL: "external" }, { adapter });
    assert.equal(override.SLC_MODEL, "external");
    assert.equal(override.SLC_AGENT, undefined);
    assert.ok(!argv.includes("--config"));
  }
  const overridden = await compileWith("override-ultra", { SLC_AGENT: "codex" }, { adapter: "claude", ultracode: true });
  assert.equal(overridden.SLC_ULTRACODE, undefined);
  const reviewerEnv = await compileWith("review-ultra", { SLC_REVIEWER_ULTRACODE: "false" }, undefined);
  assert.equal(reviewerEnv.SLC_REVIEWER_ULTRACODE, "false");
  const ultraEnv = await compileWith("ultracode", {}, { adapter: "claude", effort: "high", ultracode: true });
  assert.equal(ultraEnv.SLC_ULTRACODE, "true");
  assert.equal(ultraEnv.SLC_EFFORT, "high");
  const disabled = await compileWith("child-off", {}, { adapter: "claude", subagentModel: false });
  assert.equal(disabled.SLC_SUBAGENT_MODEL, "false");
  const pairEnv = await compileWith("child", {}, { adapter: "codex", model: "gpt-6-astra", subagentModel: "gpt-6.1-sol" });
  assert.equal(pairEnv.SLC_MODEL, "gpt-6-astra");
  assert.equal(pairEnv.SLC_SUBAGENT_MODEL, "gpt-6.1-sol");
  assert.equal(compilerAgentEnv({}, { adapter: "claude", subagentModel: false }).SLC_SUBAGENT_MODEL, "false");
  // Fast mode travels as its literal.
  assert.deepEqual(
    pick(await compileWith("fast", {}, { adapter: "claude", model: "claude-opus-5", fastMode: true })),
    {
      SLC_AGENT: "claude-code",
      SLC_MODEL: "claude-opus-5",
      SLC_EFFORT: undefined,
      SLC_FAST_MODE: "true",
      SLC_ULTRACODE: undefined,
      SLC_STALL_TIMEOUT: "2400",
    },
  );
});
