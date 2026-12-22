// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The public CLI and actual Spex core take turns extending one session
// (core-service-77). Only provider adapter classes are substituted.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { WebSocket } from "ws";
import { createSessionStore } from "@sublang/playbook/session-store";

import { CoreService } from "./service.js";
import type { Command, CommandResults, ServerMessage, StoredRecord } from "./protocol.js";
import { fakeAdapterImports } from "./testing/fake-adapter.js";
import { startCoreWithRealPlaybooks } from "./testing/default-playbooks.js";

const exec = promisify(execFile);
// Every playbook the global environment places has its entry and every
// player its block, so the session holds no default binding or stand-in
// player, which Spex composes and the CLI does not (core-service-16,
// DR-176): both compose it alike.
const CONFIG = `captain:
  adapter: claude
  model: claude-test
players:
  dev.coder:
    adapter: claude
    model: claude-test
  dev.reviewer:
    adapter: claude
    model: claude-test
  dev.analyst:
    adapter: claude
    model: claude-test
  dev.inspector:
    adapter: claude
    model: claude-test
playbooks:
  code:
    roles:
      coder: dev.coder
  review:
    roles:
      coder: dev.coder
      reviewer: dev.reviewer
  decide:
    roles:
      coder: dev.coder
      reviewer: dev.reviewer
  dev:
    roles:
      analyst: dev.analyst
  branch:
    roles:
      coder: dev.coder
  pr:
    roles:
      coder: dev.coder
  inspect:
    roles:
      inspector: dev.inspector
`;

// Same provider-only loader seam as Playbook's CLI storage integration
// suite: keep the installed adapter module's helpers and replace its class.
const PROVIDER = `
import { appendFileSync } from 'node:fs';
class FixtureAdapter {
  agent = 'claude-code';
  async isAvailable() { return true; }
  async *run(prompt, options) {
    appendFileSync(process.env.SPEX_TEST_PROVIDER_LOG, JSON.stringify({prompt,resume:options?.resume})+'\\n');
    const result = prompt.includes('Select exactly one action from the closed set')
      ? JSON.stringify({action:'respond',text:'Continued by the real CLI.'}) : 'Continued by the real CLI.';
    yield {type:'done',agent:this.agent,timestamp:Date.now(),sessionId:'fixture-cli-provider',payload:{status:'success',result,resumeToken:'fixture-cli-continuation',usage:{toolUses:0},durationMs:1}};
  }
}
export { FixtureAdapter as ClaudeCodeAdapter };
`;

function prompts(records: readonly StoredRecord[]): string[] {
  return records.flatMap(({ record }) => record.type === "turn_started" ? [record.turn.prompt] : []);
}

test("core-service-77: a Spex-created session returns from the real CLI to Spex", { timeout: 60_000 }, async () => {
  const scratch = await realpath(await mkdtemp(join(tmpdir(), "spex-cli-continuation-")));
  const home = join(scratch, "home");
  const dataDir = join(home, ".spex");
  const cwd = join(scratch, "project");
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await mkdir(join(home, ".claude"), { mode: 0o700 });
  await mkdir(cwd);
  await exec("git", ["init", "-q", cwd]);
  // A config file directly under the home's config/ is the former layout
  // (storage-9), so the core's sits beside the home.
  const configPath = join(scratch, "spex.config.yaml");
  await writeFile(configPath, CONFIG, { mode: 0o600 });
  let service: CoreService | undefined;
  let socket: WebSocket | undefined;
  const messages: ServerMessage[] = [];
  const adapters = fakeAdapterImports({
    rules: [{ match: "Select exactly one action from the closed set", response: {
      result: JSON.stringify({ action: "respond", text: "Created by the real Spex core." }),
    } }],
    fallback: { result: "Created by the real Spex core." },
  });
  async function startCore(): Promise<void> {
    service = await startCoreWithRealPlaybooks({
      dataDir, configPath, token: "test", home, own: "tester", env: { SPEX_HOME: dataDir }, watchConfig: false,
      adapterRuntime: () => ({ usable: true }),
      adapterImports: adapters.imports,
    });
    socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
    socket.on("message", (data) => messages.push(JSON.parse(String(data)) as ServerMessage));
    await new Promise<void>((resolve, reject) => {
      socket!.once("open", resolve);
      socket!.once("error", reject);
    });
  }
  try {
    await startCore();
    let sequence = 0;
    async function command<T extends Command["type"]>(
      type: T,
      fields: Omit<Extract<Command, { type: T }>, "type" | "id">,
    ): Promise<CommandResults[T]> {
      const id = `cli-test-${++sequence}`;
      socket!.send(JSON.stringify({ type, id, ...fields }));
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline) {
        const reply = messages.find((message) => message.type === "reply" && message.id === id);
        if (reply?.type === "reply") {
          assert.equal(reply.ok, true, JSON.stringify(reply));
          if (reply.ok) return reply.result as CommandResults[T];
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error(`${type} did not reply`);
    }
    const project = await command("project.register", { path: cwd });
    const session = await command("session.create", { projectId: project.id });
    await command("turn.submit", { sessionId: session.id, text: "Start in Spex." });
    async function settled(turns: number): Promise<void> {
      const deadline = Date.now() + 15_000;
      for (;;) {
        const current = (await command("session.list", {})).find((entry) => entry.id === session.id);
        if (current?.turns === turns && current.turnActive === false && current.live === false) {
          assert.equal(current.continuable, true);
          return;
        }
        assert.ok(Date.now() < deadline, "Spex turn did not settle and release its runtime");
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    await settled(1);

    // The session lives in its project's spex repository (storage-6).
    const sessionsDir = join(dataDir, "workspace", ...project.id.split("/"), "sessions");
    const store = createSessionStore({ sessionsDir });
    async function captainHint(): Promise<string> {
      const hints = JSON.parse(await readFile(join(sessionsDir, `${session.id}.hints.json`), "utf8"));
      assert.equal(hints.sessionId, session.id);
      assert.equal(hints.checkpointSha256,
        createHash("sha256").update(await readFile(join(sessionsDir, `${session.id}.json`))).digest("hex"),
        "the Captain hint belongs to the exact settled checkpoint");
      assert.equal(hints.captain?.kind, "pinned");
      assert.equal(typeof hints.captain.token, "string");
      assert.ok(hints.captain.token.length > 0);
      return hints.captain.token;
    }
    const before = await store.read(session.id);
    assert.equal(before.state, "settled");
    assert.equal(before.snapshot.sequences.turn, 1);
    assert.equal(typeof before.snapshot.captain.sessionId, "string");
    assert.ok(before.snapshot.captain.sessionId.length > 0);
    const replayBefore = Buffer.from((await store.exportBundle(session.id)).replay);
    const ideToken = await captainHint();
    assert.equal(await store.readLeaseState(session.id), "idle", "Spex released the shared lease before stopping");
    socket!.close();
    await service!.stop();
    service = undefined;

    const loader = join(scratch, "loader.mjs");
    await writeFile(loader, `export async function load(url,context,nextLoad){
      const result=await nextLoad(url,context);
      if(!url.endsWith('/adapters/claude-code.js'))return result;
      const source=String(result.source);
      if(!source.includes('export class ClaudeCodeAdapter'))throw Error('Provider fixture no longer matches the installed adapter');
      return {...result,source:source.replace('export class ClaudeCodeAdapter','class OriginalClaudeCodeAdapter')+${JSON.stringify(PROVIDER)}};
    }`);
    const preload = join(scratch, "preload.mjs");
    await writeFile(preload, "import {register} from 'node:module';register('./loader.mjs',import.meta.url);\n");
    const providerLog = join(scratch, "provider.jsonl");
    // The CLI knows no spex repositories: its own config's `sessions` key
    // points it at the project clone's session store. Like Spex's, the
    // config names no `from`: the CLI's record-backed reopen takes the
    // module Spex launched the session on — the installed one in
    // the global environment (environments-9) — with none supplied
    // (core-service-16, DR-105).
    const moduleUrl = before.structuralProjection.catalog.code.from as string;
    assert.match(moduleUrl, /^file:.*\/packages\/sublang\/code\/playbooks\/code\//);
    const cliHome = join(scratch, "cli-home");
    await mkdir(join(cliHome, "config"), { recursive: true, mode: 0o700 });
    assert.doesNotMatch(CONFIG, /\bfrom:/);
    await writeFile(join(cliHome, "config", "playbook.config.yaml"), `sessions: ${sessionsDir}\n${CONFIG}`, { mode: 0o600 });
    const cli = join(dirname(fileURLToPath(import.meta.resolve("@sublang/playbook/code/registry"))), "bin", "playbook.js");
    const result = await exec(process.execPath, ["--import", preload, cli, "run", "--continue", "--json", "Continue in the terminal."], {
      cwd, timeout: 30_000,
      env: { PATH: process.env.PATH, HOME: home, SPEX_HOME: cliHome, SPEX_TEST_PROVIDER_LOG: providerLog },
    });
    // execFile rejects every non-zero exit, so this is executable-level
    // success, not merely a call to the embedded host API.
    assert.deepEqual(JSON.parse(result.stdout), { sessionId: session.id, reply: "Continued by the real CLI." });
    const after = await store.read(session.id);
    assert.equal(after.state, "settled");
    assert.equal(after.snapshot.sequences.turn, 2);
    assert.equal(after.sessionId, session.id);
    assert.equal(after.snapshot.captain.sessionId, before.snapshot.captain.sessionId);
    assert.equal(await store.readLeaseState(session.id), "idle", "the CLI released the shared lease");
    assert.ok((await store.validate(session.id)).resumable);
    assert.equal(after.structuralProjection.catalog.code.from, moduleUrl, "the CLI ran the module the session records");
    const replayAfter = Buffer.from((await store.exportBundle(session.id)).replay);
    assert.deepEqual(replayAfter.subarray(0, replayBefore.length), replayBefore);
    const records = replayAfter.toString("utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(prompts(records), ["Start in Spex.", "Continue in the terminal."]);
    const cliCalls = (await readFile(providerLog, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(cliCalls.some((call) => call.prompt.includes("Continue in the terminal.")), "CLI did not use the fixture provider");
    assert.equal(cliCalls[0].resume, ideToken, "the CLI resumed the checkpoint-bound Captain conversation");
    const cliToken = await captainHint();
    assert.equal(cliToken, "fixture-cli-continuation");

    // Reopen through the creator's actual protocol, including its history
    // reader, before admitting the next turn on the CLI's checkpoint.
    messages.length = 0;
    const priorCalls = adapters.stats.runs.length;
    await startCore();
    await settled(2);
    const history = await command("history.get", { sessionId: session.id });
    assert.deepEqual(prompts(history.records), ["Start in Spex.", "Continue in the terminal."]);
    assert.ok(history.records.some(({ record }) =>
      record.type === "captain_reply" && record.text === "Continued by the real CLI."));
    assert.equal(adapters.stats.runs.length, priorCalls, "reading the CLI extension calls no provider");
    await command("turn.submit", { sessionId: session.id, text: "Back in Spex." });
    await settled(3);
    assert.equal(adapters.stats.runs[priorCalls]?.resume, cliToken,
      "Spex resumed the Captain conversation from the CLI checkpoint");
    const returned = await store.read(session.id);
    assert.equal(returned.state, "settled");
    assert.equal(returned.sessionId, session.id);
    assert.equal(returned.snapshot.sequences.turn, 3);
    assert.equal(returned.snapshot.captain.sessionId, before.snapshot.captain.sessionId);
    assert.equal(returned.structuralProjection.catalog.code.from, moduleUrl);
    assert.ok((await store.validate(session.id)).resumable);
    assert.equal(await store.readLeaseState(session.id), "idle", "the returned Spex turn released the shared lease");
    const replayReturned = Buffer.from((await store.exportBundle(session.id)).replay);
    assert.deepEqual(replayReturned.subarray(0, replayAfter.length), replayAfter);
    const returnedHistory = await command("history.get", { sessionId: session.id });
    assert.deepEqual(prompts(returnedHistory.records), ["Start in Spex.", "Continue in the terminal.", "Back in Spex."]);
    assert.deepEqual(returnedHistory.records.slice(0, history.records.length), history.records,
      "the creator preserves the foreign replay in its ordered history");
    const returnedToken = await captainHint();
    for (const token of [ideToken, cliToken, returnedToken]) {
      assert.ok(!JSON.stringify(returned).includes(token), "provider hints stay outside recovery");
      assert.ok(!replayReturned.includes(Buffer.from(token)), "provider hints stay outside replay");
    }
  } finally {
    socket?.close();
    await service?.stop();
    await rm(scratch, { recursive: true, force: true });
  }
});
