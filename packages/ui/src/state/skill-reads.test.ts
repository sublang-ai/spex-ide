// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The store reads an inventory of the agents' skill folders at most once
// at a time (settings-76, playbook-library-135): whatever asks during a
// read, one more read follows it.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SkillFolderInfo } from "@sublang/spex-core/protocol";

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
const folder = (path: string): SkillFolderInfo => ({ scope: "user", path, agents: ["claude"], skills: [] });

const injectClient = (): void =>
  setClientForTests({
    command: (type: string, params: { projectId?: string }) => {
      // What else a language change reads again is not this test's.
      if (type === "session.list") return sessions();
      if (type !== "skills.get") return Promise.resolve(type === "project.list" ? [] : {});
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
  useAppStore.setState({ connection: "open", userSkills: undefined, projectSkills: {} });
});

afterEach(() => {
  setClientForTests(undefined);
  useAppStore.setState({ connection: "closed", userSkills: undefined, projectSkills: {} });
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
  expect(store().userSkills).toEqual({ folders: [folder("b")] });
  // Back to no choice, for the tests after.
  sessions = () => Promise.resolve([]);
  useAppStore.setState({ connection: "open", coreUrl });
  asked = [];
  deliverServerMessageForTests({ type: "language.state", language: null });
  await flush();
  for (const ask of [...asked]) await ask.answer([]);
});
