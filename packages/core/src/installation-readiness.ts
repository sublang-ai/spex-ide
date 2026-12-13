// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import * as cligent from "@sublang/cligent";
import { i18n } from "./i18n.js";
import type { AdapterName } from "./protocol.js";

// The part of Cligent's installation verdict Spex presents (DR-090).
// The published 0.40 declarations lack these types. Assigning the module
// below also checks this boundary against the candidate at build time.
type Guidance =
  | { kind: "command"; commands: readonly string[]; location?: string; destinationTree?: string }
  | { kind: "host"; owner: string; path: string }
  | { kind: "manual"; instruction: string; location: string }
  | { kind: "none"; reason: "restart" | "ready" }
  | { kind: "none"; reason: "node-version"; running: string; required: string }
  | { kind: "none"; reason: "unsupported-host"; platform: string; arch: string };

interface Verdict {
  state: cligent.RuntimeReadiness["state"];
  target: cligent.RuntimeTarget;
  diagnostic?: string;
  repair: { guidance: Guidance };
}

export type InstallationProbe = (adapter: AdapterName) => Promise<readonly Verdict[]>;
const runtime: typeof cligent & { getAgentRuntimeReadiness?: InstallationProbe } = cligent;
export const installationProbe = runtime.getAgentRuntimeReadiness;

function guidanceText(guidance: Guidance, diagnostic: string): string[] {
  switch (guidance.kind) {
    case "command": {
      const { commands, location, destinationTree } = guidance;
      return [
        location
          ? i18n._({ id: "Run the repair commands in {location}.", values: { location } })
          : i18n._("Use the repair commands for this installation."),
        ...(destinationTree && !diagnostic.includes(destinationTree)
          ? [i18n._({ id: "The repair targets {destinationTree}.", values: { destinationTree } })]
          : []),
        ...commands.filter((command) => !diagnostic.includes(command)),
      ];
    }
    case "host":
      return [i18n._({
        id: "Repair the host application {owner} at {path}.",
        values: { owner: guidance.owner, path: guidance.path },
      })];
    case "manual":
      return [
        i18n._({ id: "Follow the manual instructions for {location}.", values: { location: guidance.location } }),
        ...(diagnostic.includes(guidance.instruction) ? [] : [guidance.instruction]),
      ];
    case "none":
      switch (guidance.reason) {
        case "restart": return [i18n._("Restart the process to load the replacement.")];
        case "node-version": return [i18n._({
          id: "Node.js {running} does not meet the requirement {required}.",
          values: { running: guidance.running, required: guidance.required },
        })];
        case "unsupported-host": return [i18n._({
          id: "This platform is unsupported ({platform}-{arch}).",
          values: { platform: guidance.platform, arch: guidance.arch },
        })];
        case "ready": return [];
      }
  }
}

/** Keep the full diagnostic intact. It often already includes the
 * supplied commands or instruction. Never infer a repair from the text. */
export async function installationFaults(adapter: AdapterName, probe: InstallationProbe): Promise<string[]> {
  try {
    const faults: string[] = [];
    for (const { state, target, repair, diagnostic = "" } of await probe(adapter)) {
      if (state !== "missing" && state !== "unsupported") continue;
      const runtime = target.kind === "cli" ? target.command : target.package;
      const status = state === "missing"
        ? i18n._({ id: "{runtime} is missing or unavailable.", values: { runtime } })
        : i18n._({ id: "{runtime} is unsupported.", values: { runtime } });
      faults.push([status, ...guidanceText(repair.guidance, diagnostic), diagnostic].filter(Boolean).join("\n"));
    }
    return faults;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = i18n._({ id: "The runtime check for {adapter} failed.", values: { adapter } });
    return [detail ? `${message}\n${detail}` : message];
  }
}
