// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A loopback stand-in for a registry's sign-in service (git-host-12).
// Tests script its OAuth answers; its package routes relay to a stand-in
// registry where one is named.

import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { performance } from "node:perf_hooks";

import { RELAY_HEADERS } from "@sublang/spex/testing";

export interface StandinPerson { id: string; login: string; displayName: string | null }
export interface StandinDeviceRequest { label: string }

export interface StandinRequest {
  method: string;
  /** The path without its query. */
  path: string;
  /** The query, with its `?`, or "". */
  query: string;
  authorization: boolean;
  /** `performance.now()` at arrival. */
  at: number;
}

export interface StandinScript {
  person: StandinPerson;
  /** How `/login/app` answers a well-formed request. */
  browser: "approve" | "deny" | "hold";
  /** The device flow's announced polling interval, in seconds. */
  deviceInterval: number;
  /** The interval the token endpoint enforces with `slow_down`, in
   * seconds; null enforces the announced one. */
  devicePollFloor: number | null;
  /** A new device code's lifetime, in seconds. */
  deviceExpiresIn: number;
  /** An access secret's lifetime. */
  accessTtlMs: number;
  /** Refuse every refresh grant with `invalid_grant`. */
  refuseRefresh: boolean;
  /** Every request, in arrival order. */
  requests: StandinRequest[];
  /** Every token grant, in order. */
  tokenGrants: { grantType: string; ok: boolean; error: string | null }[];
  deviceRequests: StandinDeviceRequest[];
  /** The number of browser sign-ins held by `browser: "hold"`. */
  heldSignIns(): number;
  /** Approve the oldest held browser sign-in, delivering its callback to
   * the loopback as the browser would; the loopback's answer. */
  approveHeld(): Promise<{ status: number; body: string }>;
  /** Deny the oldest held browser sign-in, delivering `access_denied`. */
  denyHeld(): Promise<{ status: number; body: string }>;
  approveDevice(userCode: string): void;
  denyDevice(userCode: string): void;
  /** The user codes of device sign-ins still pending and unexpired. */
  pendingDevices(): string[];
  /** Every device code this instance minted, a secret no output names. */
  deviceCodes(): string[];
  /** Expire every device's access secret now. */
  expireAccess(): void;
  /** Revoke every device. */
  revokeDevices(): void;
  /** The number of devices neither revoked nor expired. */
  liveDevices(): number;
}

export interface StandinHost {
  /** The stand-in's origin, e.g. `http://127.0.0.1:41234`. */
  url: string;
  script: StandinScript;
  close(): Promise<void>;
}

export interface StandinHostOptions {
  displayName?: string;
  /** The URL of a stand-in registry whose package routes this host
   * relays, naming itself and its verdict on the bearer (environments-18). */
  registry?: string;
  /** The signed-in person; unset, `ada`. */
  person?: StandinPerson;
}

/** The person every stand-in signs in unless started with another. */
const DEFAULT_PERSON: StandinPerson = { id: "1001", login: "ada", displayName: "Ada Lovelace" };
const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_TTL_MS = 10 * 60_000;
const POLL_TOLERANCE_MS = 50;

interface Device {
  id: string;
  label: string;
  revoked: boolean;
  access: string;
  accessExpiresAt: number;
  refresh: string;
  spent: Set<string>;
}

interface AuthCode { label: string; redirectUri: string; challenge: string; used: boolean; expiresAt: number }

interface DeviceCode {
  userCode: string;
  label: string;
  status: "pending" | "approved" | "denied";
  issuedAt: number;
  lastPoll: number;
  expiresAt: number;
  consumed: boolean;
}

interface HeldSignIn { redirectUri: string; state: string; challenge: string; label: string }

function secret(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

function userCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    if (i === 4) code += "-";
    code += USER_CODE_ALPHABET[bytes[i] % USER_CODE_ALPHABET.length];
  }
  return code;
}

function normalizeUserCode(code: string): string {
  return code.toUpperCase().replace(/-/g, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c] ?? c);
}

function html(res: ServerResponse, status: number, title: string, body: string, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`);
}

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

function envelope(res: ServerResponse, status: number, code: string, message: string, headers: Record<string, string> = {}): void {
  json(res, status, { error: { code, message } }, headers);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  try {
    return JSON.parse(await readBody(req));
  } catch {
    return undefined;
  }
}

export async function startStandinHost(opts: StandinHostOptions = {}): Promise<StandinHost> {
  const displayName = opts.displayName ?? "Stand-in registry";
  const person: StandinPerson = { ...(opts.person ?? DEFAULT_PERSON) };
  const server = createServer();

  const devices = new Map<string, Device>();
  const authCodes = new Map<string, AuthCode>();
  const deviceCodes = new Map<string, DeviceCode>();
  const held: HeldSignIn[] = [];
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** Whether a request is for the package routes a host set to relay
   * relays (environments-18): search, packages and the account's orgs,
   * and a raw file at `/<org>/<pkg>/<version>/<path>`, which no route of
   * the host's own shares. */
  function registryRoute(method: string, path: string): boolean {
    if (path === "/api/v1/search" || path === "/api/v1/packages" || path.startsWith("/api/v1/packages/") || path === "/api/v1/account/orgs") return true;
    const segments = path.split("/").filter(Boolean);
    return (method === "GET" || method === "HEAD") && segments.length >= 4 && !["api", "login"].includes(segments[0]!);
  }

  /** Relay one registry request to the stand-in registry, its bearer and
   * body as they came, its answer as it went: only the request's own
   * credential, body type and accepted types pass, so no relay header it
   * carries does, and this host names itself and its verdict on the
   * bearer — the account it accepts it as, or the code it refuses it
   * with (environments-18). */
  async function forwardToRegistry(req: IncomingMessage, res: ServerResponse, method: string, target: URL, registry: string): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const headers: Record<string, string> = {};
    for (const name of ["authorization", "content-type", "accept"]) {
      const value = req.headers[name];
      if (typeof value === "string") headers[name] = value;
    }
    headers[RELAY_HEADERS.instance] = url;
    const bearer = bearerOf(req);
    if (bearer !== null) {
      const found = bearerDevice(bearer);
      if ("code" in found) headers[RELAY_HEADERS.refused] = found.code;
      else headers[RELAY_HEADERS.account] = script.person.login;
    }
    const answer = await fetch(new URL(`${target.pathname}${target.search}`, registry), {
      method,
      headers,
      ...(method === "GET" || method === "HEAD" ? {} : { body: Buffer.concat(chunks) }),
    });
    res.writeHead(answer.status, {
      "content-type": answer.headers.get("content-type") ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(Buffer.from(await answer.arrayBuffer()));
  }

  // ---- tokens -------------------------------------------------------------

  function issue(label: string): { access: string; refresh: string; device: Device } {
    const device: Device = {
      id: randomBytes(8).toString("hex"),
      label,
      revoked: false,
      access: secret("spexa_"),
      accessExpiresAt: Date.now() + script.accessTtlMs,
      refresh: secret("spexr_"),
      spent: new Set(),
    };
    devices.set(device.id, device);
    return { access: device.access, refresh: device.refresh, device };
  }

  function tokenBody(device: Device): Record<string, unknown> {
    return {
      access_token: device.access,
      token_type: "bearer",
      expires_in: Math.max(1, Math.round((device.accessExpiresAt - Date.now()) / 1000)),
      refresh_token: device.refresh,
    };
  }

  /** The device a bearer access secret names, or the 401 code it earns. */
  function bearerDevice(token: string | null): { device: Device } | { code: string; message: string } {
    if (token === null) return { code: "unauthenticated", message: "Sign in to continue." };
    if (!/^spexa_[A-Za-z0-9_-]{43}$/.test(token)) return { code: "invalid_token", message: "The token is malformed." };
    for (const device of devices.values()) {
      if (device.access !== token) continue;
      if (device.revoked) return { code: "token_revoked", message: "This device was signed out." };
      if (device.accessExpiresAt <= Date.now()) return { code: "token_expired", message: "The access token expired." };
      return { device };
    }
    return { code: "invalid_token", message: "The token is not known." };
  }

  function bearerOf(req: IncomingMessage): string | null {
    const header = req.headers.authorization;
    if (typeof header !== "string") return null;
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    return match ? match[1] : null;
  }

  // ---- the script -----------------------------------------------------------

  const script: StandinScript = {
    person,
    browser: "approve",
    deviceInterval: 1,
    devicePollFloor: null,
    deviceExpiresIn: 600,
    accessTtlMs: 3_600_000,
    refuseRefresh: false,
    requests: [],
    tokenGrants: [],
    deviceRequests: [],
    heldSignIns: () => held.length,
    approveHeld: async () => {
      const request = held.shift();
      if (!request) throw new Error("stand-in: no held sign-in");
      const code = secret("");
      authCodes.set(code, { label: request.label, redirectUri: request.redirectUri, challenge: request.challenge, used: false, expiresAt: Date.now() + CODE_TTL_MS });
      return deliver(request.redirectUri, { code, state: request.state });
    },
    denyHeld: async () => {
      const request = held.shift();
      if (!request) throw new Error("stand-in: no held sign-in");
      return deliver(request.redirectUri, { error: "access_denied", state: request.state });
    },
    approveDevice: (code) => decideDevice(code, "approved"),
    denyDevice: (code) => decideDevice(code, "denied"),
    pendingDevices: () => [...deviceCodes.values()].filter((d) => d.status === "pending" && d.expiresAt > Date.now()).map((d) => d.userCode),
    deviceCodes: () => [...deviceCodes.keys()],
    expireAccess: () => {
      for (const device of devices.values()) device.accessExpiresAt = Date.now() - 1;
    },
    revokeDevices: () => {
      for (const device of devices.values()) device.revoked = true;
    },
    liveDevices: () => [...devices.values()].filter((d) => !d.revoked).length,
  };

  function decideDevice(code: string, status: "approved" | "denied"): void {
    const wanted = normalizeUserCode(code);
    for (const entry of deviceCodes.values()) {
      if (normalizeUserCode(entry.userCode) !== wanted) continue;
      if (entry.status !== "pending") throw new Error(`stand-in: ${code} is ${entry.status}`);
      entry.status = status;
      return;
    }
    throw new Error(`stand-in: no device code ${code}`);
  }

  async function deliver(redirectUri: string, params: Record<string, string>): Promise<{ status: number; body: string }> {
    const target = new URL(redirectUri);
    for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
    const response = await fetch(target, { redirect: "manual" });
    return { status: response.status, body: await response.text() };
  }

  // ---- routes ---------------------------------------------------------------

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const target = new URL(req.url ?? "/", url);
    const method = req.method ?? "GET";
    script.requests.push({ method, path: target.pathname, query: target.search, authorization: typeof req.headers.authorization === "string", at: performance.now() });
    const path = target.pathname;

    if (path === "/api/v1/registry" && method === "GET") return json(res, 200, { origin: url, display_name: displayName, providers: ["github", "gitlab"] });
    if (path === "/api/v1/whoami" && method === "GET") {
      const found = bearerDevice(bearerOf(req));
      if ("code" in found) return envelope(res, 401, found.code, found.message);
      if (target.searchParams.get("scope") !== "registry") return envelope(res, 403, "wrong_scope", "Sign in to registry.");
      return json(res, 200, { id: script.person.id, login: script.person.login, display_name: script.person.displayName });
    }
    if (path === "/login/app" && method === "GET") return loginApp(res, target.searchParams);
    if (path === "/login/device") return loginDevice(req, res, target.searchParams);
    if (path === "/api/v1/auth/device" && method === "POST") return deviceStart(req, res);
    if (path === "/api/v1/auth/token" && method === "POST") return token(req, res);
    if (path === "/api/v1/auth/revoke" && method === "POST") return revoke(req, res);
    if (opts.registry && registryRoute(method, path)) return forwardToRegistry(req, res, method, target, opts.registry);
    return envelope(res, 404, "not_found", "Nothing is here.");
  }

  function loginApp(res: ServerResponse, query: URLSearchParams): void {
    const clientId = query.get("client_id");
    if (clientId !== "spex") return html(res, 400, "Unknown client", `<p>The client ${escapeHtml(clientId ?? "")} is not known.</p>`);
    const redirectUri = query.get("redirect_uri") ?? "";
    let loopback = false;
    try {
      const parsed = new URL(redirectUri);
      loopback = parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]");
    } catch {
      loopback = false;
    }
    if (!loopback) return html(res, 400, "Bad request", "<p>The redirect must be a loopback address.</p>");
    const challenge = query.get("code_challenge") ?? "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || query.get("code_challenge_method") !== "S256") {
      return html(res, 400, "Bad request", "<p>An S256 code challenge is required.</p>");
    }
    if (query.get("scope") !== "registry") return html(res, 400, "Bad request", "<p>The scope must be registry.</p>");
    const label = query.get("label") ?? "";
    const state = query.get("state") ?? "";
    if (label.length === 0 || label.length > 80) return html(res, 400, "Bad request", "<p>A label of at most 80 characters is required.</p>");
    if (state.length === 0) return html(res, 400, "Bad request", "<p>A state is required.</p>");
    if (script.browser === "hold") {
      held.push({ redirectUri, state, challenge, label });
      return html(res, 200, `Sign in Spex on ${label}?`, "<p>Waiting for approval.</p>");
    }
    const back = new URL(redirectUri);
    if (script.browser === "deny") {
      back.searchParams.set("error", "access_denied");
    } else {
      const code = secret("");
      authCodes.set(code, { label, redirectUri, challenge, used: false, expiresAt: Date.now() + CODE_TTL_MS });
      back.searchParams.set("code", code);
    }
    back.searchParams.set("state", state);
    res.writeHead(302, { location: back.toString(), "cache-control": "no-store" });
    res.end();
  }

  async function loginDevice(req: IncomingMessage, res: ServerResponse, query: URLSearchParams): Promise<void> {
    const form = (code: string, note: string) => `<p>${escapeHtml(note)}</p><form method="post" action="/login/device"><label>Code <input name="user_code" value="${escapeHtml(code)}"></label><button name="decision" value="approve">Approve</button><button name="decision" value="deny">Deny</button></form>`;
    if (req.method === "GET") return html(res, 200, "Sign in a device", form(query.get("user_code") ?? "", "A program outside this browser is being signed in."));
    if (req.method !== "POST") return html(res, 405, "Not allowed", "");
    const fields = new URLSearchParams(await readBody(req));
    const code = fields.get("user_code") ?? "";
    const decision = fields.get("decision");
    const entry = [...deviceCodes.values()].find((d) => normalizeUserCode(d.userCode) === normalizeUserCode(code));
    if (!entry || entry.status !== "pending" || entry.expiresAt <= Date.now()) return html(res, 200, "Sign in a device", form(code, "That code is unknown, expired or already used."));
    if (decision === "approve" || decision === "deny") {
      entry.status = decision === "approve" ? "approved" : "denied";
      return html(res, 200, decision === "approve" ? "Approved" : "Denied", "<p>You may return to Spex.</p>");
    }
    return html(res, 200, `Sign in Spex on ${entry.label}?`, form(code, "Approve or deny."));
  }

  async function deviceStart(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJson(req);
    if (!isRecord(body)) return envelope(res, 400, "invalid_request", "The body must be a JSON object.");
    if (body.client_id !== "spex") return envelope(res, 400, "invalid_client", "The client is not known.");
    if (typeof body.label !== "string" || body.label.length === 0 || body.label.length > 80) return envelope(res, 400, "invalid_request", "A label of at most 80 characters is required.");
    if (body.scope !== "registry") return envelope(res, 400, "invalid_request", "The scope must be registry.");
    script.deviceRequests.push({ label: body.label });
    const deviceCode = secret("");
    const code = userCode();
    const now = performance.now();
    deviceCodes.set(deviceCode, {
      userCode: code,
      label: body.label,
      status: "pending",
      issuedAt: now,
      lastPoll: now,
      expiresAt: Date.now() + script.deviceExpiresIn * 1000,
      consumed: false,
    });
    const verification = `${url}/login/device`;
    json(res, 200, {
      device_code: deviceCode,
      user_code: code,
      verification_uri: verification,
      verification_uri_complete: `${verification}?user_code=${encodeURIComponent(code)}`,
      expires_in: script.deviceExpiresIn,
      interval: script.deviceInterval,
    });
  }

  async function token(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJson(req);
    const grantType = isRecord(body) && typeof body.grant_type === "string" ? body.grant_type : "";
    const refuse = (code: string, message: string): void => {
      script.tokenGrants.push({ grantType, ok: false, error: code });
      envelope(res, 400, code, message);
    };
    const grant = (device: Device): void => {
      script.tokenGrants.push({ grantType, ok: true, error: null });
      json(res, 200, tokenBody(device));
    };
    if (!isRecord(body) || grantType === "") return refuse("invalid_request", "The body must be a JSON object naming grant_type.");
    if (!["authorization_code", "urn:ietf:params:oauth:grant-type:device_code", "refresh_token"].includes(grantType)) {
      return refuse("unsupported_grant_type", "The grant type is not supported.");
    }
    if (body.client_id !== "spex") return refuse("invalid_client", "The client is not known.");

    if (grantType === "authorization_code") {
      const { code, code_verifier: verifier, redirect_uri: redirectUri } = body;
      if (typeof code !== "string" || typeof verifier !== "string" || typeof redirectUri !== "string") return refuse("invalid_request", "A field is missing.");
      const entry = authCodes.get(code);
      if (!entry || entry.used || entry.expiresAt <= Date.now() || entry.redirectUri !== redirectUri) return refuse("invalid_grant", "The authorization code is not valid.");
      const hash = createHash("sha256").update(verifier).digest("base64url");
      if (hash !== entry.challenge) return refuse("invalid_grant", "The code verifier does not match.");
      entry.used = true;
      return grant(issue(entry.label).device);
    }

    if (grantType === "refresh_token") {
      const refresh = body.refresh_token;
      if (typeof refresh !== "string") return refuse("invalid_request", "A field is missing.");
      for (const device of devices.values()) {
        if (device.spent.has(refresh)) {
          device.revoked = true;
          return refuse("invalid_grant", "A spent refresh token was presented; the device is signed out.");
        }
        if (device.refresh !== refresh) continue;
        if (device.revoked) return refuse("invalid_grant", "This device was signed out.");
        if (script.refuseRefresh) return refuse("invalid_grant", "The refresh was refused.");
        device.spent.add(device.refresh);
        device.refresh = secret("spexr_");
        device.access = secret("spexa_");
        device.accessExpiresAt = Date.now() + script.accessTtlMs;
        return grant(device);
      }
      return refuse("invalid_grant", "The refresh token is not known.");
    }

    const deviceCode = body.device_code;
    if (typeof deviceCode !== "string") return refuse("invalid_request", "A field is missing.");
    const entry = deviceCodes.get(deviceCode);
    if (!entry || entry.consumed) return refuse("invalid_grant", "The device code is not valid.");
    if (entry.expiresAt <= Date.now()) return refuse("expired_token", "The device code expired.");
    if (entry.status === "denied") return refuse("access_denied", "The sign-in was denied.");
    const now = performance.now();
    const floorMs = (script.devicePollFloor ?? script.deviceInterval) * 1000;
    const tooSoon = now - entry.lastPoll < floorMs - POLL_TOLERANCE_MS;
    entry.lastPoll = now;
    if (tooSoon) return refuse("slow_down", "Polling too fast.");
    if (entry.status === "pending") return refuse("authorization_pending", "The sign-in is not approved yet.");
    entry.consumed = true;
    return grant(issue(entry.label).device);
  }

  function revoke(req: IncomingMessage, res: ServerResponse): void {
    const token = bearerOf(req);
    if (token !== null) {
      for (const device of devices.values()) {
        if (device.access === token && device.revoked) {
          res.writeHead(204, { "cache-control": "no-store" }).end();
          return;
        }
      }
    }
    const found = bearerDevice(token);
    if ("code" in found) return envelope(res, 401, found.code, found.message);
    found.device.revoked = true;
    res.writeHead(204, { "cache-control": "no-store" }).end();
  }

  server.on("request", (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) envelope(res, 500, "internal", "The stand-in failed.");
      else res.destroy();
    });
  });

  return {
    url,
    script,
    close: () => new Promise((resolveClose) => {
      server.close(() => resolveClose());
      server.closeAllConnections();
    }),
  };
}
