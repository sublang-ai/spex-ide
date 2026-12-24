// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// What the registry's name and sign-in need of an origin and the shell.

/** A registry by its host name, until its own description names it: the
 * origin's host, or the text itself where it is no URL. */
export function hostNameOf(origin: string): string {
  try {
    return new URL(origin).hostname || origin;
  } catch {
    return origin;
  }
}

/** The native bridge's browser opener, feature-detected (app-shell-37,
 * DR-008); absent on the served page, where the sign-in's link stands
 * instead. */
export function openExternalBridge(): ((url: string) => Promise<boolean>) | undefined {
  if (typeof window === "undefined") return undefined;
  const native = (window as { spexNative?: { openExternal?: unknown } }).spexNative;
  return typeof native?.openExternal === "function"
    ? (native.openExternal as (url: string) => Promise<boolean>)
    : undefined;
}
