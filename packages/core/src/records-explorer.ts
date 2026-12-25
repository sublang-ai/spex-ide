// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The read-only explorer of one spex repository (space-23, space-35):
// each level annotated from the storage catalog and from what Git says
// of it, and a file's text under a cap. It writes nothing.

import { closeSync, lstatSync, openSync, readdirSync, readSync, realpathSync, statSync, type Dirent } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";

import { UUID } from "@sublang/spex/files";
import { i18n } from "./i18n.js";
import type { RecordsEntry, RecordsReadResult } from "./protocol.js";
import { RECORDS_REF, type RecordsGit } from "./records-git.js";
import { capText, LOCAL_FAMILIES, recordsFamily } from "./records-units.js";
import { CoreError } from "./session.js";
import { NOT_PACKAGES } from "./storage-git.js";
import type { Store } from "./store.js";

const WITHHELD_FAMILIES = new Set(["provider hints", "config backup"]);
const READ_CAP_BYTES = 256 * 1024;
const READ_CAP_LINES = 2_000;
const TEXT_EXTENSIONS = /\.(?:json|jsonl|ya?ml|md|txt|ts|mts|cts|js|mjs|cjs|log|toml|ini|cfg|csv|gitignore|gitattributes|lock)$/i;

/** Why a file of a withheld family is shown without its text (space-35). */
const withheldReason = (): string => i18n._({
  id: "May hold provider tokens — not shown",
  comment: "Why the explorer offers no preview of a file that may hold a provider's secret",
});

function realPath(path: string): string {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}
function inside(path: string, root: string): boolean {
  const rel = relative(realPath(root), realPath(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** The explorer's refusals of a path outside what it browses (space-35). */
const escapesTheHome = (): string => i18n._({
  id: "the path leads outside these records",
  comment: "Refusal: the explorer was given a path leading outside the records it shows",
});
const noFileAt = (path: string): string => i18n._({
  id: "no file at {path}",
  values: { path },
  comment: "Refusal: nothing to read at the path the explorer was given",
});
const noFolderAt = (path: string): string => i18n._({
  id: "no folder at {path}",
  values: { path },
  comment: "Refusal: nothing to list at the path the explorer was given",
});

export class RecordsExplorer {
  constructor(
    private readonly key: string,
    private readonly dir: string,
    private readonly git: RecordsGit,
    private readonly store: Store,
    /** Whether the clone is a Git repository of its own now. */
    private readonly isRepository: () => Promise<boolean>,
  ) {}

  /** Resolve a clone-relative path without following symlinks, confined
   * to the clone's real path. */
  private confine(rel: string | undefined, forRead: boolean): { rel: string; abs: string } {
    const root = realPath(this.dir);
    const given = rel ?? "";
    if (given.includes("\0") || isAbsolute(given)) {
      throw new CoreError("invalid_request", i18n._({
        id: "the path must be relative to these records",
        comment: "Refusal: the explorer was given an absolute path",
      }));
    }
    const parts = given.split(/[\\/]+/).filter((part) => part !== "" && part !== ".");
    if (parts.some((part) => part === "..")) throw new CoreError("invalid_request", escapesTheHome());
    if (parts[0] === ".git") {
      throw new CoreError("invalid_request", i18n._({
        id: "Git data is not browsed",
        comment: "Refusal: the explorer offers no view of the repository's own files",
      }));
    }
    let current = root;
    for (const part of parts) {
      current = join(current, part);
      let stat;
      try { stat = lstatSync(current); } catch { throw new CoreError("not_found", forRead ? noFileAt(parts.join("/")) : noFolderAt(parts.join("/"))); }
      if (stat.isSymbolicLink()) {
        throw new CoreError("invalid_request", i18n._({
          id: "the path goes through a symbolic link",
          comment: "Refusal: the explorer follows no symbolic link",
        }));
      }
    }
    if (!inside(current, root)) throw new CoreError("invalid_request", escapesTheHome());
    return { rel: parts.join("/"), abs: current };
  }

  private async sharingMarks(rel: string, names: { name: string; directory: boolean }[]): Promise<{ repo: boolean; shared: Set<string>; status: Set<string>; ignored: Set<string> }> {
    if (!(await this.isRepository())) return { repo: false, shared: new Set(), status: new Set(), ignored: new Set() };
    const spec = rel === "" ? "." : rel;
    // What the records repository holds as it is here: every tracked path
    // whose mode and blob its branch, as last read, holds alike (space-23).
    const shared = new Set<string>();
    const status = new Set<string>();
    const tree = await this.git.run(["ls-tree", "-rz", "--full-tree", RECORDS_REF, ...(rel === "" ? [] : ["--", rel])]);
    const held = new Set(tree.code === 0 ? tree.stdout.toString("utf8").split("\0").filter(Boolean).map((item) => item.replace(/^(\d+) \w+ /, "$1 ")) : []);
    for (const item of (await this.git.ok(["ls-files", "-s", "-z", "--", spec])).split("\0").filter(Boolean)) {
      const path = item.slice(item.indexOf("\t") + 1);
      if (held.has(item.replace(/ \d\t/, "\t"))) shared.add(path);
      else status.add(path);
    }
    for (const item of (await this.git.ok(["status", "--porcelain=v1", "-z", "-uall", "--", spec])).split("\0")) {
      if (item.length > 3) status.add(item.slice(3).replace(/\/$/, ""));
    }
    const candidates = names.map(({ name, directory }) => `${rel ? `${rel}/` : ""}${name}${directory ? "/" : ""}`);
    const ignored = new Set<string>();
    if (candidates.length > 0) {
      const run = await this.git.run(["check-ignore", "-z", "--stdin"], { input: candidates.join("\0") });
      if (run.code === 0 || run.code === 1) for (const item of run.stdout.toString("utf8").split("\0")) if (item) ignored.add(item.replace(/\/$/, ""));
    }
    return { repo: true, shared, status, ignored };
  }

  async tree(path?: string): Promise<{ path: string; entries: RecordsEntry[] }> {
    const { rel, abs } = this.confine(path, false);
    if (this.hidden(rel)) throw new CoreError("not_found", noFolderAt(rel));
    let stat;
    try { stat = statSync(abs); } catch { throw new CoreError("not_found", noFolderAt(rel)); }
    if (!stat.isDirectory()) {
      throw new CoreError("invalid_request", rel
        ? i18n._({
            id: "{path} is not a folder",
            values: { path: rel },
            comment: "Refusal: the explorer was asked to list something that is no folder",
          })
        : i18n._({
            id: "these records are not a folder",
            comment: "Refusal: the records the explorer shows are no folder",
          }));
    }
    const dirents = readdirSync(abs, { withFileTypes: true }).filter((dirent) => !this.hidden(rel ? `${rel}/${dirent.name}` : dirent.name));
    const marks = await this.sharingMarks(rel, dirents.filter((d) => d.name !== ".git").map((d) => ({ name: d.name, directory: d.isDirectory() })));
    const entries: RecordsEntry[] = [];
    const sorted = [...dirents].sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const dirent of sorted) entries.push(this.entry(rel, dirent, marks));
    return { path: rel, entries };
  }

  /** Whether a path of the clone is, or lies in, what the explorer leaves
   * out as if absent: a session in an earlier storage format and the
   * earlier files Playbook's conversion kept (DR-254). */
  private hidden(rel: string): boolean {
    if (rel === ".legacy-sessions" || rel.startsWith(".legacy-sessions/")) return true;
    const id = /^sessions\/([0-9a-f-]{36})\./.exec(rel)?.[1];
    return id !== undefined && this.store.isEarlierSession(this.key, id);
  }

  private entry(parent: string, dirent: Dirent, marks: Awaited<ReturnType<RecordsExplorer["sharingMarks"]>>): RecordsEntry {
    const rel = parent ? `${parent}/${dirent.name}` : dirent.name;
    const abs = join(realPath(this.dir), rel);
    if (rel === ".git") return { name: dirent.name, path: rel, kind: "git", family: "Git data", sync: "git", preview: "none" };
    if (dirent.isSymbolicLink()) return { name: dirent.name, path: rel, kind: "file", family: "Not a Spex file", sync: "local", preview: "none" };
    const directory = dirent.isDirectory();
    let family = recordsFamily(rel, directory);
    if ((family === "Not a Spex folder" || family === "Not a Spex file") && this.inSpecPackage(rel, directory)) family = "spec package";
    const under = (set: Set<string>): boolean => { for (const item of set) if (item === rel || item.startsWith(`${rel}/`)) return true; return false; };
    let sync: RecordsEntry["sync"];
    if (LOCAL_FAMILIES.has(family)) sync = "local";
    else if (!marks.repo) sync = "pending";
    else if (marks.ignored.has(rel)) sync = "local";
    // A directory of a tracked kind holding nothing sent — an empty
    // sessions/ or intents/ — is not yet shared; "Stays here" is for the
    // ignored families alone (space-23).
    else if (directory) sync = under(marks.shared) && !under(marks.status) ? "shared" : "pending";
    else sync = marks.shared.has(rel) && !marks.status.has(rel) ? "shared" : "pending";
    const owner = this.ownerOf(rel);
    if (directory) {
      let count: number | undefined;
      try { count = readdirSync(abs).length; } catch { count = undefined; }
      return { name: dirent.name, path: rel, kind: "dir", family, sync, ...(count !== undefined ? { count } : {}), ...(owner ? { owner } : {}), preview: "none" };
    }
    let size: number | undefined;
    let mtime: number | undefined;
    try { const stat = statSync(abs); size = stat.size; mtime = Math.round(stat.mtimeMs); } catch { /* vanished */ }
    const preview: RecordsEntry["preview"] = WITHHELD_FAMILIES.has(family) ? "withheld" : this.textual(abs, dirent.name) ? "text" : "binary";
    return { name: dirent.name, path: rel, kind: "file", family, sync, ...(size !== undefined ? { size } : {}), ...(mtime !== undefined ? { mtime } : {}), ...(owner ? { owner } : {}), preview };
  }

  /** Whether a path is, or lies in, a spec package's folder (space-35,
   * storage-11): a folder below the root, outside Spex's record and
   * ignored folders, holding `meta.yaml`, the outermost where two nest. */
  private inSpecPackage(rel: string, isDirectory: boolean): boolean {
    if (NOT_PACKAGES.test(`${rel}/`)) return false;
    const parts = rel.split("/");
    const root = realPath(this.dir);
    for (let end = 1; end <= (isDirectory ? parts.length : parts.length - 1); end += 1) {
      try { if (lstatSync(join(root, ...parts.slice(0, end), "meta.yaml")).isFile()) return true; } catch { /* none here */ }
    }
    return false;
  }

  private ownerOf(rel: string): RecordsEntry["owner"] | undefined {
    const session = /^sessions\/([0-9a-f-]{36})\.(?:json|hints\.json|spex\.json|(?:replay|blobs|assets)(?:\/.*)?)$/.exec(rel);
    if (session && UUID.test(session[1])) {
      const info = this.store.describeSession(session[1]);
      return { sessionId: session[1], ...(info?.title ? { title: info.title } : {}) };
    }
    const intent = /^intents\/([0-9a-f-]{36})\.(?:json|assets)$/.exec(rel);
    if (intent && UUID.test(intent[1])) {
      const info = this.store.getIntent(intent[1]);
      const title = info ? info.text.trim().split("\n")[0]?.trim() || info.attachments?.map((asset) => asset.name).filter(Boolean).join(", ") : undefined;
      return { intentId: intent[1], ...(title ? { title } : {}) };
    }
    return undefined;
  }

  private textual(abs: string, name: string): boolean {
    if (TEXT_EXTENSIONS.test(name) || name === ".gitignore" || name === ".gitattributes") return true;
    try {
      const fd = openSync(abs, "r");
      try {
        const head = Buffer.alloc(8_192);
        const read = readSync(fd, head, 0, head.length, 0);
        return !head.subarray(0, read).includes(0);
      } finally { closeSync(fd); }
    } catch { return false; }
  }

  async read(path: string): Promise<RecordsReadResult> {
    const { rel, abs } = this.confine(path, true);
    if (this.hidden(rel)) throw new CoreError("not_found", noFileAt(rel));
    let stat;
    try { stat = statSync(abs); } catch { throw new CoreError("not_found", noFileAt(rel)); }
    if (!stat.isFile()) {
      throw new CoreError("invalid_request", i18n._({
        id: "{path} is not a file",
        values: { path: rel },
        comment: "Refusal: the explorer was asked to read something that is no file",
      }));
    }
    const family = recordsFamily(rel, false);
    if (WITHHELD_FAMILIES.has(family)) return { kind: "withheld", reason: withheldReason() };
    const fd = openSync(abs, "r");
    let bytes: Buffer;
    try {
      const want = Math.min(stat.size, READ_CAP_BYTES + 1);
      bytes = Buffer.alloc(want);
      const read = readSync(fd, bytes, 0, want, 0);
      bytes = bytes.subarray(0, read);
    } finally { closeSync(fd); }
    if (bytes.subarray(0, 8_192).includes(0)) return { kind: "binary", size: stat.size };
    let text = bytes.toString("utf8");
    if (basename(rel).endsWith(".json") && stat.size <= READ_CAP_BYTES) {
      try { text = `${JSON.stringify(JSON.parse(text), null, 2)}\n`; } catch { /* shown as written */ }
    }
    const cut = capText(text, READ_CAP_BYTES, READ_CAP_LINES);
    return { kind: "text", text: cut.text, lines: cut.lines, truncated: cut.truncated || stat.size > READ_CAP_BYTES };
  }
}
