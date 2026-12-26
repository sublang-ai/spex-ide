// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

/** Observe the dispatched player's provider output, excluding local startup. */
export function livePlayerOutput(records, prompt) {
  const { playerId, turnId } = prompt.record;
  if (!Number.isInteger(turnId)) throw new Error("missing turn ID on player prompt");
  const nonempty = (value) => typeof value === "string" && value.trim() !== "";
  let diagnostic = "";
  for (const message of records) {
    if (message.sessionId !== prompt.sessionId || message.seq <= prompt.seq) continue;
    const record = message.record;
    if (record.turnId !== turnId) continue;
    let terminal;
    if (record.type === "player_event" && record.playerId === playerId) {
      const event = record.event;
      const payload = event.payload ?? {};
      if (
        (event.type === "text" && nonempty(payload.content)) ||
        (event.type === "text_delta" && nonempty(payload.delta)) ||
        (event.type === "thinking" && nonempty(payload.summary)) ||
        (["tool_use", "tool_result"].includes(event.type) &&
          nonempty(payload.toolUseId) && nonempty(payload.toolName))
      ) return message;
      if (event.type === "error") diagnostic = [payload.code, payload.message].filter(Boolean).join(": ");
      if (event.type === "done") terminal = payload.status ?? "done";
    }
    if (record.type === "player_finished" && record.playerId === playerId) {
      terminal = record.result?.status ?? "finished";
    }
    if (["turn_finished", "turn_aborted"].includes(record.type)) terminal = record.type;
    if (terminal) {
      throw new Error(`coder ${playerId} ended (${terminal}) before provider output${diagnostic ? `: ${diagnostic}` : ""}`);
    }
  }
  return undefined;
}

/** Only a Boss stop of the dispatched turn counts. A runtime failure
 * can also acknowledge the request, emit turn_aborted and release. */
export function releasedAfterAbort(messages, output, reply) {
  if (reply.aborted !== true) throw new Error("the turn ended before the abort path could be exercised");
  const { sessionId, seq, record: { turnId } } = output;
  let stopped = false;
  for (const message of messages) {
    if (message.type === "record" && message.sessionId === sessionId &&
        message.seq > seq && message.record.turnId === turnId) {
      const { type, reason } = message.record;
      if (type === "turn_finished") throw new Error("the dispatched turn finished instead of aborting");
      if (type === "turn_aborted") {
        if (reason !== "aborted by the Boss") throw new Error(`unexpected abort reason: ${reason}`);
        stopped = true;
      }
    }
    if (!stopped || message.type !== "session.state" || message.session.id !== sessionId) continue;
    const state = message.session;
    if (state.live !== false || state.turnActive !== false) continue;
    if (state.continuable !== true || state.recovery !== undefined) {
      throw new Error(`session cannot continue without recovery: ${state.continuationReason ?? sessionId}`);
    }
    return true;
  }
  return false;
}
