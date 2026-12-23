// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The seven default playbooks for a hermetic suite (DR-271): packages
// named `sublang/<id>`, published to a stand-in registry in the layout
// the public registry serves, as small fixtures or, for a suite that
// runs a default playbook or reads what one contains, from the Playbook
// the repository installs.

import { mkdirSync, mkdtempSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";

import {
  ContentStore,
  gitSource,
  install,
  parseRequests,
  PUBLIC_REGISTRY_ORIGIN,
  publishRelease,
  RegistryClient,
  resolve,
  writeLock,
} from "@sublang/spex/environment";
import { removeTree } from "@sublang/spex/files";
import { makeRelease, startStandinRegistry, type StandinRegistry } from "@sublang/spex/testing";

import { installEngine } from "../compile.js";
import { ARTIFACT_SCHEMAS } from "../config.js";
import { defaultOwnName, recordedOwnName } from "../home.js";
import { CoreService, type CoreServiceOptions } from "../service.js";

/** Each default playbook's roles and the playbooks it calls. */
const DEFAULT_PLAYBOOKS: Record<string, { roles: string[]; calls: string[] }> = {
  branch: { roles: ["coder"], calls: [] },
  code: { roles: ["coder"], calls: ["review"] },
  decide: { roles: ["coder", "reviewer"], calls: ["review"] },
  dev: { roles: ["analyst"], calls: ["branch", "code", "decide", "pr"] },
  inspect: { roles: ["inspector"], calls: [] },
  pr: { roles: ["coder"], calls: ["code"] },
  review: { roles: ["coder", "reviewer"], calls: [] },
};

const SCHEMA = ARTIFACT_SCHEMAS.at(-1);

const DEFAULT_PLAYBOOK_IDS = Object.keys(DEFAULT_PLAYBOOKS);

/** `fixture`: a module that composes and never runs. `real`: the files
 * of the installed Playbook. */
export type DefaultPlaybooks = "fixture" | "real";

/** The registry module of the installed Playbook's own playbook. */
export const installedPlaybookModule = (id: string): string => fileURLToPath(import.meta.resolve(`@sublang/playbook/${id}/registry`));

function filesOf(id: string, form: DefaultPlaybooks): Record<string, string> {
  const files: Record<string, string> = { [`playbooks/${id}/package.json`]: `${JSON.stringify({ private: true, type: "module" })}\n` };
  const artifact = `playbooks/${id}/${id}.playbook`;
  if (form === "fixture") {
    files[`playbooks/${id}/${id}.md`] = `# ${id}\n\nA fixture of the default playbook.\n`;
    files[`${artifact}/${id}.registry.js`] = `export default {
  id: ${JSON.stringify(id)},
  command: ${JSON.stringify(id)},
  intent: ${JSON.stringify(`the ${id} fixture`)},
  artifactSchema: ${SCHEMA},
  runtimeProfile: { kind: "bespoke", artifactSchema: ${SCHEMA} },
  requiredRoleIds: ${JSON.stringify(DEFAULT_PLAYBOOKS[id]!.roles)},
  concurrentRoleSets: [],
  validateOptions: (value) => value ?? {},
  createRuntime() { throw new Error("a fixture playbook runs nothing"); },
};
`;
    return files;
  }
  const from = dirname(installedPlaybookModule(id));
  files[`playbooks/${id}/${id}.md`] = readFileSync(join(dirname(from), `${id}.md`), "utf8");
  for (const name of [`${id}.gears.md`, ...["fsm", "playbook", "registry"].flatMap((part) => ["ts", "js", "d.ts"].map((kind) => `${id}.${part}.${kind}`))]) {
    files[`${artifact}/${name}`] = readFileSync(join(from, name), "utf8");
  }
  return files;
}

/** Publish the seven, or those named, at 1.0.0 or a later version. */
export async function publishDefaultPlaybooks(registry: StandinRegistry, form: DefaultPlaybooks = "fixture", { ids = DEFAULT_PLAYBOOK_IDS, version = "1.0.0" } = {}): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), "spex-default-playbooks-"));
  try {
    for (const id of ids) {
      const release = await makeRelease(join(scratch, id), {
        format: 3, org: "sublang", name: id, version, description: `The ${id} playbook`, license: "Apache-2.0",
        dependencies: Object.fromEntries(DEFAULT_PLAYBOOKS[id]!.calls.map((called) => [`sublang/${called}`, "^1.0.0"])),
        main: [`playbooks/${id}`],
      }, filesOf(id, form));
      await publishRelease(registry.publisher("sublang"), release);
    }
  } finally { removeTree(scratch); }
}

/** Publish `sublang/playbooks` 1.0.0, the package that provided the
 * seven before each was its own (environments-102). */
export async function publishRetiredPlaybooks(registry: StandinRegistry): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), "spex-retired-playbooks-"));
  try {
    await publishRelease(registry.publisher("sublang"), await makeRelease(join(scratch, "playbooks"), {
      format: 3, org: "sublang", name: "playbooks", version: "1.0.0", description: "The seven playbooks", license: "Apache-2.0",
      main: DEFAULT_PLAYBOOK_IDS.map((id) => `playbooks/${id}`),
    }, Object.assign({}, ...DEFAULT_PLAYBOOK_IDS.map((id) => filesOf(id, "fixture"))) as Record<string, string>));
  } finally { removeTree(scratch); }
}

/** The `fetch` that finds a stand-in where the public registry is asked. */
export const publicRegistryAt = (standin: string, inner: typeof fetch = fetch): typeof fetch => (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  return inner(url.origin === PUBLIC_REGISTRY_ORIGIN ? `${standin}${url.pathname}${url.search}` : input, init);
};

/** A stand-in registry serving the seven, as the `fetch` that finds it
 * where the public registry is asked, until closed. */
export async function startDefaultPlaybookRegistry(form: DefaultPlaybooks = "fixture"): Promise<{ registry: StandinRegistry; registryFetch: typeof fetch; close(): Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), "spex-default-registry-"));
  const registry = await startStandinRegistry({ dir });
  const close = async (): Promise<void> => { await registry.close(); removeTree(dir); };
  try { await publishDefaultPlaybooks(registry, form); } catch (error) { await close(); throw error; }
  return { registry, registryFetch: publicRegistryAt(registry.url), close };
}

/** Install the seven in a home no core has opened yet, as a core that
 * reached the registry `registryFetch` finds leaves its global
 * environment; a home already holding one keeps it. */
export const installDefaultPlaybooks = (dataDir: string, own: string, registryFetch: typeof fetch): Promise<void> =>
  installGlobal(dataDir, own, stringify({ format: 2, registry: PUBLIC_REGISTRY_ORIGIN, packages: Object.fromEntries(DEFAULT_PLAYBOOK_IDS.map((id) => [`sublang/${id}`, { version: "^1.0.0" }])) }), registryFetch);

/** The same for any requests to the public registry, `spex.yaml`'s text. */
export async function installGlobal(dataDir: string, own: string, text: string, registryFetch: typeof fetch): Promise<void> {
  const folder = recordedOwnName(dataDir) ?? own;
  const root = join(dataDir, "workspace", folder, `${folder}-spex`);
  if (existsSync(join(root, "spex.yaml"))) return;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const store = new ContentStore(dataDir);
  const cache = join(dataDir, "cache");
  const registry = new RegistryClient({ url: PUBLIC_REGISTRY_ORIGIN, fetch: registryFetch });
  const git = gitSource(cache);
  const result = await resolve({ requests: parseRequests(text), requestsText: text, registry, pathRoot: root, confined: true, git });
  if (!result.ok) throw new Error(`the global requests do not resolve: ${JSON.stringify(result.conflicts)}`);
  writeFileSync(join(root, "spex.yaml"), text);
  await install({ root, lock: result.lock, lockVersion: null, store, cache, registry, git, pathRoot: root, requestsText: text, engine: installEngine() });
  await writeLock(join(root, "spex.lock"), result.lock, null);
}

type HomeOptions = CoreServiceOptions & { dataDir: string };

/** Start a core whose public registry is a stand-in serving the seven
 * until the core stops. */
async function startCoreAtRegistry(options: HomeOptions, form: DefaultPlaybooks, prepare?: (registryFetch: typeof fetch) => Promise<void>): Promise<CoreService> {
  const playbooks = await startDefaultPlaybookRegistry(form);
  try {
    await prepare?.(playbooks.registryFetch);
    const service = await CoreService.start({ registryFetch: playbooks.registryFetch, ...options });
    const stop = service.stop.bind(service);
    service.stop = async () => { try { await stop(); } finally { await playbooks.close(); } };
    return service;
  } catch (error) { await playbooks.close(); throw error; }
}

/** Start a core on a home that has the seven installed. */
export const startCoreWithPlaybooks = (options: HomeOptions, form: DefaultPlaybooks = "fixture"): Promise<CoreService> =>
  startCoreAtRegistry(options, form, (registryFetch) => installDefaultPlaybooks(options.dataDir, options.own ?? defaultOwnName(options.env), registryFetch));

/** The same with the real ones, for a suite that runs a default
 * playbook or reads what one contains. */
export const startCoreWithRealPlaybooks = (options: HomeOptions): Promise<CoreService> => startCoreWithPlaybooks(options, "real");

/** Start a core that makes the home itself, or opens it as it stands,
 * and installs what its environments request once it admits clients. */
export const startFreshCore = (options: HomeOptions, form: DefaultPlaybooks = "fixture"): Promise<CoreService> => startCoreAtRegistry(options, form);
