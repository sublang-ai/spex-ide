// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A three-way unit plan as the reader sees it (space-7, space-33,
// space-34): each unit that would leave, arrive or needs a choice, with
// its human label, read from the revisions the plan compares.

import { statSync } from "node:fs";
import { join } from "node:path";

import { sha256 } from "@sublang/spex/files";
import { i18n } from "./i18n.js";
import type { RecordsChange, RecordsConflict, RecordsSide, RecordsUnit } from "./protocol.js";
import { failureSummary, type RecordsGit } from "./records-git.js";
import { authoringTitle, deletedDetail, intentFileTitle, recordsUnitKind, sessionFiles, sessionSummary, SUMMARIES_KEPT, turnCount, unitOrder, type SessionChangeSummary } from "./records-units.js";
import type { StorageMergeUnit, StorageTree, StorageTrees } from "./storage-git.js";

/** What a plan compares; `ours` is null where mine is the working tree. */
export interface PlanRevisions { ours: string | null; theirs: string; base: string }
export interface Lists { local: RecordsUnit[]; incoming: RecordsUnit[]; conflicts: RecordsConflict[] }

function timeSeconds(text: string): number | undefined {
  const value = Number.parseInt(text.trim(), 10);
  return Number.isFinite(value) && value > 0 ? value * 1000 : undefined;
}

interface Context {
  trees: StorageTrees;
  revs: PlanRevisions;
  blob: (oid: string | undefined) => Promise<Buffer | undefined>;
  summary: (unit: StorageMergeUnit, tree: StorageTree) => Promise<SessionChangeSummary>;
}

/** Reads one clone's plans, keeping each session side's summary. */
export class PlanReader {
  /** Session sides' summaries by the blob ids of their files, the most
   * recently used last (space-33). */
  private readonly summaries = new Map<string, Promise<SessionChangeSummary>>();

  constructor(private readonly dir: string, private readonly git: RecordsGit) {}

  private async blob(oid: string): Promise<Buffer> {
    const run = await this.git.run(["cat-file", "blob", oid]);
    if (run.code !== 0) throw new Error(`git cat-file ${oid} failed: ${failureSummary(run.stderr)}`);
    return run.stdout;
  }

  /** Many blobs through one `cat-file --batch`, never a child per blob
   * (space-32). */
  private async blobs(oids: readonly string[]): Promise<Map<string, Buffer>> {
    const wanted = [...new Set(oids)];
    const read = new Map<string, Buffer>();
    if (wanted.length === 0) return read;
    const run = await this.git.run(["cat-file", "--batch"], { input: `${wanted.join("\n")}\n` });
    if (run.code !== 0) throw new Error(`git cat-file --batch failed: ${failureSummary(run.stderr)}`);
    // Each object answers `<oid> <type> <size>\n<bytes>\n`, in the order asked.
    const out = run.stdout;
    let at = 0;
    for (const oid of wanted) {
      const end = out.indexOf(0x0a, at);
      const header = (end < 0 ? out.subarray(at) : out.subarray(at, end)).toString("utf8").split(" ");
      const size = Number(header[2]);
      if (end < 0 || header[0] !== oid || header[1] !== "blob" || !Number.isSafeInteger(size) || end + 1 + size > out.length) {
        throw new Error(`git cat-file ${oid} failed: ${header.join(" ") || "no answer"}`);
      }
      read.set(oid, out.subarray(end + 1, end + 1 + size));
      at = end + 1 + size + 1;
    }
    return read;
  }

  /** A session side's summary, kept by the blob ids of its files so an
   * unchanged side is not read again (space-33). A failed one is not
   * kept, and the least recently used leave beyond the bound. */
  private summaryOf(unit: StorageMergeUnit, tree: StorageTree): Promise<SessionChangeSummary> {
    let files: [string, string][];
    try { files = sessionFiles(unit, tree); }
    catch (error) { return Promise.reject(error); }
    const key = sha256(files.map(([file, oid]) => `${file}\0${oid}`).join("\n"));
    let pending = this.summaries.get(key);
    if (pending) this.summaries.delete(key);
    else {
      pending = sessionSummary(unit, files, (oids) => this.blobs(oids));
      const kept = pending;
      kept.catch(() => { if (this.summaries.get(key) === kept) this.summaries.delete(key); });
    }
    this.summaries.set(key, pending);
    while (this.summaries.size > SUMMARIES_KEPT) this.summaries.delete(this.summaries.keys().next().value!);
    return pending;
  }

  async describe(units: StorageMergeUnit[], trees: StorageTrees, revs: PlanRevisions): Promise<Lists> {
    const blobs = new Map<string, Promise<Buffer>>();
    const blob = (oid: string | undefined): Promise<Buffer | undefined> => {
      if (oid === undefined) return Promise.resolve(undefined);
      let pending = blobs.get(oid);
      if (!pending) { pending = this.blob(oid); blobs.set(oid, pending); }
      return pending;
    };
    const summaries = new Map<StorageTree, Map<string, Promise<SessionChangeSummary>>>();
    const summary = (unit: StorageMergeUnit, tree: StorageTree): Promise<SessionChangeSummary> => {
      let byUnit = summaries.get(tree);
      if (!byUnit) { byUnit = new Map(); summaries.set(tree, byUnit); }
      let pending = byUnit.get(unit.name);
      if (!pending) { pending = this.summaryOf(unit, tree); byUnit.set(unit.name, pending); }
      return pending;
    };
    const context = { trees, revs, blob, summary };
    const local: RecordsUnit[] = [];
    const incoming: RecordsUnit[] = [];
    const conflicts: RecordsConflict[] = [];
    for (const unit of units) {
      const agreed = unit.paths.every((p) => trees.ours.get(p) === trees.theirs.get(p));
      if (agreed) continue;
      if (unit.choice === "conflict") {
        const described = await this.describeUnit(unit, unit.paths.some((p) => trees.ours.has(p)) ? "ours" : "theirs", context);
        conflicts.push({ unit: described, mine: await this.describeSide(unit, "ours", context), remote: await this.describeSide(unit, "theirs", context) });
      } else if (unit.changed.ours && !unit.changed.theirs) local.push(await this.describeUnit(unit, "ours", context));
      else if (unit.changed.theirs && !unit.changed.ours) incoming.push(await this.describeUnit(unit, "theirs", context));
    }
    local.sort(unitOrder);
    incoming.sort(unitOrder);
    conflicts.sort((a, b) => unitOrder(a.unit, b.unit));
    return { local, incoming, conflicts };
  }

  private changeOf(unit: StorageMergeUnit, side: "ours" | "theirs", trees: StorageTrees): RecordsChange {
    const inBase = unit.paths.some((p) => trees.base.has(p));
    const inSide = unit.paths.some((p) => trees[side].has(p));
    return !inBase && inSide ? "new" : inBase && !inSide ? "deleted" : "updated";
  }

  private async describeUnit(
    unit: StorageMergeUnit,
    side: "ours" | "theirs",
    context: Context,
  ): Promise<RecordsUnit> {
    const { trees, blob } = context;
    const kind = recordsUnitKind(unit.name);
    const change = this.changeOf(unit, side, trees);
    // A deleted unit is named from the ancestor's bytes: the side has none.
    const source: StorageTree = change === "deleted" ? trees.base : trees[side];
    const common = { unit: unit.name, kind, change, paths: unit.paths };
    switch (kind) {
      case "session": {
        const id = unit.name.slice("sessions/".length);
        const summary = await context.summary(unit, source);
        const untitled = i18n._({ id: "untitled session", comment: "A session unit's label where the session carries no title" });
        return { ...common, label: summary.title ?? untitled, detail: turnCount(summary.turns), sessionId: id, diff: false };
      }
      case "intent": {
        const id = unit.name.slice("intents/".length);
        const title = intentFileTitle(await blob(source.get(`${unit.name}.json`)));
        return { ...common, label: title ?? id.slice(0, 8), intentId: id, diff: false };
      }
      case "authoring": {
        const title = authoringTitle(await blob(source.get(`${unit.name}.json`)));
        return { ...common, label: title ?? i18n._({ id: "untitled authoring session", comment: "An authoring session unit's label where it carries no first message" }), diff: false };
      }
      case "environment": {
        const changed = unit.paths.filter((p) => trees[side].get(p) !== trees.base.get(p));
        return { ...common, label: i18n._({ id: "Spec packages changed", comment: "The environment unit's label: spex.yaml or spex.lock changed" }), detail: changed.join(", "), diff: true };
      }
      case "settings":
        return { ...common, label: i18n._({ id: "Settings changed", comment: "The settings unit's label" }), diff: true };
      case "code":
        return { ...common, label: i18n._({ id: "Code remote changed", comment: "The project file's unit label: the remote of the code changed" }), diff: true };
      case "rules":
        return { ...common, label: i18n._({ id: "Sync rules updated", comment: "The sync-rules unit's label" }), diff: true };
      default:
        return { ...common, label: unit.name, diff: true };
    }
  }

  private async describeSide(
    unit: StorageMergeUnit,
    side: "ours" | "theirs",
    context: Context,
  ): Promise<RecordsSide> {
    const { trees, revs } = context;
    const kind = recordsUnitKind(unit.name);
    const change = this.changeOf(unit, side, trees);
    if (change === "deleted") return { change, detail: deletedDetail(), diff: false };
    switch (kind) {
      case "session": {
        const summary = await context.summary(unit, trees[side]);
        return { change, ...(summary.at !== undefined ? { at: summary.at } : {}), detail: turnCount(summary.turns), diff: false };
      }
      case "intent":
      case "authoring": {
        const at = await this.changedAt(side === "ours" ? revs.ours : revs.theirs, unit.paths.filter((p) => trees[side].has(p)));
        return { change, ...(at !== undefined ? { at } : {}), diff: false };
      }
      default: {
        const at = await this.changedAt(side === "ours" ? revs.ours : revs.theirs, unit.paths.filter((p) => trees[side].has(p)));
        return { change, ...(at !== undefined ? { at } : {}), diff: true };
      }
    }
  }

  /** When a side's paths last changed: the working tree's newest mtime,
   * or the revision's last commit touching them. */
  private async changedAt(rev: string | null, paths: string[]): Promise<number | undefined> {
    if (paths.length === 0) return undefined;
    if (rev === null) {
      let newest: number | undefined;
      for (const p of paths) {
        try { newest = Math.max(newest ?? 0, statSync(join(this.dir, p)).mtimeMs); } catch { /* deleted meanwhile */ }
      }
      return newest === undefined ? undefined : Math.round(newest);
    }
    const run = await this.git.run(["log", "-1", "--format=%ct", rev, "--", ...paths]);
    return run.code === 0 ? timeSeconds(run.stdout.toString("utf8")) : undefined;
  }
}
