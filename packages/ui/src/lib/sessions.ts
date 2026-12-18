// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { DerivedIntent, SessionInfo } from "@sublang/spex-core/protocol";

/** Match the core's currentSession (core-service-93, DR-051). Now and
 * Start must agree even when the latest conversation needs Restore. */
export function currentSessionOf(
  sessions: readonly SessionInfo[],
  projectId: string,
): SessionInfo | undefined {
  const own = sessions.filter(
    (session) => session.projectId === projectId && session.runsOn === undefined,
  );
  return (
    own.find((session) => session.live) ??
    own
      .filter(
        (session) => !session.externalWriter && (session.continuable || session.recovery),
      )
      .sort(
        (a, b) => (b.endedAt ?? b.createdAt) - (a.endedAt ?? a.createdAt),
      )[0]
  );
}

/** History the core cannot continue: read-only, and named so. */
export function isHistory(session: SessionInfo): boolean {
  return (
    !session.live &&
    !session.continuable &&
    !session.externalWriter &&
    !session.recovery
  );
}

/** Whether the project holds a finished conversation serving no intent
 * (dashboard-8): a session that has held a turn and holds none in
 * flight, with no open intent bound to it (dashboard-33) — work sent as
 * chat turns, which the sidebar lists and History, being done work
 * alone, never does (DR-038). */
export function hasUnservedFinishedConversation(
  sessions: readonly SessionInfo[],
  intents: readonly DerivedIntent[],
  projectId: string,
): boolean {
  const served = new Set(
    intents
      .filter(
        (derived) =>
          derived.state === "working" ||
          derived.state === "interrupted" ||
          derived.state === "finished",
      )
      .map((derived) => derived.intent.dispatched?.sessionId),
  );
  return sessions.some(
    (session) =>
      session.projectId === projectId &&
      session.turns > 0 &&
      !session.live &&
      session.turnActive !== true &&
      !served.has(session.id),
  );
}
