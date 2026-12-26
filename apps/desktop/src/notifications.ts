// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { I18n } from "@lingui/core";
import type { CoreService, RecordEnvelope } from "@sublang/spex-core";
import { NOTIFICATION_DEFAULTS, type AttentionEntry } from "@sublang/spex-core/protocol";

export type NotificationSink = "bell" | "desktop";

export interface AppNotification {
  event: keyof typeof NOTIFICATION_DEFAULTS;
  sink: NotificationSink;
  title: string;
  body: string;
  sessionId: string;
}

function titled(i18n: I18n, event: string, project?: string): string {
  if (!project) return event;
  return i18n._({
    id: "{event} — {project}",
    comment: "Notification title: what happened, then the name of the project it happened in",
    values: { event, project },
  });
}

/** Resolve a configured sink (off|bell|desktop), or null for silence. */
function sinkFor(
  prefs: Record<string, string>,
  event: keyof typeof NOTIFICATION_DEFAULTS,
): NotificationSink | null {
  const value = prefs[event] ?? NOTIFICATION_DEFAULTS[event];
  if (value === "off") return null;
  return value === "bell" ? "bell" : "desktop";
}

/** Only the three configurable events come from records (app-shell-3). */
export function notificationFor(
  envelope: RecordEnvelope,
  prefs: Record<string, string>,
  i18n: I18n,
  projectOf: (sessionId: string) => string | undefined,
): AppNotification | null {
  if (envelope.hidden) return null;
  const record = envelope.record as unknown as Record<string, unknown> & {
    type: string;
  };
  const sessionId = envelope.sessionId;
  const title = (event: string) => titled(i18n, event, projectOf(sessionId));

  switch (record.type) {
    case "turn_finished": {
      const sink = sinkFor(prefs, "turn_finished");
      if (!sink) return null;
      return {
        event: "turn_finished",
        sink,
        title: title(i18n._("Turn finished")),
        body: i18n._("The Captain finished your turn."),
        sessionId,
      };
    }
    case "turn_aborted": {
      const sink = sinkFor(prefs, "turn_aborted");
      if (!sink) return null;
      return {
        event: "turn_aborted",
        sink,
        title: title(i18n._("Turn aborted")),
        body: String(
          record.reason ??
            i18n._({
              id: "aborted",
              comment: "Notification body when an aborted turn names no reason",
            }),
        ),
        sessionId,
      };
    }
    case "player_finished": {
      const sink = sinkFor(prefs, "player_finished");
      if (!sink) return null;
      const result = record.result as { status?: string } | undefined;
      return {
        event: "player_finished",
        sink,
        title: title(i18n._("Player finished")),
        body: i18n._("{playerId} {status}", {
          playerId: String(
            record.playerId ??
              i18n._({
                id: "player",
                comment: "Stands in for a player the record does not name",
              }),
          ),
          status: String(
            result?.status ??
              i18n._({
                id: "finished",
                comment: "Stands in for a result the record does not name",
              }),
          ),
        }),
        sessionId,
      };
    }
    default:
      return null;
  }
}

// Presentation and stats may change while the same interruption stands.
function interruptionId(entry: AttentionEntry): string {
  return JSON.stringify([entry.projectId, entry.sessionId, entry.kind, entry.runId, entry.turnId, entry.since]);
}

function interrupted(entry: AttentionEntry): boolean {
  return entry.band === "interrupted" && (entry.kind === "question" || entry.kind === "failure");
}

export function newInterruptions(
  previous: readonly AttentionEntry[],
  current: readonly AttentionEntry[],
): AttentionEntry[] {
  const standing = new Set(previous.filter(interrupted).map(interruptionId));
  return current.filter((entry) => interrupted(entry) && !standing.has(interruptionId(entry)));
}

interface DesktopOperations {
  platform: NodeJS.Platform;
  setBadgeCount(count: number): void;
  beep(): void;
  Notification: {
    isSupported(): boolean;
    new (options: { title: string; body: string }): {
      on(event: "click", listener: () => void): void;
      show(): void;
    };
  };
  focusWindow(): void;
}

/** Install the OS handlers on the embedded core. Each ledger reading
 * supplies both the badge and the interruptions (app-shell-4, app-shell-48). */
export function installNotificationHandlers(
  service: CoreService,
  reader: () => I18n,
  os: DesktopOperations,
): void {
  function post(title: string, body: string): void {
    if (!os.Notification.isSupported()) return;
    const shown = new os.Notification({ title, body });
    shown.on("click", os.focusWindow);
    shown.show();
  }

  service.events.onRecord = (envelope) => {
    const notification = notificationFor(envelope, service.notificationPrefs(), reader(),
      (sessionId) => service.sessionProjectName(sessionId));
    if (notification?.sink === "bell") os.beep();
    else if (notification) post(notification.title, notification.body);
  };

  function readLedger(): AttentionEntry[] {
    const { badge, attention } = service.ledger();
    if (os.platform === "darwin") os.setBadgeCount(badge);
    return attention;
  }

  let previous = readLedger();
  // A clarification or recovery can temporarily hide an interruption.
  // Keep only identities across those gaps, including the startup baseline.
  const seen = new Set(previous.filter(interrupted).map(interruptionId));
  service.events.onLedgerChange = () => {
    const current = readLedger();
    for (const entry of newInterruptions(previous, current)) {
      const id = interruptionId(entry);
      if (seen.has(id)) continue;
      seen.add(id);
      const i18n = reader();
      const project = service.projectName(entry.projectId);
      if (entry.kind === "question") {
        post(titled(i18n, i18n._("A player needs you"), project),
          entry.questionExcerpt ?? i18n._("A playbook is waiting for your reply."));
      } else {
        post(titled(i18n, i18n._("Playbook failed"), project),
          i18n._("A failure needs your attention."));
      }
    }
    previous = current;
  };
}
