// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The records state as the core sends it (space-30, DR-275), for any
// test that needs the global records, projects or the repository.

import type { RecordsState, RepositoryState } from "@sublang/spex-core/protocol";

/** The records repository, connected and read a while ago. */
export function connectedTo(over: Partial<NonNullable<RecordsState["repository"]>> = {}): NonNullable<RecordsState["repository"]> {
  return { url: "git@git.example:jane/records.git", host: "git.example", check: { phase: "idle" }, checkedAt: 1, ...over };
}

/** An empty home with no records repository. */
export function recordsState(over: Partial<RecordsState> = {}): RecordsState {
  return {
    home: "/home/.spex",
    git: { ok: true, version: "2.50" },
    repository: null,
    repositories: [],
    elsewhere: [],
    diagnostics: [],
    issues: 0,
    ...over,
  };
}

/** A row on this computer only, unless a test says otherwise. */
export function repositoryRow(key: string, over: Partial<RepositoryState> = {}): RepositoryState {
  return {
    key,
    name: key.split("/").pop() ?? key,
    own: false,
    code: null,
    codeKind: "none",
    folder: null,
    branch: null,
    suggestedBranch: null,
    mergePending: false,
    ahead: null,
    behind: null,
    checkedAt: null,
    local: [],
    incoming: [],
    conflicts: [],
    tooLarge: [],
    lastSync: null,
    sync: { phase: "idle" },
    ...over,
  };
}
