// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The journey harness (DR-039): every test boots the real server shell
// on a scratch root — scratch config, scratch state, scratch home —
// with the core's agent seams substituted (server-shell-20), and opens
// the shell's token URL in the browser. The live lane keeps the
// machine's agents and sign-in, redirecting only the state it writes.

import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import WebSocket from "ws";
import { parseDocument } from "yaml";

import type {
  AgentOptions,
  Command,
  CommandResults,
  RecordsState,
  RepositoryState,
  DraftCompileInfo,
  ServerMessage,
} from "@sublang/spex-core";
import { ARTIFACT_SCHEMAS, MIN_NODE_MAJOR, MIN_NODE_MINOR, seedConfig, suppliedCompiler } from "@sublang/spex-core";
import type { LineSpawner } from "../../packages/core/dist/compile.js";
import { defaultRunCommand } from "../../packages/core/dist/forge.js";
import {
  DEMO_CONFIG,
  authoringScript,
  demoCaptain,
  demoScript,
  seedDemoHistory,
  seedDemoProject,
  seedGuardFixture,
  GUARD_CHECK_VERSIONS,
  GUARD_FIXTURE,
  seedHistorySession,
  appendHistorySession,
  interruptDemoSession,
  installDefaultPlaybooks,
  publicRegistryAt,
  publishDefaultPlaybooks,
  startDefaultPlaybookRegistry,
  fakeAdapterImports,
  parkingScript,
  failingScript,
  askingScript,
  compiledRunScript,
  developRunScript,
  DEVELOP_CONFIG,
  type DevelopRunOptions,
  STUB_SLC_RELEASE_FILE,
  startGitHttpHost,
  startStandinHost,
  startStandinRegistry,
  stubSlcScriptedSource,
  type FakeScript,
  type FakeRunOptions,
  type StandinHost,
  type StandinRegistry,
  type StubSlcStep,
} from "@sublang/spex-core/testing";
import {
  startServer,
  type RunningServer,
  type ServerShellOptions,
} from "spex-server/dist/server.js";

export { expect, GUARD_CHECK_VERSIONS, GUARD_FIXTURE };

/** The live lane: the machine's real adapters and Captain (DR-020). */
export const LIVE = process.env.SPEX_E2E_LIVE === "1";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
/** The staged UI bundle the shell serves: the built page as the
 * desktop's `file://` copy carries it, before the shell's retargeting. */
export const uiDist = join(repoRoot, "apps", "server", "ui-dist");

export interface AppOptions {
  /** Route the canonical registry to the stand-in while retaining its origin. */
  independentRegistry?: boolean;
  /** Leave the home to its core, for a journey that asserts what a new
   * home gets: the registry its core asks serves the default playbooks.
   * Every other hermetic home holds them installed (DR-271). */
  fresh?: boolean;
  /** The registry refuses every connection until `answerRegistry`, and
   * the core asks it again within a moment (environments-101). */
  registryDown?: boolean;
  /** Additional native-style provider rules for approval journeys. */
  approvalRules?: FakeScript["rules"];
  /** The core host's preferred languages, independent of the browser. */
  systemLanguages?: readonly string[];
  /**
   * `demo` writes the two-player demo config before boot; `none`
   * leaves the path empty so the core seeds its installed template —
   * the true first run.
   */
  config?: "demo" | "none";
  /** Real adapter constructors for credential-free capability/setup journeys.
   * These journeys never submit a provider prompt. */
  nativeBrowser?: boolean;
  /** Seed and register the demo project before the browser opens. */
  project?: boolean;
  /**
   * With `project`: a bare clone of the demo project in the scratch
   * root, `code/demo-project.git`, set as its `origin` before it is
   * registered, so its `project.json` names the code by a path this
   * machine serves — one a second home's Open clones, reading as the
   * reader set it on the row (DR-275).
   */
  codeRemote?: boolean;
  /**
   * With `project`: one guard written into the demo project and
   * committed (spec-view-78) — the fixture's lock package
   * `specs/packages/lock.md`, its code `src/lock.mjs`, the binding
   * `guards/bindings/lock` and the guard lock-9 on its rule lock-3,
   * approved by the installed CLI's `spex approve`, with its check
   * record as `spex verify` would write it of these files.
   */
  guard?: boolean;
  /** With `project`: this many intents already worked and closed
   * done, written into the state root before boot — a History longer
   * than one intent page with nothing run. */
  history?: number;
  /** The core's environment; readiness derives from it. */
  env?: NodeJS.ProcessEnv;
  /** Serve the Sources band from a substitute forge adapter instead
   * of `gh`: open issues and a pull request carrying ordinary GitHub
   * labels, so a labelled row can be measured hermetically. */
  forge?: boolean;
  /**
   * How long each fake player call stays in flight; long enough to
   * act during a turn, short enough to keep the journey quick.
   */
  agentDelayMs?: number;
  /** Keep the real Captain journal/recovery; substitute only provider replies. */
  realCaptain?: boolean;
  /**
   * The real Captain shell with the parking script (DR-241): the first
   * Boss turn starts the real /code root, whose coder commits its
   * phase and leaves a stray file behind, so the run parks over one
   * unresolved effect and really advertises its controls. Implies
   * `realCaptain`, and needs `project` for a repository to commit in.
   */
  park?: boolean;
  /**
   * The real Captain shell with the failing script (DR-117): the first
   * Boss turn starts the real /code root, whose coder's call fails, so
   * the run parks in its failure state and really advertises a retry
   * of that step and a resume from an earlier one. Implies
   * `realCaptain`, and needs `project` for a repository to run in.
   */
  failPlayer?: boolean;
  /**
   * The real Captain shell with the asking script (DR-088): the first
   * Boss turn starts the real /code root, whose coder asks the Boss a
   * question the Captain relays; the answer is delivered, the coder
   * commits, and the nested review passes. Implies `realCaptain`, and
   * needs `project` for a repository to commit in.
   */
  ask?: boolean;
  /** The scripted root reports typed success, enabling intent advancement. */
  governedCompletion?: boolean;
  /** Substitute task-free model discovery; never start installed providers. */
  discoverAgentModels?: NonNullable<ServerShellOptions["core"]>["discoverAgentModels"];
  /**
   * Write the configuration inside the Spex home's global records
   * repository at `workspace/<own>/<own>-spex/config/`, where it
   * syncs with that repository (storage-1, DR-103); the scratch default
   * lies outside the home. Implied by `records` and `host`.
   */
  homeConfig?: boolean;
  /**
   * The Git repository this home's records sync with (DR-275), exposed
   * as `app.recordsUrl`: `bare` makes an empty one in the scratch root,
   * and `share` names one another home syncs with. Nothing is connected
   * until the page or `connectRecords` does. It sets the core's Git
   * environment: an isolated configuration with no identity.
   */
  records?: "bare" | { share: string };
  /** With `records`: serve that repository to anyone over HTTP as its
   * public address, as a host serves a public repository, so what a
   * stranger may read is read for real. */
  publicRecords?: boolean;
  /** The wait before the core syncs by itself (space-31): none unless
   * named, so a journey's own acts are the only syncs. */
  recordsQuietMs?: number;
  /**
   * A stand-in for a registry's account service (git-host-12), its URL
   * the default registry's where `independentRegistry` is asked.
   * `registry` also starts a stand-in registry (environments-18) the
   * host fronts at its own origin; `share` points a second home at a
   * host another app started, left to its owner to close, and `second`
   * starts a second one with its own display name and registry.
   */
  host?: boolean | {
    /** The service's friendly name for journeys and visual evidence. */
    displayName?: string;
    registry?: boolean;
    share?: { host: StandinHost; registry?: StandinRegistry };
    second?: { displayName?: string; registry?: boolean };
  };
  /**
   * Playbook authoring (DR-058): a stub `slc` on the toolchain path
   * — passing, failing once at gears2fsm and then passing, asking for
   * clarification once and then passing, or blocking until canceled
   * — and the authoring agent's script laid before the demo's, so
   * sessions still draw the same run. The stub's entry declares the
   * two roles the authoring source names, and each phase stays open
   * `phaseDelayMs` so a running phase can be watched. With `hold`,
   * every run stays in its first phase until `app.releaseCompile(id)`:
   * a state-by-state walk then asserts the running state and scans it
   * at its own pace, however slow the machine, and releases the run
   * when done. The stub runs under the running Node, which stands in
   * for the system Node the compile floor checks (DR-081: >= 25.5), so
   * `startApp` refuses an older Node up front rather than letting
   * every compile fail "at toolchain".
   */
  authoring?: {
    script?: FakeScript;
    /** `fixture` passes by placing the committed compiled fixture
     * (`COMPILED_FIXTURE`) — the example as the real `slc` compiled it
     * — in place of the stub's own artifacts (playbook-library-87). */
    slc?: "ok" | "fail:gears2fsm" | "clarify" | "block" | "fixture";
    phaseDelayMs?: number;
    hold?: boolean;
  };
  /**
   * A compiled playbook run for real on substitute agents
   * (playbook-library-87, DR-089): the real Captain shell, whose
   * provider replies follow `compiledRunScript` — each hidden judgment
   * taking the outcome that goes straight on, the coder committing, the
   * reviewer finding nothing — behind an authoring agent that answers
   * a passing compile's turn proposing nothing. Needs `project` for a
   * repository to commit in.
   */
  compiled?: boolean;
  /**
   * The real Captain shell running /dev on substitute
   * agents (run-view-193): the analyst picks decide then code,
   * `decide` asks the coder and the reviewer in parallel and the coder
   * merges and commits, then `code` commits with its review passing.
   * The config binds every role the path reaches. Needs `project`.
   */
  develop?: DevelopRunOptions;
  /**
   * A compile player (DR-086, release-66): the config is written
   * before boot as the core's own seed for a home signed in to Claude
   * alone (core-service-3), so every other agent runs on claude
   * whatever the machine is signed in to, with one more
   * roster player, `compiler`, on this adapter, model and effort in
   * cligent's protected auto mode — bound to no role, so no session runs it,
   * for a journey to pick as a draft's agent so the conversation and
   * the compile run on its block while the Captain and every player a
   * playbook runs keep the seed's. Takes the place of `config`;
   * the boot refuses a config the core does not read as valid.
   */
  compiler?: { adapter: string; model: string; effort?: string };
  /** A developer's machine as its environment, `HOME` included: the
   * core then runs in what a live journey makes of it, on substitute
   * agents (release-74). */
  machine?: NodeJS.ProcessEnv;
  /** Stands in for the processes the toolchain check and a compile
   * start, given what the core would start them with. */
  compileSpawner?: LineSpawner;
}

/** The initial name of the global records folder (storage-2), fixed so
 * the paths under `workspace/` are known before the shell boots. */
export const E2E_OWN = "e2e";

/** The stand-in's account (git-host-12). */
export const HOST_LOGIN = "ada";
/** The second stand-in's display name unless one is named
 * (`host.second`). */
export const SECOND_HOST_NAME = "Second stand-in";

/** The global records folder's name: the one `home.yaml` records once
 * the home has written it. */
export function ownName(dataDir: string): string {
  try {
    return /^own: (\S+)$/m.exec(readFileSync(join(dataDir, "home.yaml"), "utf8"))?.[1] ?? E2E_OWN;
  } catch {
    return E2E_OWN;
  }
}

/** A home's global records repository key (storage-1). */
export function ownKey(dataDir: string): string {
  const own = ownName(dataDir);
  return `${own}/${own}-spex`;
}

/** A spex repository's clone under a journey home (storage-1). */
export function clonePath(dataDir: string, key: string): string {
  return join(dataDir, "workspace", ...key.split("/"));
}

/** One repository of the records state (space-30). */
export function repositoryOf(state: RecordsState, key: string): RepositoryState {
  const found = state.repositories.find((repository) => repository.key === key);
  if (found) return found;
  throw new Error(`no repository ${key}`);
}

/** The roster id `AppOptions.compiler` writes. */
export const COMPILER_PLAYER = "compiler";

/** The compile player (DR-086): Codex's gpt-6-astra at xhigh, bound to
 * no role, which a journey alone picks as a draft's agent. */
export const COMPILER = { adapter: "codex", model: "gpt-6-astra", effort: "xhigh" } as const;

/** What the live journeys start from (release-66): the config the core
 * seeds on a first run for the machine's sign-ins, and, for a journey
 * that compiles, the seed for Claude alone with the compile player
 * added. The hermetic lane boots each start (release-70), so a config
 * the core refuses fails there and not at a release. */
export const LIVE_START = {
  newProject: { config: "none" },
  compile: { config: "none", project: true, compiler: COMPILER },
} as const satisfies Record<string, AppOptions>;

/** The environment a live journey's app runs in (release-73): the
 * machine's, so its sign-ins serve, but with a data home holding no
 * former library, which the core's one-time import would otherwise move
 * into the scratch home and lose with it, and without the compiler
 * overrides of the launching environment: `SPEX_SLC`, `SPEX_NODE` and
 * slc's own `SLC_*`. What the core applies to a run from Claude's user
 * settings (core-service-155) is the product's and stays. */
export function liveEnv(machine: NodeJS.ProcessEnv, scratch: string, dataDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...machine, SPEX_HOME: dataDir, XDG_DATA_HOME: join(scratch, "xdg-data") };
  for (const name of Object.keys(env)) {
    if (name.startsWith("SLC_") || name === "SPEX_SLC" || name === "SPEX_NODE") delete env[name];
  }
  return env;
}

/** Write what the core seeds a new home signed in to Claude alone,
 * by the core's own seeding, with the compile player added under
 * `players`, its comments kept. */
function writeCompilerConfig(
  path: string,
  compiler: NonNullable<AppOptions["compiler"]>,
  env: NodeJS.ProcessEnv,
  home?: string,
): void {
  seedConfig(path, env, home, { claude: true, codex: false });
  const doc = parseDocument(readFileSync(path, "utf8"));
  doc.setIn(
    ["players", COMPILER_PLAYER],
    doc.createNode({
      adapter: compiler.adapter,
      model: compiler.model,
      ...(compiler.effort ? { effort: compiler.effort } : {}),
      permissions: { mode: "auto" },
    }),
  );
  writeFileSync(path, doc.toString());
}

/** The compile floor of DR-081, the core's own (the supplied slc
 * declares it and refuses to compile below it). */
const COMPILE_NODE_FLOOR = { major: MIN_NODE_MAJOR, minor: MIN_NODE_MINOR };

/** Refuse a running Node below the compile floor when the journey
 * compiles: the stub `slc` runs under it, and the compile check would
 * otherwise fail every run before the compiler starts. */
function assertCompileNode(): void {
  const match = /^v(\d+)\.(\d+)/.exec(process.version);
  const major = Number(match?.[1] ?? 0);
  const minor = Number(match?.[2] ?? 0);
  const ok = major > COMPILE_NODE_FLOOR.major
    || (major === COMPILE_NODE_FLOOR.major && minor >= COMPILE_NODE_FLOOR.minor);
  if (!ok) {
    throw new Error(
      `the authoring journeys compile with the stub slc under the running Node (${process.version}), below the compile floor ${COMPILE_NODE_FLOOR.major}.${COMPILE_NODE_FLOOR.minor} (DR-081); run the journeys on a newer Node`,
    );
  }
}

/** The two roles the authoring source names (`AUTHORING_SOURCE`),
 * as the stub's entry declares them. */
const AUTHORING_ROLES = "['Triager', 'Verifier']";

/** The stub's scripted runs per `authoring.slc`: the last step repeats. */
const STUB_STEPS: Record<NonNullable<AppOptions["authoring"]>["slc"] & string, StubSlcStep[]> = {
  ok: ["ok"],
  fixture: ["ok"],
  "fail:gears2fsm": ["fail:gears2fsm", "ok"],
  clarify: ["clarify", "ok"],
  block: ["block"],
};

/** A prompt of the authoring runner (playbook-library-65): the
 * preamble, a later turn's change line, a Boss or system origin, or
 * the malformed-block notice. Session players never see these. */
const AUTHORING_PROMPT = /^(You are helping the Boss|Since your last reply:|Boss: |Spex: |Spex could not read)/mu;

/**
 * The authoring script with its first reply and its relay reply held
 * in flight `delayMs`: a journey then sees the source land before
 * the turn ends, and a failed compile stand — its phase red, its line
 * in the thread — before the relay's own compile replaces it.
 */
export function slowAuthoringScript(delayMs = 2500): FakeScript {
  const script = authoringScript();
  const slowed = (match: string | RegExp) =>
    match === "Boss: I want" || String(match).includes("failed at");
  return {
    ...script,
    rules: (script.rules ?? []).map((rule) =>
      slowed(rule.match) ? { ...rule, response: { ...rule.response, delayMs } } : rule,
    ),
  };
}

/** The fake adapter's script: the demo narration alone, or the
 * authoring rules first — their fallback answering every other
 * authoring prompt — and the demo's rules and fallback behind them. */
function adapterScript(options: AppOptions): FakeScript {
  const demo = demoScript({ delayMs: options.agentDelayMs ?? 400 });
  if (options.approvalRules) demo.rules = [...options.approvalRules, ...(demo.rules ?? [])];
  if (!options.authoring) return demo;
  const author = options.authoring.script ?? authoringScript();
  return {
    rules: [
      ...(author.rules ?? []),
      ...(author.fallback ? [{ match: AUTHORING_PROMPT, response: author.fallback }] : []),
      ...(demo.rules ?? []),
    ],
    ...(demo.fallback ? { fallback: demo.fallback } : {}),
  };
}

/** Give the real shell a recognizable diagnosis only when it requests
 * the read-only investigation, then let the Captain relay the result. */
function failedPlayerScript(options: AppOptions): FakeScript {
  const script = failingScript({ delayMs: options.agentDelayMs ?? 1 });
  const diagnosis = "The provider refused the coder's call before any files changed.";
  script.rules = [
    {
      match: /^You are the session Captain, investigating one run/,
      response: {
        result: "",
        resultFor: (prompt) => prompt.includes("read-only investigation") ? diagnosis : "Unexpected request.",
      },
    },
    { match: diagnosis, response: { result: diagnosis } },
    ...script.rules ?? [],
  ];
  return script;
}

/** Keep a player's provider call open at its terminal event until the
 * journey has inspected its live lane (release-31). Other calls pass
 * through unchanged, including the Captain's hidden routing calls. */
function heldDemoImports(
  script: FakeScript,
  wait: (playerId: string, signal?: AbortSignal) => Promise<void>,
): ReturnType<typeof fakeAdapterImports>["imports"] {
  type Adapter = new (...args: any[]) => {
    run(prompt: string, options?: FakeRunOptions): AsyncIterable<{ type: string }>;
  };
  const imports = fakeAdapterImports(script).imports;
  return Object.fromEntries(Object.entries(imports).map(([name, load]) => [name, async () => {
    const Base = await (load as () => Promise<Adapter>)();
    return class extends Base {
      async *run(prompt: string, options?: FakeRunOptions) {
        const playerId = prompt.startsWith("Implement:") || /^Role: coder\b/u.test(prompt) ? "dev.coder"
          : prompt.startsWith("Review the change") || /^Role: reviewer\b/u.test(prompt) ? "dev.reviewer" : undefined;
        for await (const event of super.run(prompt, options)) {
          if (playerId && event.type === "done") {
            await wait(playerId, options?.abortSignal);
            if (options?.abortSignal?.aborted) return;
          }
          yield event;
        }
      }
    };
  }])) as unknown as ReturnType<typeof fakeAdapterImports>["imports"];
}

/** The compiled run's script behind the authoring agent's: a passing
 * compile's turn is answered with no registration proposed, so the
 * Register tab stands on its derived defaults. */
function compiledScript(options: AppOptions): FakeScript {
  const run = compiledRunScript({ delayMs: options.agentDelayMs ?? 400 });
  return {
    rules: [{ match: AUTHORING_PROMPT, response: { result: "Compiled." } }, ...(run.rules ?? [])],
    ...(run.fallback ? { fallback: run.fallback } : {}),
  };
}

/** Claude's catalog carries an alias with the specific model it
 * resolves to — the demo's own `claude-opus-5-5`, a canonical pin it
 * recognizes without listing — the runtime's own descriptions and the
 * model it runs by default, as the runtime reports them (DR-091).
 * Codex's deliberately omits the demo's `gpt-6-sol`, exercising
 * retained custom IDs. */
function fixtureModelDiscovery(adapter: AgentOptions["adapter"]): AgentOptions["discovery"] {
  return {
    status: "available",
    ...(adapter === "claude" ? { unreportedEffortValues: ["ultracode"], defaultModel: "opus" } : {}),
    models: adapter === "claude" ? [{
      id: "opus", name: "Opus", resolvedModel: "claude-opus-5-5",
      description: "Opus 5.5 · Best for everyday, complex tasks",
      effortValues: ["low", "high", "max"], fastModeSupported: true,
    }, {
      id: "claude-fable-5-1", name: "Claude Fable 5.1",
      effortValues: ["high", "max"], fastModeSupported: false,
    }] : adapter === "codex" ? [{
      id: "gpt-6-astra", name: "GPT-6 Astra",
      description: "Workhorse model for coding and everyday work.",
      effortValues: ["high", "max"], fastModeSupported: true,
    }] : [],
  };
}

/** The substitute forge's data (dashboard-49): the labels are the
 * ordinary GitHub words a real repository carries. */
const FORGE_FIXTURE = {
  adapter: "github" as const,
  authenticated: true,
  repo: "sublang/demo-project",
  issues: [
    {
      number: 7,
      title: "Token refresh drops the session after ninety seconds",
      url: "https://github.com/sublang/demo-project/issues/7",
      labels: ["documentation", "help wanted", "auth"],
    },
    {
      number: 9,
      title: "The README badge is stale",
      url: "https://github.com/sublang/demo-project/issues/9",
      labels: ["good first issue"],
    },
  ],
  prs: [
    {
      number: 11,
      title: "Tighten the expiry tests",
      url: "https://github.com/sublang/demo-project/pull/11",
      labels: ["dependencies"],
    },
  ],
};

// ---------------------------------------------------------------------------
// A protocol client for arranging state (never for asserting the UI)
// ---------------------------------------------------------------------------

export class CoreClient {
  private readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  private nextId = 0;

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.on("message", (data) => {
      this.messages.push(JSON.parse(String(data)) as ServerMessage);
    });
  }

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      if (this.socket.readyState === WebSocket.OPEN) return resolve();
      this.socket.once("open", () => resolve());
      this.socket.once("error", reject);
    });
    await this.waitFor((m) => m.type === "hello");
  }

  close(): void {
    this.socket.close();
  }

  async command<T extends Command["type"]>(
    type: T,
    fields: Omit<Extract<Command, { type: T }>, "type" | "id">,
  ): Promise<CommandResults[T]> {
    const id = `e2e${(this.nextId += 1)}`;
    this.socket.send(JSON.stringify({ type, id, ...fields }));
    const reply = await this.waitFor((m) => m.type === "reply" && m.id === id);
    if (reply.type !== "reply") throw new Error("unreachable");
    if (!reply.ok) {
      throw new Error(`${type} failed: ${reply.error.code} ${reply.error.message}`);
    }
    return reply.result as CommandResults[T];
  }

  async waitFor(
    check: (message: ServerMessage) => boolean,
    timeoutMs = 15_000,
  ): Promise<ServerMessage> {
    const start = Date.now();
    for (;;) {
      const found = this.messages.find(check);
      if (found) return found;
      if (Date.now() - start > timeoutMs) {
        throw new Error(
          `timeout; got ${JSON.stringify(this.messages.map((m) => m.type))}`,
        );
      }
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  /** How many messages have arrived — a mark for `waitRecords`. */
  mark(): number {
    return this.messages.length;
  }

  /** The first `records.state` at or after `from` that `check` accepts. */
  async waitRecords(
    from: number,
    check: (state: RecordsState) => boolean,
    timeoutMs = 30_000,
  ): Promise<RecordsState> {
    const start = Date.now();
    for (;;) {
      for (let i = from; i < this.messages.length; i += 1) {
        const message = this.messages[i];
        if (message.type === "records.state" && check(message.state)) return message.state;
      }
      if (Date.now() - start > timeoutMs) {
        const seen = this.messages
          .slice(from)
          .filter((m) => m.type === "records.state")
          .map((m) => (m.type === "records.state" ? JSON.stringify(m.state.repositories.map((repository) => [repository.key, repository.sync])) : ""));
        throw new Error(`timeout waiting for records state; saw ${seen.join(" | ")}`);
      }
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

// ---------------------------------------------------------------------------
// Git for the records journeys: the test's own, isolated from the machine
// ---------------------------------------------------------------------------

/** The journey's Git: an isolated configuration and a fixed identity,
 * for the bare remote and the peer home (never the core's). */
const peerGitEnv: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Peer",
  GIT_AUTHOR_EMAIL: "peer@example.test",
  GIT_COMMITTER_NAME: "Peer",
  GIT_COMMITTER_EMAIL: "peer@example.test",
  LC_ALL: "C",
};

/** Run Git in a directory and return its trimmed output. */
export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: peerGitEnv,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** The peer's prompt in the shared session (space-41). */
export const PEER_TURN = "Tighten the expiry tests";
/** This device's own prompt in the shared session. */
export const LOCAL_TURN = "Add the expiry test";
/** The shared session's title: its first turn. */
export const SESSION_TITLE = "Fix the login redirect";

// ---------------------------------------------------------------------------
// The app under test
// ---------------------------------------------------------------------------

export interface App {
  /** The one access URL: origin plus token. */
  url: string;
  origin: string;
  token: string;
  /** Scratch home (hermetic) — readiness and `~` resolve here. */
  home: string;
  dataDir: string;
  /** The global config file  */
  configPath: string;
  /** The demo project's path — registered when `project` was asked. */
  projectDir: string;
  projectId?: string;
  /** The session store the playbook CLI would write into for the demo
   * project: its spex repository's `sessions/` (storage-14), or the global
   * records repository's before a project is registered. Both lanes use
   * scratch storage so terminal-run fixtures land where the core serves
   * them (core-service-60). */
  readonly sharedSessionsDir: string;
  server: RunningServer;
  /** Arrange-only protocol client on the running shell. */
  core: CoreClient;
  /** The stand-in account service (with `host`): its `script` approves
   * device codes and holds the fixture (git-host-12). */
  host?: StandinHost;
  /** The journey's stand-ins in order, empty without `host`. */
  hosts: StandinHost[];
  /** The stand-in registry the host fronts (with `host.registry`):
   * `registries[0]`. */
  registry?: StandinRegistry;
  /** The stand-in registry each of `hosts` fronts, index for index,
   * undefined where that one fronts none (`host.registry`,
   * `host.second.registry`, environments-18). */
  registries: (StandinRegistry | undefined)[];
  /** The global records repository's key, as `home.yaml` now names it (storage-1). */
  readonly ownKey: string;
  /** Let the registry of a `registryDown` home answer. */
  answerRegistry(): void;
  /** Publish a later version of a default playbook at the registry a
   * home without `independentRegistry` asks. */
  releasePlaybook(id: string, version: string): Promise<void>;
  /** The records repository's address (with `records`). */
  recordsUrl?: string;
  /** The bare repository the demo project's code names as its
   * `origin` (with `codeRemote`). */
  codeOrigin?: string;
  /** The session both sides changed (`arrangeRecordsPeer`). */
  sessionId?: string;
  /** Sync one repository and wait until it settles (arrange only). */
  settleSync(fields?: Omit<Extract<Command, { type: "records.sync" }>, "type" | "id">): Promise<RepositoryState>;
  /** Connect this home to its records repository, its global records
   * synced (arrange only). */
  connectRecords(): Promise<RepositoryState>;
  /** Give the demo project its branch, created with a first sync
   * (arrange only). */
  firstSync(name?: string): Promise<RepositoryState>;
  /** Another computer changes a branch and pushes it, as plain Git. */
  peerPush(branch: string, mutate: (dir: string) => void | Promise<void>): Promise<string>;
  /** An authoring session's playbook artifact in its spec package under
   * development, in the project's working folder, where the agent
   * writes `<id>.md` (environments-10, playbook-library-70). */
  draftDir(id: string): string;
  /** Let a held stub compile of the draft past its first phase (with
   * `authoring.hold`): one token per run, consumed when the run reads
   * it, so a token written before the run starts releases that run. */
  releaseCompile(id: string): void;
  /** Hold the demo player's next completion until the journey releases
   * it, leaving its prompt and streamed output available to inspect. */
  holdPlayer(playerId: "dev.coder" | "dev.reviewer"): void;
  releasePlayer(playerId: "dev.coder" | "dev.reviewer"): void;
  /** The app preferences file's text, empty when none was written. */
  readPrefs(): string;
  /** Stop the shell, keeping the root; `start` boots it again on the
   * same port so an open page's origin still reaches it. */
  stop(): Promise<void>;
  start(): Promise<void>;
  close(): Promise<void>;
  readConfig(): string;
  /** The project's own config file in its spex repository, empty when
   * none was written (core-service-2). */
  readProjectConfig(): string;
  /** Write the project's own config file as a person editing it would
   * (arrange only). */
  writeProjectConfig(text: string): void;
}

async function boot(
  options: ServerShellOptions,
): Promise<{ server: RunningServer; core: CoreClient }> {
  const server = await startServer(options);
  const core = new CoreClient(
    server.url.replace(/^http/, "ws"),
  );
  try {
    await core.open();
  } catch (error) {
    // The failed connect is the one reported, whatever the close meets.
    await server.close().catch(() => undefined);
    throw error;
  }
  return { server, core };
}

export async function startApp(options: AppOptions = {}): Promise<App> {
  const scratch = mkdtempSync(join(tmpdir(), "spex-e2e-"));
  // A start that fails leaves no root behind: removed outright before
  // the shell boots, closed with the shell after.
  const started: Started = {};
  try {
    return await arrangeApp(scratch, options, started);
  } catch (error) {
    // The failure that stopped the start is the one reported.
    if (started.app) await started.app.close().catch(() => undefined);
    else {
      await started.closeOwned?.();
      rmSync(scratch, { recursive: true, force: true });
    }
    throw error;
  }
}

/** What a start has made so far, for its failure to undo. */
interface Started {
  app?: App;
  /** Close the stand-ins this start began. */
  closeOwned?: () => Promise<void>;
}

async function arrangeApp(
  scratch: string,
  options: AppOptions,
  started: Started,
): Promise<App> {
  // No hermetic journey reaches the public registry (DR-271).
  if (!LIVE) await import(new URL("../../packages/core/scripts/no-public-registry.mjs", import.meta.url).href);
  const home = join(scratch, "home");
  mkdirSync(home, { recursive: true });
  const dataDir = join(scratch, "state");
  const projectDir = join(scratch, "demo-project");
  if (options.project) seedDemoProject(projectDir);
  if (options.guard) {
    if (!options.project) throw new Error("guard needs project");
    seedGuardFixture(projectDir, { approve: true, check: true, guards: [GUARD_FIXTURE.guard] });
    git(projectDir, "add", "-A");
    git(
      projectDir,
      "-c", "user.name=Spex Demo",
      "-c", "user.email=demo@example.invalid",
      "-c", "commit.gpgsign=false",
      "commit", "-q", "-m", "guard",
    );
  }
  // The code's own remote, a bare path the project names before it is
  // registered, which the registration writes into `project.json`.
  let codeOrigin: string | undefined;
  if (options.codeRemote) {
    if (!options.project) throw new Error("codeRemote needs project");
    codeOrigin = join(scratch, "code", "demo-project.git");
    mkdirSync(dirname(codeOrigin), { recursive: true });
    git(scratch, "clone", "-q", "--bare", projectDir, codeOrigin);
    git(projectDir, "remote", "add", "origin", codeOrigin);
  }
  const hostMode = options.host !== undefined && options.host !== false;
  const homeConfig = options.homeConfig || options.records !== undefined || hostMode;
  // The home config is in the global records repository (storage-1).
  const configPath = homeConfig
    ? join(clonePath(dataDir, `${E2E_OWN}/${E2E_OWN}-spex`), "config", "playbook.config.yaml")
    : join(scratch, "config", "playbook.config.yaml");
  mkdirSync(dirname(configPath), { recursive: true });
  // The stand-in account service and, with it, the stand-in registry it
  // fronts (git-host-12, environments-18), started before the shell.
  let host: StandinHost | undefined;
  let registry: StandinRegistry | undefined;
  const hosts: StandinHost[] = [];
  const registries: (StandinRegistry | undefined)[] = [];
  const owned: { close(): Promise<void> }[] = [];
  if (hostMode) {
    const spec = typeof options.host === "object" ? options.host : {};
    if (spec.share) {
      host = spec.share.host;
      registry = spec.share.registry;
    } else {
      if (spec.registry) {
        registry = await startStandinRegistry({ dir: join(scratch, "registry") });
        owned.push(registry);
      }
      host = await startStandinHost({ ...(spec.displayName ? { displayName: spec.displayName } : {}), ...(registry ? { registry: registry.url } : {}) });
      owned.push(host);
    }
    hosts.push(host);
    registries.push(registry);
    // The second has an optional registry of its own.
    if (spec.second) {
      const { displayName } = spec.second;
      let fronted: StandinRegistry | undefined;
      if (spec.second.registry) {
        fronted = await startStandinRegistry({ dir: join(scratch, "registry-2") });
        owned.push(fronted);
      }
      const second = await startStandinHost({
        displayName: displayName ?? SECOND_HOST_NAME,
        ...(fronted ? { registry: fronted.url } : {}),
      });
      owned.push(second);
      hosts.push(second);
      registries.push(fronted);
    }
  }
  const closeOwned = async (): Promise<void> => {
    for (const service of owned.reverse()) await service.close().catch(() => undefined);
  };
  started.closeOwned = closeOwned;
  // The journeys draw and run the default playbooks, so each home but a
  // fresh one holds the real ones, installed before its core starts
  // (DR-271).
  let registryFetch = options.independentRegistry && host ? publicRegistryAt(host.url) : undefined;
  let playbookRegistry: StandinRegistry | undefined;
  if (!LIVE) {
    let playbooks = registryFetch;
    if (playbooks && registry) await publishDefaultPlaybooks(registry, "real");
    else {
      const standin = await startDefaultPlaybookRegistry("real");
      owned.push(standin);
      playbooks = standin.registryFetch;
      playbookRegistry = standin.registry;
    }
    if (!options.fresh) await installDefaultPlaybooks(dataDir, E2E_OWN, playbooks);
    registryFetch ??= playbooks;
  }
  let registryDown = options.registryDown === true;
  const reached = registryFetch ?? fetch;
  if (registryDown) {
    registryFetch = async (input, init) => {
      if (registryDown) throw new TypeError("the registry is down");
      return reached(input, init);
    };
  }
  const machine = LIVE ? process.env : options.machine;
  const machineEnv = machine && liveEnv(machine, scratch, dataDir);
  if (options.compiler) {
    if (machineEnv) writeCompilerConfig(configPath, options.compiler, machineEnv);
    else writeCompilerConfig(configPath, options.compiler, options.env ?? {}, home);
  } else if (options.develop) {
    writeFileSync(configPath, DEVELOP_CONFIG);
  } else if ((options.config ?? "demo") === "demo") {
    writeFileSync(configPath, DEMO_CONFIG);
  }
  if (options.project && options.history) {
    await seedDemoHistory(dataDir, projectDir, options.history, E2E_OWN, { env: { HOME: home }, homeDir: home });
  }
  const token = `e2e-${Math.random().toString(36).slice(2, 10)}`;
  // Both hosts use this explicit isolated Spex home.

  // The records journeys' Git environment (space-32, space-37): Git found
  // on the PATH, configured only through this environment — no identity,
  // so the committer fallback engages.
  let recordsUrl: string | undefined;
  if (options.records === "bare") {
    recordsUrl = join(scratch, "records.git");
    git(scratch, "init", "-q", "--bare", recordsUrl);
  } else if (options.records) recordsUrl = options.records.share;
  let recordsPublicAddress: ((url: string) => string | null) | undefined;
  if (options.publicRecords) {
    if (!recordsUrl) throw new Error("publicRecords needs records");
    const strangers = await startGitHttpHost({ root: dirname(recordsUrl), username: "reader", password: "unused", anonymous: true });
    owned.push(strangers);
    recordsPublicAddress = (url) => (url === recordsUrl ? `${strangers.url}/${basename(url)}` : null);
  }
  const baseEnv = options.env ?? {
    ANTHROPIC_API_KEY: "e2e-fake",
    OPENAI_API_KEY: "e2e-fake",
    SPEX_HOME: dataDir,
    ...(options.records || hostMode
      ? {
          PATH: process.env.PATH ?? "",
          HOME: home,
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
        }
      : {}),
  };
  // The stub slc rides the toolchain path the core resolves
  // (playbook-library-8): the running Node runs it, and stands in for
  // the system Node the compile check probes.
  let env = baseEnv;
  if (options.authoring) {
    assertCompileNode();
    const stubPath = join(scratch, "stub-slc.cjs");
    writeFileSync(
      stubPath,
      stubSlcScriptedSource(STUB_STEPS[options.authoring.slc ?? "ok"], AUTHORING_ROLES, {
        phaseDelayMs: options.authoring.phaseDelayMs ?? 800,
        hold: options.authoring.hold ?? false,
        ...(options.authoring.slc === "fixture" ? { fixtureDir: COMPILED_FIXTURE } : {}),
      }),
    );
    env = { ...baseEnv, SPEX_SLC: `${process.execPath} ${stubPath}`, SPEX_NODE: process.execPath };
  }
  const playerHolds = new Map<string, { promise: Promise<void>; release: () => void }>();
  const waitForPlayer = async (playerId: string, signal?: AbortSignal) => {
    const hold = playerHolds.get(playerId);
    if (!hold || signal?.aborted) return;
    let onAbort: (() => void) | undefined;
    try {
      await Promise.race([hold.promise, new Promise<void>((resolve) => {
        onAbort = resolve;
        signal?.addEventListener("abort", onAbort, { once: true });
      })]);
    } finally {
      if (onAbort) signal?.removeEventListener("abort", onAbort);
    }
  };
  const shellOptions: ServerShellOptions = {
    host: "127.0.0.1",
    port: 0,
    token,
    configPath,
    dataDir,
    legacyDb: join(scratch, "no-legacy.db"),
    insecure: false,
    uiDist,
    core: LIVE
      ? {
          // Real adapters and Captain on the machine's sign-ins.
          env: machineEnv,
          own: E2E_OWN,
        }
      : {
          adapterImports: options.nativeBrowser ? undefined : options.park
            ? fakeAdapterImports(parkingScript({ delayMs: options.agentDelayMs ?? 1 })).imports
            : options.failPlayer
            ? heldDemoImports(failedPlayerScript(options), waitForPlayer)
            : options.compiled
            ? fakeAdapterImports(compiledScript(options)).imports
            : options.develop
            ? fakeAdapterImports({
                ...developRunScript({ delayMs: options.agentDelayMs ?? 400, ...options.develop }),
                // Claude names the model it runs and Codex none (DR-091).
                reportModel: (requested) => requested?.startsWith("claude-") ? requested : undefined,
              }).imports
            : options.ask
            ? fakeAdapterImports(askingScript({ delayMs: options.agentDelayMs ?? 1 })).imports
            : options.realCaptain
            ? fakeAdapterImports({ fallback: { result: JSON.stringify({ action: "respond", text: "Acknowledged by the real Captain." }) } }).imports
            : heldDemoImports(adapterScript(options), waitForPlayer),
          adapterRuntime: () => ({ usable: true }),
          discoverAgentModels: options.discoverAgentModels ?? (async (adapter) => fixtureModelDiscovery(adapter)),
          ...(options.realCaptain || options.park || options.failPlayer || options.ask || options.compiled || options.develop ? {} : { captainFactory: async (_composed: unknown, sessionId: string) => demoCaptain(sessionId, { governedCompletion: options.governedCompletion }) }),
          env: machineEnv ?? env,
          ...(options.compileSpawner ? { compileSpawner: options.compileSpawner } : {}),
          ...(registryFetch ? { registryFetch } : {}),
          ...(options.registryDown ? { registryRepeatMs: 500 } : {}),
          // As in a live journey, the machine's HOME names the home.
          ...(machineEnv ? {} : { home }),
          own: E2E_OWN,
          recordsQuietMs: options.recordsQuietMs ?? null,
          ...(recordsPublicAddress ? { recordsPublicAddress } : {}),
          // New projects must have a real baseline, independent of the
          // test host's identity and signing policy.
          runCommand: async (command, args, cwd, commandEnv) => {
            const result = await defaultRunCommand(command, args, cwd, commandEnv);
            if (command === "git" && args[0] === "init" && result.code === 0) {
              commitIdentity(args[1]);
            }
            return result;
          },
          ...(options.systemLanguages ? { systemLanguages: options.systemLanguages } : {}),
          ...(options.forge
            ? { forgeAdapter: { state: async () => FORGE_FIXTURE } }
            : {}),
        },
  };

  let running: { server: RunningServer; core: CoreClient } | undefined =
    await boot(shellOptions);
  const live = () => {
    if (!running) throw new Error("the shell is stopped");
    return running;
  };
  const app: App = {
    get url() {
      return live().server.url;
    },
    get origin() {
      return new URL(live().server.url).origin;
    },
    token,
    home,
    dataDir,
    configPath,
    projectDir,
    host,
    hosts,
    registry,
    registries,
    answerRegistry() {
      registryDown = false;
    },
    async releasePlaybook(id, version) {
      if (!playbookRegistry) throw new Error("this home has no registry of default playbooks");
      await publishDefaultPlaybooks(playbookRegistry, "real", { ids: [id], version });
    },
    get ownKey() {
      return ownKey(dataDir);
    },
    get sharedSessionsDir() {
      const key = app.projectId ?? ownKey(dataDir);
      const dir = join(clonePath(dataDir, key), "sessions");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      return dir;
    },
    get server() {
      return live().server;
    },
    get core() {
      return live().core;
    },
    recordsUrl,
    codeOrigin,
    async settleSync(fields = { repository: app.projectId! }) {
      const core = live().core;
      const from = core.mark();
      await core.command("records.sync", fields);
      const state = await core.waitRecords(from, (candidate) => {
        try { return repositoryOf(candidate, fields.repository).sync.phase !== "running"; } catch { return false; }
      });
      return repositoryOf(state, fields.repository);
    },
    async connectRecords() {
      if (!recordsUrl) throw new Error("connecting needs records");
      const core = live().core;
      const from = core.mark();
      const answer = await core.command("records.connect", { url: recordsUrl, confirmed: true });
      if (answer.status !== "connected") throw new Error(`the arranged connect answered ${JSON.stringify(answer)}`);
      const state = await core.waitRecords(from, (candidate) => {
        const own = candidate.repositories.find((repository) => repository.own);
        return own !== undefined && own.sync.phase !== "running" && own.sync.phase !== "idle";
      });
      return repositoryOf(state, ownKey(dataDir));
    },
    async firstSync(name = "project/demo-project") {
      const state = await app.settleSync({ repository: app.projectId!, branch: { name, existing: false } });
      if (state.sync.phase !== "done") throw new Error(`the arranged first sync ended ${JSON.stringify(state.sync)}`);
      return state;
    },
    async peerPush(branch, mutate) {
      if (!recordsUrl) throw new Error("the peer needs records");
      const dir = join(scratch, "peer", branch);
      if (!existsSync(dir)) {
        mkdirSync(dirname(dir), { recursive: true });
        git(scratch, "clone", "-q", "--single-branch", "--branch", branch, recordsUrl, dir);
      }
      git(dir, "fetch", "-q", "origin");
      git(dir, "reset", "-q", "--hard", `origin/${branch}`);
      await mutate(dir);
      git(dir, "add", "-A", "--", ".");
      git(dir, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "peer change");
      git(dir, "push", "-q", "origin", `HEAD:${branch}`);
      return git(dir, "rev-parse", "HEAD");
    },
    async stop() {
      if (!running) return;
      const port = running.server.port;
      running.core.close();
      await running.server.close();
      running = undefined;
      shellOptions.port = port;
    },
    async start() {
      if (running) return;
      running = await boot(shellOptions);
    },
    async close() {
      try {
        await app.stop();
      } finally {
        await closeOwned();
        rmSync(scratch, { recursive: true, force: true });
      }
    },
    readConfig() {
      const path = app.configPath;
      return existsSync(path) ? readFileSync(path, "utf8") : "";
    },
    readProjectConfig() {
      if (!app.projectId) return "";
      const path = join(clonePath(dataDir, app.projectId), "config", "playbook.config.yaml");
      return existsSync(path) ? readFileSync(path, "utf8") : "";
    },
    writeProjectConfig(text) {
      if (!app.projectId) throw new Error("no project registered");
      const path = join(clonePath(dataDir, app.projectId), "config", "playbook.config.yaml");
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    },
    draftDir(id) {
      // The playbook artifact of the spec package under development in
      // the project's working folder, `spex-packages/<org>/<id>/`
      // (environments-10): the org folder holding it, else the
      // project's default org, its key's first segment.
      const base = join(projectDir, "spex-packages");
      const orgs = existsSync(base) ? readdirSync(base).filter((org) => existsSync(join(base, org, id))).sort() : [];
      const org = orgs[0] ?? app.projectId?.split("/")[0] ?? E2E_OWN;
      return join(base, org, id, "playbooks", id);
    },
    holdPlayer(playerId) {
      if (playerHolds.has(playerId)) throw new Error(`${playerId} is already held`);
      let release!: () => void;
      const promise = new Promise<void>((resolve) => { release = resolve; });
      playerHolds.set(playerId, { promise, release });
    },
    releasePlayer(playerId) {
      const hold = playerHolds.get(playerId);
      if (!hold) throw new Error(`${playerId} is not held`);
      playerHolds.delete(playerId);
      hold.release();
    },
    releaseCompile(id) {
      if (!options.authoring?.hold) throw new Error("releaseCompile needs authoring.hold");
      writeFileSync(join(app.draftDir(id), STUB_SLC_RELEASE_FILE), "");
    },
    readPrefs() {
      const prefs = join(dataDir, "local", "prefs.json");
      return existsSync(prefs) ? readFileSync(prefs, "utf8") : "";
    },
  };
  started.app = app;
  if (options.compiler) {
    // The written file must be what the core reads as valid, or the
    // journey would meet a broken Settings rather than the roster.
    const config = await app.core.command("config.get", {});
    if (config.status !== "valid") {
      throw new Error(`the compile player's config reads ${JSON.stringify(config)}`);
    }
  }
  if (options.project) {
    const info = await app.core.command("project.register", { path: projectDir });
    app.projectId = info.id;
  }
  return app;
}

/** One intent as a peer's spex repository holds it (storage-4). */
function writeIntentFile(dir: string, text: string): string {
  const id = randomUUID();
  mkdirSync(join(dir, "intents"), { recursive: true });
  writeFileSync(join(dir, "intents", `${id}.json`), JSON.stringify({ format: 1, id, text, createdAt: Date.now() }));
  return id;
}

/** The peer's and this device's project settings (core-service-2):
 * review's reviewer bound to different players, so the project's
 * Settings is one whole-file choice (space-17). */
export const PEER_PROJECT_CONFIG = "playbooks:\n  review:\n    roles:\n      coder: dev.coder\n      reviewer: dev.coder\n";
export const LOCAL_PROJECT_CONFIG = "playbooks:\n  review:\n    roles:\n      coder: dev.coder\n      reviewer: dev.reviewer\n";

/** Run one turn through the core and wait for the runtime's release. */
export async function runTurn(app: App, sessionId: string, text: string): Promise<void> {
  const before =
    (await app.core.command("session.list", {})).find((s) => s.id === sessionId)?.turns ?? 0;
  await app.core.command("turn.submit", { sessionId, text });
  await app.core.waitFor(
    (m) =>
      m.type === "session.state" &&
      m.session.id === sessionId &&
      !m.session.live &&
      m.session.turns > before,
    30_000,
  );
}

/**
 * Wait until no session holds the runtime or a turn (DR-051): the
 * Captain's last line shows before the turn settles and the runtime is
 * released, and a sync is refused by name while either
 * stands (space-11) — a journey that sent a turn through the page
 * waits here before it syncs.
 */
export async function settled(app: App, timeout = 30_000): Promise<void> {
  await expect
    .poll(
      async () =>
        (await app.core.command("session.list", {})).every(
          (session) => !session.live && !session.turnActive,
        ),
      { timeout },
    )
    .toBe(true);
}

/** Wait out a real turn's close: a playbook's finished line stands
 * before the Captain's closing reply and the turn's settlement, either
 * of which may still fail. */
export async function turnSettled(page: Page, app: App): Promise<void> {
  await settled(app, 10 * 60_000);
  await expect(page.getByTestId("boss-composer")).toBeEnabled();
}

/** No session of this home holds a failure (core-service-32). */
export async function expectNoFailure(app: App): Promise<void> {
  const failed = (await app.core.command("session.list", {})).filter((session) => session.failed);
  expect(failed.map((session) => session.title ?? session.id), "sessions holding a failure").toEqual([]);
}

/** The first compile of a draft to end past `from`, as the core
 * published it: the relay of its failure may start another, which takes
 * its place on the page and in the session. */
export async function firstCompile(
  app: App,
  draftId: string,
  from: number,
  timeout: number,
): Promise<DraftCompileInfo> {
  let ended: DraftCompileInfo | undefined;
  await expect
    .poll(
      () => {
        for (const message of app.core.messages.slice(from)) {
          if (message.type !== "draft.state" || message.draft.id !== draftId) continue;
          const { compile } = message.draft;
          if (compile && compile.outcome !== "running") {
            ended = compile;
            break;
          }
        }
        return ended !== undefined;
      },
      { message: `the first compile of ${draftId} ended`, timeout, intervals: [1_000, 10_000] },
    )
    .toBe(true);
  return ended!;
}

/** What each compile of a draft since `from` ran on, in the core's own
 * published words (playbook-library-42): the agent with where it came
 * from, then the compiler's command. */
export function compiledOn(app: App, draftId: string, from: number): string[] {
  const lines = app.core.messages.slice(from).flatMap((message) =>
    message.type === "compile.progress" && message.playbookId === draftId ? [message.line] : []);
  return lines.flatMap((line, at) => (line.startsWith("running: ") ? [`${lines[at - 1] ?? "agent: none"}; ${line}`] : []));
}

/** Refuse a draft's compiles since `from`, before their outcome is
 * judged, unless each ran the app's own compiler on the compile
 * player's block (release-76). The machine's Claude settings may name
 * another of either, which the app rightly applies: an invalid setup.
 * Anything else not shown to be the app's own is unverified and may be
 * the app's fault. Where no compiler started, a failure keeps its own
 * diagnostic, and a pass is unverified. */
export function expectOwnCompile(app: App, draftId: string, from: number, passed: boolean): void {
  const ran = compiledOn(app, draftId, from);
  const cli = suppliedCompiler()?.cli;
  const supplied = (line: string) => cli !== undefined && line.includes(` ${cli} playbook `);
  const foreign = ran.filter((line) => !supplied(line) || !line.startsWith(`agent: ${COMPILER.adapter} from the block; `));
  if (ran.length === 0 ? !passed : foreign.length === 0) return;
  const what = `${draftId} compiled on ${foreign.join(" | ") || "nothing the core published"}`;
  const overridden = (line: string) => (cli !== undefined && !supplied(line)) || /^agent: .* from the environment; /.test(line);
  throw new Error(
    foreign.length > 0 && foreign.every(overridden)
      ? `invalid setup: ${what}. A variable in Claude Code's user settings names it, SPEX_SLC the compiler or an SLC_* one the ` +
          "agent: neither the app's failure nor the provider's. The person whose machine it is takes it out for the run (release-76)"
      : `unverified compile: ${what}, not shown to be the app's own compiler on the compile player. ` +
          "This may be the app's fault and is no provider-side failure to waive (release-76)",
  );
}

/** Attach how a draft's failed compile ended, with the compiler's own
 * output and what each compile since `from` ran on. */
export async function attachCompile(app: App, draftId: string, from: number, label: string, ended: DraftCompileInfo | undefined): Promise<void> {
  await test.info().attach(label, {
    body: JSON.stringify({ ...ended, ran: compiledOn(app, draftId, from) }, null, 2).replaceAll("\\n", "\n"),
    contentType: "text/plain",
  });
}

// ---------------------------------------------------------------------------
// Registry sign-in and records from another computer
// ---------------------------------------------------------------------------

/** Arrange a registry sign-in (playbook-library-120). */
export async function signInRegistryCore(app: App, host: StandinHost = app.host!): Promise<void> {
  const from = app.core.mark();
  const started = await app.core.command("registry.signin.start", { origin: host.url });
  if (started.flow !== "device") throw new Error("Expected a device registry sign-in");
  host.script.approveDevice(started.userCode);
  await app.core.waitFor((message) => app.core.messages.indexOf(message) >= from && message.type === "registry.state" && message.state.origin === host.url && message.state.account !== null && message.state.signIn.phase === "idle", 60_000);
}

/** Name the registry a repository's packages come from (arrange only). */
export async function selectRegistryCore(app: App, origin: string, repository: string = app.projectId!): Promise<void> {
  await app.core.command("environment.registry.set", { repository, origin });
  await app.core.command("environment.resolve", { repository, wait: true });
}

/**
 * The two-laptop arrangement (space-41, space-43, space-44): this home
 * connected, its project synced to a branch with one titled session;
 * another computer pushing a differing project configuration, a second
 * turn in that session and one queued intent; this home then running its
 * own second turn and changing the project's configuration — two
 * conflicts and one incoming intent.
 */
export async function arrangeRecordsPeer(app: App, branch = "project/demo-project"): Promise<void> {
  if (!app.projectId) throw new Error("the peer needs a project");
  const session = await app.core.command("session.create", { projectId: app.projectId });
  app.sessionId = session.id;
  await runTurn(app, session.id, SESSION_TITLE);
  const own = await app.connectRecords();
  if (own.sync.phase !== "done") throw new Error(`the arranged connect ended ${JSON.stringify(own.sync)}`);
  await app.firstSync(branch);
  await app.peerPush(branch, async (dir) => {
    mkdirSync(join(dir, "config"), { recursive: true });
    writeFileSync(join(dir, "config", "playbook.config.yaml"), PEER_PROJECT_CONFIG);
    await appendHistorySession(join(dir, "sessions"), session.id, [
      { type: "turn_started", turnId: 2, turn: { id: 2, prompt: PEER_TURN }, timestamp: Date.now() },
      { type: "captain_reply", turnId: 2, timestamp: Date.now() + 1, text: "Done on the other laptop." },
      { type: "turn_finished", turnId: 2, timestamp: Date.now() + 2 },
    ]);
    writeIntentFile(dir, "Queued on the other laptop");
  });
  await runTurn(app, session.id, LOCAL_TURN);
  const local = join(clonePath(app.dataDir, app.projectId), "config");
  mkdirSync(local, { recursive: true });
  writeFileSync(join(local, "playbook.config.yaml"), LOCAL_PROJECT_CONFIG);
}

/** How a chooser's chosen entry reads — a native select's chosen
 * option, a listbox's selected option, or its trigger's text — empty
 * where no chooser stands (playbook-library-119). */
export async function chosenEntry(chooser: Locator): Promise<string> {
  if ((await chooser.count()) === 0) return "";
  return chooser.first().evaluate((root) => {
    const select = root instanceof HTMLSelectElement ? root : root.querySelector("select");
    if (select) return (select.selectedOptions[0]?.textContent ?? "").trim();
    const selected = root.querySelector('[role="option"][aria-selected="true"]');
    if (selected) return (selected.textContent ?? "").trim();
    const trigger = root.querySelector('[role="combobox"], [aria-haspopup="listbox"], button');
    return (trigger?.textContent ?? root.textContent ?? "").trim();
  });
}

/**
 * A session the playbook CLI would have written into the shared store
 * (core-service-60): its captain-session record naming the demo
 * project as the working directory and a replay stream holding one
 * Boss turn. The core adopts it as a terminal-run session, served and
 * deletable (DR-045). Returns the session id.
 */
export async function writeTerminalSession(
  app: App,
  options: { id?: string; prompt?: string } = {},
): Promise<string> {
  const prompt = options.prompt ?? "from the terminal";
  return seedHistorySession(app.sharedSessionsDir, app.projectDir, [
    { type: "turn_started", turnId: 1, turn: { id: 1, prompt }, timestamp: 1000 },
    { type: "captain_reply", turnId: 1, timestamp: 1500, text: "Done from the terminal." },
    { type: "turn_finished", turnId: 1, timestamp: 2000 },
  ], options.id);
}

/** Simulate the durable interruption boundary with every local writer stopped. */
export async function interruptSession(app: App, sessionId: string, input: string, options: { recorded?: boolean } = {}): Promise<void> {
  await app.stop();
  await interruptDemoSession(app.sharedSessionsDir, sessionId, input, options);
  await app.start();
}

// ---------------------------------------------------------------------------
// Fixtures and page helpers
// ---------------------------------------------------------------------------

export const test = base.extend<{ app: App; appOptions: AppOptions }>({
  appOptions: [{}, { option: true }],
  app: async ({ appOptions }, use) => {
    const app = await startApp(appOptions);
    try {
      await use(app);
    } finally {
      await app.close();
    }
  },
});

/** Open the app at its token URL and wait for the shell to draw. */
export async function open(page: Page, app: App, path = ""): Promise<void> {
  await load(page, app, path);
  await expect(page.getByRole("button", { name: "Dashboard" })).toBeVisible();
}

/**
 * The same, for a page that may not speak English (localization-10):
 * the rail is waited on by what it is rather than by what it says,
 * since every label is translated and no attribute is.
 */
export async function openTranslated(
  page: Page,
  app: App,
  path = "",
): Promise<void> {
  await load(page, app, path);
  await expect(surfaceEntry(page, "Dashboard")).toBeVisible();
}

/**
 * The sidebar entry for a surface, by which surface it is rather than
 * by what it says. Projects is the rail's own tree heading while the
 * sidebar stands open and a plain entry while it is collapsed; either
 * shape answers here, and exactly one of them is ever drawn.
 */
export function surfaceEntry(page: Page, name: SurfaceName) {
  return page
    .getByTestId("sidebar")
    .locator(
      name === "Workspace"
        ? '[data-testid="sidebar-workspace"], [data-surface="Workspace"]'
        : `[data-surface="${name}"]`,
    );
}

/** Go to the token URL, with the debug instrumentation when asked. */
async function load(page: Page, app: App, path: string): Promise<void> {
  if (process.env.SPEX_E2E_DEBUG) {
    const tag = `[${app.origin}]`;
    await page.addInitScript(() => {
      const Native = window.WebSocket;
      const stamp = () => performance.now().toFixed(0);
      window.WebSocket = new Proxy(Native, {
        construct(target, args: [string, ...unknown[]]) {
          console.log(`[ws ctor ${stamp()}] ${args[0]}`);
          const socket = new target(...(args as [string]));
          socket.addEventListener("open", () =>
            console.log(`[ws opened ${stamp()}] ${args[0]}`),
          );
          socket.addEventListener("close", (event) =>
            console.log(
              `[ws closed ${stamp()}] ${args[0]} code=${event.code} reason=${event.reason}`,
            ),
          );
          const bag = window as unknown as { __sockets?: unknown[] };
          bag.__sockets ??= [];
          bag.__sockets.push(socket);
          return socket;
        },
      });
      // Log the connection banner's comings and goings against the
      // sockets' ready states, so a status flap shows its cause.
      let shown = false;
      const check = () => {
        const now = !!document.body && document.body.innerText.includes("actions are paused");
        if (now !== shown) {
          shown = now;
          const states = (
            (window as unknown as { __sockets?: { readyState: number }[] })
              .__sockets ?? []
          )
            .map((s) => s.readyState)
            .join(",");
          console.log(`[banner ${stamp()}] ${now ? "shown" : "hidden"} sockets=${states}`);
        }
      };
      new MutationObserver(check).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    page.on("console", (m) => console.log(tag, "console", m.type(), m.text()));
    page.on("websocket", (ws) => {
      console.log(tag, "ws open", ws.url());
      ws.on("close", () => console.log(tag, "ws close", ws.url()));
      ws.on("socketerror", (e) => console.log(tag, "ws error", e));
      ws.on("framesent", (f) => console.log(tag, "->", String(f.payload).slice(0, 120)));
      ws.on("framereceived", (f) =>
        console.log(tag, `<- @${Date.now() % 100000}`, String(f.payload).slice(0, 120)),
      );
    });
  }
  await page.goto(`${app.origin}/${path}?token=${encodeURIComponent(app.token)}`);
}

/** The surfaces as the rail names them in its own attributes: the rail
 * holds Dashboard, Projects, Playbooks, Records and Settings
 * (run-view-67, DR-176). */
export type SurfaceName =
  | "Dashboard"
  | "Workspace"
  | "Playbooks"
  | "Records"
  | "Settings";

/** The sidebar entry for a surface, by its English name. */
export function nav(
  page: Page,
  name: "Dashboard" | "Projects" | "Playbooks" | "Records" | "Settings",
) {
  return page.getByTestId("sidebar").getByRole("button", { name, exact: true });
}

/**
 * Open the Playbooks surface — the global page, the rail's Playbooks
 * entry (playbook-library-122) — and return it once its packages read.
 */
export async function playbooksSurface(page: Page): Promise<Locator> {
  await surfaceEntry(page, "Playbooks").click();
  await expect(surfaceEntry(page, "Playbooks")).toHaveAttribute("aria-current", "page");
  const surface = page.getByTestId("playbooks-surface");
  await expect(surface).toBeVisible();
  return surface;
}

/** The project's pinned tabs this harness opens by name: beside Specs
 * and Overview, the playbooks a session in the project can run and its
 * packages (run-view-58, DR-172). */
export type ProjectTabName = "Playbooks" | "Packages";

/** The strip's control for one of the current project's pinned tabs. */
export function projectTabControl(page: Page, name: ProjectTabName): Locator {
  return page.getByTestId(`workspace-tab-${name.toLowerCase()}`);
}

/**
 * Open the current project's pinned Playbooks or Packages tab from
 * wherever the page stands — the Projects surface first where another
 * surface is shown — and return the tab's panel (run-view-58). The
 * Playbooks tab's panel gives way to a draft's workspace while one is
 * open, so callers reach into the page where a draft may stand.
 */
export async function projectTab(page: Page, name: ProjectTabName): Promise<Locator> {
  const control = projectTabControl(page, name);
  if (!(await control.isVisible())) await surfaceEntry(page, "Workspace").click();
  await control.click();
  await expect(control).toHaveAttribute("aria-selected", "true");
  return page.getByTestId(`${name.toLowerCase()}-tab`);
}

/** Whose packages a list holds: the project's environment's, on its
 * Packages tab (playbook-library-92), or the global environment's, on
 * the Playbooks surface (playbook-library-122). */
export type PackagesHalf = "project" | "global";

/** A playbook's one row on the Playbooks tab: a playbook both
 * environments export is listed once by its id (playbook-library-1). */
export function playbookCard(scope: Page | Locator, id: string): Locator {
  return scope.getByTestId(`playbook-card-${id}`);
}

/** One environment's packages: the project's under "Packages" on its
 * Packages tab (playbook-library-92), or the global ones under the
 * Playbooks surface's header (playbook-library-122). Each holds its
 * heading line — "Registry: <registry>" with the account there and one
 * "Add…" (playbook-library-119) — its chips and its rows, the default
 * playbooks' among them. */
export function packagesSection(page: Page, whose: PackagesHalf): Locator {
  return whose === "project" ? page.getByTestId("packages-project") : page.getByTestId("surface-packages");
}

/** A package's row in one heading's half of the Packages tab: its name,
 * version, source glyph, what it provides and its standing, with its one
 * overflow (playbook-library-92). */
export function packageRow(section: Locator, name: string): Locator {
  return section.getByTestId(`env-package-${name}`);
}

/** A package row's source glyph, whose tooltip names where the package
 * comes from: "From the registry · <range>", "From folder <path>",
 * or "From Git <repository> at <rev>" (playbook-library-92). */
export function packageSource(row: Locator, name: string): Locator {
  return row.getByTestId(`env-source-${name}`);
}

/** A heading's registry chooser (playbook-library-119): the control
 * reading "Registry: <display name>", opening the public registry and
 * the one that heading's spex.yaml names where that is another, by
 * display name, its last entry "Other…" revealing the field for a
 * registry's address. */
export function registryChooser(section: Locator): Locator {
  return section.getByTestId("registry-chooser");
}

/** The field for a registry's address that "Other…" reveals
 * (playbook-library-119). */
export function registryAddress(section: Locator): Locator {
  return section.getByTestId("registry-address");
}

/** The registry chooser's open list of entries, opening it unless open. */
async function registryMenu(section: Locator): Promise<Locator> {
  const menu = section.getByTestId("registry-chooser-menu");
  if (!(await menu.isVisible())) await registryChooser(section).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** The registry chooser's entries as they read, in order — each
 * registry's display name, then "Other…" (playbook-library-119) —
 * leaving the list open. */
export async function registryEntries(section: Locator): Promise<string[]> {
  const menu = await registryMenu(section);
  const texts = await menu.locator('[role="menuitem"], [role="menuitemradio"]').allTextContents();
  return texts.map((text) => text.replace(/^\s*✓/, "").trim());
}

/** Choose a heading's registry (playbook-library-119): an entry by its
 * display name, or "Other…" with an address typed in the field it
 * reveals and entered, which writes it as that spex.yaml's `registry`. */
export async function chooseRegistry(section: Locator, entry: string, address?: string): Promise<void> {
  const menu = await registryMenu(section);
  await menu
    .locator('[role="menuitem"], [role="menuitemradio"]')
    .filter({ hasText: new RegExp(`^\\s*✓?\\s*${escapeRegExp(entry)}\\s*$`) })
    .first()
    .click();
  if (address === undefined) return;
  const field = registryAddress(section);
  await expect(field).toBeVisible();
  await field.fill(address);
  await field.press("Enter");
}

/** Open a heading's one "Add…" at one of its three tabs — Registry,
 * Folder or Git (playbook-library-92) — and return the heading's half,
 * which holds the popover's fields: the search "Search, or type
 * org/name" with its results and the row of a typed name the registry
 * does not list, the folder field, the Git fields, and the receipt. */
export async function addPackages(section: Locator, tab: "Registry" | "Folder" | "Git" = "Registry"): Promise<Locator> {
  const control = section.getByRole("tab", { name: tab, exact: true });
  if (!(await control.isVisible())) await section.getByRole("button", { name: "Add…", exact: true }).click();
  await control.click();
  await expect(control).toHaveAttribute("aria-selected", "true");
  return section;
}

/** Text that reads exactly `words`, whitespace aside. */
function exactly(words: string): RegExp {
  return new RegExp(`^\\s*${escapeRegExp(words)}\\s*$`);
}

/** `text` as a regular expression matching it literally. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Open a package row's one overflow (playbook-library-92), unless it
 * stands open, and return its menu. */
export async function rowMenu(row: Locator): Promise<Locator> {
  const menu = row.getByRole("menu").first();
  if (!(await menu.isVisible())) await row.locator('[aria-haspopup="menu"]').first().click();
  await expect(menu).toBeVisible();
  return menu;
}

/** An act of a package row's overflow by its words — "Remove", "Publish",
 * "Sign in to publish" (playbook-library-92, playbook-library-113) —
 * opening the overflow to find it. */
export async function rowAct(row: Locator, words: string): Promise<Locator> {
  return (await rowMenu(row)).getByRole("menuitem").filter({ hasText: exactly(words) });
}

/**
 * Start Publish from a folder package's row (playbook-library-113): its
 * overflow's Publish — or the publish control's own Publish where an
 * earlier attempt left it standing beneath the row — up to the inline
 * preview, and return the row's publish control holding it.
 *
 * The overflow's Publish asks for the preview itself: its control shows
 * Publish, then "Checking…", until the summary replaces the button. The
 * button is clicked only where it stood before this call, never after
 * the overflow's choice, whose own ask would take it away mid-click.
 */
export async function publishFromRow(row: Locator): Promise<Locator> {
  const publish = row.getByTestId("publish");
  const summary = publish.getByTestId("publish-summary");
  const button = publish.getByTestId("publish-button");
  if (await button.isVisible()) await button.click();
  else await (await rowAct(row, "Publish")).click();
  await expect(summary).toBeVisible();
  return publish;
}

/** The control a row offers in Publish's place while no registry grant
 * stands (playbook-library-113, playbook-library-93): "Sign in to
 * publish" — the publish control's one button, opened by the overflow's
 * Publish where it does not stand open, or the overflow's own act. */
export async function rowSignInToPublish(row: Locator): Promise<Locator> {
  const button = row.getByTestId("publish").getByRole("button", { name: "Sign in to publish", exact: true });
  if (await button.isVisible()) return button;
  const menu = await rowMenu(row);
  const entry = menu.getByRole("menuitem").filter({ hasText: exactly("Sign in to publish") });
  if ((await entry.count()) > 0) return entry;
  await menu.getByRole("menuitem").filter({ hasText: exactly("Publish") }).click();
  return button;
}

/** The names publishing setup suggests (playbook-library-121),
 * as they read: its datalist's entries, or the listbox it opens. */
export async function orgSuggestions(page: Page): Promise<string[]> {
  const field = page.getByTestId("publish-org");
  const list = await field.getAttribute("list");
  if (list) {
    return page
      .locator(`datalist[id="${list}"] option`)
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  }
  const listbox = page.getByTestId("publish-setup").getByRole("option");
  if ((await listbox.count()) === 0) await field.focus();
  return (await listbox.allTextContents()).map((text) => text.trim());
}

/** The project's New task tab, where its start composer stands. */
export async function newTaskTab(page: Page): Promise<void> {
  const control = page.getByRole("tab", { name: "New task", exact: true });
  if (!(await control.isVisible())) await surfaceEntry(page, "Workspace").click();
  await control.click();
  await expect(composer(page)).toBeVisible();
}

/** The Boss composer on the Captain home or in a session (the test
 * ids sit on the textareas themselves). */
export function composer(page: Page) {
  return page.getByTestId("start-composer").or(page.getByTestId("boss-composer"));
}

/** Send composer text and return once the send was accepted. */
export async function send(page: Page, text: string): Promise<void> {
  const box = composer(page);
  await box.fill(text);
  await page.getByTestId("start-send").or(page.getByRole("button", { name: "Send", exact: true })).click();
}

// ---------------------------------------------------------------------------
// The live lane's runs (DR-086): real agents, minutes to hours each
// ---------------------------------------------------------------------------

/** How many commits a repository's HEAD holds. */
export function commitCount(dir: string): number {
  return Number(git(dir, "rev-list", "--count", "HEAD"));
}

/**
 * Give a scratch repository its own committer, for the real agents
 * that commit there: an unset identity makes the Captain ask, and a
 * signing requirement in the machine's Git config can stall the
 * commit — neither is the machine's to decide.
 */
export function commitIdentity(dir: string): void {
  for (const [key, value] of [
    ["user.name", "Spex Test"],
    ["user.email", "spex@example.test"],
    ["commit.gpgsign", "false"],
  ]) {
    execFileSync("git", ["-C", dir, "config", key, value]);
  }
}

/** The open session's Captain pane and player grid, as evidence. */
export async function attachRun(page: Page, label: string): Promise<void> {
  const textOf = async (id: string) => {
    const element = page.getByTestId(id);
    return (await element.count()) > 0 ? element.innerText() : "(not shown)";
  };
  await test.info().attach(label, {
    body: [
      "--- captain ---",
      await textOf("captain-pane"),
      "--- players ---",
      await textOf("player-grid"),
    ].join("\n"),
    contentType: "text/plain",
  });
}

/** One agent a journey ran with. */
export interface JourneyAgent {
  /** `captain`, a player's id, or either as an authoring session's. */
  agent: string;
  adapter: string;
  /** The model its settings name, or the provider's default. */
  model: string;
  /** The model its runtime reported, null where none is recorded. */
  reported: string | null;
}

/** The agents this home's work ran with (release-67): the Captain and
 * every player of the config, whether or not a call engaged them, and
 * the agent of each authoring session. The model reported for the last
 * is its conversation's, not its compile's. */
export async function journeyAgents(app: App): Promise<JourneyAgent[]> {
  const named = (model: string | false | undefined) => model || "provider default";
  const agents: JourneyAgent[] = [];
  const config = await app.core.command("config.get", {});
  if (config.status === "valid") {
    const sessions = await app.core.command("session.list", {});
    const { captain, players } = config.summary;
    for (const { id, agent } of [{ id: "captain", agent: captain }, ...players]) {
      agents.push({
        agent: id,
        adapter: agent.adapter,
        model: named(agent.model),
        reported: sessions.map((session) => session.agentReportedModels?.[id]?.model).find(Boolean) ?? null,
      });
    }
  }
  for (const draft of await app.core.command("draft.list", {})) {
    const { records } = await app.core.command("draft.open", { projectId: draft.projectId, draftId: draft.id });
    const reports = records.flatMap(({ record }) => {
      const event = record.type === "player_event" ? record.event : undefined;
      const model = event?.type === "init" ? (event.payload as { reportedModel?: unknown }).reportedModel : undefined;
      return typeof model === "string" ? [model] : [];
    });
    agents.push({
      agent: `${draft.player ?? "captain"}, authoring ${draft.id}`,
      adapter: draft.agent.adapter,
      model: named(draft.agent.model),
      reported: reports.at(-1) ?? null,
    });
  }
  return agents;
}

/** Attach the agents the journey ran with (release-67), for the
 * release's record (release-25). */
export async function attachAgents(app: App): Promise<void> {
  await test.info().attach("adapters and models", {
    body: JSON.stringify(await journeyAgents(app), null, 2),
    contentType: "application/json",
  });
}

/** Where a watched run stands on one read of the page: stopped short
 * of what the journey waits for — a failed turn, a failure notice, or
 * a question for the Boss unless the journey answers questions —
 * waiting on the Boss's answer, or going on (undefined). One read, so
 * hours of polling stay light in the trace. */
async function runStand(
  page: Page,
  answering: boolean,
): Promise<{ stop: string } | "question" | undefined> {
  return page.evaluate((answering) => {
    const all = (id: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
    if (all("captain-pane").some((pane) => /turn failed/i.test(pane.innerText))) {
      return { stop: "the turn failed" };
    }
    const question = all("question-bubble").at(-1);
    if (question && !answering) return { stop: `the run asked the Boss: ${question.innerText}` };
    // A run parked on a question wears the parked-run notice too
    // (data-reason="question"): a journey that answers questions
    // leaves that park to its answer, and stops on a failed one.
    const parked = all("failed-workflow").find(
      (notice) => !answering || notice.dataset.reason !== "question",
    );
    if (parked) return { stop: `failed-workflow: ${parked.innerText}` };
    const unparked = all("unparked-failure-notice")[0];
    if (unparked) return { stop: `unparked-failure-notice: ${unparked.innerText}` };
    if (answering && all("boss-reply-banner").length > 0) return "question";
    return undefined;
  }, answering);
}

/** How a journey watches a run it waits on. */
export interface RunWatch {
  /** Called in the open session while a question waits for the Boss:
   * the journey answers it, and returns once the wait has cleared.
   * Without it, a question stops the run. */
  onQuestion?: () => Promise<void>;
  /** How long to wait between reads of the page: ten seconds by
   * default, for runs of minutes to hours. */
  pollMs?: number;
}

/**
 * Watch the open session until `reached` holds, polling the page, and
 * fail at once — the transcripts attached — when the run stops short
 * of it or the time runs out. A question for the Boss stops it too,
 * unless `onQuestion` answers it.
 */
export async function awaitRun(
  page: Page,
  what: string,
  reached: () => Promise<boolean>,
  timeout: number,
  watch: RunWatch = {},
): Promise<void> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const stand = await runStand(page, watch.onQuestion !== undefined);
    if (stand && stand !== "question") {
      await attachRun(page, `stopped before ${what}`);
      throw new Error(`${what}: ${stand.stop}`);
    }
    if (await reached()) return;
    if (stand === "question" && watch.onQuestion) {
      await watch.onQuestion();
      continue;
    }
    if (Date.now() > deadline) {
      await attachRun(page, `timed out before ${what}`);
      throw new Error(`${what}: not reached in ${Math.round(timeout / 60_000)} minutes`);
    }
    await new Promise((resolve) => setTimeout(resolve, watch.pollMs ?? 10_000));
  }
}

/** The Boss's one answer to any question a player asks in a live run
 * (DR-089): neutral, so the run goes on as the request asked. */
export const NEUTRAL_ANSWER = "Take the simplest option that satisfies the request, and go on.";

/**
 * A watch that answers each question a run asks through the session's
 * composer, as the Boss would (DR-085): the question standing as the
 * Captain's bubble with the banner naming the asking player, the
 * transcripts attached as `question <n>`, then `answer` sent and the
 * wait cleared within `clears`. `asked()` counts the questions
 * answered.
 */
export function answeringWith(
  page: Page,
  answer: string = NEUTRAL_ANSWER,
  clears = 60 * 60_000,
): RunWatch & { asked: () => number } {
  let asked = 0;
  return {
    asked: () => asked,
    onQuestion: async () => {
      asked += 1;
      const banner = page.getByTestId("boss-reply-banner");
      await expect(page.getByTestId("question-bubble").last()).toBeVisible();
      await expect(banner).toContainText("is waiting");
      await attachRun(page, `question ${asked}`);
      const box = page.getByTestId("boss-composer");
      await expect(box).toBeEnabled();
      await box.fill(answer);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(banner).toHaveCount(0, { timeout: clears });
    },
  };
}

/** Wait until the Captain pane has narrated `line` `times` times —
 * "/code finished" once per settled run — failing fast as `awaitRun`. */
export async function awaitCaptainLine(
  page: Page,
  line: string,
  timeout: number,
  times = 1,
  watch: RunWatch = {},
): Promise<void> {
  const lines = captainLines(page, line);
  await awaitRun(page, `${line} ×${times}`, async () => (await lines.count()) >= times, timeout, watch);
}

/** The Captain pane's status lines that carry `line`. */
export function captainLines(page: Page, line: string) {
  return page.getByTestId("captain-pane").getByTestId("system-line").filter({ hasText: line });
}

/** A player's pane carries the output of a call it served: it stands,
 * as a lane does from its first call (run-view-7), with more than
 * `least` characters of text. */
export async function expectEngaged(page: Page, playerId: string, least = 50): Promise<void> {
  const pane = page.getByTestId(`player-pane-${playerId}`);
  await expect(pane).toBeVisible();
  expect((await pane.innerText()).length, `${playerId}'s pane`).toBeGreaterThan(least);
}

/** The calls a player's pane shows it served, by their positions in
 * the session's record stream: each call opens on a prompt naming the
 * role it served (run-view-7), and every earlier entry is shown first,
 * so a long session's first calls count too. */
export async function callsServed(page: Page, playerId: string): Promise<number[]> {
  const pane = page.getByTestId(`player-pane-${playerId}`);
  const earlier = pane.getByRole("button", { name: /earlier entries/ });
  while ((await earlier.count()) > 0) await earlier.first().click();
  const ids = await pane
    .locator('[data-testid^="call-role-"]')
    .evaluateAll((labels) => labels.map((label) => label.getAttribute("data-testid") ?? ""));
  return ids.map((id) => Number(id.slice("call-role-".length))).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// The compiled example (DR-089): captured from a live compile, run in CI
// ---------------------------------------------------------------------------

/** The committed fixture of playbook-library-87: the app's own example
 * as the real `slc` compiled it, captured by playbook-library-86. */
export const COMPILED_FIXTURE = join(repoRoot, "e2e", "fixtures", "compiled", "workflow");

/** The example's draft id, which its Prefill opens and its compiled
 * entry carries. */
export const EXAMPLE_ID = "workflow";

/** Where a capture records what compiled the fixture. */
const CAPTURE_RECORD = "capture.json";

/** What a capture records: the compiler, and the engine generation —
 * the runtime ABI and the artifact schema — the fixture belongs to. */
export interface CompiledCapture {
  playbookId: string;
  capturedAt: string;
  compiler: { name: string; version: string };
  engine: { name: string; version: string; runtimeAbi: number; artifactSchema: number };
  agent?: { adapter: string; model: string; effort?: string };
}

/** A `@sublang/playbook` engine as Node resolves it from `fromDir`:
 * its version and the runtime ABI it declares. */
async function engineFrom(fromDir: string): Promise<{ version: string; runtimeAbi: number }> {
  const modulePath = createRequire(join(fromDir, "package.json")).resolve(
    "@sublang/playbook/xstate-runtime",
  );
  let dir = dirname(modulePath);
  while (!existsSync(join(dir, "package.json"))) dir = dirname(dir);
  const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version: string };
  const { RUNTIME_ABI } = (await import(pathToFileURL(modulePath).href)) as { RUNTIME_ABI: number };
  return { version, runtimeAbi: RUNTIME_ABI };
}

/**
 * Copy what the real compile of a draft produced — slc's `<id>.playbook/`
 * layout and the registry entry beside it, with the source it compiled —
 * into `dest`, replacing what stood there, and record the compiler and
 * its engine generation in `capture.json`. The journey's own packaging
 * (the bundles, the wrapper, the engine links) stays behind: the fixture
 * is the compiler's output, which the stub `slc` of playbook-library-87
 * places for the app to package again.
 */
export async function captureCompiled(
  app: App,
  id: string,
  dest: string,
  agent?: AppOptions["compiler"],
): Promise<CompiledCapture> {
  const draft = app.draftDir(id);
  const compiler = suppliedCompiler();
  if (!compiler) throw new Error("no supplied @sublang/slc to name in the capture");
  const { version } = JSON.parse(readFileSync(join(compiler.packageDir, "package.json"), "utf8")) as {
    version: string;
  };
  const engine = await engineFrom(compiler.packageDir);
  // The registry entry, under the name slc gives it (DR-014).
  const entryName = `${id}.mjs`;
  const entry = readFileSync(join(draft, entryName), "utf8");
  const schema = /artifactSchema:\s*(\d+)/.exec(entry)?.[1];
  if (!schema) throw new Error(`the compiled entry ${entryName} declares no artifactSchema`);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  cpSync(join(draft, `${id}.playbook`), join(dest, `${id}.playbook`), {
    recursive: true,
    // The compiler's environment — its `package.json` and runtime
    // links — names this machine's installation, and the stub prepares
    // the placing folder's own; its attempt records and verification
    // copies are no part of what a release holds either.
    filter: (path) =>
      !path.split(sep).some((segment) => segment === "node_modules" || segment === ".slc" || segment === ".slc-verify")
      && path !== join(draft, `${id}.playbook`, "package.json"),
  });
  cpSync(join(draft, entryName), join(dest, entryName));
  cpSync(join(draft, `${id}.md`), join(dest, `${id}.md`));
  const capture: CompiledCapture = {
    playbookId: id,
    capturedAt: new Date().toISOString(),
    compiler: { name: "@sublang/slc", version },
    engine: {
      name: "@sublang/playbook",
      version: engine.version,
      runtimeAbi: engine.runtimeAbi,
      artifactSchema: Number(schema),
    },
    ...(agent ? { agent } : {}),
  };
  writeFileSync(join(dest, CAPTURE_RECORD), `${JSON.stringify(capture, null, 2)}\n`);
  return capture;
}

/** The committed compiled fixture and its capture record, or undefined
 * while none has been captured. */
export function compiledFixture(): { dir: string; capture: CompiledCapture } | undefined {
  const record = join(COMPILED_FIXTURE, CAPTURE_RECORD);
  if (!existsSync(record)) return undefined;
  return {
    dir: COMPILED_FIXTURE,
    capture: JSON.parse(readFileSync(record, "utf8")) as CompiledCapture,
  };
}

/**
 * Refuse a fixture of another engine generation than the app installs
 * (DR-089): the fixture is regenerated whenever the playbook engine
 * changes its runtime ABI or artifact schema, so a stale one fails the
 * journey — naming the capture that renews it — rather than skipping.
 */
export async function assertFixtureGeneration(capture: CompiledCapture): Promise<void> {
  const app = await engineFrom(dirname(fileURLToPath(import.meta.resolve("@sublang/spex-core"))));
  const stale: string[] = [];
  if (capture.engine.runtimeAbi !== app.runtimeAbi) {
    stale.push(`runtime ABI ${capture.engine.runtimeAbi}, the app's ${app.runtimeAbi}`);
  }
  if (!ARTIFACT_SCHEMAS.includes(capture.engine.artifactSchema)) {
    stale.push(
      `artifact schema ${capture.engine.artifactSchema}, the app's ${ARTIFACT_SCHEMAS.join("/")}`,
    );
  }
  if (stale.length > 0) {
    throw new Error(
      `the compiled fixture belongs to another engine generation (${stale.join("; ")}): ` +
        "recapture it as e2e/fixtures/compiled/README.md says",
    );
  }
}
