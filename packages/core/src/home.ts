// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The home (storage-2, DR-103): its file — this device, the personal
// records folder's name, and what the library alone keeps there — read
// and changed through the library's home file (DR-165), and each working
// folder paired with its spex repository's key — the clone's path under
// `workspace/` — which the app alone records and checks here.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { closed, isLocalPath, isObject, isRecordedPath, need, sha256, StorageFormatError, writeApplicationBytes, writePrivateVersionedBytes } from "@sublang/spex/files";
import {
  CLIENT_ID, defaultOwnName, HOME_FILE, invalidHome, isGroupName, kebab, newHomeFile, parseHomeFile as parseHomeEntries, parseHomeText,
  type HomeFile, type HomeFolder,
} from "@sublang/spex/home-file";
import { canonicalOrigin, hostUrlFor } from "@sublang/spex/instance";
import { i18n } from "./i18n.js";
import { REPOSITORY_KEY_PATTERN } from "./protocol.js";

export { defaultOwnName, HOME_FILE, invalidHome, isGroupName, kebab, type HomeFile, type HomeFolder };

export const WORKSPACE = "workspace";
/** The most segments a key the walks of `workspace/` find may hold: the
 * nine a key could hold, and the service's folder some earlier homes
 * keep clones beneath. */
export const WORKSPACE_DEPTH = 10;
/** A spex repository's name derived from the supplied name: `<name>-spex`. */
export function repositoryNameFor(name: string): string {
  return `${kebab(name) || "project"}-spex`;
}

export function isRepositoryKey(value: unknown): value is string {
  return typeof value === "string" && REPOSITORY_KEY_PATTERN.test(value);
}

/** The project a repository key names: its last segment, without the
 * suffix every spex repository's name ends in. */
export function projectNameOf(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1).replace(/-spex$/i, "");
}

/** The pairings `home.yaml` records (storage-6): each a normalized
 * folder path with its recorded aliases and a spex repository's key, no
 * folder and no spex repository paired twice. */
function checkPairs(folders: readonly unknown[], file: string): void {
  const paths = new Set<string>(); const keys = new Set<string>();
  for (const folder of folders) {
    closed(folder, ["path", "repository"], ["aliases"], file);
    need(isLocalPath(folder.path) && isRepositoryKey(folder.repository) &&
      (folder.aliases === undefined || Array.isArray(folder.aliases) && folder.aliases.every(isRecordedPath) && new Set(folder.aliases).size === folder.aliases.length),
      file, i18n._({ id: "invalid working folder pair", comment: "Storage diagnostic: a working folder or its spex repository's key is malformed" }));
    for (const path of [folder.path, ...(folder.aliases as string[] | undefined ?? [])]) {
      need(!paths.has(path), file, i18n._({ id: "folder {path} belongs to two projects", comment: "Storage diagnostic: one folder appears in two pairs of home.yaml; {path} is the folder",
        values: { path } }));
      paths.add(path);
    }
    need(!keys.has(folder.repository), file, i18n._({ id: "records {key} belong to two project folders",
      comment: "Storage diagnostic: one project's records appear in two pairs of home.yaml; {key} is their path", values: { key: folder.repository } }));
    keys.add(folder.repository);
  }
}

/** `home.yaml`'s value checked whole: the library's checks of its
 * fields, then the pairings. */
export function parseHomeFile(value: unknown, file: string): HomeFile {
  return parseHomeEntries(value, file, checkPairs);
}

/** The home: its file, its workspace and the pairs of this device. */
export class Home {
  /** The file's text as this home last read or wrote it. */
  private text?: string;

  private constructor(readonly root: string, private data: HomeFile) {}

  static file(root: string): string { return join(root, HOME_FILE); }
  static exists(root: string): boolean { return existsSync(Home.file(root)); }

  /** Rewrite a `home.yaml` of format 1, which named one service and which
   * the library no longer reads, as the format it does: the same device,
   * folder names and pairs, every clone where it lies (storage-2). A file
   * that is no such home is left for `load` to read or refuse. */
  static upgrade(root: string): void {
    const file = Home.file(root);
    let value: unknown;
    try { value = parseYaml(readFileSync(file, "utf8")); } catch { return; }
    if (!isObject(value) || value.format !== 1) return;
    closed(value, ["format", "device", "host", "own", "folders"], [], file);
    const host = value.host;
    need(isObject(host) && typeof host.url === "string", file, invalidHome());
    let origin: string | undefined;
    try { origin = canonicalOrigin(host.url); } catch { /* the file names no service the library reads */ }
    const next = {
      format: 2,
      device: value.device,
      origin: origin ?? hostUrlFor({}),
      instances: origin !== undefined && host.account
        ? [{ origin, clientId: CLIENT_ID, account: host.account, ...(host.signedOut === true ? { signedOut: true } : {}) }]
        : [],
      own: value.own,
      folders: value.folders,
    };
    parseHomeFile(next, file);
    writeApplicationBytes(file, stringifyYaml(next));
  }

  /** Read `home.yaml`; a malformed or unknown one is refused, never guessed. */
  static load(root: string): Home {
    const file = Home.file(root);
    let text: string;
    try { text = readFileSync(file, "utf8"); }
    catch (error) { throw new StorageFormatError(file, (error as Error).message); }
    const home = new Home(resolve(root), Home.parse(text, file));
    home.text = text;
    return home;
  }

  private static parse(text: string, file: string): HomeFile {
    return parseHomeText(text, file, checkPairs);
  }

  /** Read `home.yaml` again where its bytes changed since this home last
   * read or wrote them — an editor's or another writer's change — so the
   * next change applies to the file as it stands (DR-111); true where it
   * changed. A file that no longer parses, or was deleted once read, is
   * refused, never replaced; only a home not yet written has none. */
  refresh(): boolean {
    const file = Home.file(this.root);
    let text: string;
    try { text = readFileSync(file, "utf8"); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new StorageFormatError(file, (error as Error).message);
      if (this.text === undefined) return false;
      throw new StorageFormatError(file, i18n._({
        id: "{file} changed meanwhile; retry",
        values: { file: HOME_FILE },
        comment: "Refusal: a file changed between the core's read and its write; the reader retries",
      }));
    }
    if (text === this.text) return false;
    this.data = Home.parse(text, file);
    this.text = text;
    return true;
  }

  /** A new home, not yet written: a fresh device id unless one is
   * supplied, and this device's user name as the personal records folder
   * name. */
  static create(root: string, options: { own?: string; env?: NodeJS.ProcessEnv; device?: string } = {}): Home {
    return new Home(resolve(root), newHomeFile(Home.file(root), {
      own: options.own ?? defaultOwnName(options.env),
      env: {},
      ...(options.device !== undefined ? { device: options.device } : {}),
    }));
  }

  get file(): HomeFile { return structuredClone(this.data); }
  get device(): string { return this.data.device; }
  get workspace(): string { return join(this.root, WORKSPACE); }
  /** The personal records folder name under `workspace/`. */
  get ownName(): string { return this.data.own; }

  /** The global records repository: `<own>/<own>-spex`. */
  own(): string { return `${this.data.own}/${this.data.own}-spex`; }

  clonePath(key: string): string { return join(this.workspace, ...key.split("/")); }

  /** The key of a clone directory under `workspace/`, if it is one. */
  keyOf(cloneDir: string): string | undefined {
    const rel = relative(this.workspace, resolve(cloneDir));
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return undefined;
    const key = rel.split(sep).join("/");
    return isRepositoryKey(key) ? key : undefined;
  }

  folders(): HomeFolder[] { return structuredClone(this.data.folders); }

  folderOf(key: string): HomeFolder | undefined {
    const found = this.data.folders.find((folder) => folder.repository === key);
    return found ? structuredClone(found) : undefined;
  }

  /** The key paired with a folder, by its path or one of its aliases. */
  keyForFolder(path: string): string | undefined {
    return this.data.folders.find((folder) => folder.path === path || folder.aliases?.includes(path))?.repository;
  }

  /** Pair a folder with a spex repository (storage-6): supplied aliases
   * replace the list, omitted ones keep it, and a folder that moved
   * keeps its former path as an alias. */
  pair(path: string, key: string, aliases?: string[]): HomeFolder {
    const normalized = resolve(path);
    const prior = this.data.folders.find((folder) => folder.repository === key);
    const retained = aliases ?? [...(prior?.aliases ?? []), ...(prior && prior.path !== normalized ? [prior.path] : [])];
    const kept = [...new Set(retained)].filter((alias) => alias !== normalized);
    const folder: HomeFolder = { path: normalized, repository: key, ...(kept.length ? { aliases: kept } : {}) };
    const next = [...this.data.folders.filter((entry) => entry.repository !== key), folder];
    parseHomeFile({ ...this.data, folders: next }, Home.file(this.root));
    this.data = { ...this.data, folders: next };
    return structuredClone(folder);
  }

  unpair(key: string): boolean {
    const before = this.data.folders.length;
    this.data = this.unpaired(key);
    return this.data.folders.length !== before;
  }

  /** This home with no pair naming `key`. */
  private unpaired(key: string): HomeFile {
    return { ...this.data, folders: this.data.folders.filter((folder) => folder.repository !== key) };
  }

  /** Pairs whose clone an earlier Spex moved beneath a service's folder
   * without recording it — it stopped between the two — name the clone
   * where it lies now, where exactly one stands there unpaired. True
   * where a pair changed. */
  followMovedClones(): boolean {
    const missing = this.data.folders.filter((folder) => !existsSync(this.clonePath(folder.repository)));
    if (missing.length === 0) return false;
    let above: string[];
    try { above = readdirSync(this.workspace).filter((name) => name.startsWith("@")); } catch { return false; }
    const moved = new Map<string, string>();
    for (const { repository } of missing) {
      const found = above.map((name) => `${name}/${repository}`)
        .filter((key) => isRepositoryKey(key) && existsSync(this.clonePath(key)) && !this.folderOf(key));
      if (found.length === 1) moved.set(repository, found[0]);
    }
    if (moved.size === 0) return false;
    this.data = {
      ...this.data,
      folders: this.data.folders.map((folder) => ({ ...folder, repository: moved.get(folder.repository) ?? folder.repository })),
    };
    return true;
  }

  /** `unpair`, written to `home.yaml` in the same step (projects-10), as
   * `saveNext` writes. */
  unpairAndSave(key: string): void {
    this.saveNext(this.unpaired(key));
  }

  /** Write `next` to `home.yaml` under the version this home read
   * (storage-2, DR-111), then take it: a write that fails, or finds the
   * file changed since, leaves this home as it was, unless the file
   * already holds the new text, which is then taken. */
  private saveNext(next: HomeFile): void {
    const text = stringifyYaml(next);
    try { writePrivateVersionedBytes(Home.file(this.root), text, this.text === undefined ? null : sha256(this.text)); }
    catch (error) {
      if (!this.holds(text)) throw error;
      console.error(`spex: home.yaml was written, but not synced: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.data = next;
    this.text = text;
  }

  /** Whether `home.yaml` holds exactly `text`. */
  private holds(text: string): boolean {
    try { return readFileSync(Home.file(this.root), "utf8") === text; } catch { return false; }
  }

  /** Write `home.yaml` atomically. */
  save(): void {
    parseHomeFile(this.data, Home.file(this.root));
    const text = stringifyYaml(this.data);
    writeApplicationBytes(Home.file(this.root), text);
    this.text = text;
  }
}

/** The personal records folder name in any supported home layout. */
export function recordedOwnName(root: string): string | undefined {
  let value: unknown;
  try { value = parseYaml(readFileSync(Home.file(root), "utf8")); } catch { return undefined; }
  if (!isObject(value) || (value.format !== 1 && value.format !== 2 && value.format !== 3)) return undefined;
  return typeof value.own === "string" && isGroupName(value.own) ? value.own : undefined;
}
