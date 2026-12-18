// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { getAgentRuntimeReadiness, type AgentRuntimeReadiness, type RuntimeRepairGuidance } from "@sublang/cligent";
import { i18n } from "./i18n.js";
import type { AdapterName } from "./protocol.js";

// Present Cligent's installation verdict and repair without duplicating
// its version-only classification or SDK layout rules (DR-090).
type Verdict = Pick<AgentRuntimeReadiness, "state" | "target" | "diagnostic"> & {
  repair: Pick<AgentRuntimeReadiness["repair"], "guidance">;
};
export type InstallationProbe = (adapter: AdapterName) => Promise<readonly Verdict[]>;
export const installationProbe: InstallationProbe = getAgentRuntimeReadiness;

function guidanceText(guidance: RuntimeRepairGuidance, diagnostic: string): string[] {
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
        ...commands,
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
        guidance.instruction,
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
      const guidance = guidanceText(repair.guidance, diagnostic).filter((line) => !diagnostic.includes(line));
      faults.push([status, ...guidance, diagnostic].filter(Boolean).join("\n"));
    }
    return faults;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = i18n._({ id: "The runtime check for {adapter} failed.", values: { adapter } });
    return [detail ? `${message}\n${detail}` : message];
  }
}
