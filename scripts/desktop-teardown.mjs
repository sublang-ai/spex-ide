// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ESCALATION_MS } from "./desktop-runner.mjs";

/** The live smoke's SIGTERM evidence, before the driver removes the
 * scratch profile. A timed-out shutdown can still return 143. */
export async function checkDesktopTeardown(home, send, exited, waitMs = ESCALATION_MS) {
  const lease = join(home, ".lease");
  const owner = readFileSync(join(lease, "owner.json"), "utf8");
  const { token } = JSON.parse(owner);
  if (!token) throw new Error("missing root lease token before SIGTERM");
  if (!send("SIGTERM")) throw new Error("could not send SIGTERM to the app");

  let timer;
  try {
    const { code, signal } = await Promise.race([
      exited,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("app did not exit on SIGTERM")), waitMs);
      }),
    ]);
    if (code !== 143 || signal !== null) {
      throw new Error(`expected exit 143 on SIGTERM, got ${signal ?? code}`);
    }
  } finally {
    clearTimeout(timer);
  }

  if (lstatSync(lease, { throwIfNoEntry: false })) {
    throw new Error("app left the root lease held after SIGTERM");
  }
  const retired = join(home, ".lease.retired", token, "owner.json");
  if (readFileSync(retired, "utf8") !== owner) {
    throw new Error("retired root lease does not match the running app's lease");
  }
}
