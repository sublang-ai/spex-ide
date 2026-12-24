// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The open-URL bridge's rule (app-shell-20, app-shell-37, DR-188): the
// main process opens a URL in the system browser only when it lies at
// the origin of a running registry sign-in — over `https`, or over
// `http` where both are this device's loopback, as a stand-in registry
// for tests and journeys is — and carries no credential. Anything else
// is refused and opens nothing.

/** Loopback host names as `URL` spells them. */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function transportAllowed(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

/** The URL to open, normalized, or null when the request is not a URL
 * at one of `origins`, those of the running registry sign-ins. */
export function resolveSignInUrl(origins: readonly string[], requested: unknown): string | null {
  if (typeof requested !== "string") return null;
  const target = parse(requested.trim());
  if (!target || !transportAllowed(target)) return null;
  // A credential in the URL is never handed on (DR-064).
  if (target.username !== "" || target.password !== "") return null;
  const listed = origins.some((origin) => {
    const permitted = typeof origin === "string" ? parse(origin) : null;
    return permitted !== null && transportAllowed(permitted) && permitted.origin === target.origin;
  });
  return listed ? target.href : null;
}

/** The open channel's answer: `open` hands an allowed URL to the system
 * browser and the answer is true; a refused URL calls nothing, and it
 * and a URL the OS fails to open answer false. The page's ordinary
 * continuation link remains independent of this automatic opener. */
export async function openSignInUrl(
  origins: readonly string[],
  requested: unknown,
  open: (url: string) => Promise<void>,
): Promise<boolean> {
  const target = resolveSignInUrl(origins, requested);
  if (target === null) return false;
  try {
    await open(target);
    return true;
  } catch {
    return false;
  }
}
