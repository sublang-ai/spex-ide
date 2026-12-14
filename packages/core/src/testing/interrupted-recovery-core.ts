// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A real core killed after an accepted control has started its turn,
// before the real shell can move the parked run. An observed abort or
// shutdown would settle the turn instead of leaving crash uncertainty.
import { CoreService } from "../service.js";
import { failingScript } from "./demo.js";
import { fakeAdapterImports } from "./fake-adapter.js";
import { createScriptedCaptain } from "./scripted-captain.js";

const [configPath, dataDir, home] = process.argv.slice(2);
if (!configPath || !dataDir || !home) throw new Error("usage: interrupted-recovery-core <configPath> <dataDir> <home>");
const service = await CoreService.start({
  token: "test", configPath, dataDir, home, own: "tester", env: {}, watchConfig: false,
  adapterImports: fakeAdapterImports(failingScript()).imports,
  adapterRuntime: () => ({ usable: true }),
  systemLanguages: ["en"],
  captainFactory: async () => createScriptedCaptain(async () => {
    // SessionManager awaits the durable turn-start/control-kind records
    // before this fixture, then forwards to the real Captain shell.
    process.stdout.write("READY\n");
    await new Promise<void>(() => {});
  }),
});
process.stdout.write(`PORT ${service.port()}\n`);
