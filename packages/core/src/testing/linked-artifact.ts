// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A compiled fixture whose artifact imports the engine as `slc`'s link
// emits it (playbook-library-47, -108): Playbook's own `review` — the
// source it was compiled from, its machine and the runtime `slc`'s link
// materialized over it, as the engine the repository installs ships
// them — with the registry entry the installed `slc`'s own emission
// writes beside the artifact directory, under the name it gives it, and
// the `capture.json` a stub `slc` reads, so a compile through that stub
// packages what a real compile packages. Not
// re-exported from `./index.ts`: the resolution recorder registers
// Node's module hooks, a test's business alone.

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { provisionEngineLinks, suppliedCompiler } from "../compile.js";

/** The fixture's playbook id: Playbook's own. */
export const LINKED_ID = "review";

/** The engine module the app itself runs, as Node's ESM loader names it. */
export const APP_ENGINE_URL = import.meta.resolve("@sublang/playbook/xstate-runtime");

/** The machine library the app's engine runs, as the loader names it. */
export const APP_XSTATE_URL = import.meta.resolve("xstate");

/** The supplied compiler's own entry emission, the module its pipeline
 * calls once the link succeeds: internal to `@sublang/slc`, so a release
 * that moves it fails here, at adoption. */
function compilerEntryEmitter(): string {
  const compiler = suppliedCompiler();
  if (!compiler) throw new Error("the linked fixture needs the app's own @sublang/slc; run npm ci");
  return join(compiler.packageDir, "dist", "entry-module.js");
}

/** Runs the emission in a Node of its own: the compiler stays an
 * external process (DR-081), and its native load of the linked artifact
 * leaves nothing in this process's module graph. */
const EMIT_ENTRY = `
const [emitter, cwd, id] = process.argv.slice(1);
const { emitEntryModule } = await import(emitter);
const { join } = await import("node:path");
process.stdout.write(await emitEntryModule({
  cwd, basename: id, pipeline: "playbook",
  gearsPath: join(cwd, id + ".playbook", id + ".gears.md"),
  textPath: join(cwd, id + ".md"),
}));
`;

/** Have the installed compiler emit the registry entry for the bundle in
 * `dir`, beside its artifact directory, and return the path it wrote. */
function emitCompilerEntry(dir: string, id: string): string {
  // The emission loads the linked artifact, which imports the engine
  // through the folder's engine links, as a compile's folder holds them.
  provisionEngineLinks(dir);
  // The artifact directory is an ESM scope of its own while the compiler
  // works in it, whatever a folder above declares; the fixture keeps
  // none, the compile it is placed in having its own.
  const scope = join(dir, `${id}.playbook`, "package.json");
  writeFileSync(scope, '{ "type": "module" }\n');
  let emitted;
  try {
    emitted = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", EMIT_ENTRY, pathToFileURL(compilerEntryEmitter()).href, dir, id],
      {
        encoding: "utf8",
        timeout: 120_000,
        // A Node script, also when the suite runs on the Electron runtime.
        env: { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
      },
    );
  } finally {
    rmSync(scope, { force: true });
  }
  if (emitted.status !== 0) {
    throw new Error(`the installed compiler emitted no registry entry: ${emitted.stderr || emitted.error?.message}`);
  }
  return emitted.stdout.trim();
}

/**
 * Write the fixture into `dir` — `review.md`, `review.playbook/` with
 * the machine, the linked runtime and the gears, the entry the
 * installed compiler emits for them and `capture.json` — and return
 * `dir`, for a stub `slc` given it as its compiled fixture.
 */
export function writeLinkedFixture(dir: string): string {
  const root = dirname(dirname(fileURLToPath(APP_ENGINE_URL)));
  const reference = join(root, "reference", "sdlc");
  const id = LINKED_ID;
  mkdirSync(join(dir, `${id}.playbook`), { recursive: true });
  writeFileSync(join(dir, `${id}.md`), readFileSync(join(reference, `${id}.md`)));
  for (const stage of ["fsm.ts", "gears.md"]) {
    writeFileSync(join(dir, `${id}.playbook`, `${id}.${stage}`), readFileSync(join(reference, `${id}.playbook`, `${id}.${stage}`)));
  }
  // slc's link names the machine by its `.ts` file, as it emits it.
  const linked = readFileSync(join(reference, `${id}.playbook`, `${id}.playbook.ts`), "utf8")
    .replaceAll(`"./${id}.fsm.js"`, `"./${id}.fsm.ts"`);
  writeFileSync(join(dir, `${id}.playbook`, `${id}.playbook.ts`), linked);
  emitCompilerEntry(dir, id);
  writeFileSync(join(dir, "capture.json"), JSON.stringify({ playbookId: id }));
  return dir;
}

/** One resolution Node's loader made: what was asked, from where, and
 * the module it named. */
export interface Resolution {
  specifier: string;
  parentURL: string | undefined;
  url: string;
}

/** Run `work`, recording every resolution Node's ESM loader makes
 * meanwhile through its module hooks. */
export async function recordingResolutions<T>(work: () => Promise<T>): Promise<{ value: T; resolutions: Resolution[] }> {
  const resolutions: Resolution[] = [];
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      resolutions.push({ specifier, parentURL: context.parentURL, url: result.url });
      return result;
    },
  });
  try {
    return { value: await work(), resolutions };
  } finally {
    hooks.deregister();
  }
}

/** The modules a file's own imports resolved to, by specifier: the
 * loader names a module by its real path, so the file is too, an
 * installed one's name behind a prefix of its own import. */
export function importsOf(resolutions: readonly Resolution[], file: string): Map<string, string> {
  const real = realpathSync(file);
  const out = new Map<string, string>();
  for (const resolution of resolutions) {
    if (!resolution.parentURL?.startsWith("file:")) continue;
    const parent = fileURLToPath(new URL(resolution.parentURL.split("?")[0]!));
    if (dirname(parent) !== dirname(real) || !basename(parent).endsWith(basename(real))) continue;
    out.set(resolution.specifier, resolution.url);
  }
  return out;
}
