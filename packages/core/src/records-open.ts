// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Opening a project another computer sent to the records repository
// (DR-275): its one branch is fetched and validated in a private folder
// beside its place, then moved there whole. A crash or a stop leaves
// nothing under the name a clone would take, and nothing standing is
// ever written over.

import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { discardTree, readJsonFile, StorageFormatError } from "@sublang/spex/files";
import { parseProjectFile } from "./app-storage.js";
import { parseStoredDraft } from "./drafts.js";
import { i18n } from "./i18n.js";
import type { RecordsPhase, RepositoryState } from "./protocol.js";
import { failureSummary, RECORDS_REF, RecordsGit } from "./records-git.js";
import { BRANCH_KEY, fetchBranch, namedRemote, PROJECT_BRANCHES, RecordsStopped, retryGuidance, type RecordsHost } from "./records-sync.js";
import { EMPTY_TREE, planStorageUnits, readStorageTree, SPEX_BRANCH, storageUnitName, validateStorageSnapshot } from "./storage-git.js";

const STAGE = ".open-";

/** Remove what openings cut short by a crash left. The caller holds the
 * home, so none runs. */
export function discardStages(ownFolder: string): void {
  let names: string[];
  try { names = readdirSync(ownFolder); } catch { return; }
  for (const name of names) if (name.startsWith(STAGE)) discardTree(join(ownFolder, name), "an interrupted opening's private folder");
}

/** The conversations, intents and authoring sessions a clone's folder
 * holds, each by the identity it keeps wherever it is. */
export function recordsIn(dir: string): Set<string> {
  const records = new Set<string>();
  for (const folder of ["sessions", "intents", "authoring"]) {
    let names: string[];
    try { names = readdirSync(join(dir, folder)); } catch { continue; }
    for (const name of names) {
      const path = `${folder}/${name}`;
      if (folder !== "authoring") {
        const unit = storageUnitName(path);
        if (unit !== path) records.add(unit);
      } else if (name.endsWith(".json")) {
        // Its id is a name two projects may each use; its instance is not.
        try { records.add(parseStoredDraft(readJsonFile(join(dir, path)), path).instance); } catch { /* unread, it names nothing */ }
      }
    }
  }
  return records;
}

/** One project being opened, or stopped on the way: a row of its own
 * until its clone stands. */
export class ProjectOpening {
  private progress: RecordsPhase = { phase: "running", op: "open", step: "check", since: Date.now(), cancelable: false, quiet: false };
  private git?: RecordsGit;
  private canceled = false;
  /** Settles once the opening ends, its code aside. */
  done: Promise<void> = Promise.resolve();

  constructor(private readonly host: RecordsHost, readonly branch: string, public key: string, private readonly announce: () => Promise<void>) {}

  get name(): string { return this.branch.slice(PROJECT_BRANCHES.length); }
  running(): boolean { return this.progress.phase === "running"; }

  /** Stop the transfer; false once nothing is left to stop. */
  cancel(): boolean {
    if (!this.running()) return false;
    this.canceled = true;
    this.git?.cancel();
    return true;
  }

  row(): RepositoryState {
    return {
      key: this.key, name: this.name, own: false, code: null, folder: null,
      branch: this.branch, suggestedBranch: null, mergePending: false, ahead: null, behind: null, checkedAt: null,
      local: [], incoming: [], conflicts: [], tooLarge: [], lastSync: null, sync: this.progress,
    };
  }

  /** Fetch the branch and hand its clone to `place`, which moves it to a
   * free name in the same turn and answers where. How many units it
   * holds; undefined where the opening stopped, its row saying why. */
  async run(url: string, place: (dir: string) => void): Promise<number | undefined> {
    const parent = dirname(this.host.store.home.clonePath(this.key));
    let stage: string | undefined;
    try {
      mkdirSync(parent, { recursive: true, mode: 0o700 });
      stage = mkdtempSync(join(parent, STAGE));
      const dir = join(stage, "clone");
      mkdirSync(dir, { mode: 0o700 });
      this.git = new RecordsGit(dir, this.host.env, {
        ...(this.host.transportTimeoutMs !== undefined ? { transportTimeoutMs: this.host.transportTimeoutMs } : {}),
        // Sessions are private: the clone is written for this user alone.
        ownerOnly: true,
        onTransport: () => this.offerStop(),
      });
      const git = this.git;
      await this.host.beforeStep?.({ op: "open", step: "check", repository: this.key });
      await git.ok(["init", "-q"]);
      await git.ok(["symbolic-ref", "HEAD", `refs/heads/${SPEX_BRANCH}`]);
      this.leaveIfCanceled();
      await fetchBranch(git, dir, url, this.branch, namedRemote(url), ["ls-remote", url]);
      await git.ok(["update-ref", `refs/heads/${SPEX_BRANCH}`, RECORDS_REF]);
      await git.ok(["config", "--local", BRANCH_KEY, this.branch]);
      await git.ok(["reset", "-q", "--hard"]);
      await this.validate(dir);
      await this.host.beforeStep?.({ op: "open", step: "check", repository: this.key, at: "publish" });
      this.leaveIfCanceled();
      const units = planStorageUnits({ ours: readStorageTree(dir, SPEX_BRANCH), theirs: new Map(), base: readStorageTree(dir, EMPTY_TREE) }).length;
      place(dir);
      return units;
    } catch (error) {
      const stopped = error instanceof RecordsStopped ? error.failure : {
        cause: "git" as const, message: failureSummary(error instanceof Error ? error.message : String(error)), guidance: retryGuidance(), retry: true,
      };
      this.progress = { phase: "stopped", op: "open", step: "check", ...stopped };
      return undefined;
    } finally {
      this.git = undefined;
      if (stage) discardTree(stage, "an opening's private folder");
    }
  }

  /** A branch is a project's records or it is not opened: any other
   * content a repository holds under such a name stays there. */
  private async validate(dir: string): Promise<void> {
    const file = join(dir, "project.json");
    try {
      parseProjectFile(readJsonFile(file), file);
      await validateStorageSnapshot(dir, SPEX_BRANCH, { own: false, libraryDir: this.host.libraryDir });
    } catch (error) {
      throw new RecordsStopped("check", {
        cause: "validation",
        message: i18n._({
          id: "{branch} holds no project records Spex can read: {reason}",
          values: { branch: this.branch, reason: error instanceof StorageFormatError ? `${error.file.replace(`${dir}/`, "")}: ${error.reason}` : failureSummary(error instanceof Error ? error.message : String(error)) },
          comment: "Opening a project stopped: the branch of the records repository holds something else, or damaged records; {branch} is the Git branch, {reason} names the file and what is wrong with it",
        }),
        guidance: i18n._({
          id: "Sync the project again on the computer that sent it, or update Spex here, then Retry.",
          comment: "Guidance where a project's records at the records repository could not be read",
        }),
        retry: true,
      });
    }
  }

  private offerStop(): void {
    if (this.progress.phase !== "running" || this.progress.cancelable) return;
    this.progress = { ...this.progress, cancelable: true };
    void this.announce().catch((error: unknown) => { console.error(`spex: records state failed: ${error instanceof Error ? error.message : String(error)}`); });
  }

  private leaveIfCanceled(): void {
    if (!this.canceled) return;
    throw new RecordsStopped("check", {
      cause: "stopped",
      message: i18n._({
        id: "Opening {name} was stopped",
        values: { name: this.name },
        comment: "A stopped opening's message: the reader stopped a project of the records repository from being opened here; {name} is the project's name there",
      }),
      guidance: i18n._({
        id: "Nothing was kept on this computer — Retry to open it",
        comment: "Guidance after the reader stopped opening a project",
      }),
      retry: true,
    });
  }
}

