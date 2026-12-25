// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Guard coverage (spec-view-76, DR-261): a fixture project holding two
// guards the installed CLI has approved, and variants of it, served
// over the protocol by a real core — `specs.get` carrying the guards
// the library reads beside the tree (spec-view-74), and `guards.read`
// serving a guard's files read-only inside `guards/` (spec-view-75).

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { WebSocket } from "ws";

import { CoreService } from "./service.js";
import type { SpecGuardInfo, SpecTreeState } from "./protocol.js";
import { approveGuard, GUARD_CHECK_VERSIONS, GUARD_FIXTURE, seedGuardFixture } from "./testing/guard-fixture.js";
import { scratchDir } from "./testing/scratch.js";

const posixTest = process.platform === "win32" ? test.skip : test;
const P = GUARD_FIXTURE.paths;

interface Reply {
  ok: boolean;
  result?: unknown;
  error?: { code: string; message?: string };
}

/** A fresh project with the fixture written in, approved unless told
 * otherwise, then `change` made: a path's new text, or null to remove it. */
function project(change: Record<string, string | Buffer | null> = {}, approve = true, check = false): string {
  const dir = scratchDir("spex-guards-");
  execFileSync("git", ["init", "-q", dir]);
  seedGuardFixture(dir, { approve, check });
  for (const [rel, text] of Object.entries(change)) {
    const abs = join(dir, ...rel.split("/"));
    if (text === null) {
      rmSync(abs, { recursive: true, force: true });
      continue;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text);
  }
  return dir;
}

/** Every file under `dir` but Git's, by its path, with its bytes. */
function filesOf(dir: string, rel = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
    if (path === ".git") continue;
    if (entry.isDirectory()) for (const [k, v] of filesOf(dir, path)) out.set(k, v);
    else if (entry.isSymbolicLink()) out.set(path, "-> link");
    else out.set(path, readFileSync(join(dir, path)).toString("base64"));
  }
  return out;
}

function headingLine(text: string, id: string): number {
  const at = text.split("\n").indexOf(`### ${id}`);
  assert.ok(at >= 0, `the spec holds ${id}`);
  return at + 1;
}

const at = (id: string) => ({ id, path: P.spec, line: headingLine(GUARD_FIXTURE.spec, id) });
const take = (who: string, effect: Record<string, unknown> = {}) => ({ event: "take", params: { who }, effect });
const leave = (who: string, effect: Record<string, unknown> = {}) => ({ event: "leave", params: { who }, effect });

const FIRST_CASES = [
  {
    kind: "permitted",
    label: GUARD_FIXTURE.waits,
    words: "ann takes the free lock and gets it, and bob takes it; the lock is refused, stays with ann, and bob waits",
    steps: [take("ann", { granted: true }), take("bob", { granted: false, holder: "ann", waiting: ["bob"] })],
  },
  {
    kind: "forbidden",
    label: GUARD_FIXTURE.gets,
    words: "the same two takes, ending with the lock granted",
    steps: [take("ann"), take("bob", { granted: true })],
  },
  {
    kind: "permitted",
    label: GUARD_FIXTURE.next,
    words: "ann takes, cy takes, bob takes, and ann leaves; the lock passes to bob and one user still waits",
    steps: [take("ann"), take("cy"), take("bob"), leave("ann", { holder: "bob", queue: 1 })],
  },
];

const BINDING = { name: "lock", path: P.binding, files: ["binding.mjs", "binding.yaml"] };
const APPROVED = { state: "approved", changed: [], added: [], gone: [] };
const UNCHECKED = { model: "none", code: "none", faults: "none", versions: null, unreadable: null };

function guardOf(tree: SpecTreeState, name: string): SpecGuardInfo {
  const found = tree.guards?.find((entry) => entry.name === name);
  assert.ok(found, `a guard ${name} in ${JSON.stringify(tree.guards?.map((g) => g.name))}`);
  return found;
}

test("specs.get carries the guards and guards.read serves their files over the protocol", async () => {
  const home = scratchDir("spex-guards-home-");
  const service = await CoreService.start({
    token: "test",
    watchConfig: false,
    configPath: join(home, "playbook.config.yaml"),
    home,
    env: {},
  });
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  const replies = new Map<string, Reply>();
  socket.on("message", (data) => {
    const message = JSON.parse(String(data)) as { type: string; id?: string } & Reply;
    if (message.type === "reply" && message.id) {
      replies.set(message.id, { ok: message.ok === true, result: message.result, error: message.error });
    }
  });
  let sequence = 0;
  const call = async (type: string, fields: Record<string, unknown>): Promise<Reply> => {
    const id = `g${(sequence += 1)}`;
    socket.send(JSON.stringify({ type, id, ...fields }));
    const start = Date.now();
    while (!replies.has(id)) {
      if (Date.now() - start > 10_000) throw new Error(`timeout on ${type}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return replies.get(id) as Reply;
  };
  const register = async (dir: string): Promise<string> => {
    const registered = await call("project.register", { path: dir });
    assert.equal(registered.ok, true, JSON.stringify(registered.error));
    return (registered.result as { id: string }).id;
  };
  const treeOf = async (dir: string): Promise<SpecTreeState> => {
    const reply = await call("specs.get", { projectId: await register(dir) });
    assert.equal(reply.ok, true, JSON.stringify(reply.error));
    return reply.result as SpecTreeState;
  };

  try {
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });

    // The fixture as the CLI approved it.
    const base = project();
    const tree = await treeOf(base);
    assert.equal(tree.present, true);
    assert.deepEqual(tree.files.map((file) => file.key), ["lock"], "[spec-view-74] the tree is parsed beside the guards");
    assert.deepEqual(tree.notices, [], "[spec-view-74] guards read whole add no notice");
    assert.deepEqual(
      tree.guards?.map((guard) => guard.name),
      [GUARD_FIXTURE.second, GUARD_FIXTURE.guard],
      "[spec-view-74] each guard is carried, in name order",
    );
    assert.deepEqual(
      guardOf(tree, GUARD_FIXTURE.guard),
      {
        name: GUARD_FIXTURE.guard,
        item: at(GUARD_FIXTURE.guard),
        rule: at(GUARD_FIXTURE.rule),
        cited: [at("lock-4")],
        cases: FIRST_CASES,
        binding: BINDING,
        translations: [
          { name: "a", path: P.a, proof: P.proofA },
          { name: "b", path: P.b, proof: P.proofB },
        ],
        faults: [{ name: "grants-twice", path: P.fault }],
        approval: APPROVED,
        checked: UNCHECKED,
        problems: [],
      },
      "[spec-view-74] a guard carries its item, rule, cited items, cases with steps, binding with its folder's files, translations with proofs, kept faults, approval and, with no check record, a check of none",
    );
    assert.deepEqual(
      guardOf(tree, GUARD_FIXTURE.second),
      {
        name: GUARD_FIXTURE.second,
        item: at(GUARD_FIXTURE.second),
        rule: at(GUARD_FIXTURE.secondRule),
        cited: [],
        cases: [
          {
            kind: "permitted",
            label: GUARD_FIXTURE.passes,
            words: "ann takes, bob takes, and ann leaves; the lock passes to bob",
            steps: [take("ann"), take("bob"), leave("ann", { holder: "bob" })],
          },
          {
            kind: "forbidden",
            label: GUARD_FIXTURE.stays,
            words: "the same three steps, ending with the lock free",
            steps: [take("ann"), take("bob"), leave("ann", { holder: null })],
          },
        ],
        binding: BINDING,
        translations: [
          { name: "a", path: P.secondA, proof: P.secondProof },
          { name: "b", path: P.secondB, proof: null },
        ],
        faults: [],
        approval: APPROVED,
        checked: UNCHECKED,
        problems: [],
      },
      "[spec-view-74] the second guard is carried whole, approved with no problem",
    );

    // A format 2 check record can omit the kept faults.
    const checked = project({}, true, true);
    for (const guard of [GUARD_FIXTURE.guard, GUARD_FIXTURE.second]) {
      assert.deepEqual(
        guardOf(await treeOf(checked), guard).checked,
        { model: "same", code: "same", faults: "same", versions: GUARD_CHECK_VERSIONS, unreadable: null },
        `[spec-view-74] ${guard} carries a check record that holds of its model, code and faults, with its versions`,
      );
    }
    const recordText = readFileSync(join(checked, P.checked), "utf8");
    const record = JSON.parse(recordText);
    writeFileSync(join(checked, P.checked), JSON.stringify({ ...record, faults: undefined }));
    assert.deepEqual(
      guardOf(await treeOf(checked), GUARD_FIXTURE.guard).checked,
      { model: "same", code: "same", faults: "none", versions: GUARD_CHECK_VERSIONS, unreadable: null },
    );
    writeFileSync(join(checked, P.checked), recordText);

    const source = readFileSync(join(checked, P.src), "utf8");
    writeFileSync(join(checked, P.src), `${source}// Edited.\n`);
    assert.deepEqual(
      guardOf(await treeOf(checked), GUARD_FIXTURE.guard).checked,
      { model: "same", code: "changed", faults: "changed", versions: GUARD_CHECK_VERSIONS, unreadable: null },
      "[spec-view-74] a code file edited since the check changes the code and faults parts",
    );
    writeFileSync(join(checked, P.src), source);
    writeFileSync(join(checked, P.a), GUARD_FIXTURE.translationA.replace("---- MODULE a ----", "---- MODULE a ----\n\\* Edited."));
    assert.deepEqual(
      guardOf(await treeOf(checked), GUARD_FIXTURE.guard).checked,
      { model: "changed", code: "same", faults: "changed", versions: GUARD_CHECK_VERSIONS, unreadable: null },
      "[spec-view-74] editing a translation changes the model and faults parts",
    );
    writeFileSync(join(checked, P.a), GUARD_FIXTURE.translationA);
    writeFileSync(join(checked, P.fault), GUARD_FIXTURE.fault.replace("A take of a held lock is granted.", "An edited kept fault grants a held lock."));
    assert.deepEqual(
      guardOf(await treeOf(checked), GUARD_FIXTURE.guard).checked,
      { model: "same", code: "same", faults: "changed", versions: GUARD_CHECK_VERSIONS, unreadable: null },
      "[spec-view-74] editing a kept fault changes only the faults part",
    );
    for (const [text, cause] of [["{", "not readable as JSON"], [JSON.stringify({ ...record, format: 1 }), "format must be 2"]] as const) {
      writeFileSync(join(checked, P.checked), text);
      assert.deepEqual(
        guardOf(await treeOf(checked), GUARD_FIXTURE.guard).checked,
        { ...UNCHECKED, unreadable: cause },
        "[spec-view-74] a check record that cannot be read counts as none, with its cause",
      );
    }

    // An input edited after approval.
    // The approval covers the rule and the cases' items alone.
    const edited = project();
    writeFileSync(join(edited, P.spec), GUARD_FIXTURE.spec.replace("shall stay with its holder", "shall stay with its first holder"));
    assert.deepEqual(
      guardOf(await treeOf(edited), GUARD_FIXTURE.guard).approval,
      { state: "changed", changed: [`item ${GUARD_FIXTURE.rule}`], added: [], gone: [] },
      "[spec-view-74] an edited input reads changed, naming the input",
    );

    // The approval record removed.
    const unapproved = project({ [P.approval]: null });
    const none = guardOf(await treeOf(unapproved), GUARD_FIXTURE.guard);
    assert.equal(none.approval.state, "none", "[spec-view-74] no approval record reads none");
    assert.ok(none.approval.added.includes(`item ${GUARD_FIXTURE.rule}`), "[spec-view-74] every input is under added");
    assert.deepEqual(none.problems, []);

    // The guard file naming a binding that is not there.
    const unbound = project({ [P.guardFile]: GUARD_FIXTURE.guardYaml.replace("binding: lock", "binding: nowhere") }, false);
    const unknown = guardOf(await treeOf(unbound), GUARD_FIXTURE.guard);
    assert.deepEqual(unknown.approval, { state: "unknown", changed: [], added: [], gone: [] }, "[spec-view-74] a guard with a problem reads unknown");
    assert.deepEqual(unknown.checked, { model: "unknown", code: "unknown", faults: "unknown", versions: null, unreadable: null }, "[spec-view-74] and its check unknown");
    assert.deepEqual(unknown.problems, ["guards/bindings/nowhere: no such binding"], "[spec-view-74] the problem in the library's words");
    assert.equal(unknown.binding, null, "[spec-view-74] and no binding");
    assert.deepEqual(unknown.rule, at(GUARD_FIXTURE.rule), "[spec-view-74] the items are still read");

    // The rule now cites an item of meta.md in place of the one it
    // cited: what the view marks and opens is all served.
    const metaText = "# meta: Spec Definition\n\n## Item syntax\n\n### meta-6\n\nEach spec item shall use the GEARS pattern.\n";
    const recited = project();
    writeFileSync(join(recited, "specs/meta.md"), metaText);
    writeFileSync(
      join(recited, P.spec),
      GUARD_FIXTURE.spec.replace("[[lock-4](#lock-4)] orders them", "[[meta-6](../meta.md#meta-6)] orders them"),
    );
    const recitedTree = await treeOf(recited);
    const recitedGuard = guardOf(recitedTree, GUARD_FIXTURE.guard);
    assert.deepEqual(
      recitedGuard.cited,
      [{ id: "meta-6", path: "specs/meta.md", line: headingLine(metaText, "meta-6") }],
      "[spec-view-74] a cited item of meta.md is carried with its file and line",
    );
    assert.deepEqual(
      recitedGuard.approval,
      { state: "changed", changed: [`item ${GUARD_FIXTURE.rule}`], added: ["item meta-6"], gone: ["item lock-4"] },
      "[spec-view-74] an input changed, one added and one gone since the approval are each named",
    );
    const rule = recitedTree.files[0]?.items.find((item) => item.id === GUARD_FIXTURE.rule);
    assert.equal(
      rule?.text,
      GUARD_FIXTURE.statement.replace("[[lock-4](#lock-4)]", "[[meta-6](../meta.md#meta-6)]"),
      "[spec-view-10] the tree carries the rule's whole text",
    );
    const meta = await call("specs.read", { projectId: await register(recited), path: "meta.md" });
    assert.equal(meta.ok, true, JSON.stringify(meta.error));
    assert.equal((meta.result as { markdown: string }).markdown, metaText, "[spec-view-16] meta.md is served as written");

    // A guard folder whose guard item is missing.
    const lost = project({
      [P.spec]: GUARD_FIXTURE.spec.replace(`### ${GUARD_FIXTURE.second}\n`, "### lock-11\n"),
    });
    const lostTree = await treeOf(lost);
    const lostGuard = guardOf(lostTree, GUARD_FIXTURE.second);
    assert.equal(lostGuard.item, null, "[spec-view-74] a guard whose guard item is missing is carried by its folder's name");
    assert.deepEqual(lostGuard.problems, [`${GUARD_FIXTURE.second}: no spec item has this ID`], "[spec-view-74] with the library's problem");
    assert.ok(!lostTree.files[0]?.items.some((item) => item.id === GUARD_FIXTURE.second));

    // The outline can end an item before the library does: at a heading
    // inside a comment, and at a deeper item's heading. Words it leaves
    // out are approved all the same, and the file at the library's line
    // holds them.
    const later = "This includes a retry after a timeout.";
    for (const [example, between] of [
      ["a heading inside a comment", "<!--\n### Notes\n-->"],
      ["a deeper heading inside the item", "#### lock-5\n\nA retry is a second take."],
    ] as const) {
      const spec = GUARD_FIXTURE.spec.replace(
        GUARD_FIXTURE.statement,
        `${GUARD_FIXTURE.statement}\n\n${between}\n\n${later}`,
      );
      const short = project({ [P.spec]: spec }, false);
      approveGuard(short, GUARD_FIXTURE.guard);
      assert.equal(guardOf(await treeOf(short), GUARD_FIXTURE.guard).approval.state, "approved");
      const now = spec.replace(later, "This excludes a retry after a timeout.");
      writeFileSync(join(short, P.spec), now);
      const shortTree = await treeOf(short);
      const shortGuard = guardOf(shortTree, GUARD_FIXTURE.guard);
      assert.deepEqual(shortGuard.approval.changed, [`item ${GUARD_FIXTURE.rule}`], `[spec-view-74] ${example}: the later words are of the rule the approval records`);
      const outlined = shortTree.files[0]?.items.find((item) => item.id === GUARD_FIXTURE.rule);
      assert.ok(outlined && !outlined.text.includes("a retry after a timeout"), `${example}: the outline's reading of the rule ends before them`);
      const served = await call("specs.read", { projectId: await register(short), path: "packages/lock.md" });
      const lines = (served.result as { markdown: string }).markdown.split("\n");
      const from = shortGuard.rule?.line ?? 0;
      assert.equal(lines[from - 1], `### ${GUARD_FIXTURE.rule}`, `[spec-view-74] ${example}: the rule is carried with its heading's line`);
      assert.ok(lines.slice(from).join("\n").includes("This excludes a retry after a timeout."), `[spec-view-16] ${example}: the file served holds the later words`);
    }

    // The library reads an item where the outline has no row for it.
    const indented = project({ [P.spec]: GUARD_FIXTURE.spec.replace(`### ${GUARD_FIXTURE.second}\n`, ` ### ${GUARD_FIXTURE.second}\n`) });
    const indentedTree = await treeOf(indented);
    assert.deepEqual(guardOf(indentedTree, GUARD_FIXTURE.second).item, at(GUARD_FIXTURE.second), "[spec-view-74] a guard item with an indented heading is carried with its line");
    assert.ok(!indentedTree.files[0]?.items.some((item) => item.id === GUARD_FIXTURE.second));

    // No guards/ folder.
    const bare = project({ guards: null }, false);
    const bareTree = await treeOf(bare);
    assert.deepEqual(bareTree.guards, [], "[spec-view-74] a project with no guards/ folder carries no guard");
    assert.deepEqual(bareTree.notices, [], "[spec-view-74] and no notice");
    assert.deepEqual(bareTree.files.map((file) => file.key), ["lock"]);

    // guards.read serves a translation, a proof file, the binding's
    // declaration and the approval record, as written.
    const baseId = await register(base);
    for (const [path, expected] of [
      [P.a, GUARD_FIXTURE.translationA],
      [P.proofA, GUARD_FIXTURE.proofA],
      [P.declaration, GUARD_FIXTURE.bindingYaml],
      [P.approval, readFileSync(join(base, P.approval), "utf8")],
    ] as const) {
      const reply = await call("guards.read", { projectId: baseId, path });
      assert.equal(reply.ok, true, `[spec-view-75] ${path} is served: ${JSON.stringify(reply.error)}`);
      assert.deepEqual(reply.result, { path, text: expected }, `[spec-view-75] ${path} with its text and path`);
    }
    const missingProject = await call("guards.read", { projectId: "nope", path: P.a });
    assert.equal(missingProject.error?.code, "not_found");
  } finally {
    socket.close();
    await service.stop();
  }
});

posixTest("guards.read confines its reads to the project's guards/ and writes nothing", async () => {
  const home = scratchDir("spex-guards-home-");
  const service = await CoreService.start({
    token: "test",
    watchConfig: false,
    configPath: join(home, "playbook.config.yaml"),
    home,
    env: {},
  });
  const socket = new WebSocket(`ws://127.0.0.1:${service.port()}/?token=test`);
  const replies = new Map<string, Reply>();
  socket.on("message", (data) => {
    const message = JSON.parse(String(data)) as { type: string; id?: string } & Reply;
    if (message.type === "reply" && message.id) {
      replies.set(message.id, { ok: message.ok === true, result: message.result, error: message.error });
    }
  });
  let sequence = 0;
  const call = async (type: string, fields: Record<string, unknown>): Promise<Reply> => {
    const id = `c${(sequence += 1)}`;
    socket.send(JSON.stringify({ type, id, ...fields }));
    const start = Date.now();
    while (!replies.has(id)) {
      if (Date.now() - start > 10_000) throw new Error(`timeout on ${type}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return replies.get(id) as Reply;
  };
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });
    const dir = project({
      "guards/lock-9/big.txt": "x".repeat(1024 * 1024 + 1),
      "guards/lock-9/binary.bin": Buffer.from([0x61, 0xff, 0xfe, 0x00, 0x80]),
    });
    symlinkSync(join(dir, P.spec), join(dir, "guards/lock-9/out.tla"));
    const registered = await call("project.register", { path: dir });
    assert.equal(registered.ok, true, JSON.stringify(registered.error));
    const projectId = (registered.result as { id: string }).id;
    const before = filesOf(dir);

    for (const [path, why] of [
      [join(dir, P.a), "an absolute path"],
      ["/guards/lock-9/translations/a.tla", "a rooted path"],
      ["guards/../specs/packages/lock.md", "a .. segment"],
      ["guards/lock-9/../../src/lock.mjs", "a .. segment inside guards/"],
      [P.spec, "a path under specs/"],
      ["guards/lock-9/out.tla", "a symlink out of guards/"],
      ["guards/lock-9/big.txt", "a file over 1 MiB"],
      ["guards/lock-9/binary.bin", "a file that is not UTF-8"],
    ] as const) {
      const reply = await call("guards.read", { projectId, path });
      assert.equal(reply.ok, false, `[spec-view-75] ${why} is refused`);
      assert.equal(reply.error?.code, "invalid_request", `[spec-view-75] ${why} is invalid_request`);
    }
    const large = await call("guards.read", { projectId, path: "guards/lock-9/big.txt" });
    assert.match(large.error?.message ?? "", /1 MiB/, "[spec-view-75] the refusal says the file is too large");
    const binary = await call("guards.read", { projectId, path: "guards/lock-9/binary.bin" });
    assert.match(binary.error?.message ?? "", /UTF-8/, "[spec-view-75] the refusal says the file is not UTF-8");

    for (const [path, why] of [
      ["guards/lock-9/translations/c.tla", "a missing file"],
      ["guards/lock-9/translations", "a folder"],
    ] as const) {
      const reply = await call("guards.read", { projectId, path });
      assert.equal(reply.ok, false, `[spec-view-75] ${why} is refused`);
      assert.equal(reply.error?.code, "not_found", `[spec-view-75] ${why} is not_found`);
    }
    assert.deepEqual(filesOf(dir), before, "[spec-view-75] the reads leave the project's files as they were");
  } finally {
    socket.close();
    await service.stop();
  }
});
