// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The records engine's Git child runner (space-32, DR-057): one child
// per step, never a shell, from the clone, non-interactive, with the
// transport limit and Stop, and stderr classified into the causes the
// interface explains in plain words (space-15). Every transport uses
// the computer's own Git access (DR-275).

import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { devNull, hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { i18n } from "./i18n.js";
import { signalProcessGroup } from "./process-tree.js";
import type { SyncCause } from "./protocol.js";

export interface GitRun {
  /** The exit code, or null when a signal ended the child. */
  code: number | null;
  stdout: Buffer;
  stderr: string;
  /** Set when this runner ended the child: the transport limit or Stop. */
  killed?: "timeout" | "stopped";
}

export interface GitRunOptions {
  /** `ls-remote`, `fetch` and `push`: bounded by the transport limit
   * — silence, not duration — and cancelable (space-16). */
  transport?: boolean;
  /** Bytes written to the child's stdin, then closed. */
  input?: string;
  /** A quiet sync's: no window opens to sign in, whether the
   * credential manager's or an askpass program's (space-149). */
  quiet?: boolean;
  /** Extra environment for this child only (a temporary index file). */
  env?: Record<string, string>;
}

/** `git` itself is not runnable: absent from PATH or not executable. */
class GitMissingError extends Error {
  constructor(cause: unknown) {
    super(i18n._({
      id: "Git is not installed. Install Git, then reopen Spex.",
      comment: "Guidance where the git command cannot be run at all",
    }));
    this.name = "GitMissingError";
    this.cause = cause;
  }
}

/** A Git command exited non-zero where success was required. */
class GitError extends Error {
  constructor(readonly args: string[], readonly run: GitRun) {
    super(`git ${args.join(" ")} failed${run.code === null ? "" : ` (${run.code})`}: ${failureSummary(run.stderr)}`);
    this.name = "GitError";
  }
}

/** A stopped step: the cause, its plain-words message and guidance. */
export interface GitFailure {
  cause: SyncCause;
  message: string;
  guidance: string;
  /** The one terminal command that shows the cause, where there is one. */
  command?: string;
  retry: boolean;
}

/** The records repository's branch as a clone last fetched or pushed it. */
export const RECORDS_REF = "refs/remotes/records/spex";
/** How long a transport may go without a word before it is ended. */
const DEFAULT_TRANSPORT_TIMEOUT_MS = 120_000;
const KILL_GRACE_MS = 5_000;

/** What Git printed, with every credential in an address removed: the
 * reader's own Git settings may rewrite an address to one carrying a
 * password, and Git then prints that one. */
const withoutCredentials = (text: string): string => text
  .replace(/(https?:\/\/)[^\s/'"]*@/gi, "$1")
  .replace(/([a-z][a-z0-9+.-]*:\/\/[^\s/:@'"]*):[^\s/'"]*@/gi, "$1@");

/** What Git printed, without the progress a transport is asked for so
 * that its limit counts silence alone, and without the folder a clone
 * names first (space-32). */
const PROGRESS = /^(?:remote: )?(?:[A-Z][A-Za-z ]+: +\d+% \(\d+\/\d+\).*|[A-Z][a-z]+ objects: +\d+(?:, .*)?|Cloning into (?:bare repository )?'.*'\.\.\.|Delta compression using .*|Total \d+ \(delta .*)$/;
export const withoutProgress = (text: string): string => text.split("\n").flatMap((line) => {
  const parts = line.split("\r").filter((part) => part.length > 0);
  const kept = parts.filter((part) => !PROGRESS.test(part.trimEnd()));
  return parts.length > 0 && kept.length === 0 ? [] : [kept.join("\n")];
}).join("\n");

/** Keep the cause before the final advice, also when another Git
 * wrapper summarizes this message again (space-15). */
export function failureSummary(text: string): string {
  const lines = text.split("\n").map((line) => line.trimEnd()).filter((line) => line.length > 0);
  if (lines.length === 0) return "";
  const cause = lines.find((line) => /\b(?:fatal|error):/i.test(line)) ?? lines[0]!;
  const tail = [...new Set(lines.filter((line) => line !== cause).reverse())].slice(0, 2).reverse();
  return [cause, ...tail].join("\n");
}

/** An absolute path on Windows: a drive's or a share's. */
const WINDOWS_PATH = /^(?:[a-z]:[\\/]|\\\\)/i;

/** Whether an address is a folder's path. */
const isPath = (url: string): boolean => url.startsWith("/") || WINDOWS_PATH.test(url);

/** The host a remote URL addresses, for the messages of space-15; a
 * local path is its own host. */
export function remoteHost(url: string | null): string {
  if (!url) {
    return i18n._({
      id: "the remote",
      comment: "Stands where a message names the remote's host and no URL says which",
    });
  }
  if (isPath(url)) return url;
  const scheme = /^[a-z][a-z0-9+.-]*:\/\/([^/]*)/i.exec(url);
  if (scheme) {
    const authority = scheme[1];
    const host = authority.slice(authority.lastIndexOf("@") + 1);
    return host.replace(/:\d+$/, "") || url;
  }
  const scp = /^(?:[^@/:\s]+@)?([^/:\s]+):/.exec(url);
  if (scp) return scp[1];
  return url;
}

/** Which act gives this computer access to a remote (space-50), read
 * from the URL alone — the app runs no probe, and none answers what the
 * transport already did. */
type AccessAct = "folder" | "github" | "web" | "ssh" | "any";

function accessAct(remote: string | null): AccessAct {
  if (!remote) return "any";
  if (isPath(remote) || /^file:\/\//i.test(remote)) return "folder";
  if (/^https?:\/\//i.test(remote)) {
    return /^https?:\/\/(?:[^/@]*@)?(?:[^/:]*\.)?github\.com(?:[:/]|$)/i.test(remote) ? "github" : "web";
  }
  if (/^ssh:\/\//i.test(remote) || /^[^@/:\s]+@[^/:\s]+:/.test(remote)) return "ssh";
  return "any";
}

/** The guidance under a remote that refused this computer's access
 * (space-15, space-50): the act its form gives access by, each case one
 * whole message, never a frame assembled around a fragment
 * (core-service-145); an SSH form alone can stop on a host key it has
 * never seen. */
function refusedGuidance(remote: string | null): string {
  switch (accessAct(remote)) {
    case "folder":
      return i18n._({
        id: "Let this user read the folder, then Retry",
        comment: "Guidance where a local-path remote refused access",
      });
    case "github":
      return i18n._({
        id: "Check your GitHub account with gh auth status, switch with gh auth login, then Retry",
        comment: "Guidance where a GitHub remote refused access; gh auth status and gh auth login are terminal commands and stay as they are",
      });
    case "web":
      return i18n._({
        id: "Sign this computer in at {host} with an account that can see it, then Retry",
        values: { host: remoteHost(remote) },
        comment: "Guidance where an http(s) remote refused access; {host} is the remote's host name, such as git.example.com",
      });
    case "ssh":
      return i18n._({
        id: "Add this computer's SSH key to your account, accept a new host key in a terminal, then Retry",
        comment: "Guidance where an SSH remote refused access; the host key is SSH's own term for the server's key, asked on a first connection",
      });
    default:
      return i18n._({
        id: "Give this computer access, then Retry",
        comment: "Guidance where a remote of an unread form refused access",
      });
  }
}

/** The guidance under a remote holding no repository this computer can
 * see (space-15, space-50): the remedies for an absent and a private one
 * alike, the access one named as the remote's form gives it, each case
 * one whole message (core-service-145). */
function goneGuidance(remote: string | null): string {
  switch (accessAct(remote)) {
    case "folder":
      return i18n._({
        id: "Check the path, create the repository, or let this user read the folder, then Retry",
        comment: "Guidance where a local-path remote holds no repository this computer can see: it may be absent or unreadable",
      });
    case "github":
      return i18n._({
        id: "Check the URL, create the repository, or check your GitHub account with gh auth status, then Retry",
        comment: "Guidance where a GitHub remote holds no repository this computer can see: it may be absent or private; gh auth status is a terminal command and stays as it is",
      });
    case "web":
      return i18n._({
        id: "Check the URL, create the repository, or sign this computer in at {host}, then Retry",
        values: { host: remoteHost(remote) },
        comment: "Guidance where an http(s) remote holds no repository this computer can see: it may be absent or private; {host} is the remote's host name, such as git.example.com",
      });
    case "ssh":
      return i18n._({
        id: "Check the URL, create the repository, or add this computer's SSH key to your account, then Retry",
        comment: "Guidance where an SSH remote holds no repository this computer can see: it may be absent or private",
      });
    default:
      return i18n._({
        id: "Check the URL, create the repository, or give this computer access, then Retry",
        comment: "Guidance where a remote of an unread form holds no repository this computer can see: it may be absent or private",
      });
  }
}

/** The remote URL as the reader set it, with an `http(s)` user removed
 * (space-1): an SSH form's user is the transport's own (space-5), so it
 * stays and the printed URL is the one the reader can compare and fix. */
export function displayRemote(url: string): string {
  return url.replace(/^(https?:\/\/)[^/]*@/i, "$1");
}

/** Validate a remote URL per space-5: the accepted forms, no
 * whitespace or control characters, no host Git's transport would read
 * as an option, and never an embedded credential. `records` holds the
 * address to the forms a records repository may take (DR-275);
 * `platform` says which absolute paths this computer has. */
export function validateRemoteUrl(url: string, records = false, platform: NodeJS.Platform = process.platform): { ok: true } | { ok: false; reason: string } {
  const path = url.startsWith("/") || (platform === "win32" && WINDOWS_PATH.test(url));
  if (url.length === 0 || /\s/.test(url) || /[\x00-\x1f\x7f]/.test(url) || (records && !path && /\p{Cf}/u.test(url))) {
    return { ok: false, reason: i18n._({
      id: "The remote URL is malformed: it must be one word with no spaces or control characters.",
      comment: "Refusal of a remote URL",
    }) };
  }
  if (/^https?:\/\/[^/]*@/i.test(url)) {
    return { ok: false, reason: i18n._({
      id: "No credential in the URL — remove the user, then use an SSH key or this computer's credential helper",
      comment: "Refusal of a remote URL carrying a user before its host name",
    }) };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/@]*:[^/@]*@/i.test(url)) {
    return { ok: false, reason: i18n._({
      id: "No credential in the URL — remove the user and secret, then use an SSH key or this computer's credential helper",
      comment: "Refusal of a remote URL carrying a user and a secret",
    }) };
  }
  // Both answer over an unprotected connection.
  const unprotected = records ? /^(?:http|git):\/\//i.exec(url)?.[0].toLowerCase() : undefined;
  if (unprotected) {
    return { ok: false, reason: i18n._({
      id: "{scheme} sends your records unprotected — use the https:// or SSH address",
      values: { scheme: unprotected },
      comment: "Refusal of a records repository's address whose transport is unprotected; {scheme} is http:// or git://",
    }) };
  }
  // A host beginning with a hyphen, spelled or encoded, reaches SSH as an option.
  const hyphen = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/]*@)?(?:-|%2d)/i.test(url) || /^[a-z][a-z0-9+.-]*:\/\/(?:-|%2d)/i.test(url);
  const scp = (records ? /^[^-@/:\s][^@/:\s]*@[^-/:\s][^/:\s]*:./ : /^[^-@/:\s][^@/:\s]*@[^-/:\s][^/:\s]*:/).test(url);
  const scheme = records ? /^(?:https:\/\/[^/]+\/.|ssh:\/\/[^/]+\/.|file:\/\/[^/]*\/.)/i.test(url) : /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
  if (hyphen || (!scheme && !scp && !path)) {
    if (records) {
      return { ok: false, reason: i18n._({
        id: "The address is malformed: use https://, ssh://, git@host:path or an absolute local path",
        comment: "Refusal of a records repository's address of no accepted form; the forms themselves stay as they are",
      }) };
    }
    return { ok: false, reason: i18n._({
      id: "The remote URL is malformed: use ssh://, git@host:path, https://, http:// or an absolute local path.",
      comment: "Refusal of a remote URL of no accepted form; the forms themselves stay as they are",
    }) };
  }
  // What follows may be a token, which no address keeps.
  if (records && /^https:\/\/[^?#]*[?#]/i.test(url)) {
    return { ok: false, reason: i18n._({
      id: "The address carries more than the repository — remove everything from the ? or # on",
      comment: "Refusal of a records repository's web address with a query or a fragment, which may hold a token",
    }) };
  }
  return { ok: true };
}

/** The parts of a network address: its host without the prefix that
 * serves SSH over the HTTPS port, and its path; null for a local one. */
function networkAddress(url: string): { scheme: "https" | "ssh"; authority: string; host: string; path: string } | null {
  // A one-letter host is a Windows drive.
  const scp = /^(?:[^@/:\s]+@)?([^/:\s]{2,}):(?!\/\/)(.+)$/.exec(url);
  const parts = scp ? null : /^(https?|ssh|git):\/\/(?:[^/@]*@)?([^/]+)\/(.+)$/i.exec(url);
  if (!scp && !parts) return null;
  const authority = (scp?.[1] ?? parts?.[2] ?? "").toLowerCase();
  return {
    scheme: parts && /^https?$/i.test(parts[1]) ? "https" : "ssh",
    authority,
    host: authority.replace(/:\d*$/, "").replace(/^(?:alt)?ssh\.(?=(?:github\.com|gitlab\.com|bitbucket\.org)$)/, ""),
    path: (scp?.[2] ?? parts?.[3] ?? "").replace(/^\/+/, ""),
  };
}

/** What two addresses of one repository share, whatever protocol,
 * user or port each names; a local one is its folder. */
export function repositoryIdentity(url: string): string {
  const trimmed = (path: string): string => path.replace(/\/+$/, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  const network = networkAddress(url);
  if (network) return `${network.host}/${trimmed(network.path).toLowerCase()}`;
  let local = url;
  if (/^file:/i.test(url)) try { local = fileURLToPath(url); } catch { /* no path of this computer's: compared as written */ }
  try { return trimmed(realpathSync.native(local)); } catch { return trimmed(local); }
}

/** The HTTPS address a repository's host answers strangers at, an SSH
 * address read as its web form; null for a local repository. */
export function publicAddress(url: string): string | null {
  const network = networkAddress(url);
  if (!network) return null;
  return `https://${network.scheme === "https" ? network.authority : network.host}/${network.path}`;
}

/** How long an anonymous read may take before it proves nothing. */
const ANONYMOUS_LIMIT_MS = 10_000;

/** Whether a stranger can list the repository at `address`: one read
 * with nothing of the reader's in it — no Git settings, credential
 * helper, prompt, password file, header or repository of theirs. Any
 * failure, a slow answer among them, proves nothing and reads false. */
export async function readsAnonymously(address: string, captured: NodeJS.ProcessEnv, signal: AbortSignal): Promise<boolean> {
  let empty: string;
  try { empty = mkdtempSync(join(tmpdir(), "spex-anonymous-")); } catch { return false; }
  const kept = Object.fromEntries(Object.entries(captured).filter(([name]) => !/^(?:GIT_|SSH_ASKPASS|NETRC$)/i.test(name) || /^GIT_(?:SSL_CAINFO|SSL_CAPATH|EXEC_PATH)$/i.test(name)));
  const git = new RecordsGit(empty, {
    ...kept,
    HOME: empty,
    USERPROFILE: empty,
    XDG_CONFIG_HOME: empty,
    CURL_HOME: empty,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: devNull,
    GIT_CEILING_DIRECTORIES: dirname(empty),
    GIT_ASKPASS: "",
  }, { transportTimeoutMs: ANONYMOUS_LIMIT_MS });
  const cancel = (): void => { git.cancel(); };
  // Ten seconds in all, whatever it says meanwhile.
  const limit = setTimeout(cancel, ANONYMOUS_LIMIT_MS);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) return false;
    const run = await git.run([
      "-c", "credential.helper=", "-c", "core.askPass=", "-c", "http.extraHeader=", "-c", "http.emptyAuth=false",
      "ls-remote", "--heads", address,
    ], { transport: true });
    return run.code === 0;
  } catch { return false; }
  finally {
    clearTimeout(limit);
    signal.removeEventListener("abort", cancel);
    try { rmSync(empty, { recursive: true, force: true }); } catch { /* the system clears its own temporary folder */ }
  }
}

/** `value` as one word of a terminal command. */
const word = (value: string): string => (/^[\w./:@%+=~-]+$/.test(value) ? value : `"${value.replace(/(["\\$`])/g, "\\$1")}"`);

/** A Git command as the reader would type it in a terminal. */
export const gitCommand = (args: readonly string[]): string => ["git", ...args].map(word).join(" ");

/** Classify a failed transport child's stderr under LC_ALL=C (space-32)
 * into the stopped states of space-15; `command` is the terminal command
 * that repeats the step, carried where running it shows the cause. */
export function classifyTransportFailure(run: GitRun, remote: string | null, command?: string): GitFailure {
  const failure = classified(run, remote);
  return command === undefined || SETTLED_HERE.has(failure.cause) ? failure : { ...failure, command };
}

/** Causes a terminal command would add nothing to. */
const SETTLED_HERE = new Set<SyncCause>(["stopped", "rejected", "size_limit"]);

function classified(run: GitRun, remote: string | null): GitFailure {
  const host = remoteHost(remote);
  if (run.killed) {
    return {
      cause: run.killed,
      message: i18n._({
        id: "No answer from {host}",
        values: { host },
        comment: "A stopped transfer's message; {host} is the remote's host",
      }),
      guidance: run.killed === "stopped"
        ? i18n._({
            id: "You stopped the transfer; your commits stand. Git runs without prompts, so a helper that prompts fails instead of hanging.",
            comment: "Guidance after the reader stopped a transfer",
          })
        : i18n._({
            id: "Git runs without prompts, so a helper that prompts fails instead of hanging. Check the connection, then try again.",
            comment: "Guidance after a transfer ran past its time limit",
          }),
      retry: true,
    };
  }
  const text = run.stderr;
  if (/Could not resolve host|Connection refused|Network is unreachable|Connection timed out|No route to host|Could not resolve hostname|Failed to connect|returned error: 50[234]/i.test(text)) {
    return {
      cause: "unreachable",
      message: i18n._({
        id: "Could not reach {host}",
        values: { host },
        comment: "A stopped transfer's message; {host} is the remote's host",
      }),
      guidance: i18n._({
        id: "Check the network or the remote URL, then try again.",
        comment: "Guidance where the remote's host could not be reached",
      }),
      retry: true,
    };
  }
  const size = contentSizeFailure(text, host);
  if (size) return size;
  if (/\[remote rejected\]|protected branch|pre-receive hook declined/i.test(text)) {
    const words = hostWords(text);
    return {
      cause: "refused",
      message: words
        ? i18n._({
            id: "{host} refused: {words}",
            values: { host, words },
            comment: "A stopped send: the records repository's host refused it by a rule of its own; {host} is its host name, {words} its own words, kept whole",
          })
        : i18n._({
            id: "{host} refused the send",
            values: { host },
            comment: "A stopped send: the records repository's host refused it by a rule of its own and gave no words; {host} is its host name",
          }),
      guidance: i18n._({
        id: "Check the repository's rules at its host, then Retry",
        comment: "Guidance under a send the records repository's host refused by a rule of its own, such as a protected branch",
      }),
      retry: true,
    };
  }
  const refused = /Permission denied|You are not allowed|returned error: 403|HTTP 403/i.test(text);
  if (refused || /Authentication failed|could not read Username|could not read Password|terminal prompts disabled|Host key verification failed|returned error: 401|HTTP 401/i.test(text)) {
    return {
      cause: refused ? "refused" : "reauth",
      message: i18n._({
        id: "{host} refused this computer's access",
        values: { host },
        comment: "A stopped transfer's message; {host} is the remote's host name",
      }),
      guidance: refusedGuidance(remote),
      retry: true,
    };
  }
  if (/Repository not found|does not appear to be a git repository|repository '[^']*' not found|returned error: 404/i.test(text)) {
    // The remote answers alike for a repository that is absent and for a
    // private one this computer may not see (space-15), so the guidance
    // is the remedies for both — every one outside the app, hence Retry —
    // the access one named as this remote's form gives it (space-50).
    return {
      cause: "gone",
      message: i18n._({
        id: "No repository this computer can see at {target}",
        values: { target: remote ? displayRemote(remote) : host },
        comment: "A stopped transfer's message; {target} is the remote URL, or its host name where no URL is known",
      }),
      guidance: goneGuidance(remote),
      retry: true,
    };
  }
  if (/\[rejected\]|non-fast-forward|fetch first/i.test(text)) {
    return {
      cause: "rejected",
      message: i18n._({
        id: "{host} changed again",
        values: { host },
        comment: "A stopped sync's message: the records moved again at the remote while this computer was sending; {host} is the remote's host name, or a local remote as written",
      }),
      guidance: i18n._({
        id: "Sync again to merge what {host} received meanwhile.",
        values: { host },
        comment: "Guidance where the remote rejected the push; {host} is the remote's host name, or a local remote as written",
      }),
      retry: true,
    };
  }
  return {
    cause: "git",
    message: failureSummary(text) || (run.code === null
      ? i18n._({
          id: "git exited with a signal",
          comment: "A stopped step's message where git failed and printed nothing, ended by a signal",
        })
      : i18n._({
          id: "git exited with {code}",
          values: { code: run.code },
          comment: "A stopped step's message where git failed and printed nothing; {code} is its exit code",
        })),
    guidance: i18n._({
      id: "Retry; if it fails again, run the same step in a terminal for detail.",
      comment: "Guidance under a step git failed for a reason the app does not classify",
    }),
    retry: true,
  };
}

/** The words the host itself sent back, which Git prints as `remote:`
 * lines (space-50): kept whole, never paraphrased. */
function hostWords(stderr: string): string {
  return stderr.split("\n")
    .map((line) => /^remote:\s?(.*)$/.exec(line.trimEnd())?.[1]?.trim() ?? "")
    .filter((line) => line.length > 0)
    .join(" ");
}

/** Read the host's complete size-rejection sentence, not a size-
 * looking filename, URL or quoted commit subject (space-15, DR-064).
 * The numeric capture belongs to "the ... limit", never a blob's size.
 * Raw transport words remain in GitRun, not in the public failure. */
function contentSizeFailure(stderr: string, host: string): GitFailure | null {
  const limits: Array<string | null> = [];
  for (const line of stderr.split("\n")) {
    const words = /^remote:\s?(.*)$/.exec(line.trimEnd())?.[1]?.trim();
    if (!words) continue;
    const match = /^(?:[a-z][a-z0-9._-]*:\s*)?You are attempting to check in one or more blobs which exceed the (?:(\d{1,12}(?:\.\d{1,6})?\s*(?:[kmgt]i?b|bytes?))\s+|(?:file\s+)?size\s+)limit[.:]?$/i.exec(words);
    if (match) limits.push(match[1] ?? null);
  }
  if (limits.length === 0) return null;
  const known = new Set(limits.filter((value): value is string => value !== null));
  const limit = known.size === 1 && limits.every((value) => value !== null) ? [...known][0] : null;
  return {
    cause: "size_limit",
    message: limit
      ? i18n._({
          id: "{host} refused content above its size limit ({limit})",
          values: { host, limit },
          comment: "A stopped send: the records repository refused a file above its size limit; {host} is its host name, {limit} the limit it reported",
        })
      : i18n._({
          id: "{host} refused content above its size limit",
          values: { host },
          comment: "A stopped send: the records repository refused a file above its size limit without saying the limit; {host} is its host name",
        }),
    guidance: i18n._({
      id: "Your saved commits remain on this computer. Address the content limit, then Retry.",
      comment: "Guidance under a send refused for a file's size: nothing here is lost",
    }),
    retry: true,
  };
}

/**
 * Git as a child process per step, from the clone, never through a shell
 * (space-32): the core's captured environment plus non-interactive
 * settings, a bounded and cancelable transport, and the committer
 * fallback where Git has no identity.
 */
export class RecordsGit {
  private readonly transportTimeoutMs: number;
  /** What ends each transport child in flight. */
  private readonly transports = new Set<(why: "timeout" | "stopped") => void>();

  private readonly onTransport?: () => void;
  private readonly quiet?: () => boolean;
  private readonly ownerOnly: boolean;

  constructor(
    private readonly dir: string,
    private readonly captured: NodeJS.ProcessEnv,
    options: {
      transportTimeoutMs?: number;
      /** Called as a transport child starts: from then on Stop can end it
       * (space-16). */
      onTransport?: () => void;
      /** Whether what runs now is a quiet sync's (`GitRunOptions.quiet`). */
      quiet?: () => boolean;
      /** What the children write is this user's alone to read. */
      ownerOnly?: boolean;
    } = {},
  ) {
    this.transportTimeoutMs = options.transportTimeoutMs ?? DEFAULT_TRANSPORT_TIMEOUT_MS;
    this.onTransport = options.onTransport;
    this.quiet = options.quiet;
    this.ownerOnly = options.ownerOnly === true;
  }

  /** The environment every child runs with (space-32). */
  environment(): NodeJS.ProcessEnv {
    return {
      ...this.captured,
      GIT_TERMINAL_PROMPT: "0",
      LC_ALL: "C",
      LANG: "C",
    };
  }

  /** The SSH command of a transport child (space-167): the reader's own
   * where the environment or Git's configuration names one, told to ask
   * nothing where it is OpenSSH — another program may not know the
   * option, and without a terminal it can ask nothing there. */
  private sshCommand(): Record<string, string> {
    if (this.captured.GIT_SSH_COMMAND) return {};
    let own = "";
    try { own = this.runSync(["config", "--get", "core.sshCommand"]).stdout.toString("utf8").trim(); } catch { /* the transport says why Git does not run */ }
    if (!own) return this.captured.GIT_SSH ? {} : { GIT_SSH_COMMAND: "ssh -oBatchMode=yes" };
    const program = /^(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(own);
    const name = (program?.[1] ?? program?.[2] ?? program?.[3] ?? "").split(/[\\/]/).pop()!;
    return /^ssh(?:\.exe)?$/i.test(name) ? { GIT_SSH_COMMAND: `${own} -oBatchMode=yes` } : {};
  }

  /** Run one local Git command synchronously — a config read or write
   * that must share one core turn with its check (DR-111); never a
   * transport. A non-zero exit is a result, not an exception. */
  runSync(args: string[]): GitRun {
    const run = spawnSync("git", ["-C", this.dir, ...args], { env: this.environment(), stdio: ["ignore", "pipe", "pipe"] });
    if (run.error) throw run.error;
    return { code: run.status, stdout: run.stdout, stderr: withoutCredentials(run.stderr.toString("utf8")) };
  }

  /** Run one Git command; a non-zero exit is a result, not an exception. */
  run(args: string[], options: GitRunOptions = {}): Promise<GitRun> {
    return new Promise<GitRun>((resolveRun, rejectRun) => {
      const env = {
        ...this.environment(),
        // Git LFS reports progress to a terminal alone, unless told to.
        ...(options.transport ? { GIT_LFS_FORCE_PROGRESS: "1", ...this.sshCommand() } : {}),
        // Empty, GIT_ASKPASS sets aside core.askPass and SSH_ASKPASS too.
        ...(options.quiet || this.quiet?.() ? { GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "", SSH_ASKPASS_REQUIRE: "never" } : {}),
        ...(options.env ?? {}),
      };
      // A child inherits the umask as it is spawned: the core's own is
      // back before anything else runs.
      const umask = this.ownerOnly ? process.umask(0o077) : undefined;
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn("git", ["-C", this.dir, ...args], {
          env,
          stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
          // A transport child leads its own process group, so Stop and the
          // limit end its ssh or helper grandchildren with it.
          detached: options.transport === true,
        });
      } finally { if (umask !== undefined) process.umask(umask); }
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      let killed: "timeout" | "stopped" | undefined;
      let settled = false;
      let exit: { code: number | null; signal: NodeJS.Signals | null } | undefined;
      let limit: NodeJS.Timeout | undefined;
      let grace: NodeJS.Timeout | undefined;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        if (limit) clearTimeout(limit);
        this.transports.delete(kill);
        resolveRun({
          code: exit?.code ?? null,
          stdout: Buffer.concat(stdout),
          stderr: withoutCredentials(options.transport ? withoutProgress(Buffer.concat(stderr).toString("utf8")) : Buffer.concat(stderr).toString("utf8")),
          ...(killed ? { killed } : {}),
        });
      };
      const kill = (why: "timeout" | "stopped"): void => {
        if (killed || settled) return;
        killed = why;
        signalProcessGroup(child, "SIGTERM");
        grace = setTimeout(() => {
          signalProcessGroup(child, "SIGKILL");
          // A helper outside Git's group can retain a copy of these
          // descriptors too. The canceled transport has no more output
          // to collect once its grace expires.
          child.stdin?.destroy();
          child.stdout?.destroy();
          child.stderr?.destroy();
        }, KILL_GRACE_MS);
        if (exit) finish();
      };
      // The limit counts from the child's last word, so a long transfer
      // that moves is never cut off (space-32).
      const heard = (): void => {
        if (!options.transport || killed || settled) return;
        if (limit) clearTimeout(limit);
        limit = setTimeout(() => kill("timeout"), this.transportTimeoutMs);
      };
      if (options.transport) {
        this.transports.add(kill);
        heard();
        this.onTransport?.();
      }
      child.stdout?.on("data", (chunk: Buffer) => { stdout.push(chunk); heard(); });
      child.stderr?.on("data", (chunk: Buffer) => { stderr.push(chunk); heard(); });
      child.on("error", (error: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        if (limit) clearTimeout(limit);
        if (grace) clearTimeout(grace);
        this.transports.delete(kill);
        rejectRun(error.code === "ENOENT" || error.code === "EACCES" ? new GitMissingError(error) : error);
      });
      child.on("exit", (code, signalName) => {
        exit = { code, signal: signalName };
        // A killed transport's grandchildren may hold the pipes a while;
        // its outcome is decided, so answer on exit.
        if (killed) finish();
      });
      child.on("close", () => {
        // Exit settles the caller promptly, but a helper can still hold
        // Git's pipes. Keep the escalation until the streams close.
        if (grace) clearTimeout(grace);
        finish();
      });
      // A child exiting before it read all its input breaks the pipe;
      // its exit status and stderr carry the failure, so the write's
      // own error must not escape as an unhandled event.
      child.stdin?.on("error", () => {});
      if (options.input !== undefined) child.stdin?.end(options.input);
    });
  }

  /** Run and require success; trimmed stdout. */
  async ok(args: string[], options: GitRunOptions = {}): Promise<string> {
    const run = await this.run(args, options);
    if (run.code !== 0) throw new GitError(args, run);
    return run.stdout.toString("utf8").trim();
  }

  /** Whether the command exits zero. */
  async succeeds(args: string[], options: GitRunOptions = {}): Promise<boolean> {
    return (await this.run(args, options)).code === 0;
  }

  /** Whether `git` runs at all, and its version line. */
  async version(): Promise<{ ok: true; version: string } | { ok: false; guidance: string }> {
    try {
      const out = await this.ok(["--version"]);
      return { ok: true, version: out.replace(/^git version\s*/, "") };
    } catch (error) {
      return { ok: false, guidance: error instanceof GitMissingError ? error.message : i18n._({
        id: "Git could not run: {detail}",
        values: { detail: error instanceof Error ? error.message : String(error) },
        comment: "Guidance where git exists but failed to run; {detail} is the failure's own text, relayed",
      }) };
    }
  }

  /** Whether Git has no committer identity of its own (space-32). */
  async identityFallback(): Promise<boolean> {
    return !(await this.succeeds(["var", "GIT_COMMITTER_IDENT"]));
  }

  /** The `-c` prefix every commit-writing command carries (space-32):
   * a fallback identity only where Git has none of its own. */
  async committerArgs(): Promise<string[]> {
    const args = ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];
    if (await this.identityFallback()) args.push("-c", "user.name=Spex", "-c", `user.email=spex@${hostname()}`);
    return args;
  }

  /** Stop every transport child in flight (space-16); false where none
   * runs. */
  cancel(): boolean {
    const running = [...this.transports];
    for (const kill of running) kill("stopped");
    return running.length > 0;
  }
}
