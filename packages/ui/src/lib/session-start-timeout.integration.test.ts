// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { once } from "node:events";
import { setImmediate as nextTick } from "node:timers/promises";
import { WebSocket as PeerSocket, WebSocketServer } from "ws";
import { expect, test, vi } from "vitest";
import { PROTOCOL_VERSION } from "@sublang/spex-core/protocol";
import { SpexClient, type ConnectionStatus } from "./client.js";

type Request = { type: string; id: string };

async function wire() {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const address = server.address();
  if (typeof address === "string" || address === null) throw new Error("No loopback address");
  const requests: Request[] = [];
  let peer!: PeerSocket;
  server.on("connection", socket => {
    peer = socket;
    socket.on("message", bytes => requests.push(JSON.parse(String(bytes)) as Request));
    socket.send(JSON.stringify({ type: "hello", protocolVersion: PROTOCOL_VERSION, coreVersion: "fixture", attachedCliVersion: "fixture" }));
  });
  let opened!: () => void;
  const ready = new Promise<void>(resolve => { opened = resolve; });
  const client = new SpexClient({
    url: `ws://127.0.0.1:${address.port}`,
    reconnectMs: 0,
    webSocketFactory: url => new PeerSocket(url) as unknown as WebSocket,
    onMessage: () => {},
    onStatus: (status: ConnectionStatus) => { if (status === "open") opened(); },
  });
  client.connect();
  await ready;
  const flush = async () => { for (let i = 0; i < 8; i++) await nextTick(); };
  const close = async () => {
    vi.useRealTimers();
    client.close();
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>(resolve => server.close(() => resolve()));
  };
  return { client, requests, peer, flush, close };
}

function observe(promise: Promise<unknown>) {
  const result: { state: string; value?: unknown } = { state: "pending" };
  promise.then(value => { result.state = "answered"; result.value = value; },
    (error: { code: string }) => { result.state = error.code; });
  return result;
}

test("a delayed real-wire session creation is sent once and can finish after the ordinary reply bound", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const start = observe(w.client.command("session.create", { projectId: "person/project-spex" }));
    const ordinary = observe(w.client.command("config.get", {}));
    await w.flush();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(ordinary.state).toBe("timeout");
    expect(start.state).toBe("pending");
    const calls = w.requests.filter(r => r.type === "session.create");
    expect(calls).toHaveLength(1);
    w.peer.send(JSON.stringify({ type: "reply", id: calls[0]!.id, ok: true, result: { id: "00000000-0000-4000-8000-000000000001", projectId: "person/project-spex" } }));
    await w.flush();
    expect(start).toEqual({ state: "answered", value: { id: "00000000-0000-4000-8000-000000000001", projectId: "person/project-spex" } });
    expect(w.requests.filter(r => r.type === "session.create")).toHaveLength(1);
  } finally { await w.close(); }
});

test("a turn, a run's control and a project registration are each sent once and wait past the ordinary reply bound", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const turn = observe(w.client.command("turn.submit", { sessionId: "00000000-0000-4000-8000-000000000001", text: "Go on" }));
    const control = observe(w.client.command("session.control", { sessionId: "00000000-0000-4000-8000-000000000001", kind: "ending" }));
    const register = observe(w.client.command("project.register", { path: "/work/project" }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(180_000);
    for (const [type, held] of [["turn.submit", turn], ["session.control", control], ["project.register", register]] as const) {
      expect(held.state).toBe("pending");
      const calls = w.requests.filter(r => r.type === type);
      expect(calls).toHaveLength(1);
      w.peer.send(JSON.stringify({ type: "reply", id: calls[0]!.id, ok: true, result: null }));
      await w.flush();
      expect(held.state).toBe("answered");
    }
  } finally { await w.close(); }
});

test("run-view-196: while reading sessions only dependent requests wait past the ordinary reply bound", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const projectId = "person/project-spex";
    const sessionId = "00000000-0000-4000-8000-000000000001";
    const ready = "00000000-0000-4000-8000-000000000002";
    w.peer.send(JSON.stringify({ type: "sessions.reading", projectIds: [projectId] }));
    w.peer.send(JSON.stringify({ type: "session.state", session: { id: ready, projectId } }));
    await w.flush();
    const history = observe(w.client.command("history.get", { sessionId }));
    const page = observe(w.client.command("ledger.history", { projectId }));
    const tree = observe(w.client.command("records.tree", { repository: projectId, path: "sessions" }));
    const ordinary = observe(w.client.command("session.list", {}));
    const served = observe(w.client.command("history.get", { sessionId: ready }));
    const other = observe(w.client.command("ledger.history", { projectId: "person/other-spex" }));
    const explicit = observe(w.client.command("usage.days", {}, { timeoutMs: 5000 }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(explicit.state).toBe("timeout");
    expect(ordinary.state).toBe("pending");
    await vi.advanceTimersByTimeAsync(25_000);
    for (const request of [ordinary, served, other]) expect(request.state).toBe("timeout");
    await vi.advanceTimersByTimeAsync(150_000);
    for (const request of [history, page, tree]) expect(request.state).toBe("pending");
    expect(w.requests).toHaveLength(7);
    expect(w.requests[0]).toMatchObject({ type: "history.get", sessionId });
    w.peer.send(JSON.stringify({ type: "session.state", session: { id: sessionId, projectId } }));
    w.peer.send(JSON.stringify({ type: "sessions.reading", projectIds: [] }));
    await w.flush();
    const after = observe(w.client.command("ledger.history", { projectId }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(after.state).toBe("timeout");
    expect(history.state).toBe("pending");
    w.peer.send(JSON.stringify({ type: "reply", id: w.requests[0]!.id, ok: true, result: { records: [] } }));
    await w.flush();
    expect(history).toEqual({ state: "answered", value: { records: [] } });
    w.peer.close();
    await w.flush();
    expect(page.state).toBe("closed");
    expect(tree.state).toBe("closed");
    expect(w.requests).toHaveLength(8);
  } finally { await w.close(); }
});

test("run-view-196: a surviving copy and its dispatch wait past the ordinary reply bound", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const sessionId = "00000000-0000-4000-8000-000000000001";
    const projectId = "person/original-spex";
    const intent = { id: "intent", projectId, dispatched: { sessionId, turnId: 1 } };
    w.peer.send(JSON.stringify({ type: "sessions.reading", projectIds: ["person/pending-spex"] }));
    w.peer.send(JSON.stringify({ type: "session.state", session: { id: sessionId, projectId: "person/copy-spex" } }));
    const ledger = w.client.command("ledger.get", {});
    await w.flush();
    w.peer.send(JSON.stringify({ type: "reply", id: w.requests[0]!.id, ok: true, result: { intents: [{ intent }] } }));
    await ledger;
    w.peer.send(JSON.stringify({ type: "session.removed", sessionId, projectId: "person/copy-spex" }));
    w.peer.send(JSON.stringify({ type: "sessions.reading", projectIds: ["person/pending-spex", projectId] }));
    await w.flush();
    const history = observe(w.client.command("history.get", { sessionId }));
    const close = observe(w.client.command("intent.close", { intentId: intent.id, as: "done" }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(history.state).toBe("pending");
    expect(close.state).toBe("pending");
    expect(w.requests.map((r) => r.type)).toEqual(["ledger.get", "history.get", "intent.close"]);
  } finally { await w.close(); }
});

test("playbook-library-94: an Update waits for its reply past the ordinary reply bound", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const update = observe(w.client.command("environment.resolve", { repository: "person/project-spex", wait: true }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(update.state).toBe("pending");
    w.peer.send(JSON.stringify({ type: "reply", id: w.requests.find(r => r.type === "environment.resolve")!.id, ok: true, result: { completed: true } }));
    await w.flush();
    expect(update).toEqual({ state: "answered", value: { completed: true } });
  } finally { await w.close(); }
});

test("an explicit observation bound still works and an owned creation rejects on disconnect without resending", async () => {
  const w = await wire();
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const first = observe(w.client.command("session.create", { projectId: "person/project-spex" }, { timeoutMs: 120_000 }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(119_000);
    expect(first.state).toBe("pending");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(first.state).toBe("timeout");
    const second = observe(w.client.command("session.create", { projectId: "person/project-spex" }));
    await w.flush();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(second.state).toBe("pending");
    expect(w.requests.filter(r => r.type === "session.create")).toHaveLength(2);
    w.peer.close();
    await w.flush();
    expect(second.state).toBe("closed");
    expect(w.requests.filter(r => r.type === "session.create")).toHaveLength(2);
  } finally { await w.close(); }
});
