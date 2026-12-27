#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Re-runs an app release run's failed jobs, once that attempt has completed,
// where GitHub cancelled at least one before a runner picked it up and
// nothing else failed but its validation's verdict on it, unless a newer
// release run of the branch exists (release-79, DR-279).
//
//   RUN_ID=<id> RUN_ATTEMPT=<n> GITHUB_REPOSITORY=<owner/name> node scripts/rerun-unacquired.mjs

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

/** The attempts a run gets in all; the release workflow's condition repeats it. */
export const MAX_ATTEMPTS = 5;

/** How often to read a run still in progress, and for how long at most. */
export const POLL_MS = 10_000;
export const WAIT_MS = 240_000;

const RELEASE_WORKFLOW = ".github/workflows/app-release.yml";

const PASSED = new Set(["success", "skipped", "neutral"]);

/** Cancelled without having run a step: GitHub's annotation then says why. */
const unstarted = (job) => job.conclusion === "cancelled" && !job.steps?.length;

/** The calling job a reusable workflow's job is named after, `validate` in `validate / checks`; empty for a run's own job. */
const caller = (job) => job.name.split(" / ").slice(0, -1).join(" / ");

function outcome(job) {
  if (job.conclusion === "failure") return "failed";
  if (job.conclusion === "timed_out") return "timed out";
  if (job.conclusion === "cancelled") return "was cancelled for another reason than a missing runner";
  return `ended ${job.conclusion ?? "without a conclusion"}`;
}

/**
 * Whether to re-run an attempt's failed jobs: `jobs` are the API's records
 * of that attempt and `annotations` maps a job's id to its messages.
 */
export function decide({ attempt, jobs, annotations }) {
  const acquisitionFailed = (job) => unstarted(job) && (annotations[job.id] ?? []).some((message) => /was not acquired by Runner/i.test(message));
  const missed = jobs.filter(acquisitionFailed);
  const unacquired = missed.map((job) => job.name);
  const no = (reason) => ({ rerun: false, reason, unacquired });
  if (!(attempt < MAX_ATTEMPTS)) return no(`attempt ${attempt} of ${MAX_ATTEMPTS} was the last automatic one`);
  // A failed `checks` is excused only as the verdict on an unacquired job of the same validation.
  const failedVerdict = (job) => job.conclusion === "failure" && job.name.split(" / ").at(-1) === "checks"
    && missed.some((other) => caller(other) === caller(job));
  const blocking = jobs.filter((job) => !PASSED.has(job.conclusion) && !missed.includes(job) && !failedVerdict(job));
  if (blocking.length > 0) return no(blocking.map((job) => `${job.name} ${outcome(job)}`).join("; "));
  if (missed.length === 0) return no("no job was cancelled for want of a runner");
  return { rerun: true, reason: `no runner picked up ${unacquired.join("; ")}`, unacquired };
}

function required(name, pattern) {
  const value = process.env[name];
  if (!pattern.test(value ?? "")) throw new Error(`${name} is missing or malformed`);
  return value;
}

const gh = (...args) => execFileSync("gh", ["api", ...args], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });

function attemptJobs(run, attempt) {
  const found = [];
  for (let page = 1; ; page++) {
    const { jobs } = JSON.parse(gh(`${run}/attempts/${attempt}/jobs?per_page=100&page=${page}`));
    if (!Array.isArray(jobs)) throw new Error("GitHub returned an incomplete job list");
    found.push(...jobs);
    if (jobs.length < 100) return found;
  }
}

/**
 * Waits for the attempt to complete, since the job asking for this is still
 * part of it. Returns the run's record, or why the run is not to be re-run.
 */
async function settle(run, attempt) {
  const poll = Number(process.env.RERUN_POLL_MS ?? POLL_MS);
  const limit = Number(process.env.RERUN_WAIT_MS ?? WAIT_MS);
  for (let waited = 0; ; waited += poll) {
    const record = JSON.parse(gh(run));
    const { path, run_attempt: latest, status } = record;
    if (path !== RELEASE_WORKFLOW) return { refusal: `it is a run of ${path}, not of ${RELEASE_WORKFLOW}` };
    if (latest !== attempt) return { refusal: `it is at attempt ${latest}, no longer at ${attempt}` };
    if (status === "completed") return { record };
    if (waited >= limit) throw new Error(`Attempt ${attempt} is still ${status} after ${limit / 1000} seconds`);
    await sleep(poll);
  }
}

/** Why a run is superseded: a newer release run of its branch, which a re-run could publish over, publish after or displace. */
function superseded(repository, { head_branch: branch, run_number: number }) {
  const [newest] = JSON.parse(gh(`${repository}/actions/workflows/app-release.yml/runs?branch=${encodeURIComponent(branch)}&per_page=1`)).workflow_runs ?? [];
  if (!newest) throw new Error("GitHub returned an incomplete run list");
  return newest.run_number > number ? `run ${newest.id} of the same branch is newer` : undefined;
}

async function main() {
  const id = required("RUN_ID", /^[1-9]\d*$/);
  const attempt = Number(required("RUN_ATTEMPT", /^[1-9]\d*$/));
  const repository = `repos/${required("GITHUB_REPOSITORY", /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)}`;
  const run = `${repository}/actions/runs/${id}`;
  const report = (line) => {
    console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
  };
  const { refusal, record } = await settle(run, attempt);
  if (refusal) return report(`Not re-running run ${id}: ${refusal}`);
  const jobs = attemptJobs(run, attempt);
  const annotations = {};
  // An Actions job's id is also its check run's.
  for (const job of jobs.filter(unstarted)) {
    annotations[job.id] = JSON.parse(gh(`${repository}/check-runs/${job.id}/annotations`)).map(({ message }) => message);
  }
  const { rerun, reason } = decide({ attempt, jobs, annotations });
  const against = rerun ? superseded(repository, record) : reason;
  if (against) return report(`Not re-running run ${id}: ${against}`);
  gh("-X", "POST", `${run}/rerun-failed-jobs`);
  report(`Re-running run ${id} (attempt ${attempt + 1} of ${MAX_ATTEMPTS}): ${reason}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
