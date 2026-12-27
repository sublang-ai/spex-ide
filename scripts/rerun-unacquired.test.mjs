// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { MAX_ATTEMPTS, POLL_MS, WAIT_MS, decide } from "./rerun-unacquired.mjs";

const script = resolve(import.meta.dirname, "rerun-unacquired.mjs");

// The fields and messages GitHub recorded for run 52041634896, attempt 1.
const NOT_ACQUIRED = [
  "The job was not acquired by Runner of type hosted even after multiple attempts",
  "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.",
];
const step = (conclusion) => ({ name: "Set up job", number: 1, status: "completed", conclusion });
const ran = (id, name, conclusion) => ({ id, name, status: "completed", conclusion, steps: [step("success"), step(conclusion)], runner_id: 1000023189, runner_name: `GitHub Actions ${id}` });
const unstarted = (id, name) => ({ id, name, status: "completed", conclusion: "cancelled", steps: [], runner_id: 0, runner_name: "" });
const skipped = (id, name) => ({ id, name, status: "completed", conclusion: "skipped", steps: [], runner_id: null, runner_name: null });

const MAC = unstarted(160911568481, "test (macos-latest, 22, rest+core 2/2)");
const validation = [
  ran(160911476686, "changes", "success"),
  ran(160911568497, "test (ubuntu-latest, 22, rest)", "success"),
  MAC,
  ran(160918539226, "checks", "failure"),
  skipped(160918540284, "journeys"),
  skipped(160918540585, "desktop-browser"),
];
const missed = { [MAC.id]: NOT_ACQUIRED };
// The shape of an App Release run, from run 51747345862, attempt 2.
const RELEASE_MAC = unstarted(159990117869, "validate / test (macos-latest, 22, core 3/4)");
const release = [
  ran(1, "prepare", "success"),
  ran(2, "package (macos-15, package:mac, mac-arm64.dmg)", "success"),
  ran(3, "validate / test (ubuntu-latest, 22, rest)", "success"),
  RELEASE_MAC,
  ran(159997804911, "validate / checks", "failure"),
  skipped(159997909905, "release"),
];

test("release-78: a run is re-run only where a missing runner and the verdict on it are its only failures (release-79)", () => {
  const packageJob = unstarted(20, "package (macos-15, package:mac, mac-arm64.dmg)");
  const other = unstarted(21, "test (macos-latest, 22, core 1/2)");
  for (const [name, input, rerun, reason] of [
    ["one job without a runner", { jobs: validation, annotations: missed }, true, `no runner picked up ${MAC.name}`],
    ["the last attempt but one", { attempt: MAX_ATTEMPTS - 1, jobs: validation, annotations: missed }, true, `no runner picked up ${MAC.name}`],
    ["steps absent from the record", { jobs: validation.map((job) => job === MAC ? { ...MAC, steps: undefined } : job), annotations: missed }, true, `no runner picked up ${MAC.name}`],
    ["two jobs without a runner", { jobs: [...validation, other], annotations: { ...missed, 21: NOT_ACQUIRED } }, true, `no runner picked up ${MAC.name}; ${other.name}`],
    ["an app release run", { jobs: release, annotations: { [RELEASE_MAC.id]: NOT_ACQUIRED } }, true, `no runner picked up ${RELEASE_MAC.name}`],
    ["the Mac package alone", { jobs: [ran(1, "prepare", "success"), ran(3, "validate / checks", "success"), packageJob, skipped(4, "release")], annotations: { 20: NOT_ACQUIRED } }, true, `no runner picked up ${packageJob.name}`],
    ["a job that failed", { jobs: [...validation, ran(9, "test (ubuntu-latest, 24, rest)", "failure")], annotations: missed }, false, "test (ubuntu-latest, 24, rest) failed"],
    ["a job that timed out", { jobs: [...validation, ran(9, "test (windows-latest, 22, all)", "timed_out")], annotations: missed }, false, "test (windows-latest, 22, all) timed out"],
    ["a job a person cancelled unstarted", { jobs: [...validation, other], annotations: { ...missed, 21: ["The run was canceled by @someone."] } }, false, `${other.name} was cancelled for another reason than a missing runner`],
    ["an unstarted job without an annotation", { jobs: [...validation, other], annotations: missed }, false, `${other.name} was cancelled for another reason than a missing runner`],
    ["a cancelled job that ran a step", { jobs: [...validation, ran(21, other.name, "cancelled")], annotations: { ...missed, 21: NOT_ACQUIRED } }, false, `${other.name} was cancelled for another reason than a missing runner`],
    ["a job without a conclusion", { jobs: [...validation, ran(9, "journeys (ubuntu-latest, 1)", null)], annotations: missed }, false, "journeys (ubuntu-latest, 1) ended without a conclusion"],
    ["a job merely ending like the verdict", { jobs: [...validation, ran(9, "other checks", "failure")], annotations: missed }, false, "other checks failed"],
    ["an unacquired package beside a validation that failed for its own reason", { jobs: [...release.filter((job) => job !== RELEASE_MAC && job.id !== 2), packageJob], annotations: { 20: NOT_ACQUIRED } }, false, "validate / checks failed"],
    ["the verdict of another validation", { jobs: [...release, ran(9, "checks", "failure")], annotations: { [RELEASE_MAC.id]: NOT_ACQUIRED } }, false, "checks failed"],
    ["a verdict that timed out", { jobs: validation.map((job) => job.name === "checks" ? { ...job, conclusion: "timed_out" } : job), annotations: missed }, false, "checks timed out"],
    ["a verdict cancelled without an annotation", { jobs: validation.map((job) => job.name === "checks" ? unstarted(job.id, job.name) : job), annotations: missed }, false, "checks was cancelled for another reason than a missing runner"],
    ...["action_required", "startup_failure", "stale"].map((conclusion) => [`a job that ended ${conclusion}`, { jobs: [...validation, ran(9, "prepare", conclusion)], annotations: missed }, false, `prepare ended ${conclusion}`]),
    ["a neutral job", { jobs: [...validation, ran(9, "prepare", "neutral")], annotations: missed }, true, `no runner picked up ${MAC.name}`],
    ["the verdict alone", { jobs: validation.filter((job) => job !== MAC), annotations: {} }, false, "checks failed"],
    ["nothing but passed jobs", { jobs: [ran(1, "prepare", "success")], annotations: {} }, false, "no job was cancelled for want of a runner"],
    ["the last attempt", { attempt: MAX_ATTEMPTS, jobs: validation, annotations: missed }, false, "attempt 5 of 5 was the last automatic one"],
  ]) {
    const decision = decide({ attempt: 1, ...input });
    assert.deepEqual({ rerun: decision.rerun, reason: decision.reason }, { rerun, reason }, name);
  }
  assert.deepEqual(decide({ attempt: 1, jobs: validation, annotations: missed }).unacquired, [MAC.name]);
});

const REPO = "repos/sublang-ai/spex-ide";
const NEWEST = `${REPO}/actions/workflows/app-release.yml/runs?branch=claude%2Fa%2Bb&per_page=1`;
/** The command against a stand-in gh, which logs each call and answers a read from the file named after its path,
 * the run itself from `states` in turn, its last one from then on, and the branch's newest run from `newest`. */
function command(t) {
  const dir = mkdtempSync(join(tmpdir(), "spex-rerun-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "gh"), [
    "#!/usr/bin/env bash",
    'echo "$*" >> "$FIXTURE/calls"',
    '[ "$1" = api ] || exit 9',
    '[ "$2 $3" = "-X POST" ] && { [ ! -e "$FIXTURE/refused" ]; exit; }',
    'if [ "$2" = "$RUN" ]; then',
    '  n=$(( $(cat "$FIXTURE/reads" 2> /dev/null || echo 0) + 1 )); echo "$n" > "$FIXTURE/reads"',
    '  [ -e "$FIXTURE/run.$n" ] || n=$(ls "$FIXTURE" | grep -c "^run\\.")',
    '  cat "$FIXTURE/run.$n"; exit',
    'fi',
    'cat "$FIXTURE/${2//[\\/?]/_}"',
    "",
  ].join("\n"), { mode: 0o755 });
  let count = 0;
  return ({ states = [{}], newest = { id: 123, run_number: 40 }, pages = [], annotations = {}, refused = false, env = {} }) => {
    const fixture = join(dir, String(count += 1));
    mkdirSync(fixture);
    const attempt = env.RUN_ATTEMPT ?? "1";
    const answer = (path, body) => writeFileSync(join(fixture, path.replace(/[/?]/g, "_")), JSON.stringify(body));
    states.forEach((state, at) => writeFileSync(join(fixture, `run.${at + 1}`), JSON.stringify({
      id: 123, path: ".github/workflows/app-release.yml", run_attempt: Number(attempt), run_number: 40, head_branch: "claude/a+b", status: "completed", ...state })));
    answer(NEWEST, { total_count: 40, workflow_runs: newest ? [newest] : [] });
    pages.forEach((jobs, at) => answer(`${REPO}/actions/runs/123/attempts/${attempt}/jobs?per_page=100&page=${at + 1}`, { total_count: pages.flat().length, jobs }));
    for (const [id, messages] of Object.entries(annotations)) answer(`${REPO}/check-runs/${id}/annotations`, messages.map((message) => ({ annotation_level: "failure", message })));
    if (refused) writeFileSync(join(fixture, "refused"), "");
    const run = spawnSync(process.execPath, [script], { encoding: "utf8", env: {
      ...process.env, PATH: `${dir}:${process.env.PATH}`, FIXTURE: fixture, RUN: `${REPO}/actions/runs/123`, RERUN_POLL_MS: "1", RERUN_WAIT_MS: "3", GITHUB_STEP_SUMMARY: join(fixture, "summary"),
      GITHUB_REPOSITORY: "sublang-ai/spex-ide", RUN_ID: "123", RUN_ATTEMPT: attempt, ...env,
    } });
    const text = (name) => existsSync(join(fixture, name)) ? readFileSync(join(fixture, name), "utf8") : "";
    return { status: run.status, stdout: run.stdout, stderr: run.stderr, summary: text("summary"), calls: text("calls").split("\n").filter(Boolean) };
  };
}
const NEWEST_CALL = `api ${NEWEST}`;
const RUN = `api ${REPO}/actions/runs/123`;
const jobsCall = (attempt, page) => `api ${REPO}/actions/runs/123/attempts/${attempt}/jobs?per_page=100&page=${page}`;
const annotationsCall = (id) => `api ${REPO}/check-runs/${id}/annotations`;
const POST = `api -X POST ${REPO}/actions/runs/123/rerun-failed-jobs`;

/** Which calls were made, never how often (release-31): the re-run is asked for last, and only when one is expected. */
function checkCalls(result, expected) {
  assert.deepEqual([...new Set(result.calls)].sort(), [...expected].sort());
  assert.equal(result.calls.at(-1), expected.at(-1));
}

test("release-78: the command reads the attempt's jobs, asks why unstarted ones were cancelled and re-runs only then (release-79)", { skip: process.platform === "win32" }, (t) => {
  const run = command(t);
  const check = (result, line, calls) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `${line}\n`);
    assert.equal(result.summary, `${line}\n`);
    checkCalls(result, [RUN, ...calls]);
  };
  check(run({ pages: [validation], annotations: missed }),
    `Re-running run 123 (attempt 2 of 5): no runner picked up ${MAC.name}`,
    [jobsCall(1, 1), annotationsCall(MAC.id), NEWEST_CALL, POST]);
  const many = Array.from({ length: 100 }, (_, at) => ran(at + 1, `test (${at})`, "success"));
  check(run({ pages: [many, release], annotations: { [RELEASE_MAC.id]: NOT_ACQUIRED }, env: { RUN_ATTEMPT: "4" } }),
    `Re-running run 123 (attempt 5 of 5): no runner picked up ${RELEASE_MAC.name}`,
    [jobsCall(4, 1), jobsCall(4, 2), annotationsCall(RELEASE_MAC.id), NEWEST_CALL, POST]);
  const failed = [...validation, ran(9, "test (ubuntu-latest, 24, rest)", "failure"), ran(10, "journeys (macos-latest, 1)", "cancelled")];
  check(run({ pages: [failed], annotations: missed }),
    "Not re-running run 123: test (ubuntu-latest, 24, rest) failed; journeys (macos-latest, 1) was cancelled for another reason than a missing runner",
    [jobsCall(1, 1), annotationsCall(MAC.id)]);
  check(run({ pages: [validation], annotations: { [MAC.id]: [] } }),
    `Not re-running run 123: ${MAC.name} was cancelled for another reason than a missing runner; checks failed`,
    [jobsCall(1, 1), annotationsCall(MAC.id)]);
  check(run({ pages: [validation], annotations: missed, env: { RUN_ATTEMPT: "5" } }),
    "Not re-running run 123: attempt 5 of 5 was the last automatic one",
    [jobsCall(5, 1), annotationsCall(MAC.id)]);
});

test("release-78: the command judges only a completed attempt of an app release run that is still its latest, and re-runs only the branch's newest run (release-79)", { skip: process.platform === "win32" }, (t) => {
  const run = command(t);
  const judged = { pages: [validation], annotations: missed };
  for (const [state, reason] of [
    [{ path: ".github/workflows/ci.yml" }, "it is a run of .github/workflows/ci.yml, not of .github/workflows/app-release.yml"],
    [{ run_attempt: 2, status: "in_progress" }, "it is at attempt 2, no longer at 1"],
  ]) {
    const result = run({ ...judged, states: [state] });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `Not re-running run 123: ${reason}\n`);
    assert.equal(result.summary, result.stdout);
    checkCalls(result, [RUN]);
  }
  const waited = run({ ...judged, states: [{ status: "in_progress" }, {}] });
  assert.equal(waited.status, 0, waited.stderr);
  assert.match(waited.stdout, /^Re-running run 123 /);
  checkCalls(waited, [RUN, jobsCall(1, 1), annotationsCall(MAC.id), NEWEST_CALL, POST]);
  assert.equal(waited.calls[1], RUN, "the run is read again before its jobs");
  const overtaken = run({ ...judged, states: [{ status: "in_progress" }, { run_attempt: 2, status: "queued" }] });
  assert.equal(overtaken.stdout, "Not re-running run 123: it is at attempt 2, no longer at 1\n");
  checkCalls(overtaken, [RUN]);
  const newer = run({ ...judged, newest: { id: 456, run_number: 41 } });
  assert.equal(newer.status, 0, newer.stderr);
  assert.equal(newer.stdout, "Not re-running run 123: run 456 of the same branch is newer\n");
  assert.equal(newer.summary, newer.stdout);
  checkCalls(newer, [RUN, jobsCall(1, 1), annotationsCall(MAC.id), NEWEST_CALL]);
  const endless = run({ ...judged, states: [{ status: "in_progress" }] });
  assert.equal(endless.status, 1);
  assert.equal(endless.stderr, "Attempt 1 is still in_progress after 0.003 seconds\n");
  assert.equal(endless.stdout + endless.summary, "");
  checkCalls(endless, [RUN]);
});

test("release-78: the command fails on invalid input or a refused call, claiming no re-run (release-79)", { skip: process.platform === "win32" }, (t) => {
  const run = command(t);
  for (const [name, value] of [["RUN_ID", ""], ["RUN_ID", "12/../3"], ["RUN_ATTEMPT", "0"], ["RUN_ATTEMPT", "one"], ["GITHUB_REPOSITORY", "spex-ide"]]) {
    const refused = run({ env: { [name]: value } });
    assert.equal(refused.status, 1, `${name}=${value}`);
    assert.equal(refused.stderr, `${name} is missing or malformed\n`);
    assert.deepEqual(refused.calls, []);
  }
  for (const failing of [{ states: [] }, {}, { pages: [validation] }, { pages: [validation], annotations: missed, newest: null }, { pages: [validation], annotations: missed, refused: true }]) {
    const result = run(failing);
    assert.equal(result.status, 1);
    assert.equal(result.stdout + result.summary, "");
  }
});

const load = (name) => parse(readFileSync(resolve(import.meta.dirname, `../.github/workflows/${name}.yml`), "utf8"));

test("release-78: the re-run workflow starts only when asked, for a named run and attempt, with least permissions (release-79)", () => {
  const workflow = load("rerun");
  assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
  const { inputs } = workflow.on.workflow_dispatch;
  assert.deepEqual(Object.entries(inputs).map(([name, { type, required }]) => [name, type, required]), [["run-id", "string", true], ["attempt", "string", true]]);
  assert.equal(workflow["run-name"], "Re-run ${{ inputs.run-id }} after attempt ${{ inputs.attempt }}");
  assert.deepEqual(workflow.permissions, {});
  assert.deepEqual(workflow.concurrency, { group: "rerun-${{ inputs.run-id }}", "cancel-in-progress": false });
  assert.deepEqual(Object.keys(workflow.jobs), ["unacquired"]);
  const job = workflow.jobs.unacquired;
  assert.equal(job.if, undefined);
  assert.deepEqual(job.permissions, { actions: "write", checks: "read", contents: "read" });
  assert.equal(job["timeout-minutes"], 5);
  assert.equal(WAIT_MS, 4 * 60_000);
  assert.ok(POLL_MS < WAIT_MS && WAIT_MS < job["timeout-minutes"] * 60_000, "the command gives up before its job is cancelled");
  assert.equal(job.steps.length, 2);
  const [checkout, rerun] = job.steps;
  assert.ok(checkout.uses.startsWith("actions/checkout@"));
  assert.equal(checkout.with?.ref, undefined, "the script of the branch it was dispatched on, never the release branch's");
  assert.equal(rerun.run, "node scripts/rerun-unacquired.mjs");
  assert.deepEqual(rerun.env, { GH_TOKEN: "${{ github.token }}", RUN_ID: "${{ inputs.run-id }}", RUN_ATTEMPT: "${{ inputs.attempt }}" });
});

test("release-78: a release run's last job asks the default branch's workflow for the next attempt, up to the script's cap (release-77)", () => {
  const workflow = load("app-release");
  const { rerun: job, ...others } = workflow.jobs;
  assert.deepEqual(job.needs.toSorted(), Object.keys(others).sort(), "it follows every other job");
  assert.equal(job.if, `\${{ !cancelled() && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')) && github.run_attempt < ${MAX_ATTEMPTS} }}`);
  assert.deepEqual(job.permissions, { actions: "write" });
  assert.equal(job["timeout-minutes"], 5);
  assert.equal(job.steps.length, 1, "it runs nothing of the release's branch");
  const [ask] = job.steps;
  assert.deepEqual(ask.env, { GH_TOKEN: "${{ github.token }}", DEFAULT_BRANCH: "${{ github.event.repository.default_branch }}" });
  assert.equal(ask.run, 'gh api -X POST "repos/$GITHUB_REPOSITORY/actions/workflows/rerun.yml/dispatches" -f ref="$DEFAULT_BRANCH" -f "inputs[run-id]=$GITHUB_RUN_ID" -f "inputs[attempt]=$GITHUB_RUN_ATTEMPT"');
  assert.equal(load("rerun").name, "Re-run");
  for (const [id, { permissions }] of Object.entries(others)) assert.equal(permissions?.actions, undefined, `${id} may not re-run Actions`);
});

test("release-78: neither workflow interpolates an event or input value into a shell line (release-77, release-79)", () => {
  for (const name of ["rerun", "app-release"]) {
    for (const [id, job] of Object.entries(load(name).jobs)) {
      for (const step of job.steps ?? []) assert.doesNotMatch(step.run ?? "", /\$\{\{\s*(inputs|github)\b/, `${name}/${id}: ${step.name}`);
    }
  }
});
