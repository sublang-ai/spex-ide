// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { describe, expect, test } from "vitest";

// The list is the runtime's own (DR-241), reaching the test through the
// boundary that reads it — never through the catalogue, which would
// then be checked against itself.
import { PLAYBOOK_FAILURE_CODES } from "@sublang/spex-core/protocol";

import {
  FAILURE_CATALOGUE,
  causeAdapterMessage,
  causePlayer,
  causePhrase,
  causeStep,
  readCause,
  readRecordFailure,
  standingLine,
  standingReason,
} from "./failure-catalogue.js";

/** One evidence object carrying every member any code reads, so a row
 * is exercised with the shape its own code brings (Playbook DR-063
 * §1) without a per-code fixture. */
const SAMPLE = {
  required: "one-descendant-commit",
  observed: "worktree-only-change",
  baselineHead: "a1b2c3d4e5f6",
  afterHead: "f6e5d4c3b2a1",
  commitOid: "0123456789ab",
  paths: {
    uncommitted: ["src/a.ts", "src/b.ts"],
    altered: ["src/c.ts"],
    lost: ["src/lost.ts"],
    changed: ["src/changed.ts"],
    truncated: 3,
  },
  phase: "claim",
  reason: "the candidate stayed invalid",
  reply: "not-yet",
  account: "The agent is still working.",
  roleId: "coder",
  playerId: "dev.coder",
  error: { name: "Error", message: "HTTP 429 rate limit exceeded" },
  errorCode: "rate_limited",
  playbookId: "review",
  cause: { code: "receipt-missing", evidence: { baselineHead: "a1b2c3" } },
};

describe("run-view-148: every Playbook failure code is phrased", () => {
  test("each code has a row, and every phrase says something", () => {
    for (const code of PLAYBOOK_FAILURE_CODES) {
      const row = FAILURE_CATALOGUE[code];
      expect(row, `no catalogue row for "${code}"`).toBeTruthy();
      // The sample evidence and an absent one both have to read: a
      // record from an older runtime carries no evidence at all.
      for (const evidence of [SAMPLE, {}, undefined]) {
        const phrase = row.phrase(evidence);
        expect(typeof phrase, code).toBe("string");
        expect(phrase.trim(), `"${code}" phrased empty`).not.toBe("");
        expect(phrase, `"${code}" is not a complete sentence`).toMatch(/[.!?…]$/);
        expect(phrase).not.toMatch(/undefined|\[object Object\]/);
        const step = row.bossStep?.(evidence);
        if (step !== undefined) {
          expect(step.trim()).not.toBe("");
          expect(step).not.toMatch(/report it|try again|retry|investigate|end run/i);
          expect(step).toMatch(/^(Commit|Recover|Squash|Restore|Sign in)\b/);
        }
      }
    }
  });

  test("the catalogue holds no code Playbook does not export", () => {
    expect(Object.keys(FAILURE_CATALOGUE).sort()).toEqual(
      [...PLAYBOOK_FAILURE_CODES].sort(),
    );
  });
});

describe("run-view-147: the phrases and their evidence", () => {
  test("repository entry and inconclusive replies explain the recorded cause", () => {
    expect(causePhrase({ code: "repository-entry-failed", evidence: { phase: "claim", reason: "Another run holds the working tree." } }))
      .toBe("The step could not prepare the repository: Another run holds the working tree.");
    expect(causePhrase({ code: "no-outcome", evidence: { reply: "empty" } })).toBe("The agent returned no reply.");
    expect(causePhrase({ code: "no-outcome", evidence: { reply: "not-yet", account: "Only the plan was ready." } }))
      .toBe("The reply did not give a final result for this step: Only the plan was ready.");
    expect(causePhrase({ code: "no-outcome", evidence: { reply: "none-can-fit" } }))
      .toBe("The reply did not match any outcome for this step.");
  });

  test("paths print as a list with the omitted count", () => {
    expect(
      causePhrase({
        code: "pre-existing-lost",
        evidence: { paths: { lost: ["a.ts", "b.ts"], truncated: 3 } },
      }),
    ).toBe("Existing uncommitted changes were lost: a.ts, b.ts, … and 3 more.");
  });

  test("a commit with residue names the commit and what it left", () => {
    expect(
      causePhrase({
        code: "commit-residual",
        evidence: {
          commitOid: "0123456789abcdef",
          paths: { uncommitted: ["a.ts"], altered: ["b.ts"] },
        },
      }),
    ).toBe("The step created commit 01234567 but left uncommitted changes: a.ts, b.ts.");
  });

  test("a missing commit says whether anything changed", () => {
    expect(causePhrase({ code: "commit-missing" })).toBe("The step did not create a commit.");
    expect(causeStep({ code: "commit-missing" })).toBeUndefined();
    expect(
      causePhrase({
        code: "commit-missing",
        evidence: { paths: { uncommitted: ["a.ts", "b.ts"] } },
      }),
    ).toBe("The step changed 2 files without committing: a.ts, b.ts.");
  });

  test("a player failure reads in the adapter's own plain phrase, with its step", () => {
    const cause = {
      code: "player-failed",
      evidence: {
        roleId: "coder",
        playerId: "dev.coder",
        error: "Error: OAuth session expired",
      },
    };
    expect(causePhrase(cause)).toBe(
      "coder failed: The agent's sign-in has expired — in a terminal, sign in again with that agent's CLI.",
    );
    expect(causeStep(cause)).toBe("Sign in to coder again with its CLI.");
  });

  test("an adapter message no pattern knows prints as itself, with no step", () => {
    // The runtime attaches the adapter's error as `{ name, message }`
    // (Playbook DR-063 §1). A message the mapping has not met is the
    // only account of the failure there is, so the line carries it
    // rather than saying nothing but who failed (run-view-147).
    const cause = {
      code: "player-failed",
      evidence: {
        roleId: "coder",
        playerId: "dev.coder",
        error: {
          name: "Error",
          message:
            "Selected model is at capacity. Please try a different model.",
        },
      },
    };
    expect(causePhrase(cause)).toBe(
      "coder failed: Selected model is at capacity. Please try a different model.",
    );
    // Nothing outside Spex answers a message nothing recognized.
    expect(causeStep(cause)).toBeUndefined();
  });

  test("a message longer than the line takes is bounded with an ellipsis", () => {
    const phrase = causePhrase({
      code: "player-failed",
      evidence: {
        roleId: "coder",
        error: { name: "Error", message: "A".repeat(400) },
      },
    });
    const said = phrase!.slice("coder failed: ".length);
    expect(said).toHaveLength(120);
    expect(said).toBe(`${"A".repeat(119)}…`);
  });

  test("the judge's failure carries what the adapter said beside its reason", () => {
    // The reason names the step that failed; the adapter's message is
    // why it did, under the same bound (run-view-147).
    expect(
      causePhrase({
        code: "judge-failed",
        evidence: {
          reason: "judge transport failed",
          error: {
            name: "Error",
            message: "Selected model is at capacity.",
          },
        },
      }),
    ).toBe(
      "The result could not be checked: judge transport failed — Selected model is at capacity.",
    );
    // A known message still reads in its plain phrase, and an evidence
    // carrying no error leaves the reason standing alone.
    expect(
      causePhrase({
        code: "judge-failed",
        evidence: { reason: "judge transport failed", error: "HTTP 429" },
      }),
    ).toBe(
      "The result could not be checked: judge transport failed — The provider rate-limited the call — it can be retried.",
    );
    expect(
      causePhrase({
        code: "judge-failed",
        evidence: { reason: "judge transport failed" },
      }),
    ).toBe("The result could not be checked: judge transport failed.");
  });

  test("a child's failure is phrased by the child's own cause", () => {
    expect(
      causePhrase({
        code: "child-failed",
        evidence: {
          playbookId: "review",
          cause: { code: "aborted" },
        },
      }),
    ).toBe("/review failed: The step stopped before it finished.");
  });

  test("nested causes preserve player naming, raw adapter messages and remedies", () => {
    const raw = "Error: OAuth session expired";
    const cause = {
      code: "child-failed",
      evidence: {
        playbookId: "review",
        cause: {
          code: "child-failed",
          evidence: {
            playbookId: "check",
            cause: {
              code: "player-failed",
              evidence: { playerId: "dev.coder", error: { name: "Error", message: raw } },
            },
          },
        },
      },
    };
    expect(causePhrase(cause, () => "Developer")).toBe(
      "/review failed: /check failed: Developer failed: The agent's sign-in has expired — in a terminal, sign in again with that agent's CLI.",
    );
    expect(causeStep(cause, () => "Developer")).toBe("Sign in to Developer again with its CLI.");
    expect(causePlayer(cause)).toBe("dev.coder");
    expect(causeAdapterMessage(cause)).toBe(raw);
    expect(causePlayer({ code: "aborted" })).toBeUndefined();
    expect(causeAdapterMessage(undefined)).toBeUndefined();
  });

  test("path evidence includes only paths, deduplicated across the named lists", () => {
    expect(causePhrase({
      code: "commit-residual",
      evidence: { paths: {
        uncommitted: ["a.ts", "", "a.ts", { content: "private content" }],
        altered: ["a.ts", "b.ts"],
        lost: ["unrelated.ts"],
        truncated: -1,
      } },
    })).toBe("The step left uncommitted changes: a.ts, b.ts.");
    expect(causePhrase({
      code: "commit-missing",
      evidence: { paths: { uncommitted: ["a.ts", "a.ts"], truncated: 2 } },
    })).toBe("The step changed 3 files without committing: a.ts, … and 2 more.");
  });

  test("adapter evidence is optional and its bound applies inside nested and judge failures", () => {
    expect(causePhrase({ code: "player-failed", evidence: { error: {} } })).toBe("An agent failed.");
    expect(causeStep({ code: "player-failed", evidence: { error: {} } })).toBeUndefined();
    const error = { name: "Error", message: "Z".repeat(121) };
    const said = `${"Z".repeat(119)}…`;
    expect(causePhrase({ code: "judge-failed", evidence: { error } })).toBe(`The result could not be checked: ${said}`);
    expect(causePhrase({ code: "child-failed", evidence: {
      cause: { code: "player-failed", evidence: { error } },
    } })).toBe(`A nested workflow failed: An agent failed: ${said}`);
    expect(causeStep({ code: "judge-failed", evidence: { error } })).toBeUndefined();
  });

  test("a runtime defect explains the cause without an inert reporting prompt", () => {
    const cause = { code: "runtime-defect", evidence: { reason: "no fence" } };
    expect(causePhrase(cause)).toBe("Playbook encountered an internal error: no fence.");
    expect(causeStep(cause)).toBeUndefined();
  });

  test.each([
    ["some-new-code", "some new code"],
    ["constructor", "constructor"],
    ["toString", "to string"],
    ["__proto__", "proto"],
  ])(
    "an unknown code %s still reads without a remedy",
    (code, words) => {
      expect(causePhrase({ code })).toBe(words);
      expect(causeStep({ code })).toBeUndefined();
      expect(standingReason(code)).toBe(words);
    },
  );
});

describe("run-view-147: reading a failure off a record", () => {
  test("the cause and the runtime's message ride the record's lastError", () => {
    expect(
      readRecordFailure({
        lastError: {
          name: "Error",
          message: "CODE governed outcome remains unresolved",
          cause: { code: "commit-residual", evidence: { commitOid: "abc" } },
        },
      }),
    ).toEqual({
      cause: { code: "commit-residual", evidence: { commitOid: "abc" } },
      message: "CODE governed outcome remains unresolved",
    });
  });

  test("a record from before the cause existed still reports its failure", () => {
    expect(readRecordFailure({ lastError: { message: "boom" } })).toEqual({
      message: "boom",
    });
  });

  test("a shape that is not a failure is dropped, never half-read", () => {
    expect(readCause(null)).toBeUndefined();
    expect(readCause([])).toBeUndefined();
    expect(readCause({ code: "aborted", evidence: [] })).toEqual({ code: "aborted" });
    expect(readRecordFailure(undefined)).toBeUndefined();
    expect(readRecordFailure({ turnId: 3 })).toBeUndefined();
    expect(readRecordFailure({ cause: { code: 7 } })).toBeUndefined();
    expect(readRecordFailure({ cause: { code: "" } })).toBeUndefined();
    expect(
      readRecordFailure({ cause: { code: "aborted", evidence: 5 } }),
    ).toEqual({ cause: { code: "aborted" } });
  });
});

describe("run-view-147: a control's standing", () => {
  test("a no-op says why it would do nothing", () => {
    expect(
      standingLine({
        label: "Retry unresolved effect reconciliation",
        standing: "no-op",
        reason: "receipt-complete",
      }),
    ).toBe(
      "Retry unresolved effect reconciliation: nothing has changed since it failed",
    );
  });

  test("a ready control says nothing, and an unmet reason still reads", () => {
    expect(standingLine({ label: "Abandon", standing: "ready" })).toBeUndefined();
    expect(standingLine({ label: "Abandon" })).toBeUndefined();
    expect(standingReason("some-new-reason")).toBe("some new reason");
    expect(standingLine({ label: "Jump", standing: "blocked" })).toBe(
      "Jump: it can't run now",
    );
  });
});
