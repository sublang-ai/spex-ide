// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The optional dependencies an `npm ci` lost on this platform. npm 10
// logs "failed optional dependency" both for one it could not fetch or
// build and for one meant for another platform, so only a package whose
// lockfile entry fits this platform counts as lost.

const fits = (wanted, actual) => {
  if (!wanted) return true;
  const list = [wanted].flat();
  if (list.includes(`!${actual}`)) return false;
  const allowed = list.filter((value) => !value.startsWith("!"));
  return allowed.length === 0 || allowed.includes("any") || allowed.includes(actual);
};

export function thisPlatform() {
  const libc =
    process.platform !== "linux"
      ? undefined
      : process.report.getReport().header.glibcVersionRuntime
        ? "glibc"
        : "musl";
  return { os: process.platform, cpu: process.arch, libc };
}

/** Lockfile paths of the optional dependencies `log` says npm lost. */
export function droppedOptionals(log, lock, { os, cpu, libc } = thisPlatform()) {
  const paths = [...log.matchAll(/reify failed optional dependency (.+)$/gm)].map(
    ([, path]) => {
      const at = path.replaceAll("\\", "/");
      return at.slice(at.indexOf("/node_modules/") + 1);
    },
  );
  return [...new Set(paths)].filter((path) => {
    const entry = lock.packages[path];
    // One the lockfile does not name cannot be excused by its platform.
    return !entry || (fits(entry.os, os) && fits(entry.cpu, cpu) && fits(entry.libc, libc));
  });
}
