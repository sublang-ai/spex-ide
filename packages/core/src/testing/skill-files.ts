// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import type { TestContext } from "node:test";

/** Count the `SKILL.md` files opened from here to the end of the test, by
 * any module: how far a read of the skill folders got. */
export function countSkillFiles(t: TestContext): () => number {
  const original = fs.openSync;
  let opened = 0;
  fs.openSync = (path, ...rest) => {
    if (basename(String(path)) === "SKILL.md") opened += 1;
    return original(path, ...rest);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs.openSync = original;
    syncBuiltinESMExports();
  });
  return () => opened;
}
