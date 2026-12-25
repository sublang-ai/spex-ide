// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the live journeys start from and what they attach, checked
// without agents. The starts (release-70): the live lane runs only before a regular release and
// needs signed-in agents, so a config the core refuses would stand
// unseen until then. Each start boots here on a home as new as the live
// journey's, the default playbooks still on their way.
// The account of the agents that served a journey (release-71) is read
// here over a run of the real Captain shell on substitute agents.

import type { ConfigSummary } from "@sublang/spex-core";
import { DEVELOP_RUN } from "@sublang/spex-core/testing";

import { test, expect, COMPILER, COMPILER_PLAYER, LIVE_START, newTaskTab, open, projectTab, send, servedBy, type App } from "../src/harness";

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
    expect(players.length).toBeGreaterThan(1);
    for (const { id, agent } of players) {
      expect(agent.adapter, id).toBe(id === "dev.reviewer" ? "codex" : "claude");
    }
  });
});

test.describe("the compile journeys' start", () => {
  test.use({ appOptions: { ...LIVE_START.compile, fresh: true } });

  test("release-70: the seed with the compile player added starts valid, every other agent on claude", async ({ app }) => {
    const { captain, players } = await startingConfig(app);
    expect(captain.adapter).toBe("claude");
    expect(players.map(({ id }) => id)).toEqual(expect.arrayContaining(["dev.coder", "dev.reviewer", COMPILER_PLAYER]));
    for (const { id, agent } of players) {
      if (id === COMPILER_PLAYER) expect(agent).toMatchObject(COMPILER);
      else expect(agent.adapter, id).toBe("claude");
    }
  });
});

test.describe("the agents that served", () => {
  test.use({ appOptions: { project: true, develop: {}, agentDelayMs: 1 } });

  test("release-71: the account names each agent with its adapter and models", async ({ page, app }) => {
    test.setTimeout(180_000);
    await open(page, app);
    await projectTab(page, "Playbooks");
    await page.getByTestId("new-playbook-id").fill("triage");
    await page.getByTestId("new-playbook-id").press("Enter");
    await expect(page.getByTestId("authoring-workspace")).toBeVisible();
    await newTaskTab(page);
    await send(page, `/dev ${DEVELOP_RUN.request}`);
    await expect(page.getByTestId("captain-pane")).toContainText(DEVELOP_RUN.closing, { timeout: 120_000 });
    // Claude's runtime names the model it runs and Codex's none.
    const claude = { adapter: "claude", model: "claude-opus-5-5", reported: "claude-opus-5-5" };
    const conversation = `conversation /dev ${DEVELOP_RUN.request}`;
    const served = await servedBy(app);
    expect(served).toHaveLength(5);
    expect(served).toEqual(expect.arrayContaining([
      // No turn ran in the authoring session, so nothing reported.
      { ...claude, work: "authoring triage", agent: "captain", reported: null },
      { ...claude, work: conversation, agent: "captain" },
      { ...claude, work: conversation, agent: "dev.analyst" },
      { ...claude, work: conversation, agent: "dev.coder" },
      { work: conversation, agent: "dev.reviewer", adapter: "codex", model: "gpt-6-sol", reported: null },
    ]));
  });
});
