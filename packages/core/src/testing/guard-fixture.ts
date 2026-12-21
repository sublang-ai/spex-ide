// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// A project holding two guards (spec-view-76, spec-view-78, DR-261):
// a lock one user holds while others wait, its items in
// `specs/packages/lock.md`, the guard lock-9 on its rule lock-3 with
// two translations, their proofs and a kept fault, and the guard
// lock-10 on lock-4 with two translations and one proof, both naming
// the binding `lock`. The texts are the CLI's own fixture's
// (`src/guards/guards-fixture.test.ts` and
// `guards-read.integration.test.ts` in the spex repository), so the
// library reads them whole; nothing here runs TLC or Java. Approval
// runs the installed CLI's `spex approve`; a check record, where asked
// for, is written as `spex verify` would write it of these files
// (guards-75 in the spex repository), without running it.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { installedSpexBin } from "./installed-spex.js";

const SPDX = `<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->
`;

const STATEMENT = "While a user holds the lock, when another user takes it, the lock shall stay with its holder, refuse the taker and report the taker among those waiting, as [[lock-4](#lock-4)] orders them.";

const WAITS = "a second taker waits";

const GETS = "a second taker gets the lock";

const NEXT = "the first waiting user is next";

const SPEC = `${SPDX}
# lock: A Lock One User Holds

## Intent

This package defines a lock that one user holds while others wait.

## External Behavior

### lock-3

${STATEMENT}

### lock-4

When the holder leaves, the lock shall pass to the waiting user who comes first among ann, bob and cy.

## Verification

### lock-9

When \`spex verify\` checks the lock, it shall find that a held lock stays with its holder [[lock-3](#lock-3)], reading the rule by these cases:

- permitted — ${WAITS}: ann takes the free lock and gets it, and bob takes it;
  the lock is refused, stays with ann, and bob waits;
- forbidden — ${GETS}: the same two takes, ending with the lock granted;
- permitted — ${NEXT}: ann takes, cy takes, bob takes, and ann leaves; the lock passes to bob and one user still waits.
`;

const CODE = `const ORDER = ["ann", "bob", "cy"];

export function create() {
  return { holder: null, waiting: [] };
}

export function take(lock, who) {
  if (lock.holder === null) {
    lock.holder = who;
    return true;
  }
  lock.waiting.push(who);
  return false;
}

export function leave(lock) {
  lock.waiting.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  lock.holder = lock.waiting.shift() ?? null;
}
`;

const BINDING_YAML = `format: 1
values:
  user:
    declared: [ann, bob, cy]
    order: text
events:
  take:
    params: { who: user }
    effect: { granted: bool, holder: user?, waiting: set of user }
  leave:
    params: { who: user }
    effect: { holder: user?, queue: 0..2 }
  reset: {}
files:
  - src
`;

const BINDING_MJS = `import { create, leave, take } from "../../../src/lock.mjs";

export function start() {
  return { lock: create() };
}

export const events = {
  take(state, { who }) {
    const granted = take(state.lock, who);
    // A set may come back in any order.
    return { granted, holder: state.lock.holder, waiting: [...state.lock.waiting].reverse() };
  },
  async leave(state) {
    leave(state.lock);
    return { holder: state.lock.holder, queue: state.lock.waiting.length };
  },
  reset(state) {
    state.lock = create();
  },
};
`;

const GUARD_YAML = `format: 1
binding: lock
limits: { seconds: 60 }
cases:
  - case: ${GETS}
    steps:
      - { event: take, params: { who: ann } }
      - { event: take, params: { who: bob }, effect: { granted: true } }
  - case: ${WAITS}
    steps:
      - { event: take, params: { who: ann }, effect: { granted: true } }
      - { event: take, params: { who: bob }, effect: { granted: false, holder: ann, waiting: [bob] } }
  - case: ${NEXT}
    steps:
      - { event: take, params: { who: ann } }
      - { event: take, params: { who: cy } }
      - { event: take, params: { who: bob } }
      - { event: leave, params: { who: ann }, effect: { holder: bob, queue: 1 } }
`;

const TRANSLATION_A = `---- MODULE a ----
EXTENDS Declaration, Naturals, FiniteSets

\\* The model's state: who holds the lock, and who waits for it.
Start == [holder |-> Missing, waiting |-> {}]

\\* A user takes the lock only while neither holding it nor waiting; only the holder leaves.
Legal(s, e) ==
  CASE e.event = "take"  -> e.who # s.holder /\\ e.who \\notin s.waiting
    [] e.event = "leave" -> e.who = s.holder
    [] e.event = "reset" -> TRUE

After(s, e) ==
  CASE e.event = "take" ->
         IF s.holder = Missing
         THEN [holder |-> e.who, waiting |-> {}]
         ELSE [holder |-> s.holder, waiting |-> s.waiting \\cup {e.who}]
    \\* lock-4
    [] e.event = "leave" ->
         IF s.waiting = {}
         THEN [holder |-> Missing, waiting |-> {}]
         ELSE [holder |-> UserFirst(s.waiting), waiting |-> s.waiting \\ {UserFirst(s.waiting)}]
    [] e.event = "reset" -> Start

Effect(s, e) ==
  CASE e.event = "take" ->
         [granted |-> s.holder = Missing, holder |-> After(s, e).holder, waiting |-> After(s, e).waiting]
    [] e.event = "leave" ->
         [holder |-> After(s, e).holder, queue |-> Cardinality(After(s, e).waiting)]
    [] e.event = "reset" -> <<>>

\\* lock-3, clause by clause.
When(e) == e.event = "take"
While(s, e) == s.holder # Missing /\\ s.holder # e.who
Shall(s, e, f) == ~f.granted /\\ f.holder = s.holder /\\ e.who \\in f.waiting
====
`;

const TRANSLATION_B = `---- MODULE b ----
EXTENDS Declaration

\\* The model's state: the holder or Missing, then the users waiting.
Start == <<Missing, {}>>

Holder(s) == s[1]
Waiting(s) == s[2]

Legal(s, e) ==
  IF e.event = "take" THEN e.who # Holder(s) /\\ e.who \\notin Waiting(s)
  ELSE IF e.event = "leave" THEN e.who = Holder(s)
  ELSE TRUE

After(s, e) ==
  IF e.event = "take"
  THEN (IF Holder(s) = Missing THEN <<e.who, {}>> ELSE <<Holder(s), Waiting(s) \\cup {e.who}>>)
  ELSE IF e.event = "leave"
  THEN (IF Waiting(s) = {} THEN <<Missing, {}>>
        ELSE <<UserFirst(Waiting(s)), Waiting(s) \\ {UserFirst(Waiting(s))}>>)
  ELSE Start

Effect(s, e) ==
  LET n == After(s, e) IN
  IF e.event = "take" THEN [granted |-> Holder(s) = Missing, holder |-> n[1], waiting |-> n[2]]
  ELSE IF e.event = "leave" THEN [holder |-> n[1], queue |-> Cardinality(n[2])]
  ELSE <<>>

When(e) == e.event = "take"
While(s, e) == Holder(s) # Missing /\\ Holder(s) # e.who
Shall(s, e, f) == ~f.granted /\\ f.holder = Holder(s) /\\ e.who \\in f.waiting
====
`;

const PROOF_A = `---- MODULE a_proofs ----
\\* The proofs of translation a: its model keeps the rule, for any users.
EXTENDS SpexStatements_a, TLAPS

\\* The rule holds of the model's effect in every state, reached or not.
LEMMA RuleAnyState == \\A s : RuleAt(s)
BY DEF RuleAt, Events, T!Legal, T!When, T!While, T!Shall, T!Effect, T!After

THEOREM RuleProved == KeepsRule
<1>1. RuleAt(state) BY RuleAnyState
<1> QED BY <1>1, PTL DEF KeepsRule
====
`;

const PROOF_B = `---- MODULE b_proofs ----
\\* The proofs of translation b: its model keeps the rule, and it agrees with a.
EXTENDS SpexStatements_b, TLAPS

\\* The rule holds of the model's effect in every state, reached or not.
LEMMA RuleAnyState == \\A s : RuleAt(s)
BY DEF RuleAt, Events, T!Legal, T!When, T!While, T!Shall, T!Effect, T!After, T!Holder, T!Waiting

THEOREM RuleProved == KeepsRule
<1>1. RuleAt(state) BY RuleAnyState
<1> QED BY <1>1, PTL DEF KeepsRule

\\* a's record and b's pair hold the same holder and the same users waiting.
Same(x, y) == x.holder = y[1] /\\ x.waiting = y[2]

\\* From two such states, each event leads to two such states.
LEMMA StepSame ==
  ASSUME NEW x, NEW y, NEW e \\in Events, Same(x, y)
  PROVE  Same(F!After(x, e), T!After(y, e))
<1>1. F!UserFirst(x.waiting) = T!UserFirst(y[2]) BY Zenon DEF Same, F!UserFirst, T!UserFirst
<1>2. CASE e.event = "take" BY <1>2 DEF Same, F!After, T!After, T!Holder, T!Waiting
<1>3. CASE e.event = "leave" BY <1>1, <1>3 DEF Same, F!After, T!After, T!Holder, T!Waiting
<1>4. CASE e.event = "reset" BY <1>4 DEF Same, F!After, T!After, F!Start, T!Start
<1> QED BY <1>2, <1>3, <1>4 DEF Events

\\* At two such states, the two translations give the same four answers.
LEMMA AgreeSame ==
  ASSUME NEW x, NEW y, Same(x, y)
  PROVE  AgreeAt(x, y)
<1>1. ASSUME NEW e \\in Events PROVE F!Effect(x, e) = T!Effect(y, e)
  <2>1. Same(F!After(x, e), T!After(y, e)) BY StepSame
  <2> QED BY <2>1, Zenon DEF Same, Events, F!Effect, T!Effect, T!Holder, F!Cardinality, T!Cardinality
<1> QED BY <1>1 DEF AgreeAt, Same, Events, F!Legal, T!Legal, F!When, T!When, F!While, T!While,
                   F!Shall, T!Shall, T!Holder, T!Waiting

THEOREM AgreementProved == Agrees
<1>1. AgreeInit => Same(first, other) BY DEF AgreeInit, Same, F!Start, T!Start
<1>2. Same(first, other) /\\ [AgreeNext]_<<first, other>> => Same(first, other)'
  BY StepSame DEF AgreeNext, Same
<1>3. Same(first, other) => AgreeAt(first, other) BY AgreeSame
<1> QED BY <1>1, <1>2, <1>3, PTL DEF Agrees, AgreeSpec
====
`;

const FAULT = `A take of a held lock is granted.

diff --git a/src/lock.mjs b/src/lock.mjs
--- a/src/lock.mjs
+++ b/src/lock.mjs
@@ -10,7 +10,7 @@
     return true;
   }
   lock.waiting.push(who);
-  return false;
+  return true;
 }

 export function leave(lock) {
`;

/** The second guard's item: lock-10, on lock-4, which cites nothing. */
const SECOND_PASSES = "the next user gets it";
const SECOND_STAYS = "the lock stays free";
const SECOND_ITEM = `### lock-10

When \`spex verify\` checks the lock, it shall find that a leaving holder passes the lock on [[lock-4](#lock-4)], reading the rule by these cases:

- permitted — ${SECOND_PASSES}: ann takes, bob takes, and ann leaves; the lock passes to bob;
- forbidden — ${SECOND_STAYS}: the same three steps, ending with the lock free.
`;
const SECOND_YAML = `format: 1
binding: lock
limits: { seconds: 60 }
cases:
  - case: ${SECOND_STAYS}
    steps:
      - { event: take, params: { who: ann } }
      - { event: take, params: { who: bob } }
      - { event: leave, params: { who: ann }, effect: { holder: null } }
  - case: ${SECOND_PASSES}
    steps:
      - { event: take, params: { who: ann } }
      - { event: take, params: { who: bob } }
      - { event: leave, params: { who: ann }, effect: { holder: bob } }
`;

/** The fixture's names and texts, for assertions. */
export const GUARD_FIXTURE = {
  /** The first guard, on the rule lock-3. */
  guard: "lock-9",
  rule: "lock-3",
  /** The second guard, on the rule lock-4. */
  second: "lock-10",
  secondRule: "lock-4",
  waits: WAITS,
  gets: GETS,
  next: NEXT,
  passes: SECOND_PASSES,
  stays: SECOND_STAYS,
  statement: STATEMENT,
  spec: `${SPEC}\n${SECOND_ITEM}`,
  guardYaml: GUARD_YAML,
  bindingYaml: BINDING_YAML,
  bindingMjs: BINDING_MJS,
  translationA: TRANSLATION_A,
  translationB: TRANSLATION_B,
  proofA: PROOF_A,
  proofB: PROOF_B,
  fault: FAULT,
  paths: {
    spec: "specs/packages/lock.md",
    src: "src/lock.mjs",
    binding: "guards/bindings/lock",
    declaration: "guards/bindings/lock/binding.yaml",
    module: "guards/bindings/lock/binding.mjs",
    guardFile: "guards/lock-9/guard.yaml",
    a: "guards/lock-9/translations/a.tla",
    b: "guards/lock-9/translations/b.tla",
    proofA: "guards/lock-9/proofs/a_proofs.tla",
    proofB: "guards/lock-9/proofs/b_proofs.tla",
    fault: "guards/lock-9/faults/grants-twice.patch",
    approval: "guards/lock-9/approval.json",
    checked: "guards/lock-9/checked.json",
    secondGuardFile: "guards/lock-10/guard.yaml",
    secondA: "guards/lock-10/translations/a.tla",
    secondB: "guards/lock-10/translations/b.tla",
    secondProof: "guards/lock-10/proofs/a_proofs.tla",
    secondApproval: "guards/lock-10/approval.json",
    secondChecked: "guards/lock-10/checked.json",
  },
} as const;

/** Every file of the fixture by its path from the project's root. */
export function guardFixtureFiles(): Record<string, string> {
  const p = GUARD_FIXTURE.paths;
  return {
    [p.spec]: GUARD_FIXTURE.spec,
    [p.src]: CODE,
    [p.declaration]: BINDING_YAML,
    [p.module]: BINDING_MJS,
    [p.guardFile]: GUARD_YAML,
    [p.a]: TRANSLATION_A,
    [p.b]: TRANSLATION_B,
    [p.proofA]: PROOF_A,
    [p.proofB]: PROOF_B,
    [p.fault]: FAULT,
    [p.secondGuardFile]: SECOND_YAML,
    [p.secondA]: TRANSLATION_A,
    [p.secondB]: TRANSLATION_B,
    [p.secondProof]: PROOF_A,
  };
}

/** Run the installed CLI's `spex approve <guard>` in `projectDir`,
 * which writes the guard's approval record; throws where it fails. */
export function approveGuard(projectDir: string, guard: string): void {
  const ran = spawnSync(process.execPath, [installedSpexBin(), "approve", guard], {
    cwd: projectDir,
    encoding: "utf8",
  });
  if (ran.status !== 0) {
    throw new Error(`spex approve ${guard} failed (${ran.status}): ${ran.stderr}${ran.stdout}`);
  }
}

/** The versions a seeded check record names for its model part. */
export const GUARD_CHECK_VERSIONS = { spex: "8.0.0-beta.4", tlc: "2.19", proofs: "1.6.0" } as const;

function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The digest of a map from label to digest: the SHA-256 of its JSON,
 * keys sorted and no white space (guards-75). */
function mapDigest(map: Record<string, string>): string {
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(map).sort(byText)) sorted[key] = map[key] as string;
  return sha256(Buffer.from(JSON.stringify(sorted), "utf8"));
}

/** Write `guards/<guard>/checked.json` as `spex verify` writes it of
 * the files now in `projectDir` (guards-75): the model part over the
 * approval record's items, the guard file, the binding's declaration,
 * the translations and the proofs; the code part over the binding's
 * code, which in this fixture is `src/lock.mjs` alone (its `files`
 * name `src` and it names no `code`); and the faults part over those
 * two digests, the binding files and the kept faults. Needs the guard approved. */
export function writeCheckRecord(projectDir: string, guard: string): void {
  const read = (rel: string): Buffer => readFileSync(join(projectDir, ...rel.split("/")));
  const approval = JSON.parse(read(`guards/${guard}/approval.json`).toString("utf8")) as {
    inputs: Record<string, string>;
  };
  const model: Record<string, string> = {};
  for (const [label, digest] of Object.entries(approval.inputs)) {
    if (label.startsWith("item ")) model[label] = digest;
  }
  model["guard.yaml"] = sha256(read(`guards/${guard}/guard.yaml`));
  model["binding.yaml"] = sha256(read(GUARD_FIXTURE.paths.declaration));
  for (const rel of Object.keys(guardFixtureFiles())) {
    const match = new RegExp(`^guards/${guard}/((?:translations|proofs)/[^/]+)$`).exec(rel);
    if (match) model[match[1] as string] = sha256(read(rel));
  }
  const code = mapDigest({ [GUARD_FIXTURE.paths.src]: sha256(read(GUARD_FIXTURE.paths.src)) });
  const modelDigest = mapDigest(model);
  const faults: Record<string, string> = { model: modelDigest, code };
  for (const rel of Object.keys(guardFixtureFiles())) {
    if (rel.startsWith(`${GUARD_FIXTURE.paths.binding}/`) || rel.startsWith(`guards/${guard}/faults/`)) {
      faults[`file ${rel}`] = sha256(read(rel));
    }
  }
  const record = {
    code: { sha256: code },
    faults: { sha256: mapDigest(faults) },
    format: 2,
    model: {
      proofs: GUARD_CHECK_VERSIONS.proofs,
      sha256: modelDigest,
      spex: GUARD_CHECK_VERSIONS.spex,
      tlc: GUARD_CHECK_VERSIONS.tlc,
    },
  };
  writeFileSync(join(projectDir, "guards", guard, "checked.json"), `${JSON.stringify(record, null, 2)}\n`);
}

/** Write the fixture's files into `projectDir` — the spec file, the
 * code and the `guards/` folders — and, where `approve` is true (the
 * default), approve the guards written with the installed CLI; where
 * `check` is true, also write each guard's check record as of these
 * files (`writeCheckRecord`). `guards` names which guards' folders are
 * written, both by default; a guard left out leaves its item in the
 * spec file as a plain test item. */
export function seedGuardFixture(
  projectDir: string,
  options: { approve?: boolean; check?: boolean; guards?: readonly string[] } = {},
): void {
  const guards = options.guards ?? [GUARD_FIXTURE.guard, GUARD_FIXTURE.second];
  const omitted = [GUARD_FIXTURE.guard, GUARD_FIXTURE.second].filter((g) => !guards.includes(g));
  for (const [rel, text] of Object.entries(guardFixtureFiles())) {
    if (omitted.some((g) => rel.startsWith(`guards/${g}/`))) continue;
    const abs = join(projectDir, ...rel.split("/"));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text);
  }
  if (options.approve !== false) {
    for (const guard of guards) approveGuard(projectDir, guard);
  }
  if (options.check === true) {
    if (options.approve === false) throw new Error("a check record is seeded only for approved guards");
    for (const guard of guards) writeCheckRecord(projectDir, guard);
  }
}
