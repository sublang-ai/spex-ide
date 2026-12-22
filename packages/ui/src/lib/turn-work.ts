// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { SessionInfo } from "@sublang/spex-core/protocol";
import type { PlayerView, SessionView } from "../state/reducer.js";

/** The prompt names the role the lane served and when it opened. */
export function latestCall(view: PlayerView) {
  for (let i = view.segments.length - 1; i >= 0; i -= 1) {
    const segment = view.segments[i];
    if (segment.kind === "prompt") return segment;
  }
  return undefined;
}

/** The thread and status chips read the same evidence (run-view-37/59).
 * A trace owns its matched prompt. A parallel prompt without a trace
 * still has its own name and clock. */
export function turnWork(view: SessionView | undefined, session?: SessionInfo) {
  if (session?.live === false || !(session?.turnActive ?? view?.turnActive)) return;
  const activity = session?.turnActivity;
  // Summary and history can arrive in either order. Never borrow calls
  // or a parked frame from a different turn.
  if (activity && view?.currentTurnId != null && activity.turnId > view.currentTurnId) view = undefined;
  if (view?.waitSince === null) return; // still held for settlement
  const summary = view?.currentTurnId == null || view.currentTurnId === activity?.turnId ? activity : undefined;
  const traces = view?.stepCalls.calls.filter((call) => call.status === "running") ?? [];
  const prompts = Object.values(view?.players ?? {}).flatMap((player) => {
    if (!player.running) return [];
    const prompt = latestCall(player);
    return prompt?.callKey ? [] : [{ playerId: player.id, prompt }];
  });
  const captainCalling = !traces.length && !prompts.length && summary?.captainCalling === true;
  // Frames are ordered by depth and opening time. A new turn may
  // leave an earlier playbook parked throughout.
  const frame = view?.frames.filter((item) => item.turnId === view?.currentTurnId).at(-1);
  const entered = frame?.transitions.at(-1)?.at ?? frame?.openedAt;
  const starts = [summary?.since, view?.waitSince, entered].filter((at): at is number => at != null);
  return { traces, prompts, captainCalling, frame, since: starts.length ? Math.max(...starts) : undefined };
}
