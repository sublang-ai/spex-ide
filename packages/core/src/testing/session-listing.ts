// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { ServerMessage } from "../protocol.js";

/** Wait for this connection's complete startup listing, including exclusions. */
export function sessionsRead(message: ServerMessage): boolean {
  return message.type === "sessions.reading" && message.projectIds.length === 0;
}
