// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The core says each case in the person's words (core-service-145,
// DR-172): no message of its English catalog names the home, a
// placement, an origin, a unit, a device, a Space or a spex repository.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** The words no message of the core says (core-service-145). */
const NEVER_SAID: readonly RegExp[] = [
  ...["seat", "ticket", "home", "placement", "origin", "unit", "device", "spex repository"].map((word) => new RegExp(`\\b${word}s?\\b`, "i")),
  // The service by its name; a space between words is a space.
  /\bSpaces?\b/,
];

/** Every message id of a PO catalog, its continuation lines joined. */
function messageIds(catalog: string): string[] {
  const ids: string[] = [];
  for (const entry of catalog.split(/\n\s*\n/)) {
    const lines = entry.split("\n");
    const start = lines.findIndex((line) => line.startsWith("msgid "));
    if (start < 0) continue;
    let id = "";
    for (const line of lines.slice(start)) {
      if (line !== lines[start] && !line.startsWith("\"")) break;
      const quoted = /"((?:[^"\\]|\\.)*)"\s*$/.exec(line);
      if (quoted) id += quoted[1].replace(/\\"/g, "\"").replace(/\\n/g, "\n").replace(/\\\\/g, "\\");
    }
    if (id.length > 0) ids.push(id);
  }
  return ids;
}

test("core-service-146: no message of the core's English catalog says home, placement, origin, unit, device, Space or spex repository as a word", () => {
  const catalog = readFileSync(new URL("../src/locales/en/messages.po", import.meta.url), "utf8");
  const ids = messageIds(catalog);
  assert.ok(ids.length > 100, `the catalog reads as messages: ${ids.length}`);
  // A placeholder's name is the translator's, never the reader's: what
  // stands in it is a value, not a word of the message.
  const said = ids.filter((id) => {
    const words = id.replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "");
    return NEVER_SAID.some((word) => word.test(words));
  });
  assert.deepEqual(said, [], "every message names things as the surfaces do (core-service-145)");
});
