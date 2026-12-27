// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Repository-system audit: a release starts from a dispatch, passes full
// validation and native packaging of that commit, and only then creates its
// tag and publishes the files checked (DR-270).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const workflow = parse(read(".github/workflows/app-release.yml"));
const desktop = JSON.parse(read("apps/desktop/package.json"));

test("release-45: a release starts from a dispatch alone and requires full checks of its commit", () => {
  for (const [channel, current] of [["app", workflow]]) {
    assert.deepEqual(Object.keys(current.on), ["workflow_dispatch"]);
    assert.equal(current.on.workflow_dispatch.inputs.tag.required, true);
    assert.deepEqual(current.permissions, {});
    assert.deepEqual(current.jobs.validate, {
      if: "${{ !inputs.build-only }}",
      needs: "prepare",
      uses: "./.github/workflows/ci.yml",
      permissions: { contents: "read" },
      with: { full: true, channel, "release-tag": "${{ inputs.tag }}" },
    }, "a local reusable call validates the caller's exact commit with explicit full channel scope");
    assert.equal(current.jobs["require-ci-green"], undefined, "a prior CI run cannot substitute for full validation");
    const releaseNeeds = [current.jobs.release.needs].flat();
    assert.ok(releaseNeeds.includes("validate"), `${channel} publication directly requires full validation`);
    // The job asking for a re-run publishes nothing; it alone runs after a failure (release-78).
    assert.equal(Object.keys(current.jobs).at(-1), "rerun");
    assert.ok(Object.values(current.jobs).every((job) => ![job.needs ?? []].flat().includes("rerun")), "nothing follows it");
    for (const [id, job] of Object.entries(current.jobs)) {
      if (id === "rerun") {
        assert.match(job.if, /^\$\{\{ !cancelled\(\) && /);
        assert.equal(job["continue-on-error"], undefined);
        continue;
      }
      const condition = { validate: "${{ !inputs.build-only }}", release: "github.ref == 'refs/heads/main' && !inputs.build-only" }[id];
      assert.equal(job.if, condition, `${channel}/${id} must skip when a required job fails, skips or is cancelled`);
      assert.equal(job["continue-on-error"], undefined, `${channel}/${id} cannot forgive failure`);
      for (const step of job.steps ?? []) {
        if (step.uses?.startsWith("actions/checkout@")) {
          assert.equal(step.with?.ref, undefined, "check out the dispatched commit, not a moving branch");
        }
      }
    }
  }
  for (const [id, job] of Object.entries(parse(read(".github/workflows/ci.yml")).jobs)) {
    for (const step of job.steps.filter((s) => s.uses?.startsWith("actions/checkout@"))) {
      assert.equal(step.with?.ref, undefined, `ci/${id} validates the caller's commit`);
    }
  }
});

test("release-40: app preparation checks version, notes and runtime sources without repeating validated suites", () => {
  assert.deepEqual(workflow.concurrency, { group: "app-release-${{ github.ref }}", "cancel-in-progress": false }, "one release at a time on main");
  const prepare = workflow.jobs.prepare;
  assert.equal(prepare.needs, undefined);
  const commands = prepare.steps.filter((s) => s.run && !s.if).map((s) => s.run);
  assert.equal(commands[0], "node scripts/release-version.mjs prepare --channel=app");
  assert.match(commands[1], /release-notes\.mjs notes/);
  assert.deepEqual(commands.slice(2, 4), [
    'node scripts/artifact-policy.mjs release-file "$(git rev-parse HEAD)" release-notes.md',
    "node scripts/dependency-closure.mjs --registry-only",
  ]);
  assert.equal(prepare.steps.find((s) => s.uses?.startsWith("actions/checkout@")).with["fetch-depth"], 0);
});

test("release-45: release preparation has no merge-parent or previous PR check dependency", () => {
  for (const current of [workflow]) {
    const text = JSON.stringify(current);
    assert.doesNotMatch(text, /HEAD\^2|accepted_head|check-runs|beta\.26|origin\/main/);
    assert.equal(current.jobs.prepare.permissions.contents, "read");
    const prepare = current.jobs.prepare.steps;
    assert(prepare.findIndex(s => s.run?.includes("release-version.mjs prepare")) < prepare.findIndex(s => s.run?.includes("release-notes.mjs notes")));
  }
});

test("release-40: both native jobs build locked dependencies and upload their exact versioned download", () => {
  const job = workflow.jobs.package;
  assert.equal(job.needs, "prepare");
  assert.equal(job.strategy["fail-fast"], false);
  assert.deepEqual(job.strategy.matrix.include, [
    { os: "macos-15", script: "package:mac", asset: "mac-arm64.dmg" },
    { os: "windows-2022", script: "package:windows", asset: "win-x64.exe" },
  ]);
  assert.equal(job["runs-on"], "${{ matrix.os }}");
  assert.deepEqual(job.permissions, { contents: "read" });
  assert.equal(workflow.env?.ELECTRON_SKIP_BINARY_DOWNLOAD, undefined);
  assert.equal(job.env?.ELECTRON_SKIP_BINARY_DOWNLOAD, undefined);
  assert.deepEqual(job.steps.filter((s) => s.run && !s.if).map((s) => s.run), ["node scripts/release-version.mjs prepare --channel=app", "npm ci", "npm run build", "node scripts/release-artifacts.mjs app"]);
  const windowsBuild = job.steps.find(s => s.name === "Build native desktop package");
  assert.equal(windowsBuild.if, "runner.os != 'macOS'");
  assert.equal(windowsBuild.run, "npm run ${{ matrix.script }} -w apps/desktop");
  const macBuild = job.steps.find(s => s.name === "Build signed and notarized Mac package");
  assert.equal(macBuild.if, "runner.os == 'macOS'");
  assert.equal(macBuild.run, "npm run package:mac -w apps/desktop");
  const checkout = job.steps.find((s) => s.uses?.startsWith("actions/checkout@"));
  assert.equal(checkout.with.ref, undefined, "build the dispatched commit, not moving main");
  const upload = job.steps.find((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.equal(upload.with.path, "apps/desktop/release/Spex-${{ needs.prepare.outputs.version }}-${{ matrix.asset }}");
  assert.equal(upload.with["if-no-files-found"], "error");
  assert.equal(upload.with.name, "desktop-${{ matrix.asset }}");
  assert.equal(desktop.scripts.package, "npm run package:mac");
  for (const name of ["package:mac", "package:windows"]) {
    assert.match(desktop.scripts[name], /--publish never$/);
    assert.match(desktop.scripts[name], /rebuild:electron/);
  }
  assert.match(desktop.scripts["package:mac"], /node scripts\/package-macos\.mjs --publish never$/);
  assert.match(desktop.scripts["package:windows"], /stage:windows-runtime.*--win nsis --x64/);
  assert.deepEqual(desktop.build.mac.target, [{ target: "dmg", arch: ["arm64"] }]);
  assert.deepEqual(desktop.build.win.target, [{ target: "nsis", arch: ["x64"] }]);
  assert.equal(desktop.build.mac.artifactName, "Spex-${version}-mac-${arch}.${ext}");
  assert.equal(desktop.build.win.artifactName, "Spex-${version}-win-${arch}.${ext}");
  assert.equal(desktop.build.nsis.perMachine, false);
  assert.deepEqual(desktop.build.asarUnpack, ["node_modules/**/*"]);
});

test("app-shell-45: only the Mac path receives private credentials and requires signed verification", () => {
  const steps = workflow.jobs.package.steps;
  const prepare = steps.find(step => step.name === "Prepare private macOS signing inputs");
  const build = steps.find(step => step.name === "Build signed and notarized Mac package");
  const cleanup = steps.find(step => step.name === "Remove private macOS signing inputs");
  assert.equal(prepare.if, "runner.os == 'macOS'");
  assert.equal(prepare.shell, "python");
  assert.equal(Object.keys(prepare.env).length, 6);
  assert.match(prepare.run, /mode=0o700/);
  assert.match(prepare.run, /os\.chmod\(path, 0o600\)/);
  assert.match(prepare.run, /validate=True/);
  assert.equal(cleanup.if, "always() && runner.os == 'macOS'");
  assert(steps.indexOf(prepare) < steps.indexOf(build));
  assert(steps.indexOf(cleanup) > steps.indexOf(build));
  for (const step of steps) {
    if (Object.values(step.env ?? {}).some(value => String(value).includes("secrets."))) assert.equal(step.if, "runner.os == 'macOS'");
  }
  assert.equal(desktop.build.appId, "ai.sublang.spex");
  assert.equal(desktop.build.productName, "Spex");
  assert.equal(desktop.build.mac.identity, undefined);
  assert.equal(desktop.build.mac.forceCodeSigning, true);
  assert.equal(desktop.build.mac.hardenedRuntime, true);
  assert.equal(desktop.build.mac.notarize, false, "the recorded distribution pipeline owns notarization");
  assert.equal(desktop.build.dmg.sign, false, "fresh-keychain timestamped signing runs after DMG packaging");
  assert.equal(desktop.build.mac.entitlements, desktop.build.mac.entitlementsInherit);
  const receipt = steps.find(s => s.with?.name === "macos-signing-verification");
  assert.equal(receipt.if, "runner.os == 'macOS'");
  assert.equal(receipt.with["if-no-files-found"], "error");
  assert.match(receipt.with.path, /macos-signing\.json/);
  assert.doesNotMatch(receipt.with.path, /private|\.p12|\.p8|keychain/);
});

test("app-shell-46: the workflow's real Python preparation and cleanup keep decoded inputs private", { skip: process.platform === "win32" }, t => {
  const steps = workflow.jobs.package.steps;
  const prepare = steps.find(step => step.name === "Prepare private macOS signing inputs").run;
  const cleanup = steps.find(step => step.name === "Remove private macOS signing inputs").run;
  for (const mode of ["valid", "missing", "malformed"]) {
    const root = mkdtempSync(join(tmpdir(), "spex-mac-ci-inputs-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const env = { ...process.env, RUNNER_TEMP: root, GITHUB_ENV: join(root, "github-env"),
      MACOS_CERTIFICATE_P12_BASE64: Buffer.from("private p12 fixture").toString("base64"),
      MACOS_CERTIFICATE_PASSWORD: "private password fixture", APPLE_API_KEY_P8_BASE64: Buffer.from("private p8 fixture").toString("base64"),
      APPLE_API_KEY_ID: "KEYID", APPLE_API_ISSUER: "issuer", APPLE_TEAM_ID: "ABCDEFGHIJ" };
    if (mode === "missing") delete env.APPLE_TEAM_ID;
    if (mode === "malformed") env.APPLE_API_KEY_P8_BASE64 = "!invalid base64!";
    const result = spawnSync("python3", ["-c", prepare], { env, encoding: "utf8" });
    assert.equal(result.status === 0, mode === "valid", result.stderr);
    if (mode === "valid") {
      const directory = join(root, "spex-macos-secrets");
      assert.equal(statSync(directory).mode & 0o777, 0o700);
      for (const [file, bytes] of [["signing.p12", "private p12 fixture"], ["notary.p8", "private p8 fixture"]]) {
        assert.equal(readFileSync(join(directory, file), "utf8"), bytes);
        assert.equal(statSync(join(directory, file)).mode & 0o777, 0o600);
      }
      const variables = readFileSync(env.GITHUB_ENV, "utf8");
      assert.match(variables, /^CSC_LINK=.*signing\.p12$/m);
      assert.match(variables, /^APPLE_API_KEY=.*notary\.p8$/m);
      assert.doesNotMatch(variables, /private|fixture|password/);
    }
    assert.equal(spawnSync("python3", ["-c", cleanup], { env, encoding: "utf8" }).status, 0);
    assert.equal(existsSync(join(root, "spex-macos-secrets")), false);
  }
});

test("app-shell-44: both native packaging commands run the resume check after the build and before the packager", () => {
  assert.equal(desktop.scripts["check:claude-resume"], "node ../../packages/core/scripts/check-claude-resume.mjs");
  for (const name of ["package:mac", "package:windows"]) {
    const steps = desktop.scripts[name].split(" && ");
    assert.equal(steps[0], "npm run build", name);
    assert.equal(steps[1], "npm run check:claude-resume", name);
    assert.match(steps.at(-1), name === "package:mac" ? /^node scripts\/package-macos\.mjs / : /^electron-builder /, name);
  }
});

test("app-shell-44: the native fixture separates settings defaults, service reply names and launch overrides", () => {
  const source = readFileSync(new URL("packages/core/scripts/check-claude-resume.mjs", root), "utf8");
  assert.match(source, /JSON\.stringify\(\{ model \}\)/);
  assert.doesNotMatch(source, /env: \{ ANTHROPIC_MODEL: model \}/);
  assert.match(source, /model: `service-reported-\$\{model\}`/);
  assert.match(source, /ANTHROPIC_MODEL: ENV_OVERRIDE/);
  assert.match(source, /expectedModel: ENV_OVERRIDE/);
});

test("app-shell-44: the model check requires the expected selection and the same resumed session", async () => {
  const { freshVerdict, resumeVerdict } = await import(new URL("packages/core/scripts/check-claude-resume-verdict.mjs", root).href);
  for (const expectedModel of ["probe-explicit", "probe-default-b", "probe-switched"]) {
    assert.equal(freshVerdict({ expectedModel, requests: [expectedModel] }), undefined);
    assert.match(freshVerdict({ expectedModel, requests: [] }), /expected one request/);
    const base = { expectedModel, freshToken: "session-1", resumeToken: "session-1" };
    assert.equal(resumeVerdict({ ...base, requests: [expectedModel] }), undefined);
    assert.match(resumeVerdict({ ...base, resumeToken: "session-2", requests: [expectedModel] }), /started a new session/);
    assert.match(resumeVerdict({ ...base, resumeToken: undefined, requests: [expectedModel] }), /started a new session/);
    for (const requests of [[], ["wrong-model"], [expectedModel, expectedModel]]) {
      assert.match(resumeVerdict({ ...base, requests }), /expected one request/);
    }
  }
});

test("release-40: the sole publisher waits for both platforms, requires both downloads and adds checksums", () => {
  const release = workflow.jobs.release;
  assert.deepEqual(release.needs, ["validate", "prepare", "package"]);
  // Without a status function GitHub adds success(): failed, cancelled or skipped needs skip the job.
  assert.equal(release.if, "github.ref == 'refs/heads/main' && !inputs.build-only");
  assert.deepEqual(release.permissions, { contents: "write" });
  assert.deepEqual(Object.entries(workflow.jobs).filter(([, j]) => j.permissions?.contents === "write").map(([id]) => id), ["release"]);
  assert.equal(release.steps.some((s) => s.run?.includes("npm publish")), false);
  const download = release.steps.find((s) => s.with?.pattern);
  assert.equal(download.with.pattern, "desktop-*");
  assert.equal(download.with["merge-multiple"], true);
  assert.equal(download.with.path, "artifacts");
  const sums = release.steps.find((s) => s.run);
  assert.equal(sums["working-directory"], "artifacts");
  assert.equal(sums.env.VERSION, "${{ needs.prepare.outputs.version }}");
  assert.match(sums.run, /set -euo pipefail/);
  // The hashes come from the packaging jobs that checked the files.
  const packaging = workflow.jobs.package;
  const verified = packaging.steps.find((s) => s.run === "node scripts/release-artifacts.mjs app");
  assert.equal(verified.id, "verify");
  assert.deepEqual(packaging.outputs, { "mac-sha256": "${{ steps.verify.outputs.mac-sha256 }}", "win-sha256": "${{ steps.verify.outputs.win-sha256 }}" });
  assert.equal(sums.env.MAC_SHA256, "${{ needs.package.outputs.mac-sha256 }}");
  assert.equal(sums.env.WIN_SHA256, "${{ needs.package.outputs.win-sha256 }}");
  assert.equal(release.steps.some((s) => /npm |electron-builder|actions\/checkout/.test(`${s.run ?? ""}${s.uses ?? ""}`)), false, "the publisher builds nothing");
  const publish = release.steps.at(-1);
  assert.ok(publish.uses.startsWith("softprops/action-gh-release@"));
  assert.equal(publish.with["fail_on_unmatched_files"], true);
  assert.deepEqual(publish.with.files.trim().split("\n"), ["artifacts/*.dmg", "artifacts/*.exe", "artifacts/SHA256SUMS"]);
  assert.equal(publish.with.tag_name, "${{ inputs.tag }}");
  assert.equal(publish.with.prerelease, "${{ needs.prepare.outputs.beta == 'true' }}");
});

test("release-40: the publisher refuses a missing, altered or unrecorded download and lists the recorded hashes", { skip: process.platform === "win32" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "spex-release-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const version = "1.2.3-beta.1";
  const mac = `Spex-${version}-mac-arm64.dmg`;
  const win = `Spex-${version}-win-x64.exe`;
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const command = workflow.jobs.release.steps.find((s) => s.run).run;
  const run = (env = {}) => spawnSync("bash", ["-c", command], {
    cwd: dir, env: { ...process.env, VERSION: version, MAC_SHA256: hash("mac fixture"), WIN_SHA256: hash("win fixture"), ...env }, encoding: "utf8",
  });
  writeFileSync(join(dir, mac), "mac fixture");
  assert.notEqual(run().status, 0, "a missing platform");
  writeFileSync(join(dir, win), "rebuilt fixture");
  assert.notEqual(run().status, 0, "bytes other than those checked");
  writeFileSync(join(dir, win), "win fixture");
  assert.notEqual(run({ WIN_SHA256: "" }).status, 0, "no recorded hash");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(dir, "SHA256SUMS"), "utf8"), `${hash("mac fixture")}  ${mac}\n${hash("win fixture")}  ${win}\n`);
});

test("release-47: only a dispatch on main without build-only reaches the tag and the release", () => {
  assert.equal(workflow.env.RELEASE_TAG, "${{ inputs.tag }}");
  const effects = (step) => step.uses?.startsWith("softprops/action-gh-release@") || /git\/refs|git push|git (-c \S+ )*tag |gh release|npm publish/.test(step.run ?? "");
  for (const [name, job] of Object.entries(workflow.jobs)) {
    assert.equal(job["continue-on-error"], undefined, name);
    assert.equal((job.steps ?? []).some(effects), name === "release", `${name}: effects belong to the release job alone`);
    for (const step of job.steps ?? []) {
      assert.equal(step["continue-on-error"], undefined, `${name}: ${step.name}`);
      assert.doesNotMatch(step.run ?? "", /\$\{\{\s*(inputs|github)\b/, `${name}: inputs reach the shell through env`);
      if (/always\(\)|failure\(\)|cancelled\(\)/.test(step.if ?? "")) assert.equal(step.name, "Remove private macOS signing inputs");
    }
  }
  const steps = workflow.jobs.release.steps;
  assert.deepEqual(steps.slice(-2).map((step) => step.name), ["Create the release tag at the checked commit", "Create GitHub release with both native downloads"]);
  assert.ok(steps.every((step) => step.if === undefined));
});

test("release-64: no workflow starts from a tag", () => {
  for (const file of readdirSync(new URL(".github/workflows/", root))) {
    const { on } = parse(read(`.github/workflows/${file}`));
    const events = [Array.isArray(on) || typeof on === "string" ? on : Object.keys(on)].flat();
    assert.ok(!events.includes("create"), `${file} answers no created tag`);
    if (events.includes("push")) assert.ok(on.push?.branches && !on.push.tags && !on.push["tags-ignore"], `${file} answers branch pushes only`);
  }
});

test("release-64: the tag is created at the checked commit, resumed there, and never moved or shared with an existing release", { skip: process.platform === "win32" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "spex-release-tag-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // The stand-in gh keeps tags and releases as files and answers the three calls the step makes.
  writeFileSync(join(dir, "gh"), [
    "#!/usr/bin/env bash",
    'case "$2" in',
    '  */commits/refs/tags/*) cat "$FIXTURE/tags/${2##*/}" ;;',
    '  */releases\?*) [ -e "$FIXTURE/releases" ] && cat "$FIXTURE/releases" ;;',
    '  */git/refs) [ -e "$FIXTURE/refused" ] && exit 1',
    '    [ "$3" = -f ] && [ "$5" = -f ] || exit 9',
    '    tag=${4#ref=refs/tags/}; [ -e "$FIXTURE/tags/$tag" ] && exit 1; printf "%s\\n" "${6#sha=}" > "$FIXTURE/tags/$tag" ;;',
    "  *) exit 9 ;;",
    "esac",
    "",
  ].join("\n"), { mode: 0o755 });
  const step = workflow.jobs.release.steps.find((s) => s.name === "Create the release tag at the checked commit");
  assert.deepEqual(step.env, { GH_TOKEN: "${{ github.token }}" });
  const tag = "app-v1.2.3-beta.1";
  const sha = "a".repeat(40);
  const other = "b".repeat(40);
  let count = 0;
  const attempt = ({ existing, releases = "", refused = false } = {}) => {
    const fixture = join(dir, String(count += 1));
    mkdirSync(join(fixture, "tags"), { recursive: true });
    if (existing) writeFileSync(join(fixture, "tags", tag), `${existing}\n`);
    writeFileSync(join(fixture, "releases"), releases);
    if (refused) writeFileSync(join(fixture, "refused"), "");
    const run = spawnSync("bash", ["-e", "-c", step.run], {
      encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FIXTURE: fixture, RELEASE_TAG: tag, GITHUB_SHA: sha, GITHUB_REPOSITORY: "sublang-ai/spex-ide" },
    });
    const file = join(fixture, "tags", tag);
    return { status: run.status, output: run.stdout + run.stderr, tagged: existsSync(file) ? readFileSync(file, "utf8").trim() : undefined };
  };
  const created = attempt({ releases: "app-v1.2.3-beta.10\napp-v1.2.2\n" });
  assert.equal(created.status, 0, created.output);
  assert.equal(created.tagged, sha);
  const resumed = attempt({ existing: sha, releases: `${tag}\n` });
  assert.equal(resumed.status, 0, resumed.output);
  assert.match(resumed.output, /resuming its release/);
  const moved = attempt({ existing: other });
  assert.notEqual(moved.status, 0);
  assert.match(moved.output, /already names b{40}, not a{40}/);
  assert.equal(moved.tagged, other);
  const drafted = attempt({ releases: `app-v1.2.2\n${tag}\n` });
  assert.notEqual(drafted.status, 0);
  assert.match(drafted.output, /release or draft for app-v1\.2\.3-beta\.1 already exists/);
  assert.equal(drafted.tagged, undefined);
  const refused = attempt({ refused: true });
  assert.notEqual(refused.status, 0, "a refused tag stops before the release");
  assert.equal(refused.tagged, undefined);
});


test("release-47: targeted package diagnostics cannot satisfy the publication dependency", () => {
  assert.deepEqual(workflow.on.workflow_dispatch.inputs["build-only"], { description: "Diagnose native packages without full CI; cannot publish", type: "boolean", default: false });
  assert.equal(workflow.jobs.validate.if, "${{ !inputs.build-only }}");
  assert(workflow.jobs.release.needs.includes("validate"));
  assert.match(workflow.jobs.release.if, /!inputs\.build-only/);
  assert.doesNotMatch(workflow.jobs.release.if, /always|failure|cancelled|success|\|\|/, "the skipped validation cannot reach publication");
});


test("release-47: package-only diagnostics check real generated-module loading before signing on each platform", () => {
  const steps = workflow.jobs.package.steps;
  const at = steps.findIndex(s => s.name === "Check module scope for package diagnostics");
  assert.equal(steps[at].if, "inputs.build-only");
  assert.equal(steps[at].run, "node --test packages/core/dist/compile-module-scope.integration.test.js");
  assert(at > steps.findIndex(s => s.run === "npm run build"));
  assert(at < steps.findIndex(s => s.name === "Prepare private macOS signing inputs"));
});


test("release-45: artifact policy gates packaging on the same notes passed to publication (release-56)", () => {
  const prepare = workflow.jobs.prepare.steps;
  const gate = prepare.findIndex((step) => step.run?.includes("artifact-policy.mjs release-file"));
  const extract = prepare.findIndex((step) => step.run?.includes("release-notes.mjs notes"));
  const upload = prepare.findIndex((step) => step.uses?.startsWith("actions/upload-artifact@"));
  assert.ok(extract >= 0 && extract < gate && gate < upload);
  assert.equal(prepare[gate].if, undefined);
  assert.equal(prepare[gate].env.GH_TOKEN, "${{ github.token }}");
  assert.equal(workflow.jobs.package.needs, "prepare");
  const artifact = prepare[upload].with;
  const steps = workflow.jobs.release.steps;
  const download = steps.find((step) => step.uses?.startsWith("actions/download-artifact@") && step.with.name === artifact.name);
  assert.equal(steps.find((step) => step.uses?.startsWith("softprops/action-gh-release@")).with.body_path, `${download.with.path}/${artifact.path}`);
});


test("release-59: PR and release metadata use the trusted policy workflow", () => {
  const artifact = parse(read(".github/workflows/artifact-policy.yml"));
  assert.ok(artifact.on.pull_request_target.types.includes("edited"));
  assert.ok(artifact.on.pull_request_target.types.includes("closed"));
  assert.deepEqual(artifact.on.release.types, ["published", "edited"]);
  assert.equal(artifact.on.workflow_dispatch.inputs["release-id"].required, true);
  assert.match(JSON.stringify(artifact.jobs), /refs\/heads\/\$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.doesNotMatch(read(".github/workflows/ci.yml"), /types:.*edited/);
});

test("release-59: a description may carry an attribution footer that its title may not", () => {
  const head = "b".repeat(40);
  const check = (title, body) => spawnSync(process.execPath, [fileURLToPath(new URL("scripts/artifact-policy.mjs", root)), "pr-text", head], {
    input: JSON.stringify({ headRefOid: head, title, body }),
    encoding: "utf8",
  });
  const footer = "_Generated by [Claude Code](https://claude.ai/code)_";
  const accepted = check("ci: Update checks", `Summary.\n\n---\n${footer}`);
  assert.equal(accepted.status, 0, accepted.stderr);
  const rejected = check(footer, [
    "Co-authored-by: Claude <noreply@anthropic.com>",
    "Claude-Session: opaque",
    "See https://claude.ai/code/session_0123",
    "_Generated by [Claude Code](https://claude.ai/code/session_0123)_",
  ].join("\n"));
  assert.equal(rejected.status, 1);
  assert.deepEqual(rejected.stderr.trim().split("\n"), [
    "Current PR title: line 1 has an AI attribution footer",
    "Current PR description: line 1 has an AI co-author credit",
    "Current PR description: line 2 has agent session metadata",
    "Current PR description: line 3 has an agent session link",
    "Current PR description: line 4 has an agent session link",
  ]);
});
