// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills that stand in the agents' skill folders, whoever put them
// there (core-service-172, DR-274): the folders the CLI library's table
// names, the user-level ones under the device's home or a project's
// under its working folder, read when asked and never written. A
// project is read within its working folder alone. Each file is read
// here by sync fs, as guards.ts, and only up to its bound, and other
// work of the core takes its turn between one entry and the next: a
// cloned repository decides how many entries there are and what they
// hold. The reader carries what failed, and the reply's causes are
// worded together once it is done, so each reply is in one language.

import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, join, sep } from "node:path";
import { setImmediate as eventLoopTurn } from "node:timers/promises";

import { AGENT_FOLDERS, EXPORTS_MANIFEST, placedSkills } from "@sublang/spex/environment";
import { parseDocument } from "yaml";

import { i18n } from "./i18n.js";
import type { SkillFolderInfo } from "./protocol.js";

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

/** What kept something from being read, or a folder's record of what
 * Spex placed from being taken: worded by `causeOf` as the reply is
 * composed. */
type Failure =
  | { kind: "link-to-nothing" }
  | { kind: "leads-out" }
  | { kind: "not-regular"; file: string }
  | { kind: "too-large"; file: string; limit: number }
  | { kind: "front-matter-open" }
  | { kind: "front-matter-long" }
  | { kind: "front-matter-unparsed"; reason: string }
  | { kind: "record-malformed" }
  | { kind: "record-changed" }
  | { kind: "failed"; reason: string };

interface Unread {
  unread: Failure;
}

/** What a skill's `SKILL.md` states. */
interface Stated {
  name?: string;
  description?: string;
}

/** The entries of a folder the library takes as ones Spex placed there,
 * or why its record of them does not tell. */
type Placement = { placed: ReadonlySet<string> } | { unestablished: Failure };

/** A folder as read, no cause worded yet. */
interface ReadFolder {
  scope: "user" | "project";
  path: string;
  agents: string[];
  skills: ({ entry: string } & (Stated | Unread))[];
  placement: Placement;
  unread?: Failure;
}

/** The folders a request asks for: the user-level ones under the
 * device's home, or a project's under the working folder it is paired
 * with. */
export type SkillFolderBase =
  | { scope: "user"; base: string }
  | { scope: "project"; base: string; projectId: string };

/** How a read gives the core's other work its turn between entries. */
export type SkillReadTurn = () => Promise<unknown>;

/** A read under way, and the one further read asked for meanwhile. */
interface ReadUnderWay {
  ended: Promise<SkillFolderInfo[]>;
  next?: Promise<SkillFolderInfo[]>;
}

/** The reads of the agents' skill folders. One under way may have passed
 * what has changed since, so whoever asks for the same folders meanwhile
 * — the same project paired with the same working folder, in the same
 * language — shares one further read that starts once it ends
 * (core-service-172). */
export class SkillFolderReads {
  /** A test holds a read here, between two entries. */
  turn: SkillReadTurn = () => eventLoopTurn();
  private readonly underWay = new Map<string, ReadUnderWay>();
  private readonly stopping = new AbortController();

  /** As `readSkillFolders`. `begin` is called only by a read that
   * starts, as it starts, and refuses the read by throwing. */
  read(asked: SkillFolderBase, begin: () => void = () => {}): Promise<SkillFolderInfo[]> {
    const key = JSON.stringify([asked.scope, asked.scope === "project" ? asked.projectId : null, asked.base, i18n.locale]);
    const start = (): Promise<SkillFolderInfo[]> => {
      const reading: ReadUnderWay = {
        ended: (async () => {
          this.stopping.signal.throwIfAborted();
          begin();
          return readSkillFolders(asked.scope, asked.base, () => this.turn(), this.stopping.signal);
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
 * a project's working folder — each once for the agents that share it.
 * A project's working folder that is not there has none. An aborted
 * `signal` ends the read between two entries, with its reason.
 */
export async function readSkillFolders(
  scope: "user" | "project",
  base: string,
  turn: SkillReadTurn = () => eventLoopTurn(),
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
  const read: ReadFolder[] = [];
  for (const [path, names] of agents) {
    const folder = await readFolder(base, path.replace(/^~\//, "").split("/"), confine, turn, signal);
    read.push({ scope, path, agents: names, ...folder });
  }
  // In one step, so one reply never speaks two languages.
  return read.map(composed);
}

/** A folder as a reply carries it, its causes worded. */
function composed({ placement, skills, unread, ...folder }: ReadFolder): SkillFolderInfo {
  const unestablished = "unestablished" in placement
    ? i18n._({
        id: "the record of what Spex placed in this folder: {cause}",
        values: { cause: causeOf(placement.unestablished) },
        comment: "Why it is not established whether Spex manages a skill: the file in which Spex notes what it placed in that skill folder could not be taken; {cause} says why, as .spex-exports.json is over 64 KiB",
      })
    : undefined;
  return {
    ...folder,
    skills: skills.map(({ entry, ...skill }) => {
      const stated = "unread" in skill ? { unread: causeOf(skill.unread) } : skill;
      if (unestablished !== undefined) return { entry, ...stated, standing: "unestablished", unestablished };
      return { entry, ...stated, standing: "placed" in placement && placement.placed.has(entry) ? "managed" : "own" };
    }),
    ...(unread === undefined ? {} : { unread: causeOf(unread) }),
  };
}

async function readFolder(
  base: string,
  segments: string[],
  confine: string | undefined,
  turn: SkillReadTurn,
  signal: AbortSignal | undefined,
): Promise<Pick<ReadFolder, "skills" | "placement" | "unread">> {
  const none = { skills: [], placement: { placed: new Set<string>() } };
  const folder = locate(base, segments, confine);
  if (folder === null) return none;
  if ("unread" in folder) return { ...none, unread: folder.unread };
  let entries: string[];
  try {
    entries = readdirSync(folder.at).sort();
  } catch (error) {
    return { ...none, unread: failed(error) };
  }
  const placement = placementOf(folder.at, confine);
  const skills: ReadFolder["skills"] = [];
  for (const entry of entries) {
    // The record of what Spex placed is no skill, whatever stands there.
    if (entry === EXPORTS_MANIFEST) continue;
    await turn();
    signal?.throwIfAborted();
    const skill = readSkill(folder.at, entry, confine);
    if (skill !== null) skills.push({ entry, ...skill });
  }
  return { skills, placement };
}

/** One entry's skill, or why it was not read; null for an entry that is
 * no folder or holds no `SKILL.md`. */
function readSkill(dir: string, entry: string, confine: string | undefined): Stated | Unread | null {
  const folder = locate(dir, [entry], confine);
  if (folder === null || "unread" in folder) return folder;
  if (!statSync(folder.at, { throwIfNoEntry: false })?.isDirectory()) return null;
  const file = locate(folder.at, [SKILL_FILE], confine);
  if (file === null || "unread" in file) return file;
  const read = readBytes(file.at, SKILL_FILE_LIMIT);
  return "unread" in read ? read : frontMatter(new TextDecoder().decode(read.bytes));
}

/**
 * What the library takes as placed by Spex in a folder. It reads the
 * folder's record itself and looks at each name in it, so the record is
 * read here first: one that a link leads out of the working folder, that
 * is no readable file within the bound, or that lists anything but
 * entries of the folder tells nothing. Nor does one that is not the same
 * once the library has read it, which an installation meanwhile may
 * write.
 */
function placementOf(dir: string, confine: string | undefined): Placement {
  const record = (): { bytes: Buffer } | Unread | null => {
    const at = locate(dir, [EXPORTS_MANIFEST], confine);
    return at === null || "unread" in at ? at : readBytes(at.at, SKILL_MANIFEST_LIMIT);
  };
  const read = record();
  if (read === null) return { placed: new Set() };
  if ("unread" in read) return { unestablished: read.unread };
  try {
    const names = (JSON.parse(read.bytes.toString("utf8")) as { skills?: unknown } | null)?.skills;
    if (!Array.isArray(names) || !names.every(isEntryName)) return { unestablished: { kind: "record-malformed" } };
  } catch {
    return { unestablished: { kind: "record-malformed" } };
  }
  const placed = new Set(placedSkills(dir));
  const after = record();
  if (after === null || "unread" in after || !after.bytes.equals(read.bytes)) return { unestablished: { kind: "record-changed" } };
  return { placed };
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
    return endsAtLink(base, segments) ? { unread: { kind: "link-to-nothing" } } : null;
  }
  if (confine !== undefined && !isWithin(confine, at)) return { unread: { kind: "leads-out" } };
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

function isWithin(folder: string, path: string): boolean {
  return path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
}

/** In the case the volume spells it, so two spellings of one folder
 * compare alike. */
function realPath(path: string): string {
  return realpathSync.native(path);
}

/** A resolved path's bytes, read only from a regular file and never
 * past `limit`, however it grows meanwhile. */
function readBytes(path: string, limit: number): { bytes: Buffer } | Unread {
  try {
    const fd = openSync(path, OPEN_FLAGS);
    try {
      if (!fstatSync(fd).isFile()) return { unread: { kind: "not-regular", file: basename(path) } };
      const parts: Buffer[] = [];
      let size = 0;
      // One byte past the bound tells a file that is over it.
      while (size <= limit) {
        const part = Buffer.allocUnsafe(Math.min(16 * 1024, limit + 1 - size));
        const read = readSync(fd, part, 0, part.length, null);
        if (read === 0) return { bytes: Buffer.concat(parts) };
        parts.push(part.subarray(0, read));
        size += read;
      }
      return { unread: { kind: "too-large", file: basename(path), limit } };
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
function frontMatter(text: string): Stated | Unread {
  const opening = /^---\r?\n/.exec(text);
  if (!opening) return {};
  const closing = /\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!closing) return { unread: { kind: "front-matter-open" } };
  if (Buffer.byteLength(text.slice(opening[0].length, closing.index)) > SKILL_FRONT_MATTER_LIMIT) {
    return { unread: { kind: "front-matter-long" } };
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
  return { unread: { kind: "front-matter-unparsed", reason: messageOf(error).split("\n", 1)[0]!.replace(/:$/, "") } };
}

function failed(error: unknown): Failure {
  return { kind: "failed", reason: messageOf(error) };
}

/** A failure in the reader's words, in the language now in force. */
function causeOf(failure: Failure): string {
  switch (failure.kind) {
    case "link-to-nothing":
      return i18n._({ id: "the link leads to nothing", comment: "Why a skill folder, or a skill in it, was not read: a link standing there points at nothing" });
    case "leads-out":
      return i18n._({
        id: "not read — a link leads out of the project folder",
        comment: "Why a project's skill folder, or a skill in it, was not read: Spex reads a project's skills inside its folder alone",
      });
    case "not-regular":
      return i18n._({
        id: "{file} is not a regular file",
        values: { file: failure.file },
        comment: "Why a skill was not read: a folder, a pipe or a device stands where its file belongs; {file} is a file's name, as SKILL.md",
      });
    case "too-large":
      return i18n._({
        id: "{file} is over {limit} KiB",
        values: { file: failure.file, limit: failure.limit / 1024 },
        comment: "Why a skill was not read: its file is too large; {file} is a file's name, as SKILL.md, KiB the binary kilobyte",
      });
    case "front-matter-open":
      return i18n._({
        id: "the front matter of SKILL.md has no closing ---",
        comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, between two lines of ---",
      });
    case "front-matter-long":
      return i18n._({
        id: "the front matter of SKILL.md is over {limit} KiB",
        values: { limit: SKILL_FRONT_MATTER_LIMIT / 1024 },
        comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, KiB the binary kilobyte",
      });
    case "front-matter-unparsed":
      return i18n._({
        id: "the front matter of SKILL.md could not be read: {reason}",
        values: { reason: failure.reason },
        comment: "Why a skill was not read; front matter is the block of fields a SKILL.md opens with, and the parser's own words follow",
      });
    case "record-malformed":
      return i18n._({
        id: "it is damaged, or names something outside this folder",
        comment: "Follows 'the record of what Spex placed in this folder:': the record is damaged, or names something outside the skill folder",
      });
    case "record-changed":
      return i18n._({
        id: "it changed while it was read",
        comment: "Follows 'the record of what Spex placed in this folder:': the record was written meanwhile, as by an installation",
      });
    case "failed":
      return i18n._({
        id: "could not be read: {reason}",
        values: { reason: failure.reason },
        comment: "Why a skill folder, or a skill in it, was not read; it follows its name, and the system's own words follow",
      });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isAbsent(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}
