// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { generatedChanges, parseTag, releaseNotes } from "./release-notes.mjs";

const script = resolve(import.meta.dirname, "release-notes.mjs");
const repository = "sublang-ai/spex";
const changelog = `# Changelog
## [Unreleased]
- Stale unreleased text must not leak.
## [1.2.3] - 2026-11-03
### Fixed
- Curated fix in [guide](docs/release-smoke.md), [README](README.md) and [external](https://example.com/guide).
## [1.2.2]
- Older text must not leak.
[1.2.3]: https://example.com/compare
`;
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "spex-release-notes-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Release test");
  git("config", "user.email", "release@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "tag.gpgsign", "false");
  let n = 0;
  const commit = subject => {
    writeFileSync(join(root, "source"), String(++n));
    git("add", "source"); git("commit", "-m", subject);
    return git("rev-parse", "HEAD");
  };
  return { root, git, commit };
}
const notesArgs = (root, tag, repo = repository) => [script, "notes", `--tag=${tag}`, `--repository=${repo}`,
  `--out=${join(root, "notes.md")}`, `--root=${root}`, `--releases=${join(root, "releases.json")}`];
const generatedStub = { changes: "fallback must not leak", source: "Source: stub\n" };
const published = (tag, day) => ({ tag_name: tag, published_at: `2026-11-${day}T00:00:00Z`, draft: false });

test("release-28: curated notes belong only to the exact version and links use the release tag", () => {
  const release = parseTag("app-v1.2.3");
  const notes = releaseNotes({ changelog, release, repository, generated: generatedStub });
  assert.match(notes, /Curated fix/);
  assert.doesNotMatch(notes, /Stale|Older|fallback|^\[1\.2\.3\]:/m);
  assert.match(notes, /blob\/app-v1\.2\.3\/docs\/release-smoke\.md/);
  assert.match(notes, /blob\/app-v1\.2\.3\/README\.md/);
  assert.match(notes, /https:\/\/example\.com\/guide/);
  assert.match(notes, /Spex-1\.2\.3-mac-arm64\.dmg/);
  assert.match(notes, /Spex-1\.2\.3-win-x64\.exe/);
  assert.match(notes, /SHA256SUMS/);
  assert.match(notes, /Developer ID signed and Apple notarized/);
  assert.match(notes, /Windows installer is unsigned/);
});

test("release-28: generated ranges use the newest published ancestor in the same channel", t => {
  const { root, git, commit } = fixture(t);
  commit("base"); git("tag", "app-v1.2.0");
  commit("first change"); git("tag", "app-v1.2.1");
  git("branch", "divergent");
  commit("second change"); git("tag", "cli-v9.0.0"); git("tag", "app-v1.2.2");
  const head = commit("final change"); git("tag", "app-v1.2.3-beta.1");
  git("checkout", "divergent"); commit("unrelated branch"); git("tag", "app-v8.0.0"); git("checkout", "main");
  const releases = [published("app-v1.2.0", "01"), published("app-v1.2.1", "02"),
    published("cli-v9.0.0", "03"), { ...published("app-v1.2.2", "04"), draft: true }, published("app-v8.0.0", "05")];
  const parts = generatedChanges(root, parseTag("app-v1.2.3-beta.1"), repository, releases);
  const generated = `${parts.changes}\n\n${parts.source}`;
  assert.doesNotMatch(generated, /- base|first change|unrelated branch/);
  assert.match(generated, /second change/);
  assert.match(generated, /final change/);
  assert.match(generated, /compare\/app-v1\.2\.1\.\.\.app-v1\.2\.3-beta\.1/);
  assert.match(generated, new RegExp(`Source: \\[${head}\\]`));
  const beta = releaseNotes({ changelog, release: parseTag("app-v1.2.3-beta.1"), repository, generated: parts });
  assert.match(beta, /^Beta 1 on the way to 1\.2\.3\./);
  assert.doesNotMatch(beta, /Curated fix|Stale|waived|This beta ran/);
  git("tag", "app-v1.2.3-beta.2");
  const { changes: next } = generatedChanges(root, parseTag("app-v1.2.3-beta.2"), repository, [...releases, published("app-v1.2.3-beta.1", "06")]);
  assert.match(next, /No source commits since the previous published version/);
  assert.doesNotMatch(next, /second change|final change/);
});

test("app-shell-36: for a beta, no version bump or changelog section is needed by the actual notes command", t => {
  const { root, git, commit } = fixture(t);
  commit("source without version bump");
  const records = join(root, "releases.json"); writeFileSync(records, "[]");
  const out = join(root, "notes.md");
  const args = notesArgs(root, "app-v2.0.0-beta.1");
  const run = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const body = readFileSync(out, "utf8");
  assert.equal(run.stdout, body);
  assert.match(body, /First release on this history for this channel/);
  assert.match(body, /git checkout app-v2\.0\.0-beta\.1\nnode scripts\/release-version\.mjs prepare --tag=app-v2\.0\.0-beta\.1\nnpm ci/);
  assert.match(body, /Node\.js 22\.19 or later/);
  writeFileSync(records, JSON.stringify([published("app-v2.0.0-beta.1", "03")]));
  const repeated = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.notEqual(repeated.status, 0); assert.match(repeated.stderr, /Release already exists/);
  // A tag a partial release left at this commit is accepted; at another it refuses.
  writeFileSync(records, "[]");
  for (const annotate of [[], ["-a", "-m", "annotated"]]) {
    git("tag", "-f", ...annotate, "app-v2.0.0-beta.1");
    const resumed = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(resumed.status, 0, resumed.stderr);
  }
  commit("another commit");
  const moved = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.notEqual(moved.status, 0); assert.match(moved.stderr, /app-v2\.0\.0-beta\.1 already names another commit/);
});

test("source directions clone the named IDE repository", () => {
  const notes = releaseNotes({ changelog, release: parseTag("app-v1.2.3"), repository: "sublang-ai/spex-ide", generated: generatedStub });
  assert.match(notes, /git clone https:\/\/github.com\/sublang-ai\/spex-ide.git\ncd spex-ide\n/);
});

test("release-28: generated notes omit branch names from GitHub merge summaries", t => {
  const { root, git, commit } = fixture(t);
  commit("old stable"); git("tag", "app-v6.0.0");
  const merge = commit("Merge pull request #12 from sublang-ai/claude/example"); git("tag", "app-v6.0.1-beta.1");
  const { changes: notes } = generatedChanges(root, parseTag("app-v6.0.1-beta.1"), repository, [published("app-v6.0.0", "01")]);
  assert.match(notes, /Merge pull request #12 \(/);
  assert.ok(notes.includes(`/commit/${merge}`));
  assert.doesNotMatch(notes, /sublang-ai\/claude\/example/);
});

test("release-28: a regular release without a non-empty section of its own is refused and writes no notes", t => {
  const { root, commit } = fixture(t);
  commit("base");
  writeFileSync(join(root, "releases.json"), "[]");
  for (const text of [undefined, "## [Unreleased]\n- Waiting entry.\n", "## [Unreleased]\n- Waiting entry.\n## [1.2.3] - 2026-11-03\n### Fixed\n\n"]) {
    if (text !== undefined) writeFileSync(join(root, "CHANGELOG.md"), text);
    const run = spawnSync(process.execPath, notesArgs(root, "app-v1.2.3"), { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.equal(run.stderr, 'A regular release publishes its changelog section: add a non-empty "## [1.2.3] - <date>" section to CHANGELOG.md holding the [Unreleased] entries\n');
    assert.equal(existsSync(join(root, "notes.md")), false);
  }
});

test("release-28: a regular release's section ends with its source and the range from the preceding regular release", t => {
  const { root, git, commit } = fixture(t);
  commit("base"); git("tag", "app-v1.2.1");
  commit("last regular"); git("tag", "app-v1.2.2");
  commit("first beta"); git("tag", "app-v1.2.3-beta.1");
  commit("second beta"); git("tag", "app-v1.2.3-beta.2");
  const head = commit("final change");
  writeFileSync(join(root, "CHANGELOG.md"), changelog);
  writeFileSync(join(root, "releases.json"), JSON.stringify([published("app-v1.2.1", "01"), published("app-v1.2.2", "02"),
    published("app-v1.2.3-beta.1", "03"), published("app-v1.2.3-beta.2", "04")]));
  const run = spawnSync(process.execPath, notesArgs(root, "app-v1.2.3"), { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const body = readFileSync(join(root, "notes.md"), "utf8");
  assert.ok(body.startsWith(`### Fixed
- Curated fix in [guide](https://github.com/${repository}/blob/app-v1.2.3/docs/release-smoke.md), [README](https://github.com/${repository}/blob/app-v1.2.3/README.md) and [external](https://example.com/guide).

Source: [${head}](https://github.com/${repository}/commit/${head}).

[Full changes](https://github.com/${repository}/compare/app-v1.2.2...app-v1.2.3)

## Desktop downloads

- macOS`), body);
  assert.doesNotMatch(body, /\n\n\n|Stale|Older|final change|## Changes/);
});

test("release-28: a regular release without a predecessor ends with its source and no comparison link", t => {
  const { root, git, commit } = fixture(t);
  commit("first beta"); git("tag", "app-v1.2.3-beta.1");
  const head = commit("final change");
  writeFileSync(join(root, "CHANGELOG.md"), changelog);
  writeFileSync(join(root, "releases.json"), JSON.stringify([published("app-v1.2.3-beta.1", "01")]));
  const run = spawnSync(process.execPath, notesArgs(root, "app-v1.2.3"), { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const body = readFileSync(join(root, "notes.md"), "utf8");
  assert.ok(body.includes(`\n\nSource: [${head}](https://github.com/${repository}/commit/${head}).\n\n## Desktop downloads`), body);
  assert.doesNotMatch(body, /Full changes|First release|## Changes/);
});

test("release-28: the first regular release from spex-ide follows the last regular one from spex, betas of its own notwithstanding", t => {
  const { root, git, commit } = fixture(t);
  commit("regular from spex"); git("tag", "app-v1.2.2");
  commit("beta from spex-ide"); git("tag", "app-v1.2.3-beta.1");
  commit("final change");
  writeFileSync(join(root, "CHANGELOG.md"), changelog);
  writeFileSync(join(root, "releases.json"), JSON.stringify([published("app-v1.2.3-beta.1", "03")]));
  // The notes command reads the predecessor repository's releases through gh.
  writeFileSync(join(root, "gh"), `#!/bin/sh\ncase "$2" in repos/sublang-ai/spex/releases*) echo '${JSON.stringify(published("app-v1.2.2", "02"))}';; *) exit 1;; esac\n`, { mode: 0o755 });
  const run = spawnSync(process.execPath, notesArgs(root, "app-v1.2.3", "sublang-ai/spex-ide"),
    { encoding: "utf8", env: { ...process.env, PATH: `${root}:${process.env.PATH}` } });
  assert.equal(run.status, 0, run.stderr);
  assert.ok(run.stdout.includes("[Full changes](https://github.com/sublang-ai/spex-ide/compare/app-v1.2.2...app-v1.2.3)"), run.stdout);
});

test("release-28: a beta's notes are its section or the commits since the last published release, beta or regular", t => {
  const { root, git, commit } = fixture(t);
  commit("base"); git("tag", "app-v1.2.2");
  const first = commit("first change"); git("tag", "app-v1.2.3-beta.1");
  const second = commit("second change");
  const releases = [published("app-v1.2.2", "01")];
  const link = sha => `([${sha.slice(0, 8)}](https://github.com/${repository}/commit/${sha}))`;
  const footer = previous => `Source: [${second}](https://github.com/${repository}/commit/${second}).

[Full changes](https://github.com/${repository}/compare/${previous}...app-v1.2.3-beta.2)
`;
  const notes = () => {
    writeFileSync(join(root, "releases.json"), JSON.stringify(releases));
    const run = spawnSync(process.execPath, notesArgs(root, "app-v1.2.3-beta.2"), { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.slice(0, run.stdout.indexOf("- macOS"));
  };
  const opening = "Beta 2 on the way to 1.2.3.\n\n";
  const downloads = "\n\n## Desktop downloads\n\n";
  assert.equal(notes(), `${opening}## Changes\n\n- first change ${link(first)}\n- second change ${link(second)}\n\n${footer("app-v1.2.2")}${downloads}`);
  releases.push(published("app-v1.2.3-beta.1", "02"));
  assert.equal(notes(), `${opening}## Changes\n\n- second change ${link(second)}\n\n${footer("app-v1.2.3-beta.1")}${downloads}`);
  writeFileSync(join(root, "CHANGELOG.md"), "## [1.2.3-beta.2]\n\n- Curated beta note.\n\n## [1.2.2]\n- Older.\n");
  assert.equal(notes(), `${opening}- Curated beta note.\n\n${footer("app-v1.2.3-beta.1").trimEnd()}${downloads}`);
});
