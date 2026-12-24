// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What a spex repository's units and files are called (space-7,
// space-33, space-34, space-35): the kind and family of a path, the
// labels and summaries read from a unit's bytes, and which units one set
// of trees holds that another does not (projects-9). Pure reads: nothing
// here runs Git or writes a clone.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { StorageFormatError, UUID } from "@sublang/spex/files";
import { parseStoredDraft } from "./drafts.js";
import { i18n } from "./i18n.js";
import type { RecordsUnit, RecordsUnitKind } from "./protocol.js";
import { APPLY_MARKER, specPackageFolders, storageUnitName, UPLOAD_STAGING, type StorageMergeUnit, type StorageTree } from "./storage-git.js";
import { foldTurnEvent } from "./stream-fold.js";

const KIND_ORDER: RecordsUnitKind[] = ["session", "intent", "authoring", "environment", "settings", "code", "rules", "other"];
/** An authoring session's id, as it names its files. */
const AUTHORING_ID = /^[a-z0-9][a-z0-9_-]*$/;

/** Units in the order a list shows them (space-7): by kind, then label. */
export const unitOrder = (a: RecordsUnit, b: RecordsUnit): number =>
  KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.label.localeCompare(b.label) || a.unit.localeCompare(b.unit);
/** A unit's kind, by its name (space-7, space-33). */
export function recordsUnitKind(name: string): RecordsUnitKind {
  if (/^sessions\/[0-9a-f-]{36}$/.test(name)) return "session";
  if (/^intents\/[0-9a-f-]{36}$/.test(name)) return "intent";
  if (/^authoring\/[a-z0-9][a-z0-9_-]*$/.test(name)) return "authoring";
  if (name === "environment") return "environment";
  if (name === "config/playbook.config.yaml") return "settings";
  if (name === "project.json") return "code";
  if (name === ".gitignore" || name === ".gitattributes") return "rules";
  return "other";
}

/** The catalog family of a clone path (space-35, storage-1). */
export function recordsFamily(rel: string, isDirectory: boolean): string {
  const parts = rel.split("/");
  const base = parts[parts.length - 1];
  if (parts[0] === ".git") return "Git data";
  if (rel === APPLY_MARKER) return "sync repair marker";
  if (parts.length === 1 && /^\.lock/.test(base)) return "lease";
  if (parts[0] === "sessions" && parts.length === 2 && /^\.[0-9a-f-]{36}\.lock/.test(base)) return "lease";
  if (rel !== "spex.lock" && /\.lock$|\.lock\./.test(base)) return "lease";
  if (/\.tmp$/.test(base)) return "temporary write";
  if (/\.bak(?:\.|$)|\.backup(?:\.|$)/.test(base)) return "config backup";
  // The originals Playbook's conversion keeps are session files an
  // earlier release wrote, never shared (DR-254).
  if (parts[0] === ".legacy-sessions") return "legacy session sidecar";
  if (parts[0] === "sessions") {
    if (parts.length === 1) return "session bundles";
    const assets = /^([0-9a-f-]{36})\.assets$/.exec(parts[1]);
    if (assets && UUID.test(assets[1])) return "session attachments";
    const replay = /^([0-9a-f-]{36})\.replay$/.exec(parts[1]);
    if (replay && UUID.test(replay[1])) return "session records";
    const blobs = /^([0-9a-f-]{36})\.blobs$/.exec(parts[1]);
    if (blobs && UUID.test(blobs[1])) return "session chunks";
    if (parts.length === 2) {
      const manifest = /^([0-9a-f-]{36})\.json$/.exec(base);
      if (manifest && UUID.test(manifest[1])) return "session manifest";
      const hints = /^([0-9a-f-]{36})\.hints\.json$/.exec(base);
      if (hints && UUID.test(hints[1])) return "provider hints";
      const sidecar = /^([0-9a-f-]{36})\.spex\.json$/.exec(base);
      if (sidecar && UUID.test(sidecar[1])) return "legacy session sidecar";
    }
  }
  if (parts[0] === "intents") {
    if (parts.length === 1) return "intents";
    const assets = /^([0-9a-f-]{36})\.assets$/.exec(parts[1]);
    if (assets && UUID.test(assets[1])) return "intent attachments";
    const intent = /^([0-9a-f-]{36})\.json$/.exec(base);
    if (parts.length === 2 && intent && UUID.test(intent[1])) return "intent";
  }
  if (parts[0] === "authoring") {
    if (parts.length === 1) return "authoring sessions";
    const assets = /^(.+)\.assets$/.exec(parts[1]);
    if (assets && AUTHORING_ID.test(assets[1])) return "authoring attachments";
    if (parts.length === 2) {
      const records = /^(.+)\.records\.jsonl$/.exec(base);
      if (records && AUTHORING_ID.test(records[1])) return "authoring records";
      const session = /^(.+)\.json$/.exec(base);
      if (session && AUTHORING_ID.test(session[1])) return "authoring session";
    }
  }
  if (rel === "spex.yaml") return "spec package requests";
  if (rel === "spex.lock") return "spec package lock";
  if (parts[0] === ".spex" || parts[0] === "packages") return "installed spec packages";
  if (parts[0] === "skills") return "exported skills";
  if (parts[0] === UPLOAD_STAGING) return "upload staging";
  if (rel === "config" || rel === "config/playbook.config.yaml") return "Settings";
  if (rel === "project.json") return "code remote";
  if (rel === ".gitignore" || rel === ".gitattributes") return "sync rules";
  return isDirectory ? "Not a Spex folder" : "Not a Spex file";
}

/** Catalog families a clone never shares, whatever Git says (storage-1, space-35). */
export const LOCAL_FAMILIES = new Set([
  "lease", "temporary write", "config backup", "provider hints", "legacy session sidecar",
  "sync repair marker", "installed spec packages", "exported skills", "upload staging",
]);

/** A session's turns, as a unit's detail counts them (space-34). */
export function turnCount(count: number): string {
  return i18n._({
    id: "{count, plural, one {# turn} other {# turns}}",
    values: { count },
    comment: "A session unit's detail: how many turns it holds",
  });
}
/** A unit or a side this change removed (space-34). */
export function deletedDetail(): string {
  return i18n._({ id: "deleted", comment: "A unit's detail: this side removed it" });
}

/** Cut text on complete lines under a byte cap and a line cap. */
export function capText(text: string, maxBytes: number, maxLines: number): { text: string; lines: number; truncated: boolean } {
  let truncated = false;
  let out = text;
  if (Buffer.byteLength(out, "utf8") > maxBytes) {
    const cut = Buffer.from(out, "utf8").subarray(0, maxBytes).toString("utf8");
    const last = cut.lastIndexOf("\n");
    out = last >= 0 ? cut.slice(0, last + 1) : "";
    truncated = true;
  }
  const all = out.split("\n");
  const complete = all[all.length - 1] === "" ? all.length - 1 : all.length;
  if (complete > maxLines) {
    out = `${all.slice(0, maxLines).join("\n")}\n`;
    truncated = true;
  }
  const count = out.length === 0 ? 0 : out.endsWith("\n") ? out.split("\n").length - 1 : out.split("\n").length;
  return { text: out, lines: count, truncated };
}

export type SessionChangeSummary = { title?: string; turns: number; at?: number };

/** Session side summaries a clone keeps in memory (space-33). */
export const SUMMARIES_KEPT = 256;

/** A session unit's files in a tree with their blob ids, its assets
 * aside: what its summary reads, and the key it is kept by (space-33). */
export function sessionFiles(unit: StorageMergeUnit, tree: StorageTree): [string, string][] {
  const files: [string, string][] = [];
  for (const [file, oid] of tree) {
    if (storageUnitName(file) !== unit.name || file.startsWith(`${unit.name}.assets/`)) continue;
    if (file.split("/").some((part) => !part || part === "." || part === "..")) throw new StorageFormatError(file, "unsafe session summary path");
    files.push([file, oid]);
  }
  return files;
}

/** Read the selected revision through the shared reader in a private
 * directory; the live session may already be on a different generation.
 * Its files' bytes come in one read (space-32). */
export async function sessionSummary(unit: StorageMergeUnit, files: readonly [string, string][], blobs: (oids: string[]) => Promise<Map<string, Buffer>>): Promise<SessionChangeSummary> {
  const bytes = await blobs(files.map(([, oid]) => oid));
  const stage = mkdtempSync(join(tmpdir(), "spex-session-summary-"));
  try {
    for (const [file, oid] of files) {
      const target = join(stage, file);
      mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
      writeFileSync(target, bytes.get(oid)!, { mode: 0o600 });
    }
    const { createSessionStore } = await import("@sublang/playbook/session-store");
    const history = await createSessionStore({ sessionsDir: join(stage, "sessions"), createSessionsDir: false }).readHistory(unit.name.slice("sessions/".length));
    return summarizeSessionRecords(history.entries);
  } finally { rmSync(stage, { recursive: true, force: true }); }
}

function summarizeSessionRecords(entries: readonly { record: unknown }[]): SessionChangeSummary {
  let title: string | undefined;
  let turns = 0;
  let at: number | undefined;
  for (const entry of entries) {
    const record = entry?.record as import("./protocol.js").TmuxPlayRecord | undefined;
    if (!record || typeof record !== "object") continue;
    const event = foldTurnEvent(record);
    if (event?.kind === "start") { turns += 1; title ??= event.prompt; }
    if (typeof record.timestamp === "number" && Number.isFinite(record.timestamp)) at = Math.max(at ?? 0, record.timestamp);
  }
  return { ...(title !== undefined ? { title } : {}), turns, ...(at !== undefined ? { at } : {}) };
}

/** An intent's title from its file's bytes: the text's trimmed first
 * line, or its attachment names where the text is blank (space-34). */
export function intentFileTitle(bytes: Buffer | undefined): string | undefined {
  if (!bytes) return undefined;
  try {
    const value = JSON.parse(bytes.toString("utf8")) as { text?: unknown; attachments?: { name?: unknown }[] };
    const text = typeof value.text === "string" ? value.text.trim() : "";
    const first = text.split("\n")[0]?.trim();
    if (first) return first;
    const names = (value.attachments ?? []).map((asset) => asset?.name).filter((name): name is string => typeof name === "string");
    return names.length ? names.join(", ") : undefined;
  } catch { return undefined; }
}

/** The conversations, intents and authoring sessions among a clone's
 * `paths`, each by the identity it keeps in whichever clone it is;
 * `read` gives a file's text. */
export function recordsAmong(paths: Iterable<string>, read: (path: string) => string): Set<string> {
  const records = new Set<string>();
  for (const path of paths) {
    if (/^(?:sessions|intents)\//.test(path)) {
      const unit = storageUnitName(path);
      if (unit !== path) records.add(unit);
    } else if (isAuthoringFile(path)) {
      // Its id is a name two projects may each use; its instance is not.
      try { records.add(parseStoredDraft(JSON.parse(read(path)), path).instance); } catch { /* unread, it names nothing */ }
    }
  }
  return records;
}

/** Whether a clone's path is an authoring session's own file, which holds
 * its instance. */
export const isAuthoringFile = (path: string): boolean => /^authoring\/[^/]+\.json$/.test(path);

/** The records a clone's folder holds on disk. */
export function recordsIn(dir: string): Set<string> {
  const paths = ["sessions", "intents", "authoring"].flatMap((folder) => {
    try { return readdirSync(join(dir, folder)).map((name) => `${folder}/${name}`); } catch { return []; }
  });
  return recordsAmong(paths, (path) => readFileSync(join(dir, path), "utf8"));
}

/** An authoring session's title: its first queued entry's text (space-34). */
export function authoringTitle(bytes: Buffer | undefined): string | undefined {
  if (!bytes) return undefined;
  try {
    const value = JSON.parse(bytes.toString("utf8")) as { queued?: { text?: unknown }[] };
    const text = value.queued?.[0]?.text;
    return typeof text === "string" && text.trim() ? text.trim().split("\n")[0] : undefined;
  } catch { return undefined; }
}

/** Units that count as something a removal would lose (projects-9):
 * every record but what the clone regenerates. */
const RECORD_KINDS = new Set<RecordsUnitKind>(["session", "intent", "authoring", "environment", "settings", "other"]);

/** The record units (projects-9) that some tree of `held` holds and no
 * tree of `others` holds identically — every one where none is given:
 * each unit grouped across every tree as a sync plans it (storage-11).
 * The placement files an earlier Spex wrote hold no record. */
export function unitsHeldByNone(held: readonly StorageTree[], others: readonly StorageTree[]): string[] {
  const files = new Set<string>();
  for (const tree of [...held, ...others]) for (const file of tree.keys()) files.add(file);
  const packages = specPackageFolders(files);
  const groups = new Map<string, string[]>();
  for (const file of files) {
    const unit = storageUnitName(file, packages);
    const paths = groups.get(unit);
    if (paths) paths.push(file);
    else groups.set(unit, [file]);
  }
  const unheld: string[] = [];
  for (const [unit, paths] of groups) {
    if (unit.startsWith("placements/") || !RECORD_KINDS.has(recordsUnitKind(unit))) continue;
    const reached = (tree: StorageTree): boolean => !paths.some((path) => tree.has(path)) || others.some((other) => paths.every((path) => tree.get(path) === other.get(path)));
    if (!held.every(reached)) unheld.push(unit);
  }
  return unheld.sort();
}
