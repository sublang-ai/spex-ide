// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills that stand in the agents' skill folders, whoever put them
// there (core-service-172, DR-274): the folders the CLI library's table
// names, the user-level ones under the device's home or a project's
// under its working folder, read when asked and never written. A
// project is read within its working folder alone. Each file is bounded
// and read by sync fs, as guards.ts, and other work of the core takes its
// turn between one entry and the next: a cloned repository decides how
// many entries there are and what they hold.

import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, join, sep } from "node:path";
import { setImmediate as eventLoopTurn } from "node:timers/promises";

import { AGENT_FOLDERS, EXPORTS_MANIFEST, placedSkills } from "@sublang/spex/environment";
import { parseDocument } from "yaml";

import { i18n } from "./i18n.js";
import type { SkillFolderInfo, SkillInfo } from "./protocol.js";

/** The largest `SKILL.md` read, in bytes (core-service-172). */
export const SKILL_FILE_LIMIT = 256 * 1024;
/** The longest front matter parsed, in bytes (core-service-172). */
export const SKILL_FRONT_MATTER_LIMIT = 16 * 1024;
/** The largest record of what Spex placed in a folder taken as one, in
 * bytes (core-service-172): room for thousands of skills, and small
 * because the library compares its names with one another in one go,
 * while nothing else of the core has its turn. */
export const SKILL_MANIFEST_LIMIT = 64 * 1024;
/** The most of a stated name carried, in characters (core-service-172). */
export const SKILL_NAME_LIMIT = 256;
/** The most of a description carried, in characters (core-service-172). */
export const SKILL_DESCRIPTION_LIMIT = 1024;

const SKILL_FILE = "SKILL.md";
/** Follow no link, and wait on no pipe. */
const OPEN_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0);

/** Why something was not read, in the reader's words. */
interface Unread {
  unread: string;
}

/** A read under way, and the one further read asked for meanwhile. */
interface ReadUnderWay {
  ended: Promise<SkillFolderInfo[]>;
  next?: Promise<SkillFolderInfo[]>;
}

/** The reads of the agents' skill folders. One under way may have passed
 * what has changed since, so whoever asks for the same folders meanwhile,
 * in the language the causes are worded in, shares one further read that
 * starts once it ends (core-service-172). */
export class SkillFolderReads {
  private readonly underWay = new Map<string, ReadUnderWay>();
  private readonly stopping = new AbortController();

  /** As `readSkillFolders`; `packages` is asked only by a read that
   * starts, as it starts. */
  read(scope: "user" | "project", base: string, packages: () => ReadonlyMap<string, string>): Promise<SkillFolderInfo[]> {
    const key = JSON.stringify([scope, base, i18n.locale]);
    const start = (): Promise<SkillFolderInfo[]> => {
      const reading: ReadUnderWay = {
        ended: (async () => {
          this.stopping.signal.throwIfAborted();
          return readSkillFolders(scope, base, packages(), this.stopping.signal);
        })().finally(() => {
          // A further read takes this one's place as it starts.
          if (!reading.next) this.underWay.delete(key);
        }),
      };
      this.underWay.set(key, reading);
      return reading.ended;
    };
    const reading = this.underWay.get(key);
    if (!reading) return start();
    return (reading.next ??= reading.ended.then(start, start));
  }

  /** End the reads under way at their next turn and start no other:
   * each is refused with `reason`. */
  stop(reason: Error): void {
    this.stopping.abort(reason);
  }
}

/**
 * The table's folders of one scope under `base` — the device's home, or
 * a project's working folder — each once for the agents that share it,
 * a placed skill with the package `packages` names for it. A project's
 * working folder that is not there has none. An aborted `signal` ends
 * the read between two entries, with its reason.
 */
export async function readSkillFolders(
  scope: "user" | "project",
  base: string,
  packages: ReadonlyMap<string, string>,
  signal?: AbortSignal,
): Promise<SkillFolderInfo[]> {
  let confine: string | undefined;
  if (scope === "project") {
    try {
      confine = realPath(base);
      if (!statSync(confine).isDirectory()) return [];
    } catch {
      return [];
    }
  }
  const agents = new Map<string, string[]>();
  for (const [agent, folders] of Object.entries(AGENT_FOLDERS)) {
    const path = folders[scope];
    agents.set(path, [...(agents.get(path) ?? []), agent]);
  }
  const read: SkillFolderInfo[] = [];
  for (const [path, names] of agents) {
    const folder = await readFolder(base, path.replace(/^~\//, "").split("/"), confine, packages, signal);
    read.push({ scope, path, agents: names, ...folder });
  }
  return read;
}

async function readFolder(
  base: string,
  segments: string[],
  confine: string | undefined,
  packages: ReadonlyMap<string, string>,
  signal: AbortSignal | undefined,
): Promise<Pick<SkillFolderInfo, "skills" | "unread">> {
  const folder = locate(base, segments, confine);
  if (folder === null) return { skills: [] };
  if ("unread" in folder) return { skills: [], unread: folder.unread };
  let entries: string[];
  try {
    entries = readdirSync(folder.at).sort();
  } catch (error) {
    return { skills: [], unread: failed(error) };
  }
  const placed = placedEntries(folder.at, confine);
  const skills: SkillInfo[] = [];
  for (const entry of entries) {
    await eventLoopTurn();
    signal?.throwIfAborted();
    const skill = readSkill(folder.at, entry, confine);
    if (skill === null) continue;
    const from = placed.has(entry) ? packages.get(entry) : undefined;
    skills.push({ entry, ...skill, placed: placed.has(entry), ...(from === undefined ? {} : { package: from }) });
  }
  return { skills };
}

/** One entry's skill, or why it was not read; null for an entry that is
 * no folder or holds no `SKILL.md`. */
function readSkill(dir: string, entry: string, confine: string | undefined): Pick<SkillInfo, "name" | "description"> | Unread | null {
  const folder = locate(dir, [entry], confine);
  if (folder === null || "unread" in folder) return folder;
  if (!statSync(folder.at, { throwIfNoEntry: false })?.isDirectory()) return null;
  const file = locate(folder.at, [SKILL_FILE], confine);
  if (file === null || "unread" in file) return file;
  const read = readText(file.at, SKILL_FILE_LIMIT);
  return "unread" in read ? read : frontMatter(read.text);
}

/**
 * The entries of a folder the library takes as ones Spex placed there.
 * It reads the folder's manifest and looks at each name it lists, so
 * both are checked first: a manifest that a link leads out of the
 * working folder, that is no readable file within the bound, or that
 * names anything but entries of the folder establishes nothing.
 */
function placedEntries(dir: string, confine: string | undefined): ReadonlySet<string> {
  const none = new Set<string>();
  const manifest = locate(dir, [EXPORTS_MANIFEST], confine);
  if (manifest === null || "unread" in manifest) return none;
  const read = readText(manifest.at, SKILL_MANIFEST_LIMIT);
  if ("unread" in read) return none;
  try {
    const names = (JSON.parse(read.text) as { skills?: unknown } | null)?.skills;
    if (!Array.isArray(names) || !names.every(isEntryName)) return none;
  } catch {
    return none;
  }
  return new Set(placedSkills(dir));
}

function isEntryName(name: unknown): boolean {
  return typeof name === "string" && name !== "" && name !== "." && name !== ".." && basename(name) === name;
}

/**
 * Where a path below `base` is on disk, every link resolved: null where
 * nothing stands there, and the cause where a link on the way leads to
 * nothing or out of `confine`, or the path cannot be followed.
 */
function locate(base: string, segments: string[], confine: string | undefined): { at: string } | Unread | null {
  let at: string;
  try {
    at = realPath(join(base, ...segments));
  } catch (error) {
    if (!isAbsent(error)) return { unread: failed(error) };
    return endsAtLink(base, segments)
      ? { unread: i18n._({ id: "the link leads to nothing", comment: "Why a skill folder, or a skill in it, was not read: a link standing there points at nothing" }) }
      : null;
  }
  if (confine !== undefined && !isWithin(confine, at)) {
    return {
      unread: i18n._({
        id: "not read — a link leads out of the project folder",
        comment: "Why a project's skill folder, or a skill in it, was not read: Spex reads a project's skills inside its folder alone",
      }),
    };
  }
  return { at };
}

/** Whether a path that leads nowhere stops at a link rather than at a
 * name that is not there. */
function endsAtLink(base: string, segments: string[]): boolean {
  let path = base;
  for (const segment of segments) {
    path = join(path, segment);
    try {
      realPath(path);
    } catch {
      try {
        return lstatSync(path).isSymbolicLink();
      } catch {
        // Nothing by that name, or a file where a folder belongs.
        return false;
      }
    }
  }
  return false;
}

/** Whether a path that stands lies in `folder`, every link resolved. */
export function leadsWithin(folder: string, path: string): boolean {
  try {
    return isWithin(realPath(folder), realPath(path));
  } catch {
    return false;
  }
}

function isWithin(folder: string, path: string): boolean {
  return path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
}

/** In the case the volume spells it, so two spellings of one folder
 * compare alike. */
function realPath(path: string): string {
  return realpathSync.native(path);
}

/** A resolved path's text, read only from a regular file of at most
 * `limit` bytes. */
function readText(path: string, limit: number): { text: string } | Unread {
  try {
    const fd = openSync(path, OPEN_FLAGS);
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile()) {
        return {
          unread: i18n._({
            id: "{file} is not a regular file",
            values: { file: basename(path) },
            comment: "Why a skill was not read: a folder, a pipe or a device stands where its file belongs; {file} is SKILL.md",
          }),
        };
      }
      if (stat.size > limit) {
        return {
          unread: i18n._({
            id: "{file} is over {limit} KiB",
            values: { file: basename(path), limit: limit / 1024 },
            comment: "Why a skill was not read: its file is too large; {file} is SKILL.md, KiB the binary kilobyte",
          }),
        };
      }
      return { text: new TextDecoder().decode(readFileSync(fd)) };
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    return { unread: failed(error) };
  }
}

/** The `name` and `description` a `SKILL.md`'s front matter states, by
 * the library's own reading of where it opens and closes; none stated
 * where the file opens with none. */
function frontMatter(text: string): Pick<SkillInfo, "name" | "description"> | Unread {
  const opening = /^---\r?\n/.exec(text);
  if (!opening) return {};
  const closing = /\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!closing) {
    return {
      unread: i18n._({
        id: "the front matter of SKILL.md has no closing ---",
        comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, between two lines of ---",
      }),
    };
  }
  if (Buffer.byteLength(text.slice(opening[0].length, closing.index)) > SKILL_FRONT_MATTER_LIMIT) {
    return {
      unread: i18n._({
        id: "the front matter of SKILL.md is over {limit} KiB",
        values: { limit: SKILL_FRONT_MATTER_LIMIT / 1024 },
        comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, KiB the binary kilobyte",
      }),
    };
  }
  let value: unknown;
  try {
    // The opening marker stays, so a position counts from the file's
    // first line. Neither step may cost more than what it reads: a check
    // for repeated keys compares each with all the others, and an object
    // would write a key that is itself a list or a map out as text, one
    // within another at a cost that grows far faster than the file. A map
    // keeps such a key as it is.
    const document = parseDocument(text.slice(0, closing.index), { uniqueKeys: false });
    if (document.errors.length > 0) return unparsed(document.errors[0]!);
    value = document.toJS({ mapAsMap: true });
  } catch (error) {
    // Aliases that lead nowhere or grow without bound fail here.
    return unparsed(error);
  }
  if (!(value instanceof Map)) return {};
  const name: unknown = value.get("name");
  const description: unknown = value.get("description");
  return {
    ...(typeof name === "string" ? { name: cut(name, SKILL_NAME_LIMIT) } : {}),
    ...(typeof description === "string" ? { description: cut(description, SKILL_DESCRIPTION_LIMIT) } : {}),
  };
}

/** The first `limit` characters, none split. */
function cut(text: string, limit: number): string {
  return Array.from(text).slice(0, limit).join("");
}

function unparsed(error: unknown): Unread {
  // The parser's words go on to quote the file; the first line says what
  // is wrong and where.
  const reason = messageOf(error).split("\n", 1)[0]!.replace(/:$/, "");
  return {
    unread: i18n._({
      id: "the front matter of SKILL.md could not be read: {reason}",
      values: { reason },
      comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, and the parser's own words follow",
    }),
  };
}

function failed(error: unknown): string {
  return i18n._({
    id: "could not be read: {reason}",
    values: { reason: messageOf(error) },
    comment: "Why a skill folder, or a skill in it, was not read; it follows its name, and the system's own words follow",
  });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isAbsent(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}
