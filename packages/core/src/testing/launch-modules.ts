// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The module of each playbook a Spex config enables, for a fixture that
// hands that config to Playbook's launcher beside the core (DR-105,
// environments-9). Spex's config names no `from`; the launcher takes
// each module supplied at launch. The modules are the installed
// Playbook's own, so a fixture needs no environment installed yet.

import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

import { installedPlaybookModule } from "./default-playbooks.js";

/** Playbook id to the absolute path of its registry module, for every
 * playbook the config at `configPath` enables. */
export function defaultLaunchModules(configPath: string): Record<string, string> {
  const top = parseYaml(readFileSync(configPath, "utf8")) as { playbooks?: Record<string, unknown> } | null;
  return Object.fromEntries(Object.keys(top?.playbooks ?? {}).map((id) => [id, installedPlaybookModule(id)]));
}
