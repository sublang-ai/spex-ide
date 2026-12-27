// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Protocol client: one WebSocket to the core, promise-based commands,
// and a message fan-out. Renders nothing; owns no view state.

import {
  PROTOCOL_VERSION,
  type Channel,
  type Command,
  type CommandResults,
  type ServerMessage,
} from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";

export type ConnectionStatus = "connecting" | "open" | "closed" | "mismatch";

export interface SpexClientOptions {
  url: string;
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: ConnectionStatus) => void;
  /** Reconnect backoff in ms; 0 disables reconnect (tests). */
  reconnectMs?: number;
  webSocketFactory?: (url: string) => WebSocket;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/** How long a command's reply is awaited where no caller names a wait:
 * the default suits a reply the core composes itself (DR-010 §5). */
const DEFAULT_TIMEOUT_MS = 30_000;

const COMMAND_TIMEOUT_MS: Partial<Record<Command["type"], number>> = {
  // Creation owns configuration/runtime initialization. Wait for its reply
  // or connection failure; a UI deadline cannot cancel that owned work.
  "session.create": 0,
  // The core goes on with a turn, a run's control or a registration that
  // the UI stops waiting for, and the reader would send it again (DR-181).
  "turn.submit": 0,
  "session.control": 0,
  "project.register": 0,
  // Connecting reads the repository first, and Git takes what it takes.
  "records.connect": 0,
  // A reset resolves at the registry before it replies.
  "environment.reset": 0,
  // An Update waits for its own end (environments-35): the registry and
  // the downloads take what they take.
  "environment.resolve": 0,
};

export class SpexCommandError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** The refusal's facts, apart from its words (core-service-111). */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "SpexCommandError";
  }
}

export class SpexClient {
  private readonly options: SpexClientOptions;
  private socket?: WebSocket;
  private nextId = 0;
  private readonly pending = new Map<string, Pending>();
  // Between hello and the first sessions.reading, a dependency may
  // belong to any project. Keep only this connection's evidence.
  private reading?: Set<string>;
  private readonly servedSessions = new Map<string, string>();
  private readonly servedIntents = new Map<string, string>();
  private closedByUser = false;
  private mismatched = false;
  /** The redial a dropped socket set off, while it waits. */
  private reconnectTimer?: ReturnType<typeof setTimeout>;

  constructor(options: SpexClientOptions) {
    this.options = options;
  }

  connect(): void {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.closedByUser = false;
    this.reading = undefined;
    this.servedSessions.clear();
    this.servedIntents.clear();
    this.options.onStatus("connecting");
    const factory =
      this.options.webSocketFactory ?? ((url: string) => new WebSocket(url));
    const socket = factory(this.options.url);
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      if (this.socket !== socket) return;
      const message = JSON.parse(String(event.data)) as ServerMessage;
      if (message.type === "hello") {
        if (message.protocolVersion !== PROTOCOL_VERSION) {
          // A version skew never heals by retrying; halt reconnection
          // so the UI can show an actionable mismatch state.
          this.closedByUser = true;
          this.mismatched = true;
          this.options.onStatus("mismatch");
          socket.close();
          return;
        }
        this.options.onStatus("open");
      }
      if (message.type === "sessions.reading") {
        this.reading = new Set(message.projectIds);
        if (!this.reading.size) {
          this.servedSessions.clear();
          this.servedIntents.clear();
        }
      } else if (message.type === "session.state" && this.reading?.size) {
        this.servedSessions.set(message.session.id, message.session.projectId);
      } else if (message.type === "session.removed") {
        this.servedSessions.delete(message.sessionId);
      }
      if (message.type === "reply") {
        const pending = this.pending.get(message.id);
        if (pending) {
          this.pending.delete(message.id);
          if (message.ok) pending.resolve(message.result);
          else
            pending.reject(
              new SpexCommandError(
                message.error.code,
                message.error.message,
                message.error.details,
              ),
            );
        }
      }
      this.options.onMessage(message);
    });
    socket.addEventListener("close", () => {
      if (this.socket !== socket) return;
      for (const [, pending] of this.pending) {
        // The code is the machine's; the words reach the reader
        // wherever a surface prints the refusal (localization-4).
        pending.reject(
          new SpexCommandError("closed", i18n._("connection closed")),
        );
      }
      this.pending.clear();
      if (!this.mismatched) this.options.onStatus("closed");
      const backoff = this.options.reconnectMs ?? 1000;
      if (!this.closedByUser && backoff > 0) {
        this.reconnectTimer = setTimeout(() => this.connect(), backoff);
      }
    });
    socket.addEventListener("error", () => {
      // close follows; status handled there.
    });
  }

  /** End the connection and cancel any pending redial. */
  close(): void {
    this.closedByUser = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.socket?.close();
  }

  /** Match the core's reading dependencies (core-service-187). The
   * protocol names pending projects, but not their unread session IDs
   * or dispatch stamps, so an unseen target can still be pending. */
  private waitsForReading(command: Command): boolean {
    if (this.reading?.size === 0) return false;
    const reading = (project: string) => this.reading?.has(project) ?? true;
    if ("sessionId" in command) {
      const project = this.servedSessions.get(command.sessionId);
      // Restore also checks for writers on the project's other sessions.
      return project === undefined || (command.type === "session.restore" && reading(project));
    }
    switch (command.type) {
      case "subscribe":
      case "unsubscribe":
        return command.channel.kind !== "draft" && !this.servedSessions.has(command.channel.sessionId);
      case "media.read":
        return command.owner.kind === "session" && !this.servedSessions.has(command.owner.id);
      case "intent.edit":
      case "intent.close": {
        const project = this.servedIntents.get(command.intentId);
        return project === undefined || reading(project);
      }
      case "ledger.history":
      case "project.remove":
      case "project.rebind":
        return reading(command.projectId);
      case "usage.days":
        return true;
      case "records.sync":
      case "records.diff":
        return reading(command.repository);
      case "records.read":
      case "records.tree": {
        if (!reading(command.repository)) return false;
        const [root, file] = command.path?.split(/[\\/]+/).filter(part => part && part !== ".") ?? [];
        if (root !== "sessions") return false;
        if (!file) return true;
        const id = /^([0-9a-f-]{36})\./.exec(file)?.[1];
        return !!id && !this.servedSessions.has(id);
      }
      default:
        return false;
    }
  }

  async command<T extends Command["type"]>(
    type: T,
    fields: Omit<Extract<Command, { type: T }>, "type" | "id">,
    options?: { timeoutMs?: number },
  ): Promise<CommandResults[T]> {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new SpexCommandError("closed", i18n._("not connected"));
    }
    const id = `ui-${(this.nextId += 1)}`;
    const command = { type, id, ...fields } as Command;
    // Timeouts are sized per command class (DR-010 §5): a lost reply
    // must surface as an error, but a long-running command (compile)
    // must never falsely fail — 0 disables the timer, and the close
    // handler still rejects every pending call if the socket drops.
    const timeoutMs = options?.timeoutMs ?? COMMAND_TIMEOUT_MS[type] ??
      (this.waitsForReading(command) ? 0 : DEFAULT_TIMEOUT_MS);
    const promise = new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      if (timeoutMs > 0) {
        setTimeout(() => {
          if (this.pending.has(id)) {
            this.pending.delete(id);
            reject(
              new SpexCommandError(
                "timeout",
                // The command name is a machine word; it travels as it
                // is in every language (localization-1).
                i18n._("{command} timed out", { command: type }),
              ),
            );
          }
        }, timeoutMs);
      }
    });
    socket.send(JSON.stringify(command));
    const result = await promise as CommandResults[T];
    if (this.socket === socket && this.reading?.size) {
      if (type === "session.list") {
        for (const session of result as CommandResults["session.list"]) {
          this.servedSessions.set(session.id, session.projectId);
        }
      } else if (type === "ledger.get") {
        // A removed clone can leave this project's dispatch waiting
        // for the surviving copy of a previously served session.
        for (const { intent } of (result as CommandResults["ledger.get"]).intents) {
          this.servedIntents.set(intent.id, intent.projectId);
        }
      }
    }
    return result;
  }

  subscribe(channel: Channel): Promise<null> {
    return this.command("subscribe", { channel });
  }

  unsubscribe(channel: Channel): Promise<null> {
    return this.command("unsubscribe", { channel });
  }
}

const TOKEN_STORAGE_KEY = "spex.core.token";

// Adopt a served page's access token (DR-033): keep it for the page
// session so a reload reconnects, and scrub it from the address bar
// so the secret is not left on display or in shared links. The scrub
// runs only once storage verifiably holds the copy — a storage-blocked
// browser must keep the URL token or a reload would lose the endpoint.
function adoptServedToken(params: URLSearchParams): string | null {
  const fromUrl = params.get("token");
  if (!fromUrl) {
    try {
      return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  const stored = (() => {
    try {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, fromUrl);
      return window.sessionStorage.getItem(TOKEN_STORAGE_KEY) === fromUrl;
    } catch {
      return false;
    }
  })();
  if (stored) {
    params.delete("token");
    const query = params.toString();
    try {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
      );
    } catch {
      // The address bar keeps the token; the connection still works.
    }
  }
  return fromUrl;
}

export function defaultCoreUrl(): string {
  const params = new URLSearchParams(window.location.search);
  // A served page (DR-033): adopt the URL token first — even when an
  // explicit ?core= URL wins the connection below, the token must
  // reach the page session and leave the address bar.
  const served = /^https?:$/.test(window.location.protocol);
  const token = served ? adoptServedToken(params) : null;
  const fromQuery = params.get("core");
  if (fromQuery) return fromQuery;
  // The shell that delivered this page also carries the core endpoint,
  // so the page's own origin is the core — ws: under http:, wss: under
  // https:.
  if (token) {
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    return `${scheme}://${window.location.host}/?token=${encodeURIComponent(token)}`;
  }
  const fromEnv = import.meta.env?.VITE_SPEX_CORE_URL as string | undefined;
  return fromEnv ?? "ws://127.0.0.1:8137/?token=dev";
}
