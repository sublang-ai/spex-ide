// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { CoreService } from "../service.js";

/** Resolves once a core's environments stand idle and the configuration
 * they changed is read: a start installs them only after it admits
 * clients (environments-60), so a test needing them installed waits. */
export async function environmentsSettled(service: CoreService): Promise<void> {
  const core = service as unknown as { environments: { operations: Set<Promise<void>> }; reloading?: Promise<void> };
  // One operation may begin another as it ends.
  while (core.environments.operations.size > 0) {
    await Promise.all(core.environments.operations);
    await new Promise((resolve) => setImmediate(resolve));
  }
  await core.reloading;
}
