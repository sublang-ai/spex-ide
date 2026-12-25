// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the live journeys start from and what they attach, checked
// without agents. The starts (release-70): the live lane runs only before a regular release and
// needs signed-in agents, so a config the core refuses would stand
// unseen until then. Each start boots here on a home as new as the live
// journey's, the default playbooks still on their way.
// The list of the agents a journey ran with (release-71) is read here
// over a run of the real Captain shell on substitute agents, and what a
// live start keeps out of the app's reach is checked at the compiler
// process it asks for and on a former playbook library (release-74).

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { ConfigSummary } from "@sublang/spex-core";
import { DEVELOP_RUN } from "@sublang/spex-core/testing";
import { defaultSpawner, type LineSpawner } from "../../packages/core/dist/compile.js";

import {
  test,
  expect,
  COMPILER_PLAYER,
  LIVE_START,
  expectNoFailure,
  expectOwnCompile,
  journeyAgents,
  newTaskTab,
  open,
  projectTab,
  send,
  startApp,
  turnSettled,
  type App,
} from "../src/harness";

/** The config as the core reads it, once the default playbooks are in. */
async function startingConfig(app: App): Promise<ConfigSummary> {
  const read = async () => {
    const config = await app.core.command("config.get", {});
    if (config.status !== "valid") throw new Error(`the core reads the config as ${JSON.stringify(config)}`);
    return config.summary;
  };
  await expect.poll(async () => (await read()).playbooks.map((playbook) => playbook.id))
    .toEqual(expect.arrayContaining(["code", "decide", "review"]));
  return read();
}

test.describe("the new project's start", () => {
  test.use({ appOptions: { ...LIVE_START.newProject, fresh: true } });

  test("release-70: a machine signed in to Claude and Codex starts valid, its reviewer on Codex", async ({ app }) => {
    const { captain, players } = await startingConfig(app);
    expect(captain.adapter).toBe("claude");
    expect(players.map(({ id }) => id)).toEqual(expect.arrayContaining(["dev.coder", "dev.reviewer"]));
    for (const { id, agent } of players) {
      expect(agent.adapter, id).toBe(id === "dev.reviewer" ? "codex" : "claude");
    }
  });
});

test.describe("the compile journeys' start", () => {
  test.use({ appOptions: { ...LIVE_START.compile, fresh: true } });

  test("release-70: the seed with the compile player added starts valid, every other agent on claude", async ({ app }) => {
    const { captain, players, playbooks } = await startingConfig(app);
    expect(captain.adapter).toBe("claude");
    expect(players.map(({ id }) => id)).toEqual(expect.arrayContaining(["dev.coder", "dev.reviewer", COMPILER_PLAYER]));
    for (const { id, agent } of players) {
      if (id === COMPILER_PLAYER) expect(agent).toMatchObject({ adapter: "codex", model: "gpt-6-astra", effort: "xhigh" });
      else expect(agent.adapter, id).toBe("claude");
    }
    const bound = playbooks.flatMap((playbook) => Object.values(playbook.roles).map((role) => role.playerId));
    expect(bound).toContain("dev.coder");
    expect(bound).not.toContain(COMPILER_PLAYER);
  });
});

test.describe("the agents a journey ran with", () => {
  test.use({ appOptions: { project: true, develop: {}, agentDelayMs: 1 } });

  test("release-71: the list holds each configured agent with its adapter and models", async ({ page, app }) => {
    test.setTimeout(180_000);
    await open(page, app);
    await projectTab(page, "Playbooks");
    await page.getByTestId("new-playbook-id").fill("triage");
    await page.getByTestId("new-playbook-id").press("Enter");
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    await newTaskTab(page);
    await send(page, `/dev ${DEVELOP_RUN.request}`);
    await expect(page.getByTestId("captain-pane")).toContainText(DEVELOP_RUN.closing, { timeout: 120_000 });
    await turnSettled(page, app);
    await expectNoFailure(app);
    const claude = { adapter: "claude", model: "claude-opus-5-5", reported: "claude-opus-5-5" };
    expect(await journeyAgents(app)).toEqual([
      { ...claude, agent: "captain" },
      { ...claude, agent: "dev.analyst" },
      { ...claude, agent: "dev.coder" },
      // Codex's runtime names no model.
      { agent: "dev.reviewer", adapter: "codex", model: "gpt-6-sol", reported: null },
      // No call engaged this player, and no turn the authoring agent.
      { ...claude, agent: "dev.inspector", reported: null },
      { ...claude, agent: "captain, authoring triage", reported: null },
    ]);
  });
});

test("release-74: a live start leaves the former library and compiles on the app's own compiler", async () => {
  const home = mkdtempSync(join(tmpdir(), "spex-e2e-machine-"));
  try {
    const source = join(home, ".local", "share", "spex", "playbooks", "mine", "mine.md");
    mkdirSync(dirname(source), { recursive: true });
    writeFileSync(source, "# Mine\n");
    const machine = {
      HOME: home,
      PATH: process.env.PATH ?? "",
      ANTHROPIC_API_KEY: "e2e-fake",
      SPEX_SLC: "/another/slc",
      SPEX_NODE: "/another/node",
      SLC_AGENT: "opencode",
      SLC_REVIEWER_AGENT: "opencode",
    };
    // The compiler process as the core asks for it, started never.
    const compiles: { line: string; env: NodeJS.ProcessEnv }[] = [];
    const compileSpawner: LineSpawner = async (command, args, cwd, onLine, signal, env) => {
      if (args.includes("--version")) return defaultSpawner(command, args, cwd, onLine, signal, env);
      compiles.push({ line: [command, ...args].join(" "), env: env ?? {} });
      return 1;
    };
    const app = await startApp({ ...LIVE_START.compile, fresh: true, machine, compileSpawner });
    try {
      const { captain } = await startingConfig(app);
      expect(captain.adapter, "another agent than the compile player's").toBe("claude");
      const projectId = app.projectId!;
      // Every compile asked for is of the app's own compiler, on no
      // Node.js or agent the launching environment names.
      const compile = async (draftId: string, playerId: string | null) => {
        const from = app.core.mark();
        compiles.length = 0;
        const instance = (await app.core.command("draft.create", { projectId, draftId })).instance!;
        await app.core.command("draft.player.set", { projectId, draftId, instance, playerId });
        await app.core.command("draft.source.write", { projectId, draftId, instance, content: "# Mine\n\nRoles:\n\n- Coder\n" });
        await expect(app.core.command("draft.compile", { projectId, draftId, instance })).rejects.toThrow();
        expect(compiles).not.toEqual([]);
        for (const { line, env } of compiles) {
          expect(line).toContain(join("@sublang", "slc"));
          expect(line).not.toContain("/another/");
          expect(env).not.toHaveProperty("SLC_REVIEWER_AGENT");
        }
        return from;
      };
      const from = await compile("mine", COMPILER_PLAYER);
      for (const { env } of compiles) {
        expect(env).toMatchObject({ SLC_AGENT: "codex", SLC_MODEL: "gpt-6-astra", SLC_EFFORT: "xhigh" });
      }
      expectOwnCompile(app, "mine", from, false);

      // On another agent that no setting names, it is unverified.
      const other = await compile("captains", null);
      expect(() => expectOwnCompile(app, "captains", other, false)).toThrow(/^unverified compile: .*agent: claude-code from the block/);

      // The app applies the machine's own settings, and the journey's
      // check calls such a compile an invalid setup.
      mkdirSync(join(home, ".claude"), { recursive: true });
      writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ env: { SLC_AGENT: "claude-code" } }));
      const later = await compile("theirs", COMPILER_PLAYER);
      for (const { env } of compiles) expect(env.SLC_AGENT).toBe("claude-code");
      expect(() => expectOwnCompile(app, "theirs", later, false)).toThrow(/^invalid setup: .*agent: claude-code from the environment/);
      // Where no compiler started, a failure stands and a pass does not.
      const none = app.core.mark();
      expectOwnCompile(app, "theirs", none, false);
      expect(() => expectOwnCompile(app, "theirs", none, true)).toThrow(/^unverified compile: .*nothing the core published/);
    } finally {
      await app.close();
    }
    expect(readFileSync(source, "utf8")).toBe("# Mine\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
