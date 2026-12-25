// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Model-level coverage for the plain citation model (SPECV-19;
// META-14: the citation is the only relationship): the complete
// inverted backlink index, cross-file-only per-file rollups, the
// shared count wording, the outline shaping, and inline-link
// resolution. No DOM.

import { describe, expect, test } from "vitest";
import type {
  SpecFileInfo,
  SpecGuardInfo,
  SpecItemInfo,
} from "@sublang/spex-core/protocol";

import {
  ancestorKeys,
  buildCitationModel,
  buildDirTree,
  buildGuardIndex,
  coveredItems,
  buildItemIndex,
  citationSummary,
  guardCheck,
  guardStanding,
  guardStepText,
  guardValueText,
  initialSpecViewState,
  narrowedFiles,
  normalizeSpecViewState,
  worstStanding,
  groupOf,
  linkItemTargets,
  recordForHref,
  CHECK_PHRASE,
  CHECK_TONE,
  type GuardCheck,
} from "./spec-view-model.js";

function item(
  partial: Partial<SpecItemInfo> & { id: string },
): SpecItemInfo {
  return {
    group: "external",
    section: "External Behavior",
    firstLine: partial.id,
    text: "",
    cites: [],
    ...partial,
  };
}

function file(
  partial: Partial<SpecFileInfo> & { key: string },
): SpecFileInfo {
  const slash = partial.key.lastIndexOf("/");
  return {
    path: `specs/packages/${partial.key}.md`,
    dir: slash === -1 ? "" : partial.key.slice(0, slash),
    basename: slash === -1 ? partial.key : partial.key.slice(slash + 1),
    items: [],
    notices: [],
    ...partial,
  };
}

describe("recordForHref: resolved-path record matching", () => {
  const records = [
    { id: "DR-001", title: "Decision", path: "decisions/001-shared.md" },
    { id: "IR-001", title: "Intent", path: "intents/001-shared.md" },
  ];

  test("resolution against the citing file picks the exact record", () => {
    expect(
      recordForHref("packages/auth.md", "../intents/001-shared.md", records)
        ?.id,
    ).toBe("IR-001");
    expect(
      recordForHref(
        "packages/catalog/course.md",
        "../../decisions/001-shared.md#goal",
        records,
      )?.id,
    ).toBe("DR-001");
  });

  test("lookalike paths that resolve elsewhere stay inert", () => {
    // A collection subdirectory (meta-31) is not a record.
    expect(
      recordForHref(
        "packages/auth.md",
        "../packages/decisions/001-shared.md",
        records,
      ),
    ).toBeUndefined();
    // A bare sibling basename in a non-record directory.
    expect(
      recordForHref("packages/auth.md", "001-shared.md", records),
    ).toBeUndefined();
    // Escaping specs/ never matches.
    expect(
      recordForHref("packages/auth.md", "../../../intents/001-shared.md", records),
    ).toBeUndefined();
    expect(recordForHref("packages/auth.md", "notes.txt", records)).toBeUndefined();
  });

  test("a record's own sibling links resolve inside its directory", () => {
    expect(
      recordForHref("decisions/002-other.md", "001-shared.md", records)?.id,
    ).toBe("DR-001");
  });
});

describe("buildDirTree and ancestorKeys: packages-collection outline", () => {
  test("directories sort by name and files by basename within them", () => {
    const root = buildDirTree([
      file({ key: "zeta" }),
      file({ key: "identity/auth" }),
      file({ key: "catalog/deep/units" }),
      file({ key: "alpha" }),
      file({ key: "catalog/courses" }),
    ]);
    expect(root.name).toBe("Packages");
    expect(root.path).toBe("packages");
    expect(root.files.map((f) => f.basename)).toEqual(["alpha", "zeta"]);
    expect(root.dirs.map((d) => d.name)).toEqual(["catalog", "identity"]);
    const catalog = root.dirs[0];
    expect(catalog.path).toBe("packages/catalog");
    expect(catalog.files.map((f) => f.basename)).toEqual(["courses"]);
    expect(catalog.dirs.map((d) => d.path)).toEqual(["packages/catalog/deep"]);
  });

  test("collapse keys run outermost first from the collection root", () => {
    expect(ancestorKeys("")).toEqual(["packages"]);
    expect(ancestorKeys("a/b")).toEqual([
      "packages",
      "packages/a",
      "packages/a/b",
    ]);
  });
});

describe("buildCitationModel: backlinks and rollups (SPECV-19)", () => {
  const files: SpecFileInfo[] = [
    file({
      key: "identity/auth",
      items: [
        item({ id: "AUTH-1" }),
        item({
          id: "AUTH-9",
          group: "test",
          section: "Verification",
          cites: ["AUTH-1"],
        }),
      ],
    }),
    file({
      key: "catalog/courses",
      // GONE-1 is a dead target: the citation still exists.
      items: [item({ id: "CAT-1", cites: ["AUTH-1", "GONE-1"] })],
    }),
    file({
      key: "guard",
      items: [item({ id: "GUARD-1", cites: ["AUTH-1", "CAT-1"] })],
    }),
  ];
  const model = buildCitationModel(files);

  test("backlinks group on the cited target in encounter order", () => {
    // Complete both ways: the intra-file citer AUTH-9 stays listed
    // even though rollups skip it.
    expect(model.inbound.get("AUTH-1")).toEqual([
      "AUTH-9",
      "CAT-1",
      "GUARD-1",
    ]);
    expect(model.inbound.get("CAT-1")).toEqual(["GUARD-1"]);
    expect(model.inbound.get("GUARD-1")).toBeUndefined();
  });

  test("rollups count only citations that cross files", () => {
    // AUTH-9 → AUTH-1 is intra-file, so identity/auth cites nothing
    // outward; its cross-file citers are CAT-1 and GUARD-1.
    expect(model.rollups.get("identity/auth")).toEqual({ out: 0, in: 2 });
    // The dead target GONE-1 counts in neither direction; it stands
    // apart as the file's unresolved count (spec-view-19).
    expect(model.rollups.get("catalog/courses")).toEqual({ out: 1, in: 1 });
    expect(model.unresolved.get("catalog/courses")).toBe(1);
    expect(model.unresolved.has("guard")).toBe(false);
    // The same index carries the pair counts the graph reads
    // (spec-view-23).
    expect(model.pairs.get("catalog/courses identity/auth")).toBe(1);
    expect(model.pairs.get("guard catalog/courses")).toBe(1);
    expect(model.rollups.get("guard")).toEqual({ out: 2, in: 0 });
  });

  test("purely internal test→behavior wiring leaves the rollup absent", () => {
    const internal = buildCitationModel([
      file({
        key: "solo",
        items: [
          item({ id: "SOLO-1" }),
          item({
            id: "SOLO-9",
            group: "test",
            section: "Verification",
            cites: ["SOLO-1"],
          }),
        ],
      }),
      file({ key: "bystander", items: [item({ id: "BY-1" })] }),
    ]);
    expect(internal.rollups.size).toBe(0);
    // The backlink index still records the intra-file citer.
    expect(internal.inbound.get("SOLO-1")).toEqual(["SOLO-9"]);
  });

  test("a citation-free file carries no rollup", () => {
    const quiet = buildCitationModel([
      file({ key: "solo", items: [item({ id: "SOLO-1" })] }),
    ]);
    expect(quiet.rollups.size).toBe(0);
    expect(quiet.inbound.size).toBe(0);
  });
});

describe("buildItemIndex: jump locations", () => {
  test("locations carry the file key and specs/-relative source path", () => {
    const index = buildItemIndex([
      file({ key: "identity/auth", items: [item({ id: "AUTH-1" })] }),
    ]);
    expect(index.get("AUTH-1")).toMatchObject({
      fileKey: "identity/auth",
      sourcePath: "packages/identity/auth.md",
      dir: "identity",
      group: "external",
    });
  });

  test("groupOf reads the indexed group; dead targets stay undefined", () => {
    const index = buildItemIndex([
      file({
        key: "identity/auth",
        items: [item({ id: "AUTH-9", group: "test", section: "Verification" })],
      }),
    ]);
    expect(groupOf(index, "AUTH-9")).toBe("test");
    expect(groupOf(index, "GONE-1")).toBeUndefined();
  });
});

describe("citationSummary: shared hint and rollup wording", () => {
  test("counts read as cites/cited by; zero sides drop", () => {
    expect(citationSummary(2, 3)).toBe("cites 2 · cited by 3");
    expect(citationSummary(1, 0)).toBe("cites 1");
    expect(citationSummary(0, 4)).toBe("cited by 4");
    expect(citationSummary(0, 0)).toBeUndefined();
  });
});

describe("linkItemTargets", () => {
  test("bare-ID link text wins in either generation", () => {
    expect(linkItemTargets("AUTH-3", "auth.md#auth-3")).toEqual(["AUTH-3"]);
    expect(
      linkItemTargets("github-login-3", "github-login.md#github-login-3"),
    ).toEqual(["github-login-3"]);
  });

  test("a single-word anchor offers both generation spellings", () => {
    expect(linkItemTargets("the sign-in rule", "auth.md#auth-3")).toEqual([
      "auth-3",
      "AUTH-3",
    ]);
  });

  test("a kebab anchor is current-generation only", () => {
    expect(
      linkItemTargets("the sign-in rule", "identity/github-login.md#github-login-3"),
    ).toEqual(["github-login-3"]);
  });

  test("non-citation links are inert", () => {
    expect(linkItemTargets("docs", "https://example.com")).toEqual([]);
    expect(linkItemTargets("readme", "README.md")).toEqual([]);
    expect(linkItemTargets("section", "auth.md#sign-in")).toEqual([]);
  });
});

describe("guards: standing, index and the lens (spec-view-68, spec-view-72, spec-view-73)", () => {
  const guard = (
    partial: Partial<SpecGuardInfo> & { name: string },
  ): SpecGuardInfo => ({
    item: null,
    rule: null,
    cited: [],
    cases: [],
    binding: null,
    translations: [],
    faults: [],
    approval: { state: "approved", changed: [], added: [], gone: [] },
    checked: { model: "none", code: "none", faults: "none", versions: null, unreadable: null },
    problems: [],
    ...partial,
  });
  const ref = (id: string) => ({ id, path: "specs/packages/x.md", line: 1 });

  test("a guard's check is phrased by its record's parts, none shown where unknown (spec-view-79)", () => {
    type State = SpecGuardInfo["checked"]["model"];
    const of = (model: State, code: State, faults: State = "same") =>
      guardCheck({ checked: { model, code, faults, versions: null, unreadable: null } });
    const cases: [State, State, GuardCheck | null][] = [
      ["same", "same", "checked"],
      ["same", "changed", "codeChanged"],
      ["same", "none", "modelOnly"],
      ["changed", "same", "modelChanged"],
      ["changed", "changed", "modelChanged"],
      ["changed", "none", "modelChanged"],
      ["none", "none", "notChecked"],
      ["none", "same", "modelNotChecked"],
      ["none", "changed", "modelNotChecked"],
      ["unknown", "unknown", null],
      ["unknown", "same", null],
    ];
    for (const [model, code, check] of cases) expect(of(model, code), `${model}/${code}`).toBe(check);
    expect(of("same", "same", "changed")).toBe("faultsChanged");
    expect(of("same", "same", "none")).toBe("faultsNotChecked");
    expect(CHECK_PHRASE.checked()).toBe("checked");
    expect(CHECK_PHRASE.faultsChanged()).toBe("kept faults changed since check");
    expect(CHECK_PHRASE.faultsNotChecked()).toBe("kept faults not checked");
    expect(CHECK_PHRASE.codeChanged()).toBe("code changed since check");
    expect(CHECK_PHRASE.modelOnly()).toBe("model checked only");
    expect(CHECK_PHRASE.modelChanged()).toBe("model changed since check");
    expect(CHECK_PHRASE.notChecked()).toBe("not checked");
    expect(CHECK_PHRASE.modelNotChecked()).toBe("model not checked");
    expect(CHECK_TONE).toEqual({
      checked: "good",
      faultsChanged: "warn",
      faultsNotChecked: "warn",
      codeChanged: "warn",
      modelOnly: "warn",
      modelChanged: "warn",
      notChecked: "muted",
      modelNotChecked: "warn",
    });
    // A core older than the check record sends no `checked`.
    expect(guardCheck({} as SpecGuardInfo)).toBeNull();
  });

  test("a problem breaks a guard; an unknown approval reads broken; worst first", () => {
    const approved = guard({ name: "a-1" });
    const changed = guard({
      name: "a-2",
      approval: { state: "changed", changed: ["item a-1"], added: [], gone: [] },
    });
    const none = guard({
      name: "a-3",
      approval: { state: "none", changed: [], added: [], gone: [] },
    });
    const unknown = guard({
      name: "a-4",
      approval: { state: "unknown", changed: [], added: [], gone: [] },
    });
    const problem = guard({ name: "a-5", problems: ["no such binding"] });
    expect([approved, changed, none, unknown, problem].map(guardStanding)).toEqual([
      "approved",
      "changed",
      "none",
      "broken",
      "broken",
    ]);
    expect(worstStanding([approved, none])).toBe("none");
    expect(worstStanding([none, changed, approved])).toBe("changed");
    expect(worstStanding([approved, problem])).toBe("broken");
    expect(worstStanding([])).toBeUndefined();
  });

  test("the index names rules and guard items, counting each guard once per package", () => {
    const files = [
      file({
        key: "lock",
        items: [
          item({ id: "lock-3" }),
          item({ id: "lock-9", group: "test" }),
          item({ id: "lock-10", group: "test" }),
        ],
      }),
      file({ key: "other", items: [item({ id: "other-1" })] }),
    ];
    const index = buildGuardIndex(
      [
        guard({ name: "lock-9", item: ref("lock-9"), rule: ref("other-1") }),
        guard({ name: "lock-10", item: ref("lock-10"), rule: ref("lock-3") }),
        guard({ name: "lock-11", rule: ref("lock-3") }),
      ],
      buildItemIndex(files),
    );
    expect(index.guards.map((entry) => entry.name)).toEqual(["lock-10", "lock-11", "lock-9"]);
    expect(index.asRule.get("lock-3")?.map((entry) => entry.name)).toEqual(["lock-10", "lock-11"]);
    expect(index.asItem.get("lock-9")?.name).toBe("lock-9");
    // A guard whose item was not read is keyed by its name.
    expect(index.asItem.get("lock-11")?.name).toBe("lock-11");
    expect(index.perFile.get("lock")?.map((entry) => entry.name)).toEqual([
      "lock-10",
      "lock-11",
      "lock-9",
    ]);
    expect(index.perFile.get("other")?.map((entry) => entry.name)).toEqual(["lock-9"]);
  });

  test("covered items carry their marks; an approval records all but the added ones", () => {
    const changed = guard({
      name: "lock-9",
      item: ref("lock-9"),
      rule: ref("lock-3"),
      cited: [ref("lock-4"), ref("lock-5")],
      approval: { state: "changed", changed: ["item lock-3"], added: ["item lock-5"], gone: ["item lock-2"] },
    });
    expect(coveredItems(changed).map(({ id, role, change }) => [id, role, change])).toEqual([
      ["lock-9", "guard", undefined],
      ["lock-3", "rule", "changed"],
      ["lock-4", "cited", undefined],
      ["lock-5", "cited", "added"],
      ["lock-2", "gone", "gone"],
    ]);
    // Never approved: every input is new, so none is marked and no
    // record holds any.
    const fresh = guard({
      name: "lock-10",
      item: ref("lock-10"),
      rule: ref("lock-3"),
      approval: { state: "none", changed: [], added: ["item lock-10", "item lock-3"], gone: [] },
    });
    expect(coveredItems(fresh).every((entry) => entry.change === undefined)).toBe(true);
    const index = buildGuardIndex([fresh, changed], new Map());
    expect([...index.recording.keys()]).toEqual(["lock-9", "lock-3", "lock-4"]);
    expect(index.recording.get("lock-3")?.map((entry) => entry.name)).toEqual(["lock-9"]);
  });

  test("a step reads as one code line; values as text, none, or bracketed lists", () => {
    expect(guardValueText(null)).toBe("none");
    expect(guardValueText(["a", ["b", 2]])).toBe("[a, [b, 2]]");
    expect(
      guardStepText({
        event: "take",
        params: { who: "ann", seen: [] },
        effect: { granted: true },
      }),
    ).toBe("take who=ann seen=[] -> granted=true");
    expect(guardStepText({ event: "leave", params: {}, effect: {} })).toBe("leave");
  });

  test("the lens narrows packages alike with the filters and the search; an older state takes it off", () => {
    const files = [
      file({ key: "a", items: [item({ id: "a-1" }), item({ id: "a-2", group: "test" })] }),
      file({ key: "b", items: [item({ id: "b-1" })] }),
    ];
    const guarded = (id: string) => id === "a-2";
    const state = { ...initialSpecViewState, guardedOnly: true };
    expect([...narrowedFiles(files, state, guarded)]).toEqual(["a"]);
    expect([
      ...narrowedFiles(
        files,
        { ...state, filters: { external: true, internal: true, test: false } },
        guarded,
      ),
    ]).toEqual([]);
    expect([...narrowedFiles(files, { ...state, guardedOnly: false, search: "b-1" }, guarded)]).toEqual(["b"]);
    const { guardedOnly: _dropped, ...older } = initialSpecViewState;
    expect(normalizeSpecViewState(older).guardedOnly).toBe(false);
  });
});
