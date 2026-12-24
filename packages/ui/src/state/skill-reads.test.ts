// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The store reads an inventory of the agents' skill folders at most once
// at a time (settings-76, playbook-library-135): whatever asks during a
// read, one more read follows it. What it holds of a project goes with
// the project's pairing, and what is under way with the connection.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ProjectInfo, SkillFolderInfo } from "@sublang/spex-core/protocol";

import { PROTOCOL_VERSION } from "@sublang/spex-core/protocol";
import { deliverServerMessageForTests, setClientForTests, useAppStore } from "./store.js";

interface Ask {
  projectId?: string;
  answer(folders: SkillFolderInfo[]): Promise<void>;
  refuse(message: string): Promise<void>;
}
let asked: Ask[];
/** What a read of the sessions brings, which a test may hold back. */
let sessions: () => Promise<unknown>;
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const store = () => useAppStore.getState();
const project = (id: string, path = `/work/${id}`): ProjectInfo => ({ id, path, name: id, registeredAt: 0, repository: { key: id, name: id } });
const PROJECTS = [project("me/a-spex"), project("me/b-spex")];
const folder = (path: string): SkillFolderInfo => ({ scope: "user", path, agents: ["claude"], skills: [] });

const injectClient = (): void =>
  setClientForTests({
    command: (type: string, params: { projectId?: string }) => {
      // What else a language change reads again is not this test's.
      if (type === "session.list") return sessions();
      if (type !== "skills.get") return Promise.resolve(type === "project.list" ? PROJECTS : {});
      return new Promise((resolve, reject) => asked.push({
        projectId: params.projectId,
        answer: async (folders) => { resolve({ folders }); await flush(); },
        refuse: async (message) => { reject(new Error(message)); await flush(); },
      }));
    },
  } as never);

beforeEach(() => {
  asked = [];
  sessions = () => Promise.resolve([]);
  injectClient();
  useAppStore.setState({ connection: "open", userSkills: undefined, projectSkills: {}, projects: PROJECTS });
});

afterEach(() => {
  setClientForTests(undefined);
  useAppStore.setState({ connection: "closed", userSkills: undefined, projectSkills: {}, projects: [] });
});

test("asked during a read, one more follows it, and what each brought stands until the next", async () => {
  const settled: string[] = [];
  const all = ["first", "second", "third"].map((name) => store().loadSkills().then(() => settled.push(name)));
  expect(asked).toHaveLength(1);
  await asked[0]!.answer([folder("a")]);
  expect(store().userSkills).toEqual({ folders: [folder("a")] });
  expect(asked).toHaveLength(2);
  expect(settled).toEqual([]);
  // Asked during that one too: one more again.
  void store().loadSkills();
  await asked[1]!.answer([folder("b")]);
  expect(asked).toHaveLength(3);
  await asked[2]!.answer([folder("c")]);
  await Promise.all(all);
  expect(store().userSkills).toEqual({ folders: [folder("c")] });
  expect(asked).toHaveLength(3);
  // Nothing under way: read at once.
  void store().loadSkills();
  expect(asked).toHaveLength(4);
  await asked[3]!.answer([]);
});

test("a failed read is held with its cause and does not keep the one after it", async () => {
  void store().loadSkills("me/a-spex");
  void store().loadSkills("me/a-spex");
  await asked[0]!.refuse("the core is stopping");
  expect(store().projectSkills).toEqual({ "me/a-spex": { error: "the core is stopping" } });
  await asked[1]!.answer([]);
  expect(store().projectSkills).toEqual({ "me/a-spex": { folders: [] } });
  expect(asked).toHaveLength(2);
});

test("the user-level folders and each project's are read apart", async () => {
  void store().loadSkills();
  void store().loadSkills("me/a-spex");
  void store().loadSkills("me/b-spex");
  expect(asked.map(({ projectId }) => projectId)).toEqual([undefined, "me/a-spex", "me/b-spex"]);
  for (const ask of [...asked]) await ask.answer([]);
  expect(asked).toHaveLength(3);
});

test.each([
  ["removed", [project("me/b-spex")]],
  ["paired with another folder", [project("me/a-spex", "/work/elsewhere"), project("me/b-spex")]],
])("a project %s drops its list and the reply under way, and no other's", async (_, projects) => {
  const held = { folders: [folder("held")] };
  useAppStore.setState({ projectSkills: { "me/a-spex": held, "me/b-spex": held } });
  void store().loadSkills("me/a-spex");
  void store().loadSkills("me/a-spex");
  void store().loadSkills("me/b-spex");
  useAppStore.setState({ projects });
  expect(store().projectSkills).toEqual({ "me/b-spex": held });
  await asked[0]!.answer([folder("late")]);
  expect(store().projectSkills).toEqual({ "me/b-spex": held });
  await asked[1]!.answer([folder("b")]);
  expect(store().projectSkills).toEqual({ "me/b-spex": { folders: [folder("b")] } });
  // The further read asked for of the earlier pairing is not made.
  expect(asked).toHaveLength(2);
  // Asked again, a project that is gone is read no more; one that stands
  // is, for its folder now.
  void store().loadSkills("me/a-spex");
  expect(asked).toHaveLength(projects.length + 1);
  for (const ask of asked.slice(2)) await ask.answer([folder("now")]);
  expect(store().projectSkills["me/a-spex"]).toEqual(projects.length === 2 ? { folders: [folder("now")] } : undefined);
});

test("a language change asks nothing of a removed project's list", async () => {
  await Promise.all([store().loadSkills("me/a-spex"), asked[0]!.answer([])]);
  useAppStore.setState({ projects: [] });
  asked = [];
  deliverServerMessageForTests({ type: "language.state", language: "zh" });
  await flush();
  expect(asked).toEqual([]);
  deliverServerMessageForTests({ type: "language.state", language: null });
  await flush();
});

test("a reply still under way when the connection is replaced is dropped, and what was held goes as the next one opens", async () => {
  const { coreUrl } = store();
  const sockets: { listeners: Record<string, (event: object) => void> }[] = [];
  vi.stubGlobal("WebSocket", class {
    listeners: Record<string, (event: object) => void> = {};
    constructor() { sockets.push(this); }
    addEventListener(name: string, listener: (event: object) => void): void { this.listeners[name] = listener; }
    send(): void {}
    close(): void {}
  });
  try {
    const held = { folders: [folder("held")] };
    useAppStore.setState({ userSkills: held, projectSkills: { "me/a-spex": held } });
    void store().loadSkills();
    void store().loadSkills("me/a-spex");
    store().connect("ws://127.0.0.1:9/");
    for (const ask of [...asked]) await ask.answer([folder("late")]);
    expect(asked).toHaveLength(2);
    expect(store()).toMatchObject({ userSkills: held, projectSkills: { "me/a-spex": held } });
    sockets.at(-1)!.listeners["message"]!({ data: JSON.stringify({ type: "hello", protocolVersion: PROTOCOL_VERSION, coreVersion: "0", capabilities: [] }) });
    expect(store()).toMatchObject({ connection: "open", userSkills: undefined, projectSkills: {} });
  } finally {
    vi.unstubAllGlobals();
    injectClient();
    await flush();
    useAppStore.setState({ coreUrl, refreshError: undefined });
  }
});

test("a change of the language reads again what is held, and once more after what is under way", async () => {
  useAppStore.setState({ projectSkills: { "me/a-spex": { folders: [] } } });
  // Begun before the change, its inventory not held yet.
  void store().loadSkills();
  deliverServerMessageForTests({ type: "language.state", language: "zh" });
  await flush();
  expect(asked.map(({ projectId }) => projectId)).toEqual([undefined, "me/a-spex"]);
  await asked[0]!.answer([]);
  expect(asked.map(({ projectId }) => projectId)).toEqual([undefined, "me/a-spex", undefined]);
  await asked[1]!.answer([]);
  await asked[2]!.answer([]);
  expect(asked).toHaveLength(3);
  deliverServerMessageForTests({ type: "language.state", language: null });
  await flush();
  for (const ask of asked.slice(3)) await ask.answer([]);
});

test.each(["overtaken", "refused"] as const)("a change of the language reads the skill folders again though the page's read of the sessions is %s", async (ending) => {
  const { coreUrl } = store();
  let settle!: { resolve(sessions: unknown[]): void; reject(cause: Error): void };
  sessions = () => new Promise((resolve, reject) => { settle = { resolve, reject }; });
  useAppStore.setState({ userSkills: { folders: [folder("a")] }, projectSkills: { "me/a-spex": { folders: [] } } });
  deliverServerMessageForTests({ type: "language.state", language: "zh" });
  await flush();
  if (ending === "refused") settle.reject(new Error("the sessions could not be listed"));
  else {
    // A dial of the core: what was being read of the sessions before it
    // no longer counts.
    vi.stubGlobal("WebSocket", class { addEventListener(): void {} close(): void {} });
    store().connect("ws://127.0.0.1:9/");
    vi.unstubAllGlobals();
    injectClient();
    settle.resolve([]);
  }
  await flush();
  expect(asked.map(({ projectId }) => projectId)).toEqual([undefined, "me/a-spex"]);
  for (const ask of [...asked]) await ask.answer([folder("b")]);
  // The dial drops what the connection before it was asked; the page
  // reads again as the next one opens.
  expect(store().userSkills).toEqual({ folders: [folder(ending === "refused" ? "b" : "a")] });
  // Back to no choice, for the tests after.
  sessions = () => Promise.resolve([]);
  useAppStore.setState({ connection: "open", coreUrl });
  asked = [];
  deliverServerMessageForTests({ type: "language.state", language: null });
  await flush();
  for (const ask of [...asked]) await ask.answer([]);
});
