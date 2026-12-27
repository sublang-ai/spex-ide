#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The required CI verdict (release-44, DR-199, DR-270). Missing, failed or
// unexpectedly skipped checks must never satisfy the merge/release gate.
import { resolve } from "node:path";

function boolean(value, name) {
  if (value !== "true" && value !== "false") throw new Error(`${name} must be true or false`);
  return value === "true";
}

/** Where the selection reaches the core, a Linux row runs it in
 * this many parts on runners of their own, beside one runner for the rest
 * of its suites (release-34, DR-229). */
export const CORE_PARTS = 4;

/** The macOS row's two jobs, each half of the core's files, so a release,
 * validating in stages, asks for at most three macOS runners at once
 * (release-34, DR-266). The largest files are dealt to part 1 first, so the
 * rest rides with part 2. */
export const MACOS_PARTS = ["core 1/2", "rest+core 2/2"];

export function testMatrix(full, affected) {
  const all = boolean(full, "full");
  if (typeof affected !== "string") throw new Error("affected is missing");
  const workspaces = new Set(affected.split(/\s+/));
  const reachesCore = workspaces.has("all") || workspaces.has("packages/core");
  const parts = reachesCore ? ["rest", ...Array.from({ length: CORE_PARTS }, (_, i) => `core ${i + 1}/${CORE_PARTS}`)] : ["all"];
  const rows = (os, node, split = parts) => split.map((part) => ({ os, "node-version": node, part }));
  const merge = rows("ubuntu-latest", 22);
  if (!all) return { include: merge };
  // Windows runs its own subset in one job; see the workflow's Windows steps.
  return { include: [
    ...merge, ...rows("ubuntu-latest", 24), ...rows("macos-latest", 22, MACOS_PARTS),
    { os: "windows-latest", "node-version": 22, part: "all" },
  ] };
}

export function verifyChecks(needs) {
  if (needs?.changes?.result !== "success") throw new Error("changes did not succeed");
  const outputs = needs.changes.outputs;
  const full = boolean(outputs?.full, "full");
  const docsOnly = boolean(outputs?.["docs-only"], "docs-only");
  if (outputs?.channel !== "app") throw new Error("unknown validation channel");
  // Empty job outputs disappear from GitHub's needs JSON. The encoded
  // selection remains present even for documentation or script tests alone.
  const affected = JSON.parse(outputs?.["affected-json"] ?? "null");
  if (typeof affected !== "string") throw new Error("affected is missing");
  if (docsOnly && affected !== "") throw new Error("documentation has a nonempty selection");
  if (full && (docsOnly || affected !== "all")) {
    throw new Error("full validation has an incomplete selection");
  }
  const expected = {
    test: !docsOnly,
    journeys: full,
    "desktop-browser": full,
  };
  const results = [];
  for (const [name, selected] of Object.entries(expected)) {
    const wanted = selected ? "success" : "skipped";
    const actual = needs[name]?.result;
    if (actual !== wanted) throw new Error(`${name}: expected ${wanted}, got ${actual ?? "missing"}`);
    results.push(`${name}: ${selected ? "passed" : "not selected"}`);
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  try {
    if (process.argv[2] === "--matrix") {
      const { CI_FULL: full, CI_AFFECTED: affected } = process.env;
      console.log(`matrix=${JSON.stringify(testMatrix(full, affected))}`);
    } else {
      if (process.argv.length > 2) throw new Error("unknown argument");
      console.log(verifyChecks(JSON.parse(process.env.CI_NEEDS ?? "null")).join("\n"));
    }
  } catch (error) {
    console.error(`CI checks: ${error.message}`);
    process.exitCode = 1;
  }
}
