// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills stored in the agents' skill folders (core-service-174,
// DR-274): the folders Cligent publishes for the adapters the app runs,
// the user's under the device's home or a project's under its working
// folder. Folders and file types are read, never a file's content, and
// nothing is kept or written. What failed is a code the interface words.

import { lstat, readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

import { getNativeSkillSupport } from "@sublang/cligent";

import { adapterNameSchema, type AdapterName, type SkillFolder, type SkillReadCause } from "./protocol.js";

/** The most entries of one folder looked at (core-service-174). */
export const SKILL_ENTRY_LIMIT = 1000;

/** Where a path leads: its real path, nothing there, or why it was not
 * followed. */
type Found = { real: string } | { absent: true } | { cause: SkillReadCause };

/**
 * The skill folders of one scope, each read once for the adapters that
 * share it: under the `home`, following links, or under a `project`'s
 * working folder, reading nothing outside it.
 */
export async function readSkillFolders(scope: "user" | "project", base: string): Promise<SkillFolder[]> {
  const adapters = new Map<string, AdapterName[]>();
  for (const adapter of adapterNameSchema.options) {
    const label = getNativeSkillSupport(adapter)?.folders[scope];
    if (label !== undefined) adapters.set(label, [...(adapters.get(label) ?? []), adapter]);
  }
  return Promise.all([...adapters].map(async ([label, names]) => {
    const segments = label.split("/").filter((segment) => segment !== "~");
    return { path: join(base, ...segments), label, adapters: names, ...(await readFolder(base, segments, scope === "project")) };
  }));
}

type FolderRead =
  | { state: "absent" }
  | { state: "unread"; cause: SkillReadCause }
  | { state: "read"; skills: string[]; unread: { name: string; cause: SkillReadCause }[]; limit?: number };

async function readFolder(base: string, segments: readonly string[], confined: boolean): Promise<FolderRead> {
  // One step at a time, so a link on the way is judged before what lies
  // beyond it is looked at.
  let found = await follow(base);
  const root = confined && "real" in found ? found.real : undefined;
  for (const segment of segments) {
    if (!("real" in found)) break;
    const parent = found.real;
    found = await follow(join(parent, segment), root);
    // Nothing lies beyond a file, which is no folder that is missing.
    if ("absent" in found && (await stat(parent).then((it) => !it.isDirectory(), () => false))) found = { cause: "not_folder" };
  }
  if ("absent" in found) return { state: "absent" };
  if ("cause" in found) return { state: "unread", cause: found.cause };
  let names: string[];
  try {
    names = (await readdir(found.real)).sort();
  } catch (error) {
    return { state: "unread", cause: causeOf(error) };
  }
  const skills: string[] = [];
  const unread: { name: string; cause: SkillReadCause }[] = [];
  for (const name of names.slice(0, SKILL_ENTRY_LIMIT)) {
    const entry = await readEntry(join(found.real, name), root);
    if (entry === "skill") skills.push(name);
    else if (entry !== undefined) unread.push({ name, cause: entry });
  }
  return { state: "read", skills, unread, ...(names.length > SKILL_ENTRY_LIMIT ? { limit: SKILL_ENTRY_LIMIT } : {}) };
}

/** Whether an entry is a folder holding a regular `SKILL.md`, or why
 * that could not be told; undefined where it is no skill. */
async function readEntry(path: string, root: string | undefined): Promise<"skill" | SkillReadCause | undefined> {
  try {
    const entry = await follow(path, root);
    // Listed a moment ago, so one that is gone could not be looked at.
    if (!("real" in entry)) return "cause" in entry ? entry.cause : "failed";
    if (!(await stat(entry.real)).isDirectory()) return undefined;
    const file = await follow(join(entry.real, "SKILL.md"), root);
    if (!("real" in file)) return "cause" in file ? file.cause : undefined;
    return (await stat(file.real)).isFile() ? "skill" : undefined;
  } catch (error) {
    return causeOf(error);
  }
}

async function follow(path: string, root?: string): Promise<Found> {
  let real: string;
  try {
    real = await realpath(path);
  } catch (error) {
    if (!missing(error)) return { cause: causeOf(error) };
    // Nothing there, or a link to nothing.
    return lstat(path).then(() => ({ cause: "broken_link" }), (cause: unknown) => (missing(cause) ? { absent: true } : { cause: causeOf(cause) }));
  }
  if (root === undefined) return { real };
  const rel = relative(root, real);
  return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? { cause: "outside" } : { real };
}

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;

const missing = (error: unknown): boolean => ["ENOENT", "ENOTDIR"].includes(codeOf(error) ?? "");

function causeOf(error: unknown): SkillReadCause {
  switch (codeOf(error)) {
    case "EACCES":
    case "EPERM":
      return "denied";
    case "ELOOP":
      return "broken_link";
    case "ENOTDIR":
      return "not_folder";
    default:
      return "failed";
  }
}
