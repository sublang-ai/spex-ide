// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Guards in the spec view (DR-261): read a project's guards with the
// CLI library's `readGuards` beside the spec tree (spec-view-74), each
// binding carrying the names of the files in its folder and each guard
// how it stands against its check record, and serve one
// of a guard's files read-only, confined to the project's `guards/`
// directory (guards.read, spec-view-75). Sync fs, as specs.ts: the
// reads are small and happen on request.

import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";

import { readGuards } from "@sublang/spex/guards";

import { i18n } from "./i18n.js";
import type { SpecGuardInfo } from "./protocol.js";

/** The largest guard file `guards.read` serves (spec-view-75). */
export const GUARD_FILE_LIMIT = 1024 * 1024;

export interface ProjectGuards {
  guards: SpecGuardInfo[];
  /** A tree notice where the library threw; the guards are then none. */
  notice?: string;
}

/**
 * The project's guards as the library gives them, each binding with
 * the regular files directly in its folder, in name order; none, with
 * a notice in the library's words, where the library throws
 * (spec-view-74).
 */
export function readProjectGuards(projectPath: string): ProjectGuards {
  let entries;
  try {
    entries = readGuards(projectPath);
  } catch (error) {
    return {
      guards: [],
      notice: i18n._({
        id: "guards could not be read: {reason}",
        values: { reason: error instanceof Error ? error.message : String(error) },
        comment: "Spec notice: the project's guards were not read; the library's own words follow",
      }),
    };
  }
  return {
    // Each entry as the library gives it, its `checked` included.
    guards: entries.map((entry) => ({
      ...entry,
      binding:
        entry.binding === null
          ? null
          : { ...entry.binding, files: bindingFiles(projectPath, entry.binding.path) },
    })),
  };
}

function bindingFiles(projectPath: string, relPath: string): string[] {
  try {
    return readdirSync(join(projectPath, ...relPath.split("/")), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return [];
  }
}

export type ResolvedGuardPath =
  | { ok: true; path: string; rel: string }
  | { ok: false; code: "invalid_request" | "not_found"; message: string };

/**
 * Resolve `<project>/<relPath>` with confinement to the project's
 * `guards/` directory: relative paths under `guards/` only, no `..`,
 * no symlink leaving `guards/`, and a regular file (spec-view-75).
 */
export function resolveGuardPath(projectPath: string, relPath: string): ResolvedGuardPath {
  if (isAbsolute(relPath) || /^[\\/]/.test(relPath) || /^[A-Za-z]:/.test(relPath)) {
    return {
      ok: false,
      code: "invalid_request",
      message: i18n._({
        id: "path must be relative to the project",
        comment: "Refusal: a guard's file is named by its path from the project's root",
      }),
    };
  }
  const segments = relPath.split(/[\\/]+/).filter((segment) => segment !== "" && segment !== ".");
  if (segments.some((segment) => segment === "..")) {
    return {
      ok: false,
      code: "invalid_request",
      message: i18n._({
        id: "path may not escape guards/",
        comment: "Refusal: the path asked for leads out of the guards/ directory",
      }),
    };
  }
  if (segments.length < 2 || segments[0] !== "guards") {
    return {
      ok: false,
      code: "invalid_request",
      message: i18n._({
        id: "only files under guards/ can be read",
        comment: "Refusal; `guards/` is the directory's name and stays as it is",
      }),
    };
  }
  const rel = segments.join("/");
  const missing = (): string => noGuardFile(rel);
  const abs = join(projectPath, ...segments);
  let stats;
  try {
    stats = statSync(abs);
  } catch {
    return { ok: false, code: "not_found", message: missing() };
  }
  let guardsReal: string;
  let real: string;
  try {
    guardsReal = realpathSync(join(projectPath, "guards"));
    real = realpathSync(abs);
  } catch {
    return { ok: false, code: "not_found", message: missing() };
  }
  if (!real.startsWith(guardsReal + sep)) {
    return {
      ok: false,
      code: "invalid_request",
      message: i18n._({
        id: "path resolves outside guards/",
        comment: "Refusal: a link made the path leave the project's guards/ directory",
      }),
    };
  }
  if (!stats.isFile()) {
    return { ok: false, code: "not_found", message: missing() };
  }
  return { ok: true, path: abs, rel };
}

export type GuardFileRead =
  | { ok: true; path: string; text: string }
  | { ok: false; code: "invalid_request" | "not_found"; message: string };

/** One guard file's text, read-only: at most 1 MiB of UTF-8 text
 * (spec-view-75). */
export function readGuardFile(projectPath: string, relPath: string): GuardFileRead {
  const resolved = resolveGuardPath(projectPath, relPath);
  if (!resolved.ok) return resolved;
  let bytes: Buffer;
  try {
    if (statSync(resolved.path).size > GUARD_FILE_LIMIT) return tooLarge();
    bytes = readFileSync(resolved.path);
  } catch {
    return { ok: false, code: "not_found", message: noGuardFile(resolved.rel) };
  }
  if (bytes.length > GUARD_FILE_LIMIT) return tooLarge();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      code: "invalid_request",
      message: i18n._({
        id: "the file is not UTF-8 text",
        comment: "Refusal: a guard's file holds bytes that are not text, so it is not shown",
      }),
    };
  }
  return { ok: true, path: resolved.rel, text };
}

function noGuardFile(rel: string): string {
  return i18n._({
    id: "no guard file at {path}",
    values: { path: rel },
    comment: "Refusal: nothing readable stands at the path under guards/",
  });
}

function tooLarge(): { ok: false; code: "invalid_request"; message: string } {
  return {
    ok: false,
    code: "invalid_request",
    message: i18n._({
      id: "the file is over 1 MiB",
      comment: "Refusal: a guard's file is too large to show; MiB is the binary megabyte",
    }),
  };
}
