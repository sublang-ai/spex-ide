// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Fixtures for the Records surface: a home with its records repository,
// projects in every state, Sync and Explore data, and a mocked protocol
// client that records the commands the surface sends.

import { vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type {
  RecordsConflict,
  RecordsEntry,
  RecordsReadResult,
  RecordsState,
  RecordsUnit,
  RepositoryState,
} from "@sublang/spex-core/protocol";

import { RecordsSurface } from "../components/RecordsSurface.js";
import { deliverServerMessageForTests, setClientForTests, useAppStore } from "../state/store.js";
import { connectedTo, recordsState, repositoryRow } from "./records-state.js";

export { connectedTo } from "./records-state.js";

export const NOW = Date.now();
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const HOME = "/Users/jane/.spex";
/** The project the tests open, by its clone's key: one made before the
 * records had a repository of their own keeps its folder. */
export const KEY = "@spex.example/jane/academy-spex";
/** The global records. */
export const OWN = "jane/jane-spex";
export const CLONE = `${HOME}/workspace/${KEY}`;

export const INTENT_ID = "0b6f7c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";

export const SESSION_UNIT: RecordsUnit = {
  unit: "sessions/s1",
  kind: "session",
  label: "Fix the login redirect",
  detail: "12 turns",
  change: "updated",
  sessionId: "s1",
  paths: ["sessions/s1.json", "sessions/s1.records.jsonl"],
  diff: false,
};
export const DELETED_SESSION: RecordsUnit = {
  ...SESSION_UNIT,
  unit: "sessions/s9",
  label: "An old thread",
  change: "deleted",
  sessionId: "s9",
  paths: ["sessions/s9.json", "sessions/s9.records.jsonl"],
};
export const INTENT_UNIT: RecordsUnit = {
  unit: `intents/${INTENT_ID}`,
  kind: "intent",
  label: "Tighten the expiry tests",
  change: "new",
  intentId: INTENT_ID,
  paths: [`intents/${INTENT_ID}.json`],
  diff: false,
};
export const AUTHORING_UNIT: RecordsUnit = {
  unit: "authoring/triage",
  kind: "authoring",
  label: "Triage incoming issues",
  detail: "4 turns",
  change: "updated",
  paths: ["authoring/triage.json", "authoring/triage.records.jsonl"],
  diff: false,
};
export const ENVIRONMENT_UNIT: RecordsUnit = {
  unit: "environment",
  kind: "environment",
  label: "Spec packages changed",
  change: "updated",
  paths: ["spex.yaml", "spex.lock"],
  diff: true,
};
export const SETTINGS_UNIT: RecordsUnit = {
  unit: "config/playbook.config.yaml",
  kind: "settings",
  label: "Settings changed",
  change: "updated",
  paths: ["config/playbook.config.yaml"],
  diff: true,
};
export const CODE_UNIT: RecordsUnit = {
  unit: "project.json",
  kind: "code",
  label: "Code remote changed",
  change: "updated",
  paths: ["project.json"],
  diff: true,
};
export const RULES_UNIT: RecordsUnit = {
  unit: ".gitignore",
  kind: "rules",
  label: "Sync rules updated",
  change: "updated",
  paths: [".gitignore"],
  diff: true,
};
export const OTHER_UNIT: RecordsUnit = {
  unit: "notes.txt",
  kind: "other",
  label: "notes.txt",
  change: "new",
  paths: ["notes.txt"],
  diff: true,
};
export const INCOMING_SESSION: RecordsUnit = {
  ...SESSION_UNIT,
  unit: "sessions/s2",
  label: "Draft the release notes",
  detail: "9 turns",
  sessionId: "s2",
  paths: ["sessions/s2.json", "sessions/s2.records.jsonl"],
};
export const INCOMING_INTENT: RecordsUnit = {
  ...INTENT_UNIT,
  unit: "intents/1c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5",
  intentId: "1c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5",
  label: "Ship the docs",
  paths: ["intents/1c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5.json"],
};

/** The pending merge the core folds into the diagnostics (space-1). */
export const MERGE_DIAGNOSTIC = {
  file: `workspace/${KEY}/.git/MERGE_HEAD`,
  reason: "a Git merge is pending; finish or abort it in a terminal before syncing",
  blocking: false,
};

export const CONFLICTS: RecordsConflict[] = [
  {
    unit: SESSION_UNIT,
    mine: { change: "updated", at: NOW - 2 * HOUR, detail: "12 turns", diff: false },
    remote: { change: "updated", at: NOW - 5 * HOUR, detail: "9 turns", diff: false },
  },
  {
    unit: SETTINGS_UNIT,
    mine: { change: "updated", at: NOW - 24 * HOUR, diff: true },
    remote: { change: "updated", at: NOW - 3 * HOUR, diff: true },
  },
];

/** The project's records, synced with its branch and unchanged since,
 * unless a test says otherwise. */
export function repo(over: Partial<RepositoryState> = {}): RepositoryState {
  return repositoryRow(KEY, {
    name: "academy",
    code: "Code: github.com",
    codeKind: "remote",
    folder: "/Users/jane/code/academy",
    branch: "project/academy",
    ahead: 0,
    behind: 0,
    checkedAt: NOW - 5 * MIN,
    ...over,
  });
}

/** The project before its first sync. */
export function localRepo(over: Partial<RepositoryState> = {}): RepositoryState {
  return repo({ branch: null, suggestedBranch: "project/academy", ahead: null, behind: null, checkedAt: null, ...over });
}

/** The global records, synced. */
export function ownRepo(over: Partial<RepositoryState> = {}): RepositoryState {
  return repositoryRow(OWN, { own: true, branch: "spex", lastSync: { at: NOW - 3 * HOUR, sent: 1, received: 0 }, ...over });
}

/** A home with its records repository connected and the given projects. */
export function base(over: Partial<RecordsState> = {}, repos: RepositoryState[] = [repo()]): RecordsState {
  return recordsState({
    home: HOME,
    repository: connectedTo({ checkedAt: NOW - MIN }),
    repositories: [ownRepo(), ...repos],
    issues: over.diagnostics?.filter((entry) => !entry.repair?.declined).length ?? 0,
    ...over,
  });
}

/** The same home before a records repository is connected. */
export function notConnected(over: Partial<RecordsState> = {}, repos: RepositoryState[] = [localRepo()]): RecordsState {
  return base({ repository: null, repositories: [ownRepo({ branch: null, lastSync: null }), ...repos], ...over });
}

export function repoState(over: Partial<RepositoryState> = {}, home: Partial<RecordsState> = {}): RecordsState {
  return base(home, [
    repo({
      local: [OTHER_UNIT, SETTINGS_UNIT, SESSION_UNIT, RULES_UNIT, INTENT_UNIT, CODE_UNIT, ENVIRONMENT_UNIT, AUTHORING_UNIT, DELETED_SESSION],
      incoming: [INCOMING_SESSION, INCOMING_INTENT],
      lastSync: { at: NOW - 2 * HOUR, sent: 3, received: 1 },
      ...over,
    }),
  ]);
}

/** The phases tests share. */
export const RUNNING = { phase: "running", op: "sync", step: "push", since: NOW, cancelable: true, quiet: false } as const;
export const CHOICES = { phase: "choices", savedCommit: null } as const;
export const REFUSED = {
  phase: "stopped", op: "sync", step: "push", cause: "reauth", retry: true,
  message: "Git couldn't sign in to git.example",
  guidance: "Set up Git's sign-in for git.example, then retry.",
  command: "git ls-remote git@git.example:jane/records.git",
} as const;

const owner = (sessionId: string, title: string) => ({ sessionId, title });

export const TREE: Record<string, RecordsEntry[]> = {
  "": [
    { name: "sessions", path: "sessions", kind: "dir", family: "Not a Spex folder", sync: "shared", count: 4, preview: "none" },
    { name: "intents", path: "intents", kind: "dir", family: "Not a Spex folder", sync: "pending", count: 0, preview: "none" },
    { name: "packages", path: "packages", kind: "dir", family: "installed spec packages", sync: "local", count: 1, preview: "none" },
    { name: "spex.yaml", path: "spex.yaml", kind: "file", family: "spec package requests", sync: "local", size: 512, preview: "text" },
    { name: "project.json", path: "project.json", kind: "file", family: "code remote", sync: "shared", size: 4200, preview: "text" },
    { name: "README.md", path: "README.md", kind: "file", family: "Not a Spex file", sync: "pending", size: 300, preview: "text" },
    { name: "notes.bin", path: "notes.bin", kind: "file", family: "Not a Spex file", sync: "pending", size: 9000, preview: "binary" },
    { name: ".git", path: ".git", kind: "git", family: "Git data", sync: "git", preview: "none" },
  ],
  sessions: [
    { name: "s1.json", path: "sessions/s1.json", kind: "file", family: "session manifest", sync: "shared", size: 4100, owner: owner("s1", "Fix the login redirect"), preview: "text" },
    { name: "s1.records.jsonl", path: "sessions/s1.records.jsonl", kind: "file", family: "session records", sync: "shared", size: 310_000, owner: owner("s1", "Fix the login redirect"), preview: "text" },
    { name: "s1.hints.json", path: "sessions/s1.hints.json", kind: "file", family: "provider hints", sync: "local", size: 100, owner: owner("s1", "Fix the login redirect"), preview: "withheld" },
    { name: "s1.chunks", path: "sessions/s1.chunks", kind: "dir", family: "session chunks", sync: "shared", count: 1, owner: owner("s1", "Fix the login redirect"), preview: "none" },
    { name: "s2.json", path: "sessions/s2.json", kind: "file", family: "session manifest", sync: "pending", size: 900, owner: owner("s2", "Draft the release notes"), preview: "text" },
  ],
  "sessions/s1.chunks": [
    { name: "a".repeat(64), path: `sessions/s1.chunks/${"a".repeat(64)}`, kind: "file", family: "session chunks", sync: "shared", size: 128, owner: owner("s1", "Fix the login redirect"), preview: "binary" },
  ],
};

export const READS: Record<string, RecordsReadResult> = {
  "project.json": { kind: "text", text: '{"format":1,"remote":"git@github.com:jane/academy.git"}', lines: 1, truncated: false },
  "sessions/s1.records.jsonl": {
    kind: "text",
    text: '{"type":"turn_started"}\n{"type":"player_prompt"}\n{"type":"turn_finished"}\n',
    lines: 3,
    truncated: false,
  },
  "sessions/s1.json": { kind: "text", text: '{"kind":"captain-session"}', lines: 1, truncated: false },
  "README.md": { kind: "text", text: "# Hello\n\nSome *text*", lines: 3, truncated: false },
  "spex.yaml": { kind: "text", text: "packages: {}", lines: 2000, truncated: true },
  // A read the core withheld, its reason composed in the home's
  // language (localization-11): the kind is what the page reads.
  "sessions/s2.json": { kind: "withheld", reason: "可能包含提供方令牌——不予显示" },
};

/** What `records.get` answers: the tests set it, and a handler may move
 * it as the core would. */
export const home: { current: RecordsState } = { current: base() };

export const commandMock = vi.fn();

/** The fields of every call of one command, in order. */
export function calls(type: string): Record<string, unknown>[] {
  return commandMock.mock.calls
    .filter(([name]) => name === type)
    .map(([, fields]) => fields as Record<string, unknown>);
}

/** The core's answers to every command the surface sends. */
export async function answer(type: string, fields: Record<string, unknown> = {}): Promise<unknown> {
  switch (type) {
    case "records.get":
    case "records.repair.decline":
    case "records.disconnect":
    case "records.stop":
      return home.current;
    case "records.connect":
      return { status: "connected" };
    case "records.refresh":
    case "records.sync":
    case "records.syncAll":
    case "records.open":
      return { accepted: true };
    case "records.cancel":
      return { stopped: true };
    case "records.diff":
      return {
        patch: `--- a/${fields.path}\n+++ b/${fields.path}\n@@ -1 +1 @@\n-old: 1\n+new: 2\n`,
        truncated: false,
      };
    case "records.tree":
      return { path: (fields.path as string | undefined) ?? "", entries: TREE[(fields.path as string | undefined) ?? ""] ?? [] };
    case "records.read":
      return READS[fields.path as string] ?? { kind: "text", text: "x", lines: 1, truncated: false };
    default:
      return {};
  }
}

/** Before each test: the mocked client, the store's records
 * cleared, no clipboard and no native bridge. */
export function installClient(): void {
  commandMock.mockReset();
  commandMock.mockImplementation(answer);
  setClientForTests({ command: commandMock, subscribe: vi.fn(async () => null) } as never);
  useAppStore.setState({
    connection: "open",
    records: undefined,
    recordsError: undefined,
    recordsChangeSeq: 0,
    recordsPrivacyCollapsed: true,
    recordsSplit: 40,
    sessions: [],
    views: {},
    projects: [],
  } as never);
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  delete (window as { spexNative?: unknown }).spexNative;
}

/** Render the surface over a home; unless told otherwise, open the
 * tested repository's row, which brings its tabs beneath the list. */
export async function renderRecords(state: RecordsState, options: { open?: boolean } = {}) {
  home.current = state;
  const onOpenSession = vi.fn<(sessionId: string) => void>();
  const onOpenProject = vi.fn<(projectId: string) => void>();
  const view = render(<RecordsSurface onOpenSession={onOpenSession} onOpenProject={onOpenProject} />);
  await screen.findByTestId(state.git.ok ? "records-projects" : "records-no-git");
  if (options.open !== false && state.git.ok) {
    fireEvent.click(screen.getByTestId(`records-repo-${KEY}`));
    await screen.findByTestId("records-repository");
  }
  return { onOpenSession, onOpenProject, view };
}

/** The core's broadcast of a new state (space-29). */
export function deliver(state: RecordsState): void {
  home.current = state;
  act(() => deliverServerMessageForTests({ type: "records.state", state }));
}

/** The surface's polite live region. */
export const live = (): string => screen.getByTestId("records-live").textContent ?? "";

/** Words the surface never shows (space-27): Git's own for a sync's
 * sides. */
export const GIT_WORDS = /\b(ours|theirs|HEAD|origin\/main|origin\/spex|MERGE_HEAD)\b/;
/** "remote" says only what space-7 and space-23 name it for: the
 * code's remote, never the host's things. */
export function strayRemote(text: string): boolean {
  return /\bremote\b/i.test(text.replace(/code remote|code not on a remote/gi, ""));
}
