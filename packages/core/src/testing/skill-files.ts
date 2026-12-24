// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import type { TestContext } from "node:test";

import type { SkillFolderReads } from "../skills.js";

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

/** The files and folders opened by sync fs, by any module, while `work`
 * runs. */
export async function openedDuring(work: () => Promise<unknown>): Promise<string[]> {
  const { openSync, readFileSync, readdirSync } = fs;
  const opened: string[] = [];
  const noting = <F extends (...args: never[]) => unknown>(original: F): F =>
    ((...args: Parameters<F>) => {
      opened.push(String(args[0]));
      return original(...args);
    }) as F;
  Object.assign(fs, { openSync: noting(openSync), readFileSync: noting(readFileSync), readdirSync: noting(readdirSync) });
  syncBuiltinESMExports();
  try {
    await work();
  } finally {
    Object.assign(fs, { openSync, readFileSync, readdirSync });
    syncBuiltinESMExports();
  }
  return opened;
}

export interface HeldReads {
  /** Settles once a read stands at its turn before an entry: it has
   * listed the folder that entry is in. */
  reached(): Promise<void>;
  /** Let the read that has stood longest go on, as far as its next turn. */
  step(): void;
  /** Let every read go on, and hold none any more. */
  release(): void;
}

/** Hold every read of the skill folders at its turn between two entries,
 * so a test decides what arrives during one. */
export function holdSkillReads(reads: SkillFolderReads): HeldReads {
  const turn = reads.turn;
  const standing: (() => void)[] = [];
  let arrived: (() => void)[] = [];
  reads.turn = () => new Promise<void>((resolve) => {
    standing.push(resolve);
    for (const notify of arrived) notify();
    arrived = [];
  });
  return {
    reached: async () => { if (standing.length === 0) await new Promise<void>((resolve) => { arrived.push(resolve); }); },
    step: () => {
      const go = standing.shift();
      if (!go) throw new Error("no read stands at its turn");
      go();
    },
    release: () => {
      reads.turn = turn;
      for (const go of standing.splice(0)) go();
    },
  };
}
