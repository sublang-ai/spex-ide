// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// SPECV component coverage over the packages-collection model: the
// spec view rendered from a fixture SpecTreeState — directory/file
// outline, document order with section and topic labels, group
// filters, search with transient chevron overrides, plain citation
// rows and grouped backlinks (SPECV-19), cross-file rollups on every
// file row, citation jumps with the one-step return chip and focus
// landing, the meta.md route, the polite live region, records reader
// focus flow, the empty/legacy states, the editor, and a placed spec
// read but never edited (spec-view-67).

import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

afterEach(cleanup);

import {
  SpecView,
  initialSpecViewState,
  type SpecViewState,
} from "./SpecView.js";
import { zoomIdentity } from "d3-zoom";
import {
  boundCamera,
  buildGraphModel,
  cardPlacement,
  floatingCardPlacement,
  revealShift,
} from "./SpecGraph.js";
import { HOVER_INTENT_MS, PREVIEW_CARD_ID } from "./CitationPreview.js";
import { editorDirty } from "../lib/spec-view-model.js";
import type { SpecTreeState } from "@sublang/spex-core/protocol";

// An Academy-shaped mini-corpus in the packages-only layout that
// exercises the SPECV-19 citation presentation: a package item citing
// a peer's item, same-file citations, a test item citing the behavior
// items it verifies (one target dead), a root-level file citing into
// subdirectory files, an item-body link into meta.md — plus one
// parse-degraded file carrying a basename-disagreement notice
// (SPECV-11).
const TREE: SpecTreeState = {
  present: true,
  legacy: false,
  readAt: Date.now(),
  notices: [],
  decisions: [
    {
      id: "DR-011",
      title: "Project workspace",
      path: "decisions/011-project-workspace.md",
    },
  ],
  intents: [
    {
      id: "IR-016",
      title: "Projects intent",
      path: "intents/016-project-workspace.md",
    },
  ],
  files: [
    {
      path: "specs/packages/identity/auth.md",
      key: "identity/auth",
      dir: "identity",
      basename: "auth",
      title: "GitHub Login",
      intent: "How users sign in.",
      notices: [],
      items: [
        // Document order is deliberately not ID order (META-12).
        {
          id: "AUTH-2",
          group: "external",
          section: "External Behavior",
          topic: "Sign-In",
          firstLine: "The form shall validate credentials.",
          text: "The form shall validate **credentials** before submit ([AUTH-1](#auth-1)).",
          cites: ["AUTH-1"],
        },
        {
          id: "AUTH-1",
          group: "external",
          section: "External Behavior",
          topic: "Sign-In",
          firstLine: "The app shall render a sign-in form.",
          text: "The app shall render a sign-in form.",
          cites: [],
        },
        {
          id: "AUTH-3",
          group: "external",
          section: "External Behavior",
          topic: "Recovery",
          firstLine: "The app shall offer password reset.",
          text: "The app shall offer password reset.",
          cites: [],
        },
        {
          id: "AUTH-8",
          group: "internal",
          section: "Internal Behavior",
          topic: "Session Mechanics",
          firstLine: "Session state shall travel in cookies.",
          text: "Session state shall travel in cookies. Decided in [DR-011](../../decisions/011-project-workspace.md).",
          cites: [],
        },
        {
          id: "AUTH-10",
          group: "test",
          section: "Verification",
          topic: "Sign-In Coverage",
          firstLine: "Sign-in round-trips against a stub provider.",
          // AUTH-99 is a dead citation: the outbound row keeps it and
          // the jump says "not found".
          text: "Given a stub provider, the suite shall assert sign-in succeeds ([AUTH-1](#auth-1), [AUTH-99](#auth-99)).",
          cites: ["AUTH-1", "AUTH-99"],
        },
      ],
    },
    {
      path: "specs/packages/catalog/courses.md",
      key: "catalog/courses",
      dir: "catalog",
      basename: "courses",
      title: "Course Catalog",
      intent: "What the catalog lists.",
      // The basename is the package identifier (SPECV-11): a
      // disagreeing H1 prefix arrives as a per-file notice.
      notices: ['heading "# CAT: Course Catalog" disagrees with basename "courses"'],
      error: "line 12: item heading without an ID",
      items: [
        {
          id: "CAT-1",
          group: "external",
          section: "External Behavior",
          firstLine: "The catalog shall list published courses.",
          // A peer-file citation.
          text: "The catalog shall list published courses, reusing credential validation ([AUTH-2](../identity/auth.md#auth-2)).",
          cites: ["AUTH-2"],
        },
      ],
    },
    {
      path: "specs/packages/guard.md",
      key: "guard",
      dir: "",
      basename: "guard",
      title: "Protected Content",
      intent: "The whole gating surface in one place.",
      notices: [],
      items: [
        {
          id: "GUARD-1",
          group: "external",
          section: "External Behavior",
          firstLine: "The site shall present each surface per the map.",
          text: "The site shall present each surface per the map ([AUTH-1](identity/auth.md#auth-1)), gated via eligibility ([GUARD-5](#guard-5)).",
          cites: ["AUTH-1", "GUARD-5"],
        },
        {
          id: "GUARD-5",
          group: "internal",
          section: "Internal Behavior",
          firstLine: "Eligibility shall be the deployment's answer.",
          // The body carries an inert sibling link (map) and a dead
          // citation-shaped link (SET-99) beyond its two live cites.
          text: "Where the catalog lists published courses ([CAT-1](catalog/courses.md#cat-1)), eligibility shall be the deployment's answer, feeding session mechanics ([AUTH-8](identity/auth.md#auth-8)); see the [index](../map.md), the [guide](../../README.md) and ([SET-99](settings.md#set-99)).",
          cites: ["CAT-1", "AUTH-8"],
        },
        {
          id: "GUARD-6",
          group: "internal",
          section: "Internal Behavior",
          firstLine: "Eligibility also covers the media path.",
          // A non-enclosed meta.md link: readable, never a citation.
          text: "Eligibility also covers the media path ([AUTH-8](identity/auth.md#auth-8)); terms are defined in [meta-14](../meta.md#meta-14).",
          cites: ["AUTH-8"],
        },
        {
          id: "GUARD-3",
          group: "test",
          section: "Verification",
          firstLine: "The suite shall sweep the map.",
          text: "The acceptance suite shall sweep the map ([GUARD-1](#guard-1), [GUARD-5](#guard-5)) and check the catalog listing ([CAT-1](catalog/courses.md#cat-1)).",
          cites: ["GUARD-1", "GUARD-5", "CAT-1"],
        },
      ],
    },
  ],
};

const EMPTY_TREE: SpecTreeState = {
  present: false,
  legacy: false,
  files: [],
  decisions: [],
  intents: [],
  notices: [],
  readAt: Date.now(),
};

const LEGACY_TREE: SpecTreeState = {
  present: true,
  legacy: true,
  files: [],
  decisions: [
    {
      id: "DR-001",
      title: "Old decision",
      path: "decisions/001-old-decision.md",
    },
  ],
  intents: [],
  notices: [],
  readAt: Date.now(),
};

const AUTH = "identity/auth";
const CAT = "catalog/courses";
const GUARD = "guard";

const COMMENT_SPEC = `<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- spex-i18n-source: meta-1 sha256-hidden-source-pin -->

# Readable specification

Visible before <!-- hidden-inline-comment --> and after.

<!--
hidden-multiline-comment
-->

<!-- hidden-leading-comment --> Visible trailing text.

<div>Visible wrapped text <!-- hidden-wrapped-comment --></div>

Inline example: \`<!-- visible-inline-example -->\`.

\`\`\`markdown
<!-- visible-block-example -->
\`\`\`

<span data-raw-comment-test="unsafe">Raw HTML stays text.</span>
`;

function Harness({
  tree = TREE,
  loading,
  error,
  onRefresh = () => {},
  onReadRecord = async () => "",
  onWriteSpec,
  onSeedExample,
  seedError,
  onReadGuardFile,
  projectName,
  projectPath,
}: {
  tree?: SpecTreeState;
  loading?: boolean;
  error?: string;
  onRefresh?: () => Promise<void> | void;
  onReadRecord?: (
    path: string,
  ) => Promise<string | { markdown: string; version?: string }>;
  onWriteSpec?: (
    path: string,
    content: string,
    baseVersion?: string,
  ) => Promise<{ version: string }>;
  onSeedExample?: () => void;
  seedError?: string;
  onReadGuardFile?: (path: string) => Promise<string>;
  projectName?: string;
  projectPath?: string;
}) {
  const [viewState, setViewState] = useState(initialSpecViewState);
  return (
    <SpecView
      projectName={projectName}
      projectPath={projectPath}
      tree={tree}
      loading={loading}
      error={error}
      onRefresh={onRefresh}
      onReadRecord={onReadRecord}
      onWriteSpec={onWriteSpec}
      onSeedExample={onSeedExample}
      seedError={seedError}
      onReadGuardFile={onReadGuardFile}
      viewState={viewState}
      onViewState={setViewState}
    />
  );
}

/** a precedes b in the document. */
function before(a: Element, b: Element): boolean {
  return Boolean(a.compareDocumentPosition(b) & 4); // DOCUMENT_POSITION_FOLLOWING
}

const searchInput = () =>
  screen.getByPlaceholderText("Filter items — ID or text…");

const liveText = () => screen.getByTestId("specv-live").textContent;

describe("SPECV-1/2: outline shape and file nodes", () => {
  test("the collection root nests directories and files; counts and intents render", () => {
    render(<Harness />);
    // No collection root row spends a level (spec-view-1).
    expect(screen.queryByTestId("branch-packages")).toBeNull();
    // Directories sort alphabetically; the root-level file follows.
    const catalogDir = screen.getByText("catalog/");
    const identityDir = screen.getByText("identity/");
    expect(before(catalogDir, identityDir)).toBe(true);
    const auth = screen.getByTestId(`file-${AUTH}`);
    // The package-identifier chip is the basename (SPECV-11).
    expect(within(auth).getByText("auth")).toBeTruthy();
    expect(within(auth).getByText("How users sign in.")).toBeTruthy();
    // Counts are labeled tallies, each naming its group in full for
    // assistive technology (spec-view-2).
    expect(within(auth).getByLabelText("3 external behavior items").textContent).toBe("Ext (3)");
    expect(within(auth).getByLabelText("1 internal behavior items").textContent).toBe("Int (1)");
    expect(within(auth).getByLabelText("1 test items").textContent).toBe("Test (1)");
    // Header totals across the collection.
    expect(screen.getByText("3 packages · 10 items")).toBeTruthy();
    // Files default collapsed: no item rows yet.
    expect(screen.queryByTestId("item-AUTH-2")).toBeNull();
  });

  test("a zero count leaves the cell; a root file needs no directory", () => {
    render(<Harness />);
    const courses = screen.getByTestId(`file-${CAT}`);
    // A group with no items is left out of the cell (spec-view-2).
    expect(within(courses).queryByLabelText("0 internal behavior items")).toBeNull();
    expect(within(courses).queryByLabelText("0 test items")).toBeNull();
    expect(screen.getByTestId(`counts-${CAT}`).textContent).toMatch(/^Ext \(\d+\)$/);
    const guard = screen.getByTestId(`file-${GUARD}`);
    expect(within(guard).getByText("guard")).toBeTruthy();
    expect(
      within(guard).getByText("The whole gating surface in one place."),
    ).toBeTruthy();
  });

  test("expanding shows the full intent as a prose block; collapsed keeps it to one line", () => {
    render(<Harness />);
    expect(screen.queryByTestId(`intent-${AUTH}`)).toBeNull();
    const line = within(screen.getByTestId(`file-${AUTH}`)).getByText("How users sign in.");
    expect(line.className).toContain("truncate");
    expect(line.getAttribute("title")).toBe("How users sign in.");
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    const intent = screen.getByTestId(`intent-${AUTH}`);
    expect(intent.textContent).toBe("How users sign in.");
    // The header's two-line copy yields to the full block: one copy.
    expect(screen.getAllByText("How users sign in.").length).toBe(1);
    fireEvent.click(screen.getByTestId(`file-chevron-${AUTH}`));
    expect(screen.queryByTestId(`intent-${AUTH}`)).toBeNull();
    expect(within(screen.getByTestId(`file-${AUTH}`)).getByText("How users sign in.")).toBeTruthy();
  });
});

describe("SPECV-2: expanded file keeps document order with sections and topics", () => {
  test("items render in document order under section and topic labels", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    // Sections head by their group's name and count; topics keep the
    // author's words (spec-view-2).
    const external = screen.getByTestId("section-AUTH-2");
    const signIn = screen.getByText("Sign-In");
    const recovery = screen.getByText("Recovery");
    const internal = screen.getByTestId("section-AUTH-8");
    const verification = screen.getByTestId("section-AUTH-10");
    expect(external.textContent).toBe("External behavior · 3");
    expect(internal.textContent).toBe("Internal behavior · 1");
    expect(verification.textContent).toBe("Tests · 1");
    const a2 = screen.getByTestId("item-AUTH-2");
    const a1 = screen.getByTestId("item-AUTH-1");
    const a3 = screen.getByTestId("item-AUTH-3");
    const a8 = screen.getByTestId("item-AUTH-8");
    const a10 = screen.getByTestId("item-AUTH-10");
    // AUTH-2 before AUTH-1: never re-sorted by ID.
    expect(before(external, signIn)).toBe(true);
    expect(before(signIn, a2)).toBe(true);
    expect(before(a2, a1)).toBe(true);
    // The topic label repeats only where the topic changes.
    expect(screen.getAllByText("Sign-In").length).toBe(1);
    expect(before(a1, recovery)).toBe(true);
    expect(before(recovery, a3)).toBe(true);
    expect(before(a3, internal)).toBe(true);
    expect(before(internal, a8)).toBe(true);
    expect(before(a8, verification)).toBe(true);
    expect(before(verification, a10)).toBe(true);
    expect(screen.getByText("Session Mechanics")).toBeTruthy();
    expect(screen.getByText("Sign-In Coverage")).toBeTruthy();
  });

  test("per-file notices and parse errors show amber inside the node", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    // The basename-disagreement notice (SPECV-11) and the parse error.
    expect(
      screen.getByText(/disagrees with basename "courses"/),
    ).toBeTruthy();
    expect(
      screen.getByText(/line 12: item heading without an ID/),
    ).toBeTruthy();
    // The degraded file still renders its parsed items.
    expect(screen.getByTestId("item-CAT-1")).toBeTruthy();
  });

  test("Expand all opens every item body in the file", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`expand-all-${AUTH}`));
    expect(
      screen.getByTestId("item-toggle-AUTH-1").getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      screen.getByTestId("item-toggle-AUTH-10").getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByText("Collapse all items")).toBeTruthy();
    // The items bar stands between the intent and the items, stating
    // the count and naming each control for its object (spec-view-2).
    const bar = screen.getByTestId(`items-head-${AUTH}`);
    expect(bar.textContent).toMatch(/^\d+ items/);
    expect(within(bar).getByTestId(`expand-all-${AUTH}`)).toBeTruthy();
  });
});

describe("SPECV-3: item rows", () => {
  test("expanding an item renders its markdown body", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-2"));
    // **credentials** renders as <strong>.
    expect(screen.getByText("credentials").tagName).toBe("STRONG");
  });

  test("rows carry a complete muted citation summary and no group word", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    // Outbound and inbound: CAT-1 cites AUTH-2 and is cited by
    // GUARD-5 and GUARD-3.
    expect(screen.getByTestId("cite-summary-CAT-1").textContent).toBe(
      "cites 1 · cited by 2",
    );
    // Inbound only, intra-file citers included (unlike the file
    // rollup): AUTH-1 ← AUTH-2, AUTH-10, GUARD-1.
    expect(screen.getByTestId("cite-summary-AUTH-1").textContent).toBe(
      "cited by 3",
    );
    // Outbound only, dead target included.
    expect(screen.getByTestId("cite-summary-AUTH-10").textContent).toBe(
      "cites 2",
    );
    // No citations either way: no summary.
    expect(screen.queryByTestId("cite-summary-AUTH-3")).toBeNull();
    // The section heading names the group; the row repeats no group
    // word (spec-view-3).
    expect(
      within(screen.getByTestId("item-AUTH-2")).queryByText("external behavior"),
    ).toBeNull();
    // The summary stands expanded too.
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    expect(screen.getByTestId("cite-summary-CAT-1")).toBeTruthy();
  });

  test("clicking the ID chip copies the ID, ticks, and narrates", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    const chip = screen.getByRole("button", { name: "Copy AUTH-2" });
    fireEvent.click(chip);
    expect(writeText).toHaveBeenCalledWith("AUTH-2");
    await waitFor(() =>
      expect(screen.getByTestId("copied-AUTH-2")).toBeTruthy(),
    );
    expect(liveText()).toBe("Copied AUTH-2");
  });

  test("a failed copy is visible beside the chip and narrated (DR-010 §5)", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByRole("button", { name: "Copy AUTH-2" }));
    await waitFor(() => expect(liveText()).toBe("Copy failed for AUTH-2"));
    expect(screen.getByText("copy failed")).toBeTruthy();
  });
});

describe("SPECV-4: group filters", () => {
  test("toggling a group off hides its items across files, not the files", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    expect(screen.getByTestId("item-AUTH-8")).toBeTruthy();
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
    const internalFilter = screen.getByTestId("filter-internal");
    expect(internalFilter.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(internalFilter);
    expect(internalFilter.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByTestId("item-AUTH-8")).toBeNull();
    expect(screen.queryByTestId("item-GUARD-5")).toBeNull();
    // Other groups' items and the files themselves stay.
    expect(screen.getByTestId("item-AUTH-2")).toBeTruthy();
    expect(screen.getByTestId(`file-${AUTH}`)).toBeTruthy();
    expect(screen.getByTestId(`file-${GUARD}`)).toBeTruthy();
  });

  test("a file emptied by filters says so when expanded", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("filter-external"));
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    expect(screen.getByText("no items in active groups")).toBeTruthy();
    expect(screen.getByTestId(`file-${CAT}`)).toBeTruthy();
  });

  test("turning a filter back on retires that group's jump reveals", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("filter-external"));
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    fireEvent.click(screen.getByTestId("link-AUTH-10-AUTH-1"));
    expect(screen.getByTestId("item-AUTH-1")).toBeTruthy();
    // Filter back on: everything visible, badge gone.
    fireEvent.click(screen.getByTestId("filter-external"));
    expect(
      within(screen.getByTestId("item-AUTH-1")).queryByText(
        "shown despite filter",
      ),
    ).toBeNull();
    // Off again: the old reveal died with the filter cycle.
    fireEvent.click(screen.getByTestId("filter-external"));
    expect(screen.queryByTestId("item-AUTH-1")).toBeNull();
  });
});

describe("SPECV-5: search", () => {
  test("narrows to matches, auto-expands, and restores on clear", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.change(searchInput(), { target: { value: "cat-1" } });
    // Case-insensitive match on ID and text (GUARD-5 and GUARD-3 cite
    // CAT-1 in their bodies); matching files auto-expand.
    expect(screen.getByTestId("match-count").textContent).toBe("3 matches");
    expect(screen.getByTestId("item-CAT-1")).toBeTruthy();
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
    expect(screen.queryByTestId("item-AUTH-2")).toBeNull();
    // Clearing restores the prior expansion state.
    fireEvent.change(searchInput(), { target: { value: "" } });
    expect(screen.queryByTestId("item-CAT-1")).toBeNull();
    expect(screen.getByTestId("item-AUTH-2")).toBeTruthy();
  });

  test("text matches count across files and respect filters", () => {
    render(<Harness />);
    fireEvent.change(searchInput(), { target: { value: "shall" } });
    // Every item but GUARD-6 says "shall".
    expect(screen.getByTestId("match-count").textContent).toBe("9 matches");
    // Filtered-off groups leave the count.
    fireEvent.click(screen.getByTestId("filter-test"));
    expect(screen.getByTestId("match-count").textContent).toBe("7 matches");
  });

  test("chevrons override computed expansion transiently; persisted expansion untouched", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.change(searchInput(), { target: { value: "cat-1" } });
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
    // A chevron collapses the matching file without touching state.
    fireEvent.click(screen.getByTestId(`file-chevron-${GUARD}`));
    expect(screen.queryByTestId("item-GUARD-5")).toBeNull();
    expect(screen.getByTestId("match-count").textContent).toBe("3 matches");
    // And re-opens it.
    fireEvent.click(screen.getByTestId(`file-chevron-${GUARD}`));
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
    fireEvent.click(screen.getByTestId(`file-chevron-${GUARD}`));
    // Clearing restores pre-search expansion: auth open, guard closed.
    fireEvent.change(searchInput(), { target: { value: "" } });
    expect(screen.getByTestId("item-AUTH-2")).toBeTruthy();
    expect(screen.queryByTestId("item-GUARD-5")).toBeNull();
    // Overrides died with the search: a new search recomputes.
    fireEvent.change(searchInput(), { target: { value: "cat-1" } });
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
  });
});

describe("SPECV-19/37: citation rows and backlinks", () => {
  test("outbound rows list the item's cites in document order", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-3"));
    const row = screen.getByTestId("cites-GUARD-3");
    expect(row.textContent).toContain("cites");
    const g1 = within(row).getByTestId("link-GUARD-3-GUARD-1");
    const g5 = within(row).getByTestId("link-GUARD-3-GUARD-5");
    const c1 = within(row).getByTestId("link-GUARD-3-CAT-1");
    // Document order, never re-sorted.
    expect(before(g1, g5)).toBe(true);
    expect(before(g5, c1)).toBe(true);
  });

  test("a same-file citation renders as a plain outbound row too", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-2"));
    const row = screen.getByTestId("cites-AUTH-2");
    expect(within(row).getByTestId("link-AUTH-2-AUTH-1")).toBeTruthy();
    // An item without citations carries no outbound row.
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-1"));
    expect(screen.queryByTestId("cites-AUTH-1")).toBeNull();
  });

  test("backlinks list on the cited target, every entry at once", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    // AUTH-8 is cited by GUARD-5 and GUARD-6, listed without a toggle
    // (spec-view-19).
    const citedBy = screen.getByTestId("inbound-AUTH-8");
    expect(citedBy.textContent).toContain("cited by 2");
    expect(citedBy.querySelector("[aria-expanded]")).toBeNull();
    // Entries are named by the citing item ID.
    expect(screen.getByTestId("link-AUTH-8-GUARD-5")).toBeTruthy();
    expect(screen.getByTestId("link-AUTH-8-GUARD-6")).toBeTruthy();
    // A backlink is a full jump: the citing item opens in view.
    fireEvent.click(screen.getByTestId("link-AUTH-8-GUARD-5"));
    expect(
      screen.getByTestId("item-toggle-GUARD-5").getAttribute("aria-expanded"),
    ).toBe("true");
  });

  test("an outbound row entry jumps in view", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    expect(
      screen.getByTestId("item-toggle-AUTH-2").getAttribute("aria-expanded"),
    ).toBe("true");
  });

  test("a cite link reveals a filtered-off target with a note", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("filter-external"));
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(screen.queryByTestId("item-AUTH-1")).toBeNull();
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    fireEvent.click(screen.getByTestId("link-AUTH-10-AUTH-1"));
    const target = screen.getByTestId("item-AUTH-1");
    expect(within(target).getByText("shown despite filter")).toBeTruthy();
    // The target's body is expanded by the jump.
    expect(
      screen.getByTestId("item-toggle-AUTH-1").getAttribute("aria-expanded"),
    ).toBe("true");
    // The landing narrates the reveal (DR-010 §7).
    expect(liveText()).toBe("Jumped to AUTH-1 — shown despite filter");
  });

  test("a dead citation says not found and never navigates", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    // The outbound row marks it unresolved where it stands
    // (spec-view-19).
    expect(screen.getByTestId("unresolved-AUTH-10-AUTH-99").textContent).toBe(
      "unresolved",
    );
    fireEvent.click(screen.getByTestId("link-AUTH-10-AUTH-99"));
    expect(screen.getByText("not found")).toBeTruthy();
    expect(screen.queryByTestId("item-AUTH-99")).toBeNull();
    expect(liveText()).toBe("AUTH-99 not found");
  });

  test("an inline dead citation says not found and never navigates", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-5"));
    // SET-99 is citation-shaped but neither an item nor a record.
    fireEvent.click(screen.getByRole("link", { name: "SET-99" }));
    expect(screen.getByText("not found")).toBeTruthy();
    expect(screen.queryByTestId("record-reader")).toBeNull();
    expect(screen.queryByTestId("item-SET-99")).toBeNull();
  });

  test("an inline body link to an item ID jumps cross-file", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-5"));
    // The rendered markdown link [AUTH-8](identity/auth.md#auth-8)
    // resolves in-view: the target's file expands and the body opens.
    fireEvent.click(screen.getByRole("link", { name: "AUTH-8" }));
    expect(screen.getByTestId("item-AUTH-8")).toBeTruthy();
    expect(
      screen.getByTestId("item-toggle-AUTH-8").getAttribute("aria-expanded"),
    ).toBe("true");
  });

  test("an inline DR link opens the records reader; others stay inert", async () => {
    const onReadRecord = vi.fn().mockResolvedValue("# DR body\n\nDecided.");
    render(<Harness onReadRecord={onReadRecord} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-5"));
    // A relative link that is neither an item nor a record is inert.
    fireEvent.click(screen.getByRole("link", { name: "guide" }));
    expect(screen.queryByTestId("record-reader")).toBeNull();
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
    // map.md is a reader target of its own now (spec-view-7).
    fireEvent.click(screen.getByRole("link", { name: "index" }));
    expect(onReadRecord).toHaveBeenCalledWith("map.md");
    await screen.findByText("Decided.");
    fireEvent.click(screen.getByTestId("reader-back"));
    // A DR citation swaps to the records reader.
    fireEvent.click(screen.getByTestId(`file-chevron-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    fireEvent.click(screen.getByRole("link", { name: "DR-011" }));
    expect(onReadRecord).toHaveBeenCalledWith(
      "decisions/011-project-workspace.md",
    );
    await screen.findByText("Decided.");
    expect(screen.getByTestId("record-reader")).toBeTruthy();
  });
});

describe("citation entries: target-group color, hit target", () => {
  test("entries color by the target's group, with no native tooltip", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-3"));
    const g1 = screen.getByTestId("link-GUARD-3-GUARD-1");
    // GUARD-1 is external: sky. The digest arrives in the card at
    // hand now, never in a native title (spec-view-61).
    expect(g1.className).toContain("text-sky-700");
    expect(g1.getAttribute("title")).toBeNull();
    // GUARD-5 is internal: lime.
    expect(
      screen.getByTestId("link-GUARD-3-GUARD-5").className,
    ).toContain("text-lime-700");
    // Hit target grows by padding, density kept by negative margin
    // (DR-010 §7).
    expect(g1.className).toContain("py-1");
    expect(g1.className).toContain("-my-1");
  });

  test("a dead target keeps the neutral link style", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    const dead = screen.getByTestId("link-AUTH-10-AUTH-99");
    expect(dead.className).toContain("text-brand-600");
    expect(dead.getAttribute("title")).toBeNull();
  });

  test("backlink entries color by the citing item's group", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    fireEvent.click(screen.getByTestId("inbound-AUTH-8"));
    expect(
      screen.getByTestId("link-AUTH-8-GUARD-5").className,
    ).toContain("text-lime-700");
  });
});

// The card at hand behind every citation entry (spec-view-61): the
// hover intent and the immediate focus, one card at a time, the
// dismissals, an absent target, and the three anchors.
describe("SPECV-61: the citation preview", () => {
  afterEach(() => vi.useRealTimers());

  const card = () => screen.queryByTestId("citation-preview");

  /** The pointer settles on an entry: hover, then the intent. */
  const settle = (entry: Element) => {
    fireEvent.mouseEnter(entry);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS));
  };

  function openGuard3() {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-3"));
  }

  test("a settled hover raises the card; leaving first raises nothing", () => {
    openGuard3();
    const entry = screen.getByTestId("link-GUARD-3-GUARD-1");
    // Nothing until the pointer settles: crossing a row of chips
    // flashes no card.
    fireEvent.mouseEnter(entry);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS - 20));
    expect(card()).toBeNull();
    act(() => vi.advanceTimersByTime(20));
    // The cited item's chip, its first line, and its body's opening.
    expect(card()!.textContent).toContain("GUARD-1");
    expect(card()!.textContent).toContain(
      "The site shall present each surface per the map",
    );
    // The statement heads the card; the body beneath it never
    // repeats it.
    expect(
      card()!.textContent!.match(/The site shall present each surface/g),
    ).toHaveLength(1);
    expect(card()!.getAttribute("role")).toBe("tooltip");
    expect(entry.getAttribute("aria-describedby")).toBe(PREVIEW_CARD_ID);

    // Leaving closes it, and the description goes with it.
    fireEvent.mouseLeave(entry);
    expect(card()).toBeNull();
    expect(entry.getAttribute("aria-describedby")).toBeNull();

    // A pointer that leaves before the intent settles opens nothing.
    fireEvent.mouseEnter(entry);
    fireEvent.mouseLeave(entry);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS * 2));
    expect(card()).toBeNull();
  });

  test("keyboard focus raises it at once, and blur drops it", () => {
    openGuard3();
    const entry = screen.getByTestId("link-GUARD-3-GUARD-5");
    act(() => (entry as HTMLElement).focus());
    expect(card()!.textContent).toContain("GUARD-5");
    act(() => (entry as HTMLElement).blur());
    expect(card()).toBeNull();
  });

  test("Escape drops the card without clearing anything else", () => {
    openGuard3();
    settle(screen.getByTestId("link-GUARD-3-GUARD-1"));
    expect(card()).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(card()).toBeNull();
    // The item the card was raised over is untouched.
    expect(
      screen.getByTestId("item-toggle-GUARD-3").getAttribute("aria-expanded"),
    ).toBe("true");
  });

  test("one card stands at a time", () => {
    openGuard3();
    settle(screen.getByTestId("link-GUARD-3-GUARD-1"));
    settle(screen.getByTestId("link-GUARD-3-CAT-1"));
    expect(screen.getAllByTestId("citation-preview")).toHaveLength(1);
    expect(card()!.textContent).toContain("The catalog shall list published");
    expect(
      screen.getByTestId("link-GUARD-3-GUARD-1").getAttribute("aria-describedby"),
    ).toBeNull();
  });

  test("an ID the tree does not carry reads as not in the tree", () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    settle(screen.getByTestId("link-AUTH-10-AUTH-99"));
    expect(card()!.textContent).toContain("AUTH-99 — not in the tree");
  });

  test("a backlink entry raises it, and the jump drops it", () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    fireEvent.click(screen.getByTestId("inbound-AUTH-8"));
    const entry = screen.getByTestId("link-AUTH-8-GUARD-5");
    settle(entry);
    expect(card()!.textContent).toContain(
      "Eligibility shall be the deployment's answer",
    );
    // The jump answers the entry: the card has nothing left to say.
    fireEvent.click(entry);
    expect(card()).toBeNull();
  });

  test("an inline citation in a body raises the same card", () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-5"));
    const inline = screen.getByRole("link", { name: "CAT-1" });
    fireEvent.mouseOver(inline);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS));
    expect(card()!.textContent).toContain("The catalog shall list published");
    expect(inline.getAttribute("aria-describedby")).toBe(PREVIEW_CARD_ID);
    fireEvent.mouseOut(inline);
    expect(card()).toBeNull();

    // Keyboard focus answers at once, and a link that opens the
    // records reader instead is no citation to preview.
    act(() => (inline as HTMLElement).focus());
    expect(card()!.textContent).toContain("CAT-1");
    act(() => (inline as HTMLElement).blur());
    const record = screen.getByRole("link", { name: "index" });
    fireEvent.mouseOver(record);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS));
    expect(card()).toBeNull();
  });
});

describe("SPECV-2/19: cross-file rollups on every file row", () => {
  test("collapsed rows carry the rollup; intra-file and dead citations never count", () => {
    render(<Harness />);
    // All rows are collapsed — the rollups render regardless.
    // auth out: none — AUTH-10 → AUTH-99 names an absent item and both
    // AUTH-1 cites are intra-file. in: CAT-1 → AUTH-2, GUARD-1 →
    // AUTH-1, GUARD-5/GUARD-6 → AUTH-8.
    // Each direction only where it has any, named in words.
    const auth = screen.getByTestId(`rollup-${AUTH}`);
    expect(auth.textContent).toBe("Cited by (4)");
    expect(auth.getAttribute("aria-label")).toBe("Citations: cited by 4");
    expect(within(auth).getByTitle("Cited by 4 items in other packages")).toBeTruthy();
    // The dead citation stands apart, never yielding (spec-view-19).
    const unresolved = screen.getByTestId(`unresolved-${AUTH}`);
    expect(unresolved.getAttribute("aria-label")).toBe(
      "1 citation names an item absent from the tree",
    );
    // A neutral mark in a narrow slot: no column, no status hue.
    expect(unresolved.textContent).toBe("!");
    expect(unresolved.getAttribute("title")).toBe("1 citation names an item absent from the tree");
    expect(unresolved.className).not.toMatch(/amber|orange|red|brand/);
    expect(screen.queryByTestId(`unresolved-${CAT}`)).toBeNull();
    expect(screen.getByTestId(`rollup-${CAT}`).textContent).toBe("Cites (1)Cited by (2)");
    expect(within(screen.getByTestId(`rollup-${CAT}`)).getByTitle("Cites 1 item in other packages")).toBeTruthy();
    // guard's inbound is all intra-file: outbound side only.
    expect(screen.getByTestId(`rollup-${GUARD}`).textContent).toBe("Cites (5)");
    // Expansion keeps the rollup on the row.
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(screen.getByTestId(`rollup-${AUTH}`).textContent).toBe("Cited by (4)");
  });
});

// spec-view-65: the outline reads as a table under its filters.
describe("spec-view-65: columns and filters", () => {
  test("one cell holds a package's counts under no heading; a filtered group leaves it, said once", () => {
    render(<Harness />);
    // No heading row: each tally carries its own label, named in full
    // to assistive technology (spec-view-2).
    expect(screen.queryByTestId("outline-columns")).toBeNull();
    const counts = screen.getByTestId(`counts-${AUTH}`);
    expect(counts.textContent).toBe("Ext (3)Int (1)Test (1)");
    expect(within(counts).getByLabelText(/ external behavior items$/)).toBeTruthy();
    expect(within(counts).getByLabelText(/ internal behavior items$/)).toBeTruthy();
    expect(within(counts).getByLabelText(/ test items$/)).toBeTruthy();
    // The toggles: full names, a definition each, pressed as a
    // filled control with a check (spec-view-4).
    const internal = screen.getByTestId("filter-internal");
    expect(internal.textContent).toContain("Internal behavior");
    expect(internal.getAttribute("title")).toBe(
      "How the package behaves inside, hidden from its users",
    );
    expect(internal.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("hidden-groups")).toBeNull();

    fireEvent.click(internal);
    // The count leaves every row's cell; every package stays
    // (spec-view-2, spec-view-4).
    expect(screen.getByTestId(`counts-${AUTH}`).textContent).toBe("Ext (3)Test (1)");
    expect(screen.queryByTestId(`count-${AUTH}-internal`)).toBeNull();
    expect(screen.getByTestId(`count-${AUTH}-external`)).toBeTruthy();
    expect(screen.getByTestId(`file-${GUARD}`)).toBeTruthy();
    const hidden = screen.getByTestId("hidden-groups");
    expect(hidden.textContent).toContain("Hidden: Internal behavior (3)");

    fireEvent.click(screen.getByTestId("filter-test"));
    expect(screen.getByTestId("hidden-groups").textContent).toContain(
      "Internal behavior (3), Tests (2)",
    );
    fireEvent.click(screen.getByTestId("show-all-groups"));
    expect(screen.queryByTestId("hidden-groups")).toBeNull();
    expect(screen.getByTestId(`count-${AUTH}-internal`)).toBeTruthy();
    expect(screen.getByTestId("filter-test").getAttribute("aria-pressed")).toBe("true");
  });
});

// spec-view-60: the summary card behind an item's citation summary.
describe("spec-view-60: the citation summary card", () => {
  afterEach(() => vi.useRealTimers());

  test("hover or focus raises the summary; activation opens the citation block", () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    const summary = screen.getByTestId("cite-summary-CAT-1");
    fireEvent.mouseEnter(summary);
    act(() => vi.advanceTimersByTime(HOVER_INTENT_MS));
    const card = screen.getByTestId("citation-summary");
    expect(within(card).getByTestId("summary-cites").textContent).toContain(
      "AUTH-2",
    );
    expect(within(card).getByTestId("summary-cited-by").textContent).toContain(
      "GUARD-5",
    );
    expect(within(card).getByTestId("summary-cited-by").textContent).toContain(
      "The suite shall sweep the map.",
    );
    expect(summary.getAttribute("aria-describedby")).toBe(PREVIEW_CARD_ID);
    fireEvent.mouseLeave(summary);
    expect(screen.queryByTestId("citation-summary")).toBeNull();

    // Keyboard focus raises it at once; Escape drops it and keeps
    // focus on the summary.
    act(() => summary.focus());
    expect(screen.getByTestId("citation-summary")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("citation-summary")).toBeNull();
    expect(document.activeElement).toBe(summary);

    // Activation expands the item and lands focus on its citations.
    fireEvent.click(summary);
    expect(
      screen.getByTestId("item-toggle-CAT-1").getAttribute("aria-expanded"),
    ).toBe("true");
    expect(document.activeElement).toBe(screen.getByTestId("citations-CAT-1"));
  });

  test("a long direction lists five and counts the rest", () => {
    vi.useFakeTimers();
    const many = Array.from({ length: 7 }, (_, i) => ({
      id: `fan-${i + 1}`,
      group: "external" as const,
      section: "External Behavior",
      firstLine: `Fan ${i + 1} shall cite the hub.`,
      text: `Fan ${i + 1} shall cite the hub ([hub-1](hub.md#hub-1)).`,
      cites: ["hub-1"],
    }));
    const tree: SpecTreeState = {
      ...TREE,
      files: [
        {
          path: "specs/packages/hub.md",
          key: "hub",
          dir: "",
          basename: "hub",
          title: "Hub",
          intent: "The hub.",
          notices: [],
          items: [
            {
              id: "hub-1",
              group: "external",
              section: "External Behavior",
              firstLine: "The hub shall answer.",
              text: "The hub shall answer.",
              cites: [],
            },
          ],
        },
        {
          path: "specs/packages/fan.md",
          key: "fan",
          dir: "",
          basename: "fan",
          title: "Fan",
          intent: "The fans.",
          notices: [],
          items: many,
        },
      ],
    };
    render(<Harness tree={tree} />);
    fireEvent.click(screen.getByTestId("file-toggle-hub"));
    act(() => screen.getByTestId("cite-summary-hub-1").focus());
    const citedBy = screen.getByTestId("summary-cited-by");
    expect(citedBy.querySelectorAll("li")).toHaveLength(5);
    expect(citedBy.textContent).toContain("See all 7");
  });
});

describe("SPECV-6: jump return chip", () => {
  test("jumps push origins; the chip pops one level and lands back", () => {
    render(<Harness />);
    expect(screen.queryByTestId("jump-back")).toBeNull();
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    // The chip carries a real accessible name.
    const chip = screen.getByRole("button", { name: "back to CAT-1" });
    expect(chip).toBe(screen.getByTestId("jump-back"));
    expect(chip.title).toBe("back to CAT-1 (Alt+Left)");
    expect(chip.querySelector("[title]")).toBeNull();
    // A second hop stacks: AUTH-2 → AUTH-1.
    fireEvent.click(screen.getByTestId("link-AUTH-2-AUTH-1"));
    // Past one step, the control states how many it holds.
    expect(screen.getByTestId("jump-back").textContent).toBe(
      "←back to AUTH-2(2 steps)",
    );
    // A return leaves an item folded if the reader folded it since leaving.
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-2"));
    fireEvent.click(screen.getByTestId("jump-back"));
    expect(document.activeElement).toBe(screen.getByTestId("item-AUTH-2"));
    expect(screen.getByTestId("item-toggle-AUTH-2").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("jump-back").textContent).toBe("←back to CAT-1");
    // Alt+Left walks back as the control does (spec-view-6).
    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("item-CAT-1"));
    expect(screen.getByTestId("item-toggle-CAT-1").getAttribute("aria-expanded")).toBe("true");
    // The stack is empty: the chip leaves.
    expect(screen.queryByTestId("jump-back")).toBeNull();
  });

  test("the record is one excursion: a repeat counts once, a selection clears it", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    // The same place twice records once (spec-view-6).
    expect(screen.getByTestId("jump-back").textContent).toBe("←back to CAT-1");
    // Selecting a package ends the excursion (spec-view-6).
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(screen.queryByTestId("jump-back")).toBeNull();
  });

  test("the record holds the latest twenty places; a search or a fold clears it", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    // Alternating sources, so no jump repeats the place just recorded.
    for (let hop = 0; hop < 11; hop += 1) {
      fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
      fireEvent.click(screen.getByTestId("link-AUTH-2-AUTH-1"));
    }
    expect(screen.getByTestId("jump-back").textContent).toBe(
      "←back to AUTH-2(20 steps)",
    );
    // Changing the search ends the excursion (spec-view-6).
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "form" } });
    expect(screen.queryByTestId("jump-back")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    expect(screen.getByTestId("jump-back")).toBeTruthy();
    // So does folding a package (spec-view-6).
    fireEvent.click(screen.getByTestId(`file-chevron-${CAT}`));
    expect(screen.queryByTestId("jump-back")).toBeNull();
  });

  test("Alt+Left leaves a text field's own caret and the records over the specs alone", async () => {
    render(<Harness onReadRecord={async () => "# Record body"} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    // In the search field Alt+Left moves by word, not back (spec-view-6).
    const search = screen.getByRole("searchbox");
    expect(fireEvent.keyDown(search, { key: "ArrowLeft", altKey: true })).toBe(true);
    expect(screen.getByTestId("jump-back")).toBeTruthy();
    // With the records' list standing over the specs, neither the key
    // nor the pointer's back button reaches beneath it (spec-view-6).
    fireEvent.click(screen.getByTestId("records-decisions"));
    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    fireEvent.mouseUp(window, { button: 3 });
    fireEvent.click(screen.getByTestId("records-back"));
    expect(screen.getByTestId("jump-back").textContent).toBe("←back to CAT-1");
  });

  test("a jump from a package's intent returns to that package", () => {
    const tree: SpecTreeState = {
      ...TREE,
      files: TREE.files.map((file) =>
        file.basename === "courses"
          ? { ...file, intent: "What the catalog lists; see [AUTH-2](../identity/auth.md#auth-2)." }
          : file,
      ),
    };
    render(<Harness tree={tree} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    const link = within(screen.getByTestId(`file-${CAT}`)).getByRole("link", { name: "AUTH-2" });
    fireEvent.click(link);
    expect(screen.getByTestId("jump-back").textContent).toBe("←back to courses's intent");
    // The pointer's back button walks back too (spec-view-6).
    fireEvent.mouseUp(window, { button: 3 });
    expect(screen.queryByTestId("jump-back")).toBeNull();
  });

  test("a dead citation pushes no origin", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-10"));
    fireEvent.click(screen.getByTestId("link-AUTH-10-AUTH-99"));
    expect(screen.queryByTestId("jump-back")).toBeNull();
  });
});

describe("SPECV-6: search-time reveal", () => {
  test("a jump target hidden by the search reveals with the badge", () => {
    render(<Harness />);
    fireEvent.change(searchInput(), { target: { value: "cat-1" } });
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-5"));
    fireEvent.click(screen.getByTestId("link-GUARD-5-AUTH-8"));
    // AUTH-8 does not match "cat-1": revealed, marked, file opened.
    const target = screen.getByTestId("item-AUTH-8");
    expect(within(target).getByText("shown despite filter")).toBeTruthy();
    expect(liveText()).toBe("Jumped to AUTH-8 — shown despite filter");
    // The reveal is not a match: the count is untouched.
    expect(screen.getByTestId("match-count").textContent).toBe("3 matches");
    // Clearing the search clears the badge — the item is plainly
    // visible once its file (never persisted as expanded mid-search)
    // is opened again.
    fireEvent.change(searchInput(), { target: { value: "" } });
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(
      within(screen.getByTestId("item-AUTH-8")).queryByText(
        "shown despite filter",
      ),
    ).toBeNull();
  });

  test("a jump into a chevron-collapsed file reopens it", () => {
    render(<Harness />);
    fireEvent.change(searchInput(), { target: { value: "auth-8" } });
    // auth and guard both match; collapse guard by chevron.
    fireEvent.click(screen.getByTestId(`file-chevron-${GUARD}`));
    expect(screen.queryByTestId("item-GUARD-5")).toBeNull();
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    fireEvent.click(screen.getByTestId("inbound-AUTH-8"));
    fireEvent.click(screen.getByTestId("link-AUTH-8-GUARD-5"));
    expect(screen.getByTestId("item-GUARD-5")).toBeTruthy();
  });
});

describe("DR-010 §6: focus follows", () => {
  test("a jump focuses the landed item row", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${CAT}`));
    fireEvent.click(screen.getByTestId("item-toggle-CAT-1"));
    fireEvent.click(screen.getByTestId("link-CAT-1-AUTH-2"));
    const row = screen.getByTestId("item-AUTH-2");
    expect(row.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(row);
  });

  test("a body-link record open returns focus to the citing item row", async () => {
    const onReadRecord = vi.fn().mockResolvedValue("# DR\n\nDecided.");
    render(<Harness onReadRecord={onReadRecord} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-8"));
    fireEvent.click(screen.getByRole("link", { name: "DR-011" }));
    await screen.findByText("Decided.");
    fireEvent.click(screen.getByTestId("reader-back"));
    expect(document.activeElement).toBe(screen.getByTestId("item-AUTH-8"));
  });

});

describe("DR-010 §7: accessible names and affordances", () => {
  test("section and topic labels are exposed; toggles carry names", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "decision records 1" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Toggle identity/" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "auth" })).toBeTruthy();
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    // Section/topic labels are no longer aria-hidden.
    expect(screen.getByTestId("section-AUTH-2").getAttribute("aria-hidden")).toBeNull();
    expect(
      screen.getByText("Sign-In").closest("li")?.getAttribute("aria-hidden"),
    ).toBeNull();
    // Item toggles name the item.
    expect(
      screen.getByTestId("item-toggle-AUTH-2").getAttribute("aria-label"),
    ).toBe("AUTH-2: The form shall validate credentials.");
    // The expand-all control names its file.
    expect(
      screen.getByRole("button", { name: "Expand all items in auth" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId(`expand-all-${AUTH}`));
    expect(
      screen.getByRole("button", { name: "Collapse all items in auth" }),
    ).toBeTruthy();
  });

  test("the copy chip advertises itself as a control", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    const chip = screen.getByRole("button", { name: "Copy AUTH-2" });
    expect(chip.className).toContain("cursor-pointer");
    expect(chip.className).toContain("hover:ring-1");
  });
});

describe("SPECV-6/7: meta.md routing", () => {
  test("spec-view-64: expanded items hide source comments and retain code examples", () => {
    const tree = structuredClone(TREE);
    tree.files[0]!.items[0]!.text = COMMENT_SPEC;
    render(<Harness tree={tree} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-2"));
    expect(screen.getByText("Readable specification")).toBeTruthy();
    expect(document.body.textContent).not.toContain("hidden-source-pin");
    expect(document.body.textContent).not.toContain("hidden-inline-comment");
    expect(document.body.textContent).not.toContain("hidden-multiline-comment");
    expect(document.body.textContent).not.toContain("hidden-leading-comment");
    expect(document.body.textContent).not.toContain("hidden-wrapped-comment");
    expect(document.body.textContent).toContain("Visible trailing text.");
    expect(document.body.textContent).toContain("Visible wrapped text");
    expect(document.body.textContent).toContain("<!-- visible-inline-example -->");
    expect(document.body.textContent).toContain("<!-- visible-block-example -->");
    expect(document.querySelector("[data-raw-comment-test]")).toBeNull();
  });

  test("the footer offers meta and map directly", async () => {
    const onReadRecord = vi.fn().mockResolvedValue("# meta\n\nGlossary.");
    render(<Harness onReadRecord={onReadRecord} />);
    // The outline pane's footer carries the decision records and the
    // two tree-wide documents, each named by its file and use
    // (spec-view-7).
    expect(screen.getByTestId("records-footer").textContent).toBe(
      "Reference:decision records 1·map.md index·meta.md spec format",
    );
    const meta = screen.getByTestId("records-meta");
    fireEvent.click(meta);
    expect(onReadRecord).toHaveBeenCalledWith("meta.md");
    await screen.findByText("Glossary.");
    expect(
      within(screen.getByTestId("record-reader")).getByText("meta.md"),
    ).toBeTruthy();
    // Back lands on the meta control (DR-010 §6).
    fireEvent.click(screen.getByTestId("reader-back"));
    expect(document.activeElement).toBe(screen.getByTestId("records-meta"));
    // A search that narrows the outline to nothing leaves the footer
    // standing (spec-view-7).
    fireEvent.change(screen.getByLabelText("Filter items by ID or text"), {
      target: { value: "no item reads like this" },
    });
    expect(screen.getByTestId("records-map")).toBeTruthy();
  });

  test("an item-body link resolving to meta.md opens the reader", async () => {
    const onReadRecord = vi.fn().mockResolvedValue("# meta\n\nTerms.");
    render(<Harness onReadRecord={onReadRecord} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${GUARD}`));
    fireEvent.click(screen.getByTestId("item-toggle-GUARD-6"));
    fireEvent.click(screen.getByRole("link", { name: "meta-14" }));
    expect(onReadRecord).toHaveBeenCalledWith("meta.md");
    await screen.findByText("Terms.");
    expect(screen.getByTestId("record-reader")).toBeTruthy();
  });
});

describe("spec-view-7/45: records in their places", () => {
  test("the footer's decision records open their list, a record its reader", async () => {
    const onReadRecord = vi.fn().mockImplementation(async (path: string) =>
      path === "map.md"
        ? "| [DR-011](decisions/011-project-workspace.md) | 011-project-workspace.md | The workspace in one line |"
        : "# Record body\n\nHello from the record.",
    );
    render(<Harness onReadRecord={onReadRecord} />);
    // No record stands in the outline, and intents are nowhere in the
    // view — they belong to the Dashboard (spec-view-7).
    expect(screen.queryByTestId("record-DR-011")).toBeNull();
    expect(screen.queryByText("IR-016")).toBeNull();
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId("records-decisions"));
    const list = screen.getByTestId("records-list");
    expect(document.activeElement).toBe(screen.getByTestId("records-back"));
    // Each row is the one record row (dashboard-40), its summary from
    // map.md beneath (spec-view-7).
    const row = within(list).getByTestId("record-DR-011");
    expect(row.getAttribute("aria-label")).toBe("Open DR-011: Project workspace");
    expect(row.getAttribute("title")).toBe("Open DR-011");
    expect(row.className).toContain("cursor-pointer");
    expect(within(row).getByText("DR-011").className).toContain("font-mono");
    expect((await screen.findByTestId("record-summary-DR-011")).textContent).toBe(
      "The workspace in one line",
    );
    // The filter narrows by ID and title.
    fireEvent.change(screen.getByTestId("records-filter"), { target: { value: "011" } });
    expect(within(list).getByTestId("record-DR-011")).toBeTruthy();
    fireEvent.click(row);
    expect(onReadRecord).toHaveBeenCalledWith("decisions/011-project-workspace.md");
    expect(liveText()).toBe("Opened DR-011");
    await screen.findByText("Hello from the record.");
    // The reader's Back returns to the list, its filter standing.
    const back = screen.getByTestId("reader-back");
    expect(back.textContent).toBe("← Back to decision records");
    fireEvent.click(back);
    expect((screen.getByTestId("records-filter") as HTMLInputElement).value).toBe("011");
    expect(document.activeElement).toBe(screen.getByTestId("record-DR-011"));
    // The list's Back returns to the specs as they were: the package
    // stood expanded beneath it all along.
    fireEvent.click(screen.getByTestId("records-back"));
    expect(screen.queryByTestId("records-list")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("records-decisions"));
    expect(screen.getByTestId(`file-toggle-${AUTH}`).getAttribute("aria-expanded")).toBe("true");
  });

  test("links inside the reader keep the view's semantics", async () => {
    const onReadRecord = vi.fn().mockImplementation(async (path: string) =>
      path === "map.md"
        ? ""
        : "# Record body\n\nSee [DR-011](011-project-workspace.md), [AUTH-1](../packages/identity/auth.md#auth-1) and [the map](../elsewhere.md).",
    );
    render(<Harness onReadRecord={onReadRecord} />);
    fireEvent.click(screen.getByTestId("records-decisions"));
    fireEvent.click(screen.getByTestId("record-DR-011"));
    const body = await screen.findByTestId("reader-body");
    await within(body).findByText("DR-011");
    // The one live region stands outside the inert specs, so the
    // reader's announcements reach a screen reader (DR-010 §7).
    expect(screen.getByTestId("specv-live").closest("[inert]")).toBeNull();
    expect(liveText()).toBe("Opened DR-011");
    // Any other local link stays inert, the browser never following.
    expect(fireEvent.click(within(body).getByText("the map"))).toBe(false);
    expect(screen.getByTestId("record-reader")).toBeTruthy();
    // A record link opens in the reader, its Back still leading to the
    // list (spec-view-7).
    expect(fireEvent.click(within(body).getByText("DR-011"))).toBe(false);
    expect(onReadRecord).toHaveBeenLastCalledWith("decisions/011-project-workspace.md");
    expect(screen.getByTestId("reader-back").textContent).toBe("← Back to decision records");
    // An item citation leaves the reader and the list, landing on the
    // item (spec-view-7).
    const again = await screen.findByTestId("reader-body");
    fireEvent.click(await within(again).findByText("AUTH-1"));
    expect(screen.queryByTestId("record-reader")).toBeNull();
    expect(screen.queryByTestId("records-list")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("item-AUTH-1"));
  });

  test("a file-less tree still reaches its decision records, newest first", () => {
    // Records outlive their packages: a tree with no package files
    // still reaches its decisions (spec-view-7).
    const fileLess: SpecTreeState = {
      ...TREE,
      files: [],
      decisions: [
        { id: "DR-001", title: "Scaffold localization", path: "decisions/001-scaffold.md" },
        { id: "DR-011", title: "Project workspace", path: "decisions/011-workspace.md" },
      ],
    };
    render(<Harness tree={fileLess} />);
    // The outline pane's footer stands here too (spec-view-7).
    expect(screen.getByTestId("records-meta")).toBeTruthy();
    expect(screen.getByTestId("records-map")).toBeTruthy();
    fireEvent.click(screen.getByTestId("records-decisions"));
    const rows = within(screen.getByTestId("records-list")).getAllByTestId(/^record-DR-/);
    expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual([
      "record-DR-011",
      "record-DR-001",
    ]);
    // The list's own filter narrows by ID and title (spec-view-7).
    fireEvent.change(screen.getByTestId("records-filter"), { target: { value: "scaffold" } });
    expect(screen.queryByTestId("record-DR-011")).toBeNull();
    expect(screen.getByTestId("record-DR-001")).toBeTruthy();
  });

  test("spec-view-57: a record asked from another surface names it on Back and hands the origin back", async () => {
    const origin = {
      surface: "dashboard" as const,
      projectId: "p1",
      anchor: "record-row-DR-011",
    };
    const onReturn = vi.fn();
    const onReadRecord = vi.fn().mockResolvedValue("# DR\n\nAsked for.");
    function Requested() {
      const [viewState, setViewState] = useState<SpecViewState>(initialSpecViewState);
      const [path, setPath] = useState<string>();
      return (
        <>
          <SpecView
            tree={TREE}
            onRefresh={() => {}}
            onReadRecord={onReadRecord}
            viewState={viewState}
            onViewState={setViewState}
            openRecordPath={path}
            openRecordOrigin={path ? origin : undefined}
            onRecordOpened={() => setPath(undefined)}
            onReturn={onReturn}
          />
          <button type="button" onClick={() => setPath("decisions/011-project-workspace.md")}>
            request
          </button>
        </>
      );
    }
    render(<Requested />);
    fireEvent.click(screen.getByText("request"));
    await screen.findByText("Asked for.");
    // Back names where the record came from, and takes focus on open.
    const back = screen.getByTestId("reader-back");
    expect(back.textContent).toBe("← Back to Dashboard");
    expect(document.activeElement).toBe(back);
    // The request is answered once: the origin outlives its clearing.
    expect(screen.queryByText("request")).toBeTruthy();
    fireEvent.click(back);
    // Back closes the reader and hands the origin to the host, which
    // owns the return — no focus is thrown at the tree.
    expect(screen.queryByTestId("record-reader")).toBeNull();
    expect(onReturn).toHaveBeenCalledWith(origin);
    expect(screen.getByTestId(`file-${AUTH}`)).toBeTruthy();
  });

  test("spec-view-7: a record picked in the view keeps Back to the tree", async () => {
    const onReturn = vi.fn();
    const onReadRecord = vi.fn().mockResolvedValue("# DR\n\nPicked here.");
    render(
      <SpecView
        tree={TREE}
        onRefresh={() => {}}
        onReadRecord={onReadRecord}
        viewState={initialSpecViewState}
        onViewState={() => {}}
        onReturn={onReturn}
      />,
    );
    fireEvent.click(screen.getByTestId("records-decisions"));
    fireEvent.click(screen.getByTestId("record-DR-011"));
    await screen.findByText("Picked here.");
    const back = screen.getByTestId("reader-back");
    expect(back.textContent).toBe("← Back to decision records");
    // The reader takes focus on Back, and closing hands it back to the
    // invoking row (DR-010 §6).
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(onReturn).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByTestId("record-DR-011"));
  });

  test("spec-view-45: a package's intent links the record it cites; the collapsed line reads its text", async () => {
    const onReadRecord = vi.fn().mockResolvedValue("# DR\n\nDecided there.");
    const tree = structuredClone(TREE);
    tree.files[0]!.intent =
      "How users sign in, as [DR-011](../../decisions/011-project-workspace.md) decides.";
    render(<Harness tree={tree} onReadRecord={onReadRecord} />);
    // Collapsed, the one line reads the link by its text alone
    // (spec-view-2).
    const auth = screen.getByTestId(`file-${AUTH}`);
    const line = within(auth).getByText("How users sign in, as DR-011 decides.");
    expect(line.getAttribute("title")).toBe("How users sign in, as DR-011 decides.");
    expect(auth.textContent).not.toContain("decisions/011");
    // Expanded, the intent renders as an item body does: the record's
    // ID is a link, and nothing of its path is printed (spec-view-2).
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    const intent = screen.getByTestId(`intent-${AUTH}`);
    expect(intent.textContent).toBe("How users sign in, as DR-011 decides.");
    const link = within(intent).getByRole("link", { name: "DR-011" });
    // The link opens the record in the reader (spec-view-6), and Back
    // hands focus to the package's row (DR-010 §6).
    fireEvent.click(link);
    expect(onReadRecord).toHaveBeenCalledWith(
      "decisions/011-project-workspace.md",
    );
    await screen.findByText("Decided there.");
    fireEvent.click(screen.getByTestId("reader-back"));
    expect(document.activeElement).toBe(
      screen.getByTestId(`file-toggle-${AUTH}`),
    );
  });
});

describe("SPECV-8: freshness and failure states", () => {
  test("the refresh control shows the last-read time and refetches", () => {
    const onRefresh = vi.fn();
    render(<Harness onRefresh={onRefresh} />);
    expect(screen.getByText("read just now")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refresh specs" }));
    expect(onRefresh).toHaveBeenCalled();
  });

  test("a requested re-read turns its icon, then says the tree was read again", async () => {
    vi.useFakeTimers();
    try {
      const onRefresh = vi.fn(async () => {});
      const { rerender } = render(<Harness onRefresh={onRefresh} />);
      fireEvent.click(screen.getByRole("button", { name: "Refresh specs" }));
      const icon = () => screen.getByTestId("specs-refresh").querySelector("svg")!;
      // However fast the read lands, the icon turns at least 0.6s
      // (spec-view-8).
      rerender(<Harness onRefresh={onRefresh} tree={{ ...TREE, readAt: TREE.readAt + 1 }} />);
      await act(async () => {});
      expect(icon().getAttribute("class")).toContain("animate-spin");
      act(() => vi.advanceTimersByTime(300));
      expect(icon().getAttribute("class")).toContain("animate-spin");
      act(() => vi.advanceTimersByTime(300));
      expect(icon().getAttribute("class")).not.toContain("animate-spin");
      expect(screen.getByTestId("specs-read-age").textContent).toBe("read again");
      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByTestId("specs-read-age").textContent).toBe("read just now");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a failed re-read stops turning with its error and says nothing was read", async () => {
    vi.useFakeTimers();
    try {
      let fail: () => void = () => {};
      const onRefresh = vi.fn(
        () => new Promise<void>((resolve) => (fail = resolve)),
      );
      const { rerender } = render(<Harness onRefresh={onRefresh} />);
      fireEvent.click(screen.getByRole("button", { name: "Refresh specs" }));
      const icon = () => screen.getByTestId("specs-refresh").querySelector("svg")!;
      rerender(<Harness onRefresh={onRefresh} error="specs read failed" />);
      await act(async () => fail());
      act(() => vi.advanceTimersByTime(600));
      // The turn stops; only the error speaks (spec-view-8).
      expect(icon().getAttribute("class")).not.toContain("animate-spin");
      expect(screen.getByTestId("specs-read-age").textContent).toBe("read just now");
      // A retry slower than the turn's floor keeps turning until it
      // lands, then says the tree was read again (spec-view-8).
      let land: () => void = () => {};
      onRefresh.mockImplementation(() => new Promise<void>((resolve) => (land = resolve)));
      fireEvent.click(screen.getByRole("button", { name: "Refresh specs" }));
      rerender(<Harness onRefresh={onRefresh} />);
      act(() => vi.advanceTimersByTime(1500));
      expect(icon().getAttribute("class")).toContain("animate-spin");
      expect(screen.getByTestId("specs-read-age").textContent).not.toBe("read again");
      await act(async () => land());
      act(() => vi.advanceTimersByTime(0));
      expect(icon().getAttribute("class")).not.toContain("animate-spin");
      expect(screen.getByTestId("specs-read-age").textContent).toBe("read again");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a load error renders a red strip with Retry", () => {
    const onRefresh = vi.fn();
    render(<Harness error="specs read failed" onRefresh={onRefresh} />);
    expect(screen.getByText("specs read failed")).toBeTruthy();
    fireEvent.click(screen.getByText("Retry"));
    expect(onRefresh).toHaveBeenCalled();
  });
});

describe("SPECV-9/17/18: empty, legacy, and loading states", () => {
  test("no specs/ shows the instructive scaffold empty state", () => {
    render(<Harness tree={EMPTY_TREE} />);
    const empty = screen.getByTestId("specs-empty");
    expect(empty.textContent).toContain("npx @sublang/spex scaffold");
    expect(
      within(empty).getByRole("button", {
        name: "Copy command npx @sublang/spex scaffold",
      }),
    ).toBeTruthy();
    // Without a seeding wire-up, the Academy offer stays hidden.
    expect(screen.queryByTestId("specs-empty-academy")).toBeNull();
  });

  test("the empty state offers the Academy example when wired", () => {
    const onSeedExample = vi.fn();
    render(<Harness tree={EMPTY_TREE} onSeedExample={onSeedExample} />);
    const button = screen.getByTestId("specs-empty-academy");
    expect(button.textContent).toBe("Try the Academy example");
    fireEvent.click(button);
    expect(onSeedExample).toHaveBeenCalledTimes(1);
  });

  test("a failed seed surfaces its error beside the Academy offer", () => {
    render(
      <Harness
        tree={EMPTY_TREE}
        onSeedExample={() => {}}
        seedError="target directory exists and is not empty"
      />,
    );
    const alert = screen.getByTestId("specs-empty-seed-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("not empty");
    // Without a failure there is no error line.
    cleanup();
    render(<Harness tree={EMPTY_TREE} onSeedExample={() => {}} />);
    expect(screen.queryByTestId("specs-empty-seed-error")).toBeNull();
  });

  test("a legacy tree renders the migration notice instead of a tree", () => {
    render(<Harness tree={LEGACY_TREE} />);
    const legacy = screen.getByTestId("specs-legacy");
    // The notice covers both legacy shapes: group directories and the
    // compositions/ collection (SPECV-18).
    const heading = within(legacy).getByText("This project uses a legacy specs layout");
    // Which directories mark the layout rides the heading's title, the
    // notice itself one phrase (DR-069).
    expect(heading.getAttribute("title")).toContain("user/, dev/, test/ or items/ groups");
    expect(heading.getAttribute("title")).toContain("compositions/");
    expect(legacy.textContent).toContain("npx @sublang/spex scaffold --update");
    // The command prints a migration prompt rather than migrating, so
    // the notice must not promise the tree becomes browsable by
    // running it (spec-view-18, DR-022).
    expect(legacy.textContent).toContain("migration prompt");
    expect(legacy.textContent).not.toContain(
      "Update it to the current packages layout to browse it here",
    );
    expect(
      within(legacy).getByRole("button", {
        name: "Copy command npx @sublang/spex scaffold --update",
      }),
    ).toBeTruthy();
    // No tree, no filters: guidance replaces the outline.
    expect(screen.queryByTestId("branch-packages")).toBeNull();
    expect(screen.queryByTestId("filter-external")).toBeNull();
  });

  test("first load with no tree yet reads as loading", () => {
    render(<Harness tree={EMPTY_TREE} loading />);
    expect(screen.getByText("reading specs…")).toBeTruthy();
  });
});

describe("view-state migration", () => {
  test("a stale pre-DR-015 view state resets to defaults, not a crash", () => {
    const stale = {
      filters: { user: true, dev: false, test: true },
      search: "",
      expandedPackages: ["auth"],
      expandedItems: [],
    } as unknown as SpecViewState;
    render(
      <SpecView
        tree={TREE}
        onRefresh={() => {}}
        onReadRecord={async () => ""}
        viewState={stale}
        onViewState={() => {}}
      />,
    );
    expect(screen.getByTestId(`file-${AUTH}`)).toBeTruthy();
    // Defaults: all three DR-015 groups on.
    for (const group of ["external", "internal", "test"]) {
      expect(
        screen.getByTestId(`filter-${group}`).getAttribute("aria-pressed"),
      ).toBe("true");
    }
  });
});

// The citation graph beside the outline (spec-view-20, spec-view-22
// through spec-view-29), verified per spec-view-21 and spec-view-38
// through spec-view-41.
describe("spec-view-20: citation graph beside the outline", () => {
  const item = (
    id: string,
    group: "external" | "internal" | "test",
    cites: string[] = [],
  ) => ({
    id,
    group,
    section:
      group === "test"
        ? "Verification"
        : group === "internal"
          ? "Internal Behavior"
          : "External Behavior",
    firstLine: `${id} line.`,
    text: `${id} body.`,
    cites,
  });

  const file = (
    basename: string,
    items: ReturnType<typeof item>[],
  ) => ({
    path: `specs/packages/${basename}.md`,
    key: basename,
    dir: "",
    basename,
    title: basename,
    intent: `${basename} intent.`,
    notices: [],
    items,
  });

  // Differing item counts, a heavy and a light pair (billing → auth
  // twice, session → auth once), a reciprocally citing pair
  // (billing <-> session), a citation of an absent ID (billing-2 →
  // auth-99), and a package no citation reaches (glossary) — the
  // shapes spec-view-38 and spec-view-40 name. The backbone holds each
  // package's heaviest pair, so auth–session is the light pair a
  // threshold of two leaves out.
  const GRAPH_TREE: SpecTreeState = {
    present: true,
    legacy: false,
    readAt: Date.now(),
    notices: [],
    decisions: [],
    intents: [],
    files: [
      file("auth", [item("auth-1", "external")]),
      file("billing", [
        item("billing-1", "external", ["auth-1"]),
        item("billing-2", "external", ["auth-1", "auth-99"]),
        item("billing-3", "internal", ["session-1"]),
      ]),
      file("session", [
        item("session-1", "external", ["auth-1"]),
        item("session-2", "test", ["billing-1"]),
      ]),
      file("glossary", [item("glossary-1", "external")]),
    ],
  };

  /** A pane with real dimensions, so the camera has something to fit
   * (spec-view-27); jsdom reports zero otherwise. */
  const sized = (box = { width: 800, height: 600 }) => {
    const width = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "clientWidth",
    );
    const height = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "clientHeight",
    );
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => 800,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 600,
    });
    // The graph measures its own drawing surface, which jsdom reports
    // as zero unless the box is stubbed too.
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      return {
        x: 0, y: 0, left: 0, top: 0, right: box.width, bottom: box.height,
        width: box.width, height: box.height, toJSON: () => ({}),
      } as DOMRect;
    };
    return () => {
      Element.prototype.getBoundingClientRect = rect;
      if (width) Object.defineProperty(HTMLElement.prototype, "clientWidth", width);
      if (height)
        Object.defineProperty(HTMLElement.prototype, "clientHeight", height);
    };
  };

  const showGraph = () => {
    // The graph is on by default (spec-view-20): nothing to click.
    render(<Harness tree={GRAPH_TREE} />);
  };

  const node = (name: string) => screen.getByTestId(`graph-node-${name}`);
  const circleOf = (name: string) =>
    node(name).querySelector("circle:not([data-testid])") as SVGCircleElement;
  const radiusOf = (name: string) => Number(circleOf(name).getAttribute("r"));
  const edge = (from: string, to: string) =>
    screen.getByTestId(`graph-edge-${from}--${to}`);
  const pair = (a: string, b: string) =>
    screen.getByTestId(`graph-pair-${a}--${b}`);
  /** The graph pane's share of the split, as the style carries it. */
  const graphPaneShare = () => {
    const pane = screen.getByTestId("spec-graph").parentElement as HTMLElement;
    return parseFloat(pane.style.getPropertyValue("--graph-share"));
  };

  test("a line's card says who cites whom how many times", () => {
    vi.useFakeTimers();
    const restore = sized();
    try {
      showGraph();
      const hoverLine = (line: Element) => {
        // The wide invisible companion beside the line takes the hover.
        fireEvent.mouseEnter(line.nextElementSibling as Element);
        act(() => vi.advanceTimersByTime(200));
        return screen.getByTestId("graph-card").textContent;
      };

      // A backbone line names each direction that carries citations
      // as a sentence, no arrows (spec-view-26).
      const backbone = document.querySelector('[data-testid^="graph-pair-"]')!;
      const [a, b] = backbone.getAttribute("data-testid")!.replace("graph-pair-", "").split("--");
      const text = hoverLine(backbone)!;
      expect(text).not.toMatch(/[→↔]/);
      expect(text).toMatch(new RegExp(`${a} cites ${b} \\d+ times?|${b} cites ${a} \\d+ times?`));
      fireEvent.mouseLeave(backbone.nextElementSibling as Element);

      // A directed line under the selection reads the same way.
      fireEvent.click(node("billing"));
      const own = edge("billing", "auth");
      const weight = Number(own.getAttribute("data-weight"));
      expect(hoverLine(own)).toBe(
        `billing cites auth ${weight} ${weight === 1 ? "time" : "times"}`,
      );
    } finally {
      restore();
      vi.useRealTimers();
    }
  });

  test("a package row is one target; the selected row folds; the graph toggle names its act", () => {
    const restore = sized();
    try {
      render(<Harness tree={GRAPH_TREE} />);
      const toggle = screen.getByTestId("file-toggle-auth");
      // A click on the row's counts acts as its button does
      // (spec-view-42).
      fireEvent.click(screen.getByTestId("file-row-auth").lastElementChild!);
      expect(toggle.getAttribute("aria-current")).toBe("true");
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(screen.getByTestId("file-row-auth").className).toContain("cursor-pointer");
      expect(screen.getByTestId("file-row-auth").className).not.toMatch(/(^|\s)(bg|ring)-brand/);
      // Activating the selected, expanded row folds it, the selection
      // standing (spec-view-42).
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(toggle.getAttribute("aria-current")).toBe("true");
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");

      // The graph's toggle ends the graph's own line, beside the divider
      // it folds toward, while it shows, heads the filter row while it
      // is hidden, and says what it does (spec-view-20).
      const graph = screen.getByTestId("view-graph");
      expect(graph.getAttribute("aria-label")).toBe("Hide the citation graph");
      expect(graph.getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByTestId("graph-toolbar").lastElementChild!.contains(graph)).toBe(true);
      fireEvent.click(graph);
      const shown = screen.getByTestId("view-graph");
      expect(shown.getAttribute("aria-label")).toBe("Show the citation graph");
      expect(shown.parentElement).toBe(screen.getByTestId("filter-external").parentElement);
      expect(shown.parentElement!.firstElementChild).toBe(shown);

      // Each filter leads with a checkbox, filled when pressed and
      // empty when not (spec-view-4).
      const box = () => screen.getByTestId("filter-box-internal");
      expect(box().className).toContain("bg-lime-600");
      expect(box().querySelector("svg")).toBeTruthy();
      fireEvent.click(screen.getByTestId("filter-internal"));
      expect(box().className).not.toContain("bg-lime-600");
      expect(box().querySelector("svg")).toBeNull();
    } finally {
      restore();
    }
  });

  test("the toggle adds the graph beside the outline and keeps one selection", () => {
    const restore = sized();
    render(<Harness tree={GRAPH_TREE} />);

    // The graph opens with the view, beside a permanent outline
    // (spec-view-20).
    expect(screen.getByTestId("spec-graph")).toBeTruthy();
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();
    // The outline and its own controls stay beside it (spec-view-29).
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();
    expect(screen.getByTestId("filter-external")).toBeTruthy();

    // One node per file, one directed edge per citing -> cited pair
    // (spec-view-20), drawn once a package is selected (spec-view-23).
    for (const name of ["auth", "billing", "session", "glossary"]) {
      expect(node(name)).toBeTruthy();
    }
    fireEvent.click(node("auth"));
    expect(edge("billing", "auth")).toBeTruthy();
    expect(edge("session", "auth")).toBeTruthy();
    expect(screen.queryByTestId("graph-edge-auth--billing")).toBeNull();
    fireEvent.click(screen.getByLabelText("Spec package citation graph"));

    // Choosing a node expands that file in the outline without
    // taking the outline off screen (spec-view-20).
    fireEvent.click(node("auth"));
    expect(screen.getByTestId("spec-graph")).toBeTruthy();
    expect(
      screen.getByTestId("file-toggle-auth").getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByTestId(`graph-halo-auth`)).toBeTruthy();

    // A live search expands its matching files by computation rather
    // than by the persisted set, so choosing such a file's node must
    // open — never collapse — it.
    fireEvent.change(screen.getByLabelText("Filter items by ID or text"), {
      target: { value: "billing-3" },
    });
    fireEvent.click(node("billing"));
    expect(
      screen.getByTestId("file-toggle-billing").getAttribute("aria-expanded"),
    ).toBe("true");

    // Activating empty graph space clears the selection (spec-view-20).
    fireEvent.click(screen.getByLabelText("Spec package citation graph"));
    expect(screen.queryByTestId("graph-halo-billing")).toBeNull();

    // The link runs both ways: activating a package row selects it on
    // the graph, and arranging leaves the selection alone
    // (spec-view-42).
    fireEvent.change(screen.getByLabelText("Filter items by ID or text"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("file-toggle-session"));
    expect(screen.getByTestId("graph-halo-session")).toBeTruthy();
    fireEvent.click(screen.getByTestId("file-chevron-session"));
    expect(screen.getByTestId("graph-halo-session")).toBeTruthy();

    // The divider moves the split, within bounds (spec-view-20): at
    // 800px the graph's 320px floor lies above the default third.
    const divider = screen.getByTestId("graph-split");
    expect(graphPaneShare()).toBeCloseTo(100 / 3);
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    const wider = graphPaneShare();
    fireEvent.keyDown(divider, { key: "ArrowLeft" });
    expect(graphPaneShare()).toBeLessThan(wider);

    // Toggling off leaves the outline alone on the surface, and back
    // on restores the graph.
    fireEvent.click(screen.getByTestId("view-graph"));
    expect(screen.queryByTestId("spec-graph")).toBeNull();
    expect(screen.getByTestId("filter-external")).toBeTruthy();
    expect(screen.getByTestId("records-meta")).toBeTruthy();
    fireEvent.click(screen.getByTestId("view-graph"));
    expect(screen.getByTestId("spec-graph")).toBeTruthy();
    restore();
  });

  test("the toggle's state persists with the rest of the view state", () => {
    // The toggle lives in the persisted view state, not in the
    // component, so a remount restores it (spec-view-20).
    let saved: SpecViewState = initialSpecViewState;
    const Persisting = () => {
      const [state, setState] = useState(saved);
      saved = state;
      return (
        <SpecView
          tree={GRAPH_TREE}
          onRefresh={() => {}}
          onReadRecord={async () => ""}
          viewState={state}
          onViewState={setState}
        />
      );
    };
    const first = render(<Persisting />);
    fireEvent.click(screen.getByTestId("view-graph"));
    expect(screen.queryByTestId("spec-graph")).toBeNull();
    expect(saved.graph).toBe(false);
    first.unmount();

    render(<Persisting />);
    expect(screen.queryByTestId("spec-graph")).toBeNull();
  });

  // spec-view-38: the encodings, and the legend that keys them.
  test("node area counts items; the backbone rests undirected; the selection draws its own", () => {
    const restore = sized();
    showGraph();

    // Node area carries the item count, stated as a numeral on the
    // node (spec-view-22).
    expect(radiusOf("billing")).toBeGreaterThan(radiusOf("session"));
    expect(radiusOf("session")).toBeGreaterThan(radiusOf("auth"));
    expect(node("billing").getAttribute("data-items")).toBe("3");
    expect(within(node("billing")).getByText("3")).toBeTruthy();
    expect(within(node("auth")).getByText("1")).toBeTruthy();

    // The two roles, without the reserved hues: solid ink where peers
    // cite, ink ring on a tint where none do (spec-view-22).
    expect(node("auth").getAttribute("data-role")).toBe("cited");
    expect(node("glossary").getAttribute("data-role")).toBe("uncited");
    const citedFill = circleOf("auth").getAttribute("class") ?? "";
    const uncitedFill = circleOf("glossary").getAttribute("class") ?? "";
    expect(citedFill).toContain("fill-neutral-700");
    expect(uncitedFill).toContain("stroke-neutral-700");
    for (const cls of [citedFill, uncitedFill]) {
      expect(cls).not.toMatch(/brand|sky|lime|teal|emerald|amber|red/);
    }

    // At rest only the backbone draws: one undirected line per pair,
    // of uniform width, with no glyph, and no directed edge draws. Three
    // pairs among three linked packages fit the budget at the first
    // stop, so the default draws them all (spec-view-23, spec-view-66).
    const field = () => screen.getByTestId("graph-threshold") as HTMLInputElement;
    const sentence = () =>
      screen.getByTestId("graph-threshold-sentence").getAttribute("aria-label");
    const drawn = () =>
      document.querySelectorAll('[data-testid^="graph-pair-"]').length;
    expect(field().value).toBe("1");
    // Stop 3 draws what stop 2 draws, so the field's last stop is 2.
    expect(field().getAttribute("aria-valuemax")).toBe("2");
    expect(sentence()).toBe("Only pairs with ≥ 1 citation (all pairs)");
    expect(field().getAttribute("aria-valuetext")).toBe(sentence());
    expect(
      (screen.getByTestId("graph-threshold-down") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(drawn()).toBe(3);
    const heavy = pair("auth", "billing");
    const reciprocal = pair("billing", "session");
    expect(heavy.getAttribute("data-weight")).toBe("2");
    expect(reciprocal.getAttribute("data-weight")).toBe("2");
    for (const line of [heavy, reciprocal]) {
      expect(line.getAttribute("stroke-width")).toBe("2");
      expect(line.getAttribute("marker-end")).toBeNull();
    }
    expect(document.querySelector('[data-testid^="graph-edge-"]')).toBeNull();

    // Raised to two, the light pair leaves while each package keeps its
    // heaviest; no node moves; the last stop draws the heaviest pairs
    // alone (spec-view-23, spec-view-66).
    const at = (name: string) => [circleOf(name).getAttribute("cx"), circleOf(name).getAttribute("cy")];
    const before = ["auth", "billing", "session"].map(at);
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(field().value).toBe("2");
    expect(screen.queryByTestId("graph-pair-auth--session")).toBeNull();
    expect(sentence()).toBe(
      "Only pairs with ≥ 2 citations (each package's strongest only)",
    );
    expect(
      (screen.getByTestId("graph-threshold-up") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(drawn()).toBe(2);
    expect(["auth", "billing", "session"].map(at)).toEqual(before);
    // A typed number takes the stop drawing the same lines; the arrows
    // step back down (spec-view-66).
    fireEvent.change(field(), { target: { value: "1" } });
    fireEvent.blur(field());
    expect(field().value).toBe("1");
    expect(drawn()).toBe(3);
    fireEvent.change(field(), { target: { value: "9" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toBe("2");
    fireEvent.click(screen.getByTestId("graph-threshold-down"));
    expect(field().value).toBe("1");
    fireEvent.keyDown(field(), { key: "End" });
    expect(field().value).toBe("2");
    expect(drawn()).toBe(2);
    // Every node without a line has no cross-file citation.
    const lined = new Set(
      [...document.querySelectorAll('[data-testid^="graph-pair-"]')].flatMap((line) =>
        line.getAttribute("data-testid")!.replace("graph-pair-", "").split("--"),
      ),
    );
    for (const name of ["auth", "billing", "session", "glossary"]) {
      expect(lined.has(name)).toBe(node(name).getAttribute("data-foot") !== "true");
    }

    // Selected, billing's pairs draw directed in two hues, all one
    // width, each ending in the same constant-size glyph; the pair it
    // does not touch draws nothing (spec-view-23, spec-view-25).
    fireEvent.click(node("billing"));
    // A selection sets the threshold aside for its own pairs; the
    // value returns once it clears (spec-view-66).
    expect(screen.queryByTestId("graph-threshold")).toBeNull();
    expect(screen.getByTestId("graph-threshold-selection").textContent).toBe(
      "2 packages sharing citations with billing",
    );
    const own = edge("billing", "auth");
    const citer = edge("session", "billing");
    expect(own.getAttribute("data-direction")).toBe("cites");
    // Orange for its own citations, ink for its citers, and the
    // selection's halo in ink — no interaction purple on the marks
    // (spec-view-23, spec-view-42).
    expect(own.getAttribute("class")).toContain("stroke-orange-700");
    expect(screen.getByTestId("graph-halo-billing").getAttribute("class")).toContain(
      "stroke-neutral-700",
    );
    expect(citer.getAttribute("data-direction")).toBe("cited");
    expect(citer.getAttribute("class")).toContain("stroke-neutral-700");
    for (const line of [own, citer, edge("billing", "session")]) {
      expect(line.getAttribute("stroke-width")).toBe("2");
      expect(line.getAttribute("marker-end")).toBeTruthy();
    }
    expect(screen.queryByTestId("graph-edge-session--auth")).toBeNull();
    expect(screen.queryByTestId("graph-pair-auth--billing")).toBeNull();
    // Every edge meets the selection outside its halo, so the halo
    // covers no glyph (spec-view-23).
    const halo = screen.getByTestId("graph-halo-billing");
    const reach =
      Number(halo.getAttribute("r")) + Number(halo.getAttribute("stroke-width")) / 2;
    const [hx, hy] = [Number(halo.getAttribute("cx")), Number(halo.getAttribute("cy"))];
    for (const [line, end] of [
      [own, "1"],
      [citer, "2"],
      [edge("billing", "session"), "1"],
    ] as const) {
      const ex = Number(line.getAttribute(`x${end}`));
      const ey = Number(line.getAttribute(`y${end}`));
      expect(Math.hypot(ex - hx, ey - hy)).toBeGreaterThan(reach);
    }
    for (const id of ["#spec-graph-arrow-cites", "#spec-graph-arrow-cited"]) {
      const marker = document.querySelector(id);
      expect(marker?.getAttribute("markerUnits")).toBe("userSpaceOnUse");
      expect(marker?.getAttribute("markerWidth")).toBe("10");
    }

    // The reciprocal pair draws as two offset edges, never one edge
    // with two heads (spec-view-23).
    const midpoint = (line: Element) => [
      (Number(line.getAttribute("x1")) + Number(line.getAttribute("x2"))) / 2,
      (Number(line.getAttribute("y1")) + Number(line.getAttribute("y2"))) / 2,
    ];
    const [ax, ay] = midpoint(edge("billing", "session"));
    const [bx, by] = midpoint(citer);
    expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(5);

    // A neighbor's name carries no count: the edge says the direction
    // (spec-view-25); the outline's rollup leaves the absent ID
    // uncounted (spec-view-23).
    expect(screen.getByTestId("graph-label-auth").textContent).toBe("auth");
    expect(screen.getByTestId("graph-label-session").textContent).toBe("session");
    expect(screen.getByTestId("rollup-billing").textContent).toBe("Cites (3)Cited by (1)");
    expect(screen.getByTestId("unresolved-billing")).toBeTruthy();

    // The sentence above the graph keys the two hues with samples of
    // the edges themselves, while the pinned card states its counts in
    // ink; the key below names the roles alone, holds no control, and
    // reads the same either way (spec-view-24, spec-view-26,
    // spec-view-66).
    const sample = (id: string) =>
      screen.getByTestId(id).querySelector("line")!.getAttribute("class") ?? "";
    expect(sample("graph-key-cites")).toContain("stroke-orange-700");
    expect(sample("graph-key-cited")).toContain("stroke-neutral-700");
    expect(screen.getByTestId("graph-key-cites").textContent).toBe("it cites");
    expect(screen.getByTestId("graph-key-cited").textContent).toBe("cites it");
    const pinned = screen.getByTestId("graph-selection-card");
    const totals = within(pinned).getByTestId("graph-card-totals");
    expect(totals.textContent).toBe("3 items · cites 3 · cited by 1");
    expect(totals.className).not.toMatch(/brand/);
    expect(totals.querySelector("span")).toBeNull();
    const legend = screen.getByTestId("graph-legend");
    const selectedKey = legend.textContent;
    expect(legend.textContent).toBe("cited by other packagesnot cited by other packages");
    expect(legend.querySelector("button, input, a")).toBeNull();
    fireEvent.click(screen.getByLabelText("Spec package citation graph"));
    expect(legend.textContent).toBe(selectedKey);
    expect(field().value).toBe("2");
    // Above the picture stands the threshold sentence alone; the fit
    // rests in the canvas's corner while the camera shows the fitted
    // frame (spec-view-66, spec-view-27).
    const toolbar = screen.getByTestId("graph-toolbar");
    expect(toolbar.querySelectorAll("input")).toHaveLength(1);
    expect(within(toolbar).queryByTestId("graph-fit")).toBeNull();
    const fit = screen.getByRole("button", { name: "Fit to window" });
    expect(within(screen.getByTestId("graph-frame")).getByTestId("graph-fit")).toBe(fit);
    expect((fit as HTMLButtonElement).disabled).toBe(true);
    restore();
  });

  // spec-view-38: the citation list names every neighbor, whatever room
  // the names found.
  test("the citation list opens to every neighbor, most first; focus lifts one and activation selects it", () => {
    const restore = sized({ width: 330, height: 300 });
    const spokes = Array.from({ length: 14 }, (_, i) =>
      file(`spoke-${String(i + 1).padStart(2, "0")}`, [
        item(`spoke-${String(i + 1).padStart(2, "0")}-1`, "external", ["hub-1"]),
      ]),
    );
    // The heavier spokes cite the hub from a second item too.
    for (const spoke of spokes.slice(0, 3)) {
      spoke.items.push(item(`${spoke.basename}-2`, "external", ["hub-1"]));
    }
    const tree: SpecTreeState = {
      ...GRAPH_TREE,
      files: [file("hub", [item("hub-1", "external")]), ...spokes],
    };
    render(<Harness tree={tree} />);
    fireEvent.click(node("hub"));
    // The pinned card reads like any card, and its list starts closed
    // behind a control naming the neighbor count (spec-view-25,
    // spec-view-26).
    const card = screen.getByTestId("graph-selection-card");
    expect(within(card).getByTestId("graph-card-totals").textContent).toBe(
      "1 item · cites 0 · cited by 17",
    );
    expect(screen.queryByTestId("graph-citations")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Expand hub's citation list" });
    expect(toggle.textContent).toBe("Citation list (14 packages)");
    // The list's heads name the two directions and its counts read in
    // ink, a zero as a dash (spec-view-25).
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    const list = screen.getByRole("list", { name: "hub's citation list" });
    const entries = within(list).getAllByRole("listitem");
    expect(entries).toHaveLength(14);
    // Most first: the three spokes citing twice lead.
    expect(entries[0].textContent).toBe("spoke-01—2");
    expect(entries[13].textContent).toMatch(/—1$/);
    const heads = list.previousElementSibling as HTMLElement;
    expect(heads.textContent).toBe("citescited by");
    expect(heads.innerHTML).not.toMatch(/brand/);
    // Focus lifts the entry's node.
    const entry = within(entries[5]).getByRole("button");
    act(() => entry.focus());
    const name = entries[5].getAttribute("data-testid")!.replace("graph-citation-", "");
    const ring = screen.getByTestId(`graph-halo-${name}`);
    // Its edge stops outside the ring it now wears (spec-view-23).
    const spokeEdge = screen.getByTestId(`graph-edge-${name}--hub`);
    expect(
      Math.hypot(
        Number(spokeEdge.getAttribute("x1")) - Number(ring.getAttribute("cx")),
        Number(spokeEdge.getAttribute("y1")) - Number(ring.getAttribute("cy")),
      ),
    ).toBeGreaterThan(
      Number(ring.getAttribute("r")) + Number(ring.getAttribute("stroke-width")) / 2,
    );
    act(() => entry.blur());

    // Each entry names both counts against the selection, so a hidden
    // label hides no count (spec-view-25).
    expect(entry.getAttribute("aria-label")).toBe(`${name}: cites hub 1, cited by hub 0`);

    // A name without a place shows once its node takes keyboard focus
    // (spec-view-22).
    const unnamed = spokes
      .map((spoke) => spoke.basename)
      .find((spoke) => !screen.queryByTestId(`graph-label-${spoke}`));
    expect(unnamed).toBeTruthy();
    act(() => (node(unnamed!) as unknown as HTMLElement).focus());
    expect(screen.getByTestId(`graph-label-${unnamed}`)).toBeTruthy();
    act(() => (node(unnamed!) as unknown as HTMLElement).blur());

    // Activating an entry selects that package, and the list stays
    // open for it (spec-view-25).
    fireEvent.click(within(entries[0]).getByRole("button"));
    expect(screen.getByTestId("graph-halo-spoke-01")).toBeTruthy();
    expect(screen.queryByTestId("graph-halo-hub")).toBeNull();
    expect(
      within(screen.getByRole("list", { name: "spoke-01's citation list" })).getAllByRole("listitem"),
    ).toHaveLength(1);

    // Closed, the list stays closed for the next selection until opened
    // (spec-view-25).
    const close = screen.getByRole("button", { name: "Collapse spoke-01's citation list" });
    expect(close.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(close);
    expect(screen.queryByTestId("graph-citations")).toBeNull();
    expect(within(screen.getByTestId("graph-selection-card")).getByText("spoke-01")).toBeTruthy();
    fireEvent.click(node("hub"));
    expect(screen.queryByTestId("graph-citations")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand hub's citation list" }));
    expect(within(screen.getByTestId("graph-citations")).getAllByRole("listitem")).toHaveLength(14);
    restore();
  });

  // spec-view-41: one card per package, and Escape's ladder for the
  // pointer and the keyboard.
  test("the selected node floats no second card, and Escape closes a card before the selection", () => {
    const restore = sized();
    vi.useFakeTimers();
    showGraph();
    const hover = (name: string) => {
      fireEvent.mouseEnter(node(name));
      act(() => vi.advanceTimersByTime(200));
    };

    // Selected, the package's card is pinned alone; hovering or
    // focusing its node raises no second one (spec-view-26).
    fireEvent.click(node("auth"));
    fireEvent.mouseLeave(node("auth"));
    expect(screen.getByTestId("graph-selection-card")).toBeTruthy();
    expect(screen.queryByTestId("graph-card")).toBeNull();
    hover("auth");
    expect(screen.queryByTestId("graph-card")).toBeNull();
    fireEvent.mouseLeave(node("auth"));
    act(() => (node("auth") as unknown as HTMLElement).focus());
    expect(screen.queryByTestId("graph-card")).toBeNull();
    act(() => (node("auth") as unknown as HTMLElement).blur());

    // The pointer: the hovered card first, then the selection
    // (spec-view-25).
    const surface = screen.getByLabelText("Spec package citation graph");
    hover("billing");
    expect(within(screen.getByTestId("graph-card")).getByText("billing")).toBeTruthy();
    fireEvent.keyDown(surface, { key: "Escape" });
    expect(screen.queryByTestId("graph-card")).toBeNull();
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    fireEvent.keyDown(surface, { key: "Escape" });
    expect(screen.queryByTestId("graph-halo-auth")).toBeNull();
    fireEvent.mouseLeave(node("billing"));

    // The keyboard: the focused node's card closes with focus kept,
    // then the selection clears, and that card stays closed until
    // focus moves on (spec-view-25).
    fireEvent.click(node("auth"));
    const billing = node("billing") as unknown as HTMLElement;
    act(() => billing.focus());
    expect(within(screen.getByTestId("graph-card")).getByText("billing")).toBeTruthy();
    fireEvent.keyDown(billing, { key: "Escape" });
    expect(screen.queryByTestId("graph-card")).toBeNull();
    expect(document.activeElement).toBe(billing);
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    fireEvent.keyDown(billing, { key: "Escape" });
    expect(screen.queryByTestId("graph-halo-auth")).toBeNull();
    expect(document.activeElement).toBe(billing);
    expect(screen.queryByTestId("graph-card")).toBeNull();
    const session = node("session") as unknown as HTMLElement;
    act(() => {
      billing.blur();
      session.focus();
    });
    expect(within(screen.getByTestId("graph-card")).getByText("session")).toBeTruthy();
    vi.useRealTimers();
    restore();
  });

  // spec-view-26: a floating card yields the pinned card first and its
  // own node last.
  test("a floating card covers the least by the order of yielding", () => {
    const view = { x0: 0, y0: 0, x1: 400, y1: 400 };
    const card = { width: 200, height: 100 };
    const covers = (at: { left: number; top: number }, box: { x0: number; y0: number; x1: number; y1: number }) =>
      at.left < box.x1 && box.x0 < at.left + card.width && at.top < box.y1 && box.y0 < at.top + card.height;
    const node = { x0: 180, y0: 180, x1: 220, y1: 220 };
    const label = { x0: 170, y0: 225, x1: 230, y1: 241 };

    // Room for it: it covers nothing — here above, the label lying
    // below.
    const free = floatingCardPlacement(card, view, { pinned: null, selection: [], label, node }, 8);
    expect(covers(free, node) || covers(free, label)).toBe(false);

    // Every place costs the pinned card or more: it covers that alone.
    const wide = { x0: 0, y0: 0, x1: 400, y1: 172 };
    const pinnedOnly = floatingCardPlacement(
      card,
      view,
      { pinned: wide, selection: [{ x0: 0, y0: 249, x1: 400, y1: 400 }], label, node },
      8,
    );
    expect(covers(pinnedOnly, wide)).toBe(true);
    expect(covers(pinnedOnly, node) || covers(pinnedOnly, label)).toBe(false);

    // Every place costs the selection or more: it covers the selection
    // and keeps clear of the node and its label.
    const above = { x0: 0, y0: 0, x1: 400, y1: 172 };
    const below = { x0: 0, y0: 249, x1: 400, y1: 400 };
    const selectionToo = floatingCardPlacement(
      card,
      view,
      { pinned: null, selection: [above, below], label, node },
      8,
    );
    expect(covers(selectionToo, above) || covers(selectionToo, below)).toBe(true);
    expect(covers(selectionToo, node) || covers(selectionToo, label)).toBe(false);

    // Every place costs its own label or more: it covers the label and
    // never the node, and no place costing less was passed over.
    const tall = { x0: 150, y0: 110, x1: 250, y1: 290 };
    const tight = { x0: 0, y0: 0, x1: 400, y1: 300 };
    const labelled = { x0: 120, y0: 60, x1: 280, y1: 100 };
    const yielded = floatingCardPlacement(
      card,
      tight,
      { pinned: null, selection: [], label: labelled, node: tall },
      8,
    );
    expect(covers(yielded, tall)).toBe(false);
    expect(covers(yielded, labelled)).toBe(true);
    expect(yielded.top).toBeGreaterThanOrEqual(8);
    expect(yielded.top + card.height).toBeLessThanOrEqual(300 - 8);
  });

  // spec-view-39: contrast as a computed composite, not a judgement.
  test("every resting mark clears its contrast floor in both themes", () => {
    const restore = sized();
    showGraph();

    // The tokens these classes name (index.css), and the surface each
    // theme paints behind the graph.
    const TOKENS: Record<string, { light: string; dark: string }> = {
      "neutral-50": { light: "#f7f4ef", dark: "#f7f4ef" },
      "neutral-100": { light: "#efeae2", dark: "#efeae2" },
      "neutral-200": { light: "#e3ded5", dark: "#e3ded5" },
      "neutral-300": { light: "#d8d2c6", dark: "#d8d2c6" },
      "neutral-400": { light: "#a3a3a3", dark: "#a3a3a3" },
      "neutral-500": { light: "#696969", dark: "#949494" },
      "neutral-600": { light: "#525252", dark: "#525252" },
      "neutral-700": { light: "#404040", dark: "#404040" },
      "neutral-800": { light: "#262626", dark: "#262626" },
      "neutral-900": { light: "#171717", dark: "#171717" },
      white: { light: "#ffffff", dark: "#ffffff" },
      "brand-300": { light: "#d4a4f4", dark: "#d4a4f4" },
      "neutral-950": { light: "#0a0a0a", dark: "#0a0a0a" },
      "brand-400": { light: "#bb6ee9", dark: "#bb6ee9" },
      "brand-600": { light: "#890fbc", dark: "#890fbc" },
      "orange-400": { light: "#fb923c", dark: "#fb923c" },
      "orange-700": { light: "#c2410c", dark: "#c2410c" },
    };
    const SURFACE = { light: "#f7f4ef", dark: "#0a0a0a" };

    const luminance = (hex: string) => {
      const channel = (i: number) => {
        const value = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
        return value <= 0.03928
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
    };
    const ratio = (a: string, b: string) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (high + 0.05) / (low + 0.05);
    };
    /** The token a class list paints in one theme: the dark: variant
     * wins there, the bare utility elsewhere. */
    const paint = (
      classes: string,
      property: "fill" | "stroke" | "text" | "bg",
      theme: "light" | "dark",
    ): string => {
      const pattern = new RegExp(
        `(^|\\s)${theme === "dark" ? "dark:" : ""}${property}-((neutral|brand|orange)-(\\d+)|white)(?=\\s|$)`,
        "g",
      );
      const matches = [...classes.matchAll(pattern)];
      const last = matches[matches.length - 1];
      if (!last && theme === "dark") return paint(classes, property, "light");
      if (!last) throw new Error(`no ${property} token in "${classes}"`);
      const token = TOKENS[last[2]!];
      if (!token) throw new Error(`unknown token ${last[2]}`);
      return token[theme];
    };

    const citedCircle = circleOf("auth").getAttribute("class") ?? "";
    const uncitedCircle = circleOf("glossary").getAttribute("class") ?? "";
    const edgeLine = pair("auth", "billing").getAttribute("class") ?? "";
    const label =
      screen.getByTestId("graph-label-auth").getAttribute("class") ?? "";
    const numeral =
      node("auth").querySelectorAll("text")[0].getAttribute("class") ?? "";
    const legend =
      screen.getByText("cited by other packages").parentElement?.getAttribute("class") ??
      "";

    // The selection's line samples clear the 3:1 non-text floor on the
    // surface (spec-view-66).
    fireEvent.click(node("auth"));
    const samples = ["graph-key-cites", "graph-key-cited"].map(
      (id) => screen.getByTestId(id).querySelector("line")!.getAttribute("class") ?? "",
    );
    fireEvent.click(screen.getByLabelText("Spec package citation graph"));

    for (const theme of ["light", "dark"] as const) {
      for (const stroke of samples) {
        expect(ratio(paint(stroke, "stroke", theme), SURFACE[theme])).toBeGreaterThanOrEqual(3);
      }
      const ground = SURFACE[theme];
      // Graphical marks: the 3:1 non-text floor (WCAG 1.4.11).
      expect(ratio(paint(citedCircle, "fill", theme), ground)).toBeGreaterThanOrEqual(3);
      expect(
        ratio(paint(uncitedCircle, "stroke", theme), ground),
      ).toBeGreaterThanOrEqual(3);
      expect(ratio(paint(edgeLine, "stroke", theme), ground)).toBeGreaterThanOrEqual(3);
      // Text marks: the 4.5:1 floor, the numeral against its own fill.
      expect(ratio(paint(label, "fill", theme), ground)).toBeGreaterThanOrEqual(4.5);
      expect(
        ratio(paint(numeral, "fill", theme), paint(citedCircle, "fill", theme)),
      ).toBeGreaterThanOrEqual(4.5);
      expect(ratio(paint(legend, "text", theme), ground)).toBeGreaterThanOrEqual(4.5);
    }
    restore();
  });

  // spec-view-40: the settled layout, and what a drag does not keep.
  test("the layout settles the same picture twice and keeps no drag", () => {
    const restore = sized();
    const positions = () =>
      ["auth", "billing", "session", "glossary"].map((name) => [
        Number(circleOf(name).getAttribute("cx")),
        Number(circleOf(name).getAttribute("cy")),
      ]);

    const first = render(<Harness tree={GRAPH_TREE} />);
    const settled = positions();
    // A package no citation reaches stands in the foot row, with no
    // caption, below every arranged node, and its card says why
    // (spec-view-28, spec-view-26).
    const glossary = settled[3];
    expect(node("glossary").getAttribute("data-foot")).toBe("true");
    expect(screen.queryByText("Packages without citations")).toBeNull();
    expect(document.querySelector("svg line[stroke-width='1']")).toBeNull();
    for (const [, y] of settled.slice(0, 3)) {
      expect(glossary[1]).toBeGreaterThan(y);
    }
    act(() => (node("glossary") as unknown as HTMLElement).focus());
    expect(
      within(screen.getByTestId("graph-card")).getByTestId("graph-card-totals").textContent,
    ).toBe("1 item · No citations with other packages");
    act(() => (node("glossary") as unknown as HTMLElement).blur());

    // Every node keeps its activation-target floor (spec-view-28), and
    // every shown name keeps 5px from other circles, clears the other
    // names, and keeps 10px inside the canvas (spec-view-22). jsdom
    // measures text at 6.4px a character.
    const names = ["auth", "billing", "session", "glossary"];
    const circles = names.map((name) => ({
      name,
      x: Number(circleOf(name).getAttribute("cx")),
      y: Number(circleOf(name).getAttribute("cy")),
      r: Number(circleOf(name).getAttribute("r")),
    }));
    for (const circle of circles) expect(circle.r).toBeGreaterThanOrEqual(12);
    const boxes = names.flatMap((name) => {
      const label = screen.queryByTestId(`graph-label-${name}`);
      if (!label) return [];
      const width = (label.textContent?.length ?? 0) * 6.4;
      const x = Number(label.getAttribute("x"));
      const y = Number(label.getAttribute("y"));
      return [{ name, x0: x - width / 2, x1: x + width / 2, y0: y - 12, y1: y + 4 }];
    });
    expect(boxes.length).toBe(4);
    for (const box of boxes) {
      expect(box.x0).toBeGreaterThanOrEqual(10 - 0.01);
      expect(box.y0).toBeGreaterThanOrEqual(10 - 0.01);
      expect(box.x1).toBeLessThanOrEqual(800 - 10 + 0.01);
      expect(box.y1).toBeLessThanOrEqual(600 - 10 + 0.01);
      for (const circle of circles) {
        if (circle.name === box.name) continue;
        const nx = Math.max(box.x0, Math.min(circle.x, box.x1));
        const ny = Math.max(box.y0, Math.min(circle.y, box.y1));
        expect(
          Math.hypot(circle.x - nx, circle.y - ny) - circle.r,
          `${box.name}'s name crowds ${circle.name}`,
        ).toBeGreaterThanOrEqual(5 - 0.01);
      }
      for (const other of boxes) {
        if (other === box) continue;
        const apart =
          box.x1 <= other.x0 || other.x1 <= box.x0 || box.y1 <= other.y0 || other.y1 <= box.y0;
        expect(apart, `${box.name} and ${other.name} overlap`).toBe(true);
      }
    }

    // Dragging moves the held node (spec-view-28).
    // Driven as MouseEvents: jsdom has no PointerEvent, and a plain
    // synthetic event carries no coordinates to drag by.
    const target = node("auth");
    const pointer = (type: string, x: number, y: number) =>
      fireEvent(
        target,
        new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }),
      );
    pointer("pointerdown", 0, 0);
    pointer("pointermove", 700, 500);
    expect(Number(circleOf("auth").getAttribute("cx"))).not.toBeCloseTo(
      settled[0][0],
      3,
    );
    pointer("pointerup", 700, 500);
    // A release that moved the node is a drag, not a choice: it moves
    // the node and leaves the selection alone (spec-view-28).
    fireEvent.click(target);
    expect(screen.queryByTestId("graph-halo-auth")).toBeNull();
    expect(
      screen.getByTestId("file-toggle-auth").getAttribute("aria-expanded"),
    ).toBe("false");
    first.unmount();

    // The same tree settles the same picture, and the drag is gone
    // (spec-view-28).
    render(<Harness tree={GRAPH_TREE} />);
    expect(positions()).toEqual(settled);
    restore();
  });

  // spec-view-40: a pane too short for its marks keeps the picture.
  test("a short pane keeps the arrangement spread over half its height", () => {
    const restore = sized({ width: 800, height: 150 });
    render(<Harness tree={GRAPH_TREE} />);
    const ys = ["auth", "billing", "session", "glossary"].map((name) =>
      Number(circleOf(name).getAttribute("cy")),
    );
    // Half the padded height: 150 less twice the 14px fit padding,
    // where the marks' own margins used to eat the whole span
    // (spec-view-28).
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(60);
    restore();
  });

  test("the pinned selection card closes explicitly and returns focus without raising a floating card", () => {
    const restore = sized();
    try {
      showGraph();
      const auth = node("auth") as unknown as HTMLElement;
      act(() => auth.focus());
      const floating = screen.getByTestId("graph-card");
      expect(within(floating).queryByRole("button", { name: /Close/ })).toBeNull();
      fireEvent.keyDown(auth, { key: "Enter" });
      const card = screen.getByTestId("graph-selection-card");
      const close = within(card).getByRole("button", { name: "Close auth's details" });
      expect(close.textContent).toBe("");
      expect(close.querySelector("svg")).not.toBeNull();
      act(() => close.focus());
      fireEvent.click(close);
      expect(screen.queryByTestId("graph-selection-card")).toBeNull();
      expect(screen.getByTestId("graph-halo-auth").getAttribute("class")).toContain("stroke-brand-");
      expect(screen.getByTestId("file-toggle-auth").getAttribute("aria-current")).not.toBe("true");
      expect(document.activeElement).toBe(auth);
      expect(screen.queryByTestId("graph-card")).toBeNull();
      act(() => (node("billing") as unknown as HTMLElement).focus());
      expect(within(screen.getByTestId("graph-card")).getByText("billing")).toBeTruthy();
    } finally {
      restore();
    }
  });

  test("Escape from the pinned card clears the selection and returns focus", () => {
    const restore = sized();
    try {
      showGraph();
      fireEvent.click(node("auth"));
      const close = within(screen.getByTestId("graph-selection-card")).getByRole("button", { name: "Close auth's details" });
      act(() => close.focus());
      fireEvent.keyDown(close, { key: "Escape" });
      expect(screen.queryByTestId("graph-selection-card")).toBeNull();
      expect(screen.getByTestId("graph-halo-auth").getAttribute("class")).toContain("stroke-brand-");
      expect(document.activeElement).toBe(node("auth"));
      expect(screen.queryByTestId("graph-card")).toBeNull();
    } finally {
      restore();
    }
  });

  // spec-view-41: emphasis, keyboard, cards, camera, and scoping.
  test("selection holds through transit, and the keyboard drives the graph", () => {
    const restore = sized();
    showGraph();

    // A selection is the stable base state, and hovering never takes
    // it — a hover reads numbers and leaves the picture whole
    // (spec-view-25).
    fireEvent.click(node("auth"));
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    const dimBefore = node("glossary").getAttribute("opacity");
    fireEvent.mouseEnter(node("glossary"));
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    expect(node("glossary").getAttribute("opacity")).toBe(dimBefore);
    expect(screen.queryByTestId("graph-halo-glossary")).toBeNull();
    fireEvent.mouseLeave(node("glossary"));

    // A press focuses its node too, but no card follows it once the
    // pointer leaves: only a keyboard's focus inspects (spec-view-26).
    fireEvent.pointerDown(node("billing"));
    act(() => (node("billing") as unknown as HTMLElement).focus());
    expect(screen.queryByTestId("graph-card")).toBeNull();
    act(() => (node("billing") as unknown as HTMLElement).blur());

    // Keyboard focus reaches a node, shows its card, and Enter opens
    // it (spec-view-25, spec-view-26).
    act(() => (node("billing") as unknown as HTMLElement).focus());
    const card = screen.getByTestId("graph-card");
    expect(within(card).getByText("billing")).toBeTruthy();
    expect(within(card).getByTestId("graph-card-totals").textContent).toBe(
      "3 items · cites 3 · cited by 1",
    );
    // The breakdown is a list in the outline's count grammar, a zero
    // included.
    expect(within(card).getByLabelText("2 external behavior items")).toBeTruthy();
    expect(within(card).getByLabelText("1 internal behavior items")).toBeTruthy();
    expect(within(card).getByLabelText("0 test items")).toBeTruthy();
    // The pinned card reads the same lines in the same order
    // (spec-view-26).
    const lines = (box: Element) => [
      box.querySelector('[data-testid="graph-card-name"]')?.textContent,
      box.children[1]?.textContent,
      ...[...(box.children[2]?.querySelectorAll("li") ?? [])].map((line) => line.textContent),
    ];
    const floating = lines(card);
    act(() => (node("billing") as unknown as HTMLElement).blur());
    fireEvent.click(node("billing"));
    expect(lines(screen.getByTestId("graph-selection-card").children[0]!)).toEqual(floating);
    fireEvent.click(node("auth"));
    act(() => (node("billing") as unknown as HTMLElement).focus());
    fireEvent.keyDown(node("billing"), { key: "Enter" });
    expect(
      screen.getByTestId("file-toggle-billing").getAttribute("aria-expanded"),
    ).toBe("true");
    act(() => (node("billing") as unknown as HTMLElement).blur());

    // Escape dismisses the selection once no hover holds the
    // emphasis (spec-view-25).
    const surface = screen.getByLabelText("Spec package citation graph");
    fireEvent.keyDown(surface, { key: "Escape" });
    expect(screen.queryByTestId("graph-halo-auth")).toBeNull();

    // The camera zooms and returns to the fitted whole (spec-view-27).
    const layer = () =>
      screen.getByTestId("spec-graph").querySelector("svg[role=application] > g") as SVGGElement;
    const scaleOf = (element: SVGGElement) =>
      Number(/scale\(([-\d.]+)\)/.exec(element.getAttribute("transform") ?? "")?.[1]);
    const fitted = scaleOf(layer());
    expect(fitted).toBeGreaterThan(0);
    const fit = screen.getByTestId("graph-fit") as HTMLButtonElement;
    expect(fit.disabled).toBe(true);
    fireEvent.keyDown(surface, { key: "+" });
    expect(scaleOf(layer())).toBeGreaterThan(fitted);
    expect(fit.disabled).toBe(false);
    fireEvent.click(fit);
    expect(scaleOf(layer())).toBeCloseTo(fitted, 6);
    expect(fit.disabled).toBe(true);
    restore();
  });

  test("a search narrows the outline to the packages that answer it", () => {
    const restore = sized();
    showGraph();
    const search = screen.getByLabelText("Filter items by ID or text");

    // A package holding no match leaves the outline for the search's
    // duration; a group filter leaves every package standing
    // (spec-view-5, spec-view-4).
    fireEvent.change(search, { target: { value: "billing-3" } });
    expect(screen.getByTestId("file-toggle-billing")).toBeTruthy();
    expect(screen.queryByTestId("file-toggle-auth")).toBeNull();
    expect(screen.queryByTestId("file-toggle-glossary")).toBeNull();
    // The graph still maps the whole tree (spec-view-29).
    expect(node("glossary")).toBeTruthy();

    // The box offers a way out, and so does Escape (spec-view-5).
    fireEvent.click(screen.getByTestId("search-clear"));
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();
    expect(screen.queryByTestId("search-clear")).toBeNull();

    fireEvent.change(search, { target: { value: "billing-3" } });
    expect(screen.queryByTestId("file-toggle-auth")).toBeNull();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();

    // A filter, by contrast, keeps every package on screen
    // (spec-view-4).
    fireEvent.click(screen.getByTestId("filter-external"));
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();
    expect(screen.getByTestId("file-toggle-glossary")).toBeTruthy();
    restore();
  });

  test("the axes stay independent: arranging, jumping, and searching leave the selection", () => {
    const restore = sized();
    showGraph();

    // Selecting A, then arranging B, leaves the selection on A — and
    // collapsing either never clears it (spec-view-42).
    fireEvent.click(node("auth"));
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    fireEvent.click(screen.getByTestId("file-chevron-billing"));
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    expect(screen.queryByTestId("graph-halo-billing")).toBeNull();
    fireEvent.click(screen.getByTestId("file-chevron-auth"));
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();

    // A search over a selection keeps the selected package standing,
    // said in the reveals' own words (spec-view-44).
    const search = screen.getByLabelText("Filter items by ID or text");
    fireEvent.change(search, { target: { value: "billing-3" } });
    expect(screen.getByTestId("file-toggle-auth")).toBeTruthy();
    expect(screen.getByTestId("retained-auth").textContent).toContain(
      "shown despite search",
    );
    expect(screen.getByTestId("graph-halo-auth")).toBeTruthy();
    // Both voices sound at once: the match ring survives the
    // selection's isolation (spec-view-44).
    expect(screen.getByTestId("graph-match-billing")).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });

    // The ladder: Escape from the outline pane clears the selection
    // once nothing else claims it (spec-view-42).
    fireEvent.keyDown(screen.getByTestId("file-toggle-auth"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("graph-halo-auth")).toBeNull();
    restore();
  });

  test("search marks the graph while filters leave its counts whole", () => {
    const restore = sized();
    showGraph();

    // A search marks the packages holding matches without moving a
    // node (spec-view-29).
    const before = Number(circleOf("billing").getAttribute("cx"));
    fireEvent.change(screen.getByLabelText("Filter items by ID or text"), {
      target: { value: "billing-3" },
    });
    expect(node("billing").getAttribute("data-match")).toBe("true");
    expect(screen.getByTestId("graph-match-billing")).toBeTruthy();
    expect(node("auth").getAttribute("data-match")).toBeNull();
    expect(Number(circleOf("billing").getAttribute("cx"))).toBeCloseTo(before, 6);

    // The graph's counts follow the whole tree, whatever the filters
    // exclude (spec-view-29).
    fireEvent.change(screen.getByLabelText("Filter items by ID or text"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("filter-external"));
    expect(node("billing").getAttribute("data-items")).toBe("3");
    expect(radiusOf("billing")).toBeGreaterThan(radiusOf("auth"));
    restore();
  });

  // spec-view-59: neither half of the split is squeezed away.
  test("both panes keep a floor and the split scrolls rather than clipping", () => {
    const restore = sized();
    showGraph();
    const graphPane = screen.getByTestId("spec-graph").parentElement as HTMLElement;
    const outlinePane = screen.getByTestId("file-toggle-auth").closest("div.flex.min-w-0.flex-1");
    expect(outlinePane).not.toBeNull();
    expect(graphPane.className).toContain("min-h-[34rem]");
    // Side by side only above both floors, and the share clamped to
    // them whatever was persisted (spec-view-20).
    expect(graphPane.className).toContain(
      "@min-[49rem]:w-[clamp(320px,var(--graph-share),calc(100%-28rem-17px))]",
    );
    // The stacked split scrolls as one, so a floor that outgrows the
    // surface is reachable instead of clipped by the root.
    const split = graphPane.parentElement as HTMLElement;
    expect(split.className).toContain("min-h-full");
    expect((split.parentElement as HTMLElement).className).toContain("overflow-y-auto");
    restore();
  });
});

// ---------------------------------------------------------------------------
// DR-041 §9: the outline row and the graph's card fit their panes
// ---------------------------------------------------------------------------

describe("spec-view-55/26: nothing outgrows the pane it is drawn in", () => {
  test("a long item id truncates rather than widening its row", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    const chip = screen.getByRole("button", { name: "Copy AUTH-2" });
    expect(chip.className).toContain("truncate");
    expect(chip.className).toContain("max-w-40");
    expect(chip.className).not.toContain("shrink-0");
  });

  test("the card moves in by its own half-width at either edge", () => {
    const pane = { width: 300, height: 400 };
    const card = { width: 224, height: 150 };
    expect(cardPlacement({ left: 4, top: 10 }, pane, card).left).toBe(112);
    expect(cardPlacement({ left: 296, top: 10 }, pane, card).left).toBe(188);
    // Untouched where the mark leaves room on both sides.
    expect(cardPlacement({ left: 150, top: 10 }, pane, card).left).toBe(150);
  });

  test("a pane narrower than the card still holds the whole card", () => {
    // The card takes the pane's width there, so its half follows.
    const placed = cardPlacement(
      { left: 12, top: 10 },
      { width: 180, height: 400 },
      { width: 180, height: 150 },
    );
    expect(placed.left).toBe(90);
  });

  test("a tall card rides above the legend instead of through it", () => {
    const placed = cardPlacement(
      { left: 100, top: 380 },
      { width: 300, height: 400 },
      { width: 224, height: 220 },
    );
    expect(placed.top).toBe(172);
    // A card taller than its pane keeps its head in view.
    expect(
      cardPlacement({ left: 100, top: 40 }, { width: 300, height: 120 }, { width: 224, height: 220 }).top,
    ).toBe(8);
  });

  // spec-view-27: the camera is bounded by the fitted frame, never by
  // how far the layout reaches.
  test("the camera keeps half its view over the fitted frame", () => {
    const frame = { width: 400, height: 300 };
    // At the fit the bound is half the frame each way.
    const far = boundCamera(zoomIdentity.translate(900, -900), frame);
    expect([far.x, far.y]).toEqual([200, -150]);
    const inside = zoomIdentity.translate(120, -60);
    expect(boundCamera(inside, frame)).toBe(inside);
    // Zoomed in, the view is smaller and still reaches the frame's
    // far edge, keeping half of itself over it.
    const zoomed = boundCamera(zoomIdentity.translate(-5000, 0).scale(2), frame);
    expect(zoomed.x).toBe(200 - 800);
    const view = { x0: -zoomed.x / 2, x1: (400 - zoomed.x) / 2 };
    expect(Math.min(400, view.x1) - Math.max(0, view.x0)).toBe((view.x1 - view.x0) / 2);
  });

  // spec-view-43: the reveal clears the panel by the least move.
  test("a node under the panel moves below it, or left where that is shorter", () => {
    const view = { x0: 0, y0: 0, x1: 400, y1: 440 };
    const panel = { x0: 192, y0: 8, x1: 392, y1: 205 };
    // In the top-right corner, under the panel: down past it.
    expect(revealShift({ x0: 300, y0: 20, x1: 380, y1: 120 }, view, panel, 5)).toEqual({
      dx: 0,
      dy: 190,
    });
    // At the panel's left edge, stepping left is the shorter way.
    expect(revealShift({ x0: 180, y0: 100, x1: 230, y1: 150 }, view, panel, 5)).toEqual({
      dx: -43,
      dy: 0,
    });
    // Already clear: no move.
    expect(revealShift({ x0: 20, y0: 300, x1: 100, y1: 380 }, view, panel, 5)).toBeNull();
    // A neighbor below the view: of the moves clearing the panel, the
    // one keeping the neighbor in view wins — left, not down.
    expect(
      revealShift({ x0: 300, y0: 20, x1: 380, y1: 120 }, view, panel, 5, {
        x0: 200, y0: 20, x1: 380, y1: 400,
      }),
    ).toEqual({ dx: -193, dy: 0 });
    // A selection already clear still pans the least that brings a
    // neighbor past the view's edge in; with the reach in view, no move.
    expect(
      revealShift({ x0: 200, y0: 250, x1: 240, y1: 300 }, { x0: 0, y0: 0, x1: 400, y1: 400 }, panel, 5, {
        x0: 150, y0: 250, x1: 420, y1: 300,
      }),
    ).toEqual({ dx: -25, dy: 0 });
    expect(
      revealShift({ x0: 200, y0: 250, x1: 240, y1: 300 }, { x0: 0, y0: 0, x1: 400, y1: 400 }, panel, 5, {
        x0: 150, y0: 250, x1: 380, y1: 300,
      }),
    ).toBeNull();
    // No pan keeps the reach in view: the selection's own move stands.
    expect(
      revealShift({ x0: 300, y0: 20, x1: 380, y1: 120 }, view, panel, 5, {
        x0: 150, y0: 20, x1: 380, y1: 1000,
      }),
    ).toEqual({ dx: 0, dy: 190 });
    // Outside the view with no panel: the least move into it.
    expect(revealShift({ x0: -50, y0: 100, x1: 30, y1: 150 }, view, null, 5)).toEqual({
      dx: 55,
      dy: 0,
    });
  });

  // spec-view-66: a tree whose every pair totals one falls back to
  // each package's heaviest pair.
  test("the default threshold keeps within 1.5 pairs a package", () => {
    const names = ["a", "b", "c", "d", "e"];
    const files = names.map((name) => ({
      path: `specs/packages/${name}.md`,
      key: name,
      dir: "",
      basename: name,
      title: name,
      intent: "",
      notices: [],
      items: [
        {
          id: `${name}-1`,
          group: "external" as const,
          section: "External Behavior",
          firstLine: "",
          text: "",
          cites: names.filter((other) => other > name).map((other) => `${other}-1`),
        },
      ],
    }));
    const model = buildGraphModel(files, (text) => text.length * 6.4);
    expect(model.pairs).toHaveLength(10);
    expect(model.maxTotal).toBe(1);
    // Ten pairs exceed 7.5 at the first stop, so the last stop holds.
    expect(model.defaultThreshold).toBe(2);
    const floor = model.pairs.filter((pair) => pair.backbone);
    expect(floor.length).toBeLessThanOrEqual(names.length);
    // Ties go to the partner first by name: e's heaviest is a–e.
    expect(floor.some((pair) => pair.a === "a" && pair.b === "e")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// spec-view-53: the whole-file editor (DR-043)
// ---------------------------------------------------------------------------

describe("spec-view-53: the editor", () => {
  const AUTH_PATH = "packages/identity/auth.md";
  const DR_PATH = "decisions/011-project-workspace.md";
  const AUTH_TEXT =
    "# auth: GitHub Login\n\n## External Behavior\n\n### Sign-In\n\n#### AUTH-2\n\nThe form shall validate credentials.\n\n#### auth-1\n\nThe app shall render a sign-in form.\n";
  const DR_TEXT = "# DR-011: Project workspace\n\n## Status\n\nAccepted\n";

  /** Reads serving text with tokens (spec-view-16), by path. */
  const reads = () =>
    vi.fn(async (path: string) =>
      path === AUTH_PATH
        ? { markdown: AUTH_TEXT, version: "v-auth" }
        : { markdown: DR_TEXT, version: "v-dr" },
    );
  const conflict = () =>
    Object.assign(new Error("changed on disk"), { code: "conflict" });

  const field = () =>
    screen.getByRole("textbox", { name: /^Edit / }) as HTMLTextAreaElement;

  async function openRecordEditor() {
    fireEvent.click(screen.getByTestId("records-decisions"));
    fireEvent.click(screen.getByTestId("record-DR-011"));
    await screen.findByText("Accepted");
    fireEvent.click(screen.getByTestId("reader-edit"));
    return screen.getByTestId("spec-editor");
  }

  test("spec-view-64: record and preview hide comments while editing and saving preserve them", async () => {
    const onReadRecord = vi.fn(async () => ({ markdown: COMMENT_SPEC, version: "v-comments" }));
    const onWriteSpec = vi.fn(async () => ({ version: "v-edited" }));
    render(<Harness onReadRecord={onReadRecord} onWriteSpec={onWriteSpec} />);
    fireEvent.click(screen.getByTestId("records-meta"));
    await screen.findByText("Readable specification");
    const checkRendering = (pane: HTMLElement) => {
      expect(pane.textContent).not.toContain("SPDX-License-Identifier");
      expect(pane.textContent).not.toContain("hidden-source-pin");
      expect(pane.textContent).not.toContain("hidden-inline-comment");
      expect(pane.textContent).not.toContain("hidden-multiline-comment");
      expect(pane.textContent).not.toContain("hidden-leading-comment");
      expect(pane.textContent).not.toContain("hidden-wrapped-comment");
      expect(pane.textContent).toContain("Visible trailing text.");
      expect(pane.textContent).toContain("Visible wrapped text");
      expect(pane.textContent).toContain("<!-- visible-inline-example -->");
      expect(pane.textContent).toContain("<!-- visible-block-example -->");
      expect(pane.textContent).toContain('<span data-raw-comment-test="unsafe">');
      expect(pane.querySelector("[data-raw-comment-test]")).toBeNull();
    };
    checkRendering(screen.getByTestId("record-reader"));
    fireEvent.click(screen.getByTestId("reader-edit"));
    expect(field().value).toBe(COMMENT_SPEC);
    const edited = COMMENT_SPEC.replace("Visible before", "Revised before");
    fireEvent.change(field(), { target: { value: edited } });
    fireEvent.click(screen.getByTestId("editor-preview"));
    checkRendering(screen.getByTestId("editor-preview-pane"));
    fireEvent.click(screen.getByTestId("editor-save"));
    expect(onWriteSpec).toHaveBeenCalledWith("meta.md", edited, "v-comments");
    checkRendering(await screen.findByTestId("record-reader"));
  });

  test("no Edit control shows where the host wires no write", async () => {
    render(<Harness onReadRecord={reads()} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(screen.queryByTestId(`file-edit-${AUTH}`)).toBeNull();
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-2"));
    expect(screen.queryByTestId("item-edit-AUTH-2")).toBeNull();
    fireEvent.click(screen.getByTestId("records-decisions"));
    fireEvent.click(screen.getByTestId("record-DR-011"));
    await screen.findByText("Accepted");
    expect(screen.queryByTestId("reader-edit")).toBeNull();
  });

  test("the reader's Edit opens the record with Save disabled; a clean Cancel returns to the reader", async () => {
    const onWriteSpec = vi.fn();
    render(<Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    // The editor holds the whole text as read, labeled by its path,
    // and takes focus (spec-view-48).
    expect(field().value).toBe(DR_TEXT);
    expect(field().getAttribute("aria-label")).toBe(`Edit ${DR_PATH}`);
    expect(field().getAttribute("spellcheck")).toBe("false");
    expect(document.activeElement).toBe(field());
    expect(screen.getByTestId("spec-editor").textContent).toContain(DR_PATH);
    expect((screen.getByTestId("editor-save") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("editor-dirty")).toBeNull();
    expect(screen.getByTestId("editor-edit").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("editor-preview").getAttribute("aria-pressed")).toBe("false");
    // A clean draft closes at once (spec-view-49), back into the
    // reader with focus on Back.
    fireEvent.click(screen.getByTestId("editor-cancel"));
    expect(screen.queryByTestId("editor-confirm")).toBeNull();
    expect(screen.getByTestId("record-reader")).toBeTruthy();
    expect(screen.getByText("Accepted")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByTestId("reader-back"));
    expect(onWriteSpec).not.toHaveBeenCalled();
  });

  test("an expanded package's Edit opens its file; an item's Edit lands the caret on its heading", async () => {
    const onReadRecord = reads();
    render(<Harness onReadRecord={onReadRecord} onWriteSpec={vi.fn()} />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`file-edit-${AUTH}`));
    await screen.findByTestId("spec-editor");
    expect(onReadRecord).toHaveBeenCalledWith(AUTH_PATH);
    expect(field().value).toBe(AUTH_TEXT);
    expect(liveText()).toBe(`Editing ${AUTH_PATH}`);
    // Cancel returns to the outline, focus on the package's Edit.
    fireEvent.click(screen.getByTestId("editor-cancel"));
    expect(screen.queryByTestId("spec-editor")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId(`file-edit-${AUTH}`));

    // From an item: the caret sits at the start of the item's heading
    // line — matched case-insensitively, as the file spells it.
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-1"));
    fireEvent.click(screen.getByTestId("item-edit-AUTH-1"));
    await screen.findByTestId("spec-editor");
    const lines = AUTH_TEXT.split("\n");
    const headingLine = lines.indexOf("#### auth-1");
    const offset = lines
      .slice(0, headingLine)
      .reduce((sum, line) => sum + line.length + 1, 0);
    expect(field().selectionStart).toBe(offset);
    expect(field().value.slice(offset).split("\n")[0]).toBe("#### auth-1");
  });

  test("Preview renders the draft with links inert; Save writes under the token and closes into the reader", async () => {
    const onWriteSpec = vi.fn(async () => ({ version: "v-dr-2" }));
    const onRefresh = vi.fn();
    render(
      <Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} onRefresh={onRefresh} />,
    );
    await openRecordEditor();
    const edited = DR_TEXT.replace(
      "Accepted",
      "Accepted, see [DR-001](001-scaffold.md) and [AUTH-1](../packages/identity/auth.md#auth-1)",
    );
    fireEvent.change(field(), { target: { value: edited } });
    // The unsaved mark and an enabled Save (spec-view-48).
    expect(screen.getByTestId("editor-dirty")).toBeTruthy();
    expect((screen.getByTestId("editor-save") as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTestId("editor-preview"));
    expect(screen.getByTestId("editor-preview").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("textbox", { name: /^Edit / })).toBeNull();
    const pane = screen.getByTestId("editor-preview-pane");
    expect(pane.textContent).toContain("Accepted, see DR-001 and AUTH-1");
    // Links render but never navigate or jump: the click is cancelled
    // and the view stays in the editor.
    const link = within(pane).getByRole("link", { name: "AUTH-1" });
    expect(fireEvent.click(link)).toBe(false);
    expect(screen.getByTestId("spec-editor")).toBeTruthy();

    fireEvent.click(screen.getByTestId("editor-save"));
    // The write carries the read's token (spec-view-50, spec-view-47).
    expect(onWriteSpec).toHaveBeenCalledWith(DR_PATH, edited, "v-dr");
    const reader = await screen.findByTestId("record-reader");
    expect(reader.textContent).toContain("Accepted, see DR-001 and AUTH-1");
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(liveText()).toBe(`Saved ${DR_PATH}`);
  });

  test("Cmd/Ctrl+S saves and Escape asks first on a changed draft", async () => {
    const onWriteSpec = vi.fn(async () => ({ version: "v-dr-2" }));
    render(<Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    fireEvent.change(field(), { target: { value: `${DR_TEXT}\nMore.\n` } });
    // Escape: the confirm's safe default keeps the draft (spec-view-49).
    fireEvent.keyDown(field(), { key: "Escape" });
    const confirm = screen.getByTestId("editor-confirm");
    expect(confirm.textContent).toContain("Discard unsaved changes?");
    expect(document.activeElement).toBe(within(confirm).getByText("Keep"));
    fireEvent.click(within(confirm).getByText("Keep"));
    expect(screen.queryByTestId("editor-confirm")).toBeNull();
    expect(field().value).toBe(`${DR_TEXT}\nMore.\n`);
    // Cmd+S writes the draft under the token.
    fireEvent.keyDown(field(), { key: "s", metaKey: true });
    expect(onWriteSpec).toHaveBeenCalledWith(DR_PATH, `${DR_TEXT}\nMore.\n`, "v-dr");
    await screen.findByTestId("record-reader");
  });

  test("Discard closes a changed draft; Ctrl+S on a clean draft writes nothing", async () => {
    const onWriteSpec = vi.fn(async () => ({ version: "v-dr-2" }));
    render(<Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    fireEvent.keyDown(field(), { key: "s", ctrlKey: true });
    expect(onWriteSpec).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: "# DR-011: Changed\n" } });
    fireEvent.click(screen.getByTestId("editor-cancel"));
    fireEvent.click(within(screen.getByTestId("editor-confirm")).getByText("Discard"));
    // Back in the reader, the text as read stands.
    const reader = screen.getByTestId("record-reader");
    expect(reader.textContent).toContain("Accepted");
    expect(reader.textContent).not.toContain("Changed");
    expect(onWriteSpec).not.toHaveBeenCalled();
  });

  test("a conflict keeps the draft: Overwrite writes without a token", async () => {
    const onWriteSpec = vi
      .fn<(path: string, content: string, baseVersion?: string) => Promise<{ version: string }>>()
      .mockRejectedValueOnce(conflict())
      .mockResolvedValueOnce({ version: "v-dr-3" });
    render(<Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    const edited = `${DR_TEXT}\nMine.\n`;
    fireEvent.change(field(), { target: { value: edited } });
    fireEvent.click(screen.getByTestId("editor-save"));
    const strip = await screen.findByTestId("editor-conflict");
    expect(strip.textContent).toContain("This file changed on disk since you opened it");
    expect(field().value).toBe(edited);
    fireEvent.click(screen.getByTestId("editor-overwrite"));
    expect(onWriteSpec).toHaveBeenLastCalledWith(DR_PATH, edited, undefined);
    const reader = await screen.findByTestId("record-reader");
    expect(reader.textContent).toContain("Mine.");
  });

  test("a conflict's Reload asks first, then replaces the draft with the file as it is", async () => {
    const onReadRecord = vi
      .fn<(path: string) => Promise<{ markdown: string; version: string }>>()
      // The list's map.md read comes first (spec-view-7).
      .mockResolvedValueOnce({ markdown: "", version: "v-map" })
      .mockResolvedValueOnce({ markdown: DR_TEXT, version: "v-dr" })
      .mockResolvedValueOnce({ markdown: `${DR_TEXT}\nTheirs.\n`, version: "v-dr-2" });
    const onWriteSpec = vi.fn(async () => {
      throw conflict();
    });
    render(<Harness onReadRecord={onReadRecord} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    fireEvent.change(field(), { target: { value: `${DR_TEXT}\nMine.\n` } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await screen.findByTestId("editor-conflict");
    fireEvent.click(screen.getByTestId("editor-reload"));
    const confirm = screen.getByTestId("editor-confirm");
    expect(confirm.textContent).toContain("Reload from disk");
    fireEvent.click(within(confirm).getByText("Reload"));
    await waitFor(() => expect(field().value).toBe(`${DR_TEXT}\nTheirs.\n`));
    expect(onReadRecord).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId("editor-conflict")).toBeNull();
    expect(screen.queryByTestId("editor-dirty")).toBeNull();
    // The next save carries the reloaded token.
    fireEvent.change(field(), { target: { value: `${DR_TEXT}\nTheirs. Mine.\n` } });
    fireEvent.click(screen.getByTestId("editor-save"));
    expect(onWriteSpec).toHaveBeenLastCalledWith(DR_PATH, `${DR_TEXT}\nTheirs. Mine.\n`, "v-dr-2");
  });

  test("any other failure keeps the draft with a retry", async () => {
    const onWriteSpec = vi
      .fn<(path: string, content: string, baseVersion?: string) => Promise<{ version: string }>>()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValueOnce({ version: "v-dr-2" });
    render(<Harness onReadRecord={reads()} onWriteSpec={onWriteSpec} />);
    await openRecordEditor();
    fireEvent.change(field(), { target: { value: `${DR_TEXT}\nMore.\n` } });
    fireEvent.click(screen.getByTestId("editor-save"));
    const strip = await screen.findByTestId("editor-error");
    expect(strip.textContent).toContain("disk full");
    expect(field().value).toBe(`${DR_TEXT}\nMore.\n`);
    fireEvent.click(within(strip).getByText("Retry"));
    await screen.findByTestId("record-reader");
    expect(onWriteSpec).toHaveBeenCalledTimes(2);
  });

  test("a remount restores the draft from the lifted view state, still unsaved", async () => {
    function Lifted() {
      const [viewState, setViewState] = useState<SpecViewState>(initialSpecViewState);
      const [shown, setShown] = useState(true);
      return (
        <>
          {shown ? (
            <SpecView
              tree={TREE}
              onRefresh={() => {}}
              onReadRecord={reads()}
              onWriteSpec={vi.fn()}
              viewState={viewState}
              onViewState={setViewState}
            />
          ) : null}
          <button type="button" onClick={() => setShown((s) => !s)}>
            toggle
          </button>
          <span data-testid="dirty">{String(editorDirty(viewState))}</span>
        </>
      );
    }
    render(<Lifted />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`file-edit-${AUTH}`));
    await screen.findByTestId("spec-editor");
    fireEvent.change(field(), { target: { value: `${AUTH_TEXT}\nDraft.\n` } });
    fireEvent.click(screen.getByTestId("editor-preview"));
    expect(screen.getByTestId("dirty").textContent).toBe("true");
    fireEvent.click(screen.getByText("toggle"));
    expect(screen.queryByTestId("spec-editor")).toBeNull();
    fireEvent.click(screen.getByText("toggle"));
    // Back as it was: the draft, the mode, and the unsaved mark
    // (spec-view-51).
    expect(screen.getByTestId("spec-editor")).toBeTruthy();
    expect(screen.getByTestId("editor-preview").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("editor-preview-pane").textContent).toContain("Draft.");
    expect(screen.getByTestId("editor-dirty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-edit"));
    expect(field().value).toBe(`${AUTH_TEXT}\nDraft.\n`);
  });

  test("spec-view-67: a placed spec offers no Edit, its provenance in the control's place", async () => {
    const TOOLS_PATH = "packages/tools.md";
    const tools = (placed?: { name: string; version: string }): SpecTreeState => ({
      ...TREE,
      files: [
        ...TREE.files,
        {
          path: `specs/${TOOLS_PATH}`,
          key: "tools",
          dir: "",
          basename: "tools",
          title: "Tools",
          intent: "What the tools do.",
          notices: [],
          items: [
            {
              id: "tools-1",
              group: "external",
              section: "External Behavior",
              firstLine: "The tool shall run.",
              text: "The tool shall run.",
              cites: [],
            },
          ],
          ...(placed ? { placed } : {}),
        },
      ],
    });
    const placedTree = tools({ name: "acme/tools", version: "1.2.0" });
    // A read held open, so the tree can mark the file placed while
    // its fetch is out.
    let release: (served: { markdown: string; version: string }) => void = () => {};
    const onReadRecord = vi.fn((path: string) =>
      path === TOOLS_PATH
        ? new Promise<{ markdown: string; version: string }>((resolve) => {
            release = resolve;
          })
        : Promise.resolve({ markdown: AUTH_TEXT, version: "v-auth" }),
    );
    const onWriteSpec = vi.fn();
    const { rerender } = render(
      <Harness tree={tools()} onReadRecord={onReadRecord} onWriteSpec={onWriteSpec} />,
    );

    // Unmarked, its Edit fetches the file; marked placed by a re-read
    // before the fetch lands, it opens no editor (spec-view-48).
    fireEvent.click(screen.getByTestId("file-toggle-tools"));
    fireEvent.click(screen.getByTestId("file-edit-tools"));
    expect(onReadRecord).toHaveBeenCalledWith(TOOLS_PATH);
    rerender(
      <Harness tree={placedTree} onReadRecord={onReadRecord} onWriteSpec={onWriteSpec} />,
    );
    await act(async () => {
      release({ markdown: "# tools: Tools\n", version: "v-tools" });
    });
    expect(screen.queryByTestId("spec-editor")).toBeNull();

    // The phrase stands where the package's Edit control stood, its
    // tooltip on its title and as its description (spec-view-2).
    const phrase = screen.getByTestId("file-placed-tools");
    const tooltip = "Written by Spex from acme/tools 1.2.0 — an edit makes it yours";
    expect(phrase.textContent).toBe("From acme/tools 1.2.0 · placed by Spex");
    expect(phrase.getAttribute("title")).toBe(tooltip);
    expect(
      document.getElementById(phrase.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe(tooltip);
    // The expand-all control stays the head's one control.
    expect(
      within(screen.getByTestId("items-head-tools"))
        .getAllByRole("button")
        .map((button) => button.getAttribute("data-testid")),
    ).toEqual(["expand-all-tools"]);
    expect(screen.queryByTestId("file-edit-tools")).toBeNull();
    // Its items offer none either (spec-view-3).
    fireEvent.click(screen.getByTestId("item-toggle-tools-1"));
    expect(screen.getByTestId("item-toggle-tools-1").getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByTestId("item-edit-tools-1")).toBeNull();

    // An unmarked sibling keeps its controls, and its editor opens.
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    expect(screen.queryByTestId(`file-placed-${AUTH}`)).toBeNull();
    fireEvent.click(screen.getByTestId("item-toggle-AUTH-1"));
    expect(screen.getByTestId("item-edit-AUTH-1")).toBeTruthy();
    fireEvent.click(screen.getByTestId(`file-edit-${AUTH}`));
    await screen.findByTestId("spec-editor");
    expect(field().value).toBe(AUTH_TEXT);
    expect(onWriteSpec).not.toHaveBeenCalled();
  });

  test("a record requested while a draft stands opens beneath it, discarding nothing", async () => {
    function Requested() {
      const [viewState, setViewState] = useState<SpecViewState>(initialSpecViewState);
      const [path, setPath] = useState<string>();
      return (
        <>
          <SpecView
            tree={TREE}
            onRefresh={() => {}}
            onReadRecord={reads()}
            onWriteSpec={vi.fn()}
            viewState={viewState}
            onViewState={setViewState}
            openRecordPath={path}
            onRecordOpened={() => setPath(undefined)}
          />
          <button type="button" onClick={() => setPath(DR_PATH)}>
            request
          </button>
        </>
      );
    }
    render(<Requested />);
    fireEvent.click(screen.getByTestId(`file-toggle-${AUTH}`));
    fireEvent.click(screen.getByTestId(`file-edit-${AUTH}`));
    await screen.findByTestId("spec-editor");
    fireEvent.change(field(), { target: { value: `${AUTH_TEXT}\nDraft.\n` } });
    fireEvent.click(screen.getByText("request"));
    expect(screen.getByTestId("spec-editor")).toBeTruthy();
    expect(field().value).toBe(`${AUTH_TEXT}\nDraft.\n`);
    // Once the draft is discarded, the requested record is there.
    fireEvent.click(screen.getByTestId("editor-cancel"));
    fireEvent.click(within(screen.getByTestId("editor-confirm")).getByText("Discard"));
    // The reader mounts before its read resolves: wait for the words.
    const reader = await screen.findByTestId("record-reader");
    await within(reader).findByText(/Accepted/);
  });
});

// Guards in the spec view (spec-view-68 to spec-view-73), verified per
// spec-view-77: a rule with an approved guard (door), a rule with two
// guards of which one is changed since approval (lock), a guard not
// approved and a guard with a problem and no rule (gate), and a
// package with no guard (plain).
describe("spec-view-77: guards in the spec view", () => {
  const specItem = (
    id: string,
    group: "external" | "test",
    firstLine: string,
    cites: string[] = [],
  ): SpecTreeState["files"][number]["items"][number] => ({
    id,
    group,
    section: group === "test" ? "Verification" : "External Behavior",
    firstLine,
    text: cites.length
      ? `${firstLine} ${cites.map((cite) => `[[${cite}](#${cite})]`).join(" ")}`
      : firstLine,
    cites,
  });
  const pkg = (
    key: string,
    items: SpecTreeState["files"][number]["items"],
  ): SpecTreeState["files"][number] => ({
    path: `specs/packages/${key}.md`,
    key,
    dir: "",
    basename: key,
    title: key,
    intent: `The ${key} package.`,
    notices: [],
    items,
  });
  const at = (id: string, file: string, line: number) => ({
    id,
    path: `specs/packages/${file}.md`,
    line,
  });
  type Guard = NonNullable<SpecTreeState["guards"]>[number];
  const guard = (partial: Partial<Guard> & { name: string }): Guard => ({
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
  const VERSIONS = { spex: "7.0.0", tlc: "2.19", proofs: "1.6.0" };
  const take = (who: string, effect: Record<string, unknown> = {}) => ({
    event: "take",
    params: { who },
    effect: effect as Record<string, never>,
  });

  const GUARDED: SpecTreeState = {
    present: true,
    legacy: false,
    readAt: Date.now(),
    notices: [],
    decisions: [],
    intents: [],
    files: [
      pkg("door", [
        specItem("door-1", "external", "The door shall stay shut while locked."),
        specItem("door-2", "test", "The door's guard.", ["door-1"]),
      ]),
      pkg("lock", [
        specItem("lock-1", "external", "The lock shall be free at first."),
        specItem("lock-4", "external", "The lock shall pass to the first waiting user."),
        specItem("lock-10", "test", "The lock's first guard.", ["lock-4"]),
        specItem("lock-11", "test", "The lock's second guard.", ["lock-4"]),
      ]),
      pkg("gate", [
        specItem("gate-1", "external", "The gate shall open for a key."),
        specItem("gate-2", "test", "The gate's guard.", ["gate-1"]),
        specItem("gate-3", "test", "A guard whose binding is gone."),
      ]),
      pkg("plain", [specItem("plain-1", "external", "Nothing guards this.")]),
    ],
    guards: [
      guard({
        name: "door-2",
        item: at("door-2", "door", 12),
        rule: at("door-1", "door", 8),
        cases: [
          { kind: "permitted", label: "shut", words: "it stays shut", steps: [] },
        ],
        checked: { model: "same", code: "same", faults: "same", versions: VERSIONS, unreadable: null },
      }),
      guard({
        name: "lock-10",
        item: at("lock-10", "lock", 20),
        rule: at("lock-4", "lock", 12),
        cases: [
          { kind: "permitted", label: "passes", words: "it passes", steps: [] },
          { kind: "forbidden", label: "stays", words: "it stays", steps: [] },
        ],
        checked: { model: "same", code: "changed", faults: "changed", versions: VERSIONS, unreadable: null },
      }),
      guard({
        name: "lock-11",
        item: at("lock-11", "lock", 30),
        rule: at("lock-4", "lock", 12),
        cited: [at("lock-1", "lock", 8), { id: "meta-6", path: "specs/meta.md", line: 7 }],
        cases: [
          {
            kind: "permitted",
            label: "a second taker waits",
            words: "ann takes, bob takes",
            steps: [
              take("ann", { granted: true }),
              {
                event: "take",
                params: { who: "bob", note: null },
                effect: { granted: false, waiting: ["bob", "cy"] },
              },
              { event: "leave", params: {}, effect: {} },
            ],
          },
          {
            kind: "forbidden",
            label: "a second taker gets the lock",
            words: "the lock is granted twice",
            steps: null,
          },
        ],
        binding: {
          name: "lock",
          path: "guards/bindings/lock",
          files: ["binding.mjs", "binding.yaml", "review.md"],
        },
        translations: [
          {
            name: "a",
            path: "guards/lock-11/translations/a.tla",
            proof: "guards/lock-11/translations/a_proofs.tla",
          },
          { name: "b", path: "guards/lock-11/translations/b.tla", proof: null },
        ],
        faults: [{ name: "grants-twice", path: "guards/lock-11/faults/grants-twice.patch" }],
        approval: {
          state: "changed",
          changed: ["item lock-4"],
          added: ["item meta-6"],
          gone: ["item lock-2"],
        },
      }),
      guard({
        name: "gate-2",
        item: at("gate-2", "gate", 14),
        rule: at("gate-1", "gate", 8),
        approval: { state: "none", changed: [], added: [], gone: [] },
        checked: { model: "changed", code: "same", faults: "changed", versions: VERSIONS, unreadable: null },
      }),
      guard({
        name: "gate-3",
        item: at("gate-3", "gate", 18),
        approval: { state: "unknown", changed: [], added: [], gone: [] },
        checked: { model: "unknown", code: "unknown", faults: "unknown", versions: null, unreadable: null },
        problems: ["guards/bindings/nowhere: no such binding"],
      }),
    ],
  };

  const A_TLA = "---- MODULE a ----\n\tVARIABLE holder\n  Init == holder = \"none\"\n====\n";

  const open = (...keys: string[]) => {
    for (const key of keys) fireEvent.click(screen.getByTestId(`file-toggle-${key}`));
  };
  const expandItem = (id: string) =>
    fireEvent.click(screen.getByTestId(`item-toggle-${id}`));

  /** The text from each point of the reader's text `run` scrolls to, on. */
  const landings = async (run: (scrolled: string[]) => Promise<void>): Promise<string[]> => {
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      if (this.closest('[data-testid="guard-file-text"]')) scrolled.push(this.textContent ?? "");
    };
    try {
      await run(scrolled);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
    return scrolled;
  };

  test("each rule and guard item carries the chip of its standing; an unguarded row none", () => {
    // Even with a broken binding the library can have read the rule.
    const guards = GUARDED.guards!.map((entry) =>
      entry.name === "gate-3" ? { ...entry, rule: at("lock-1", "lock", 8) } : entry,
    );
    render(<Harness tree={{ ...GUARDED, guards }} />);
    open("door", "lock", "gate", "plain");
    const expectations: [string, string, string, string, string][] = [
      // The word and tone report the approval; the name adds the
      // check after the standing, none where it is not shown.
      ["door-1", "approved", "Guarded", "Guarded by door-2 — approved, checked. Go to door-2", "text-neutral-800"],
      ["door-2", "approved", "Guard", "Guard of door-1 — approved, checked. Go to door-1", "text-neutral-800"],
      // The worse of its two guards (spec-view-68).
      [
        "lock-4",
        "changed",
        "Guard changed",
        "Guarded by lock-10 — approved, code changed since check, lock-11 — changed since approval, not checked. Choose a guard",
        "text-amber-700",
      ],
      ["lock-10", "approved", "Guard", "Guard of lock-4 — approved, code changed since check. Go to lock-4", "text-neutral-800"],
      ["lock-11", "changed", "Guard changed", "Guard of lock-4 — changed since approval, not checked. Go to lock-4", "text-amber-700"],
      ["gate-1", "none", "Not approved", "Guarded by gate-2 — not approved, model changed since check. Go to gate-2", "text-amber-700"],
      ["gate-2", "none", "Not approved", "Guard of gate-1 — not approved, model changed since check. Go to gate-1", "text-amber-700"],
      ["lock-1", "broken", "Guard broken", "Guarded by gate-3 — cannot be read. Go to gate-3", "text-red-700"],
      ["gate-3", "broken", "Guard broken", "Guard of lock-1 — cannot be read. Go to lock-1", "text-red-700"],
    ];
    for (const [id, standing, word, name, tone] of expectations) {
      const chip = screen.getByTestId(`guard-chip-${id}`);
      expect(chip.tagName).toBe("BUTTON");
      expect(chip.getAttribute("data-standing")).toBe(standing);
      expect(chip.textContent).toBe(word);
      expect(chip.getAttribute("aria-label")).toBe(name);
      expect(chip.getAttribute("title")).toBe(name);
      expect(chip.className).toContain(tone);
      // The glyph leads; below 28rem the word yields and the glyph stays.
      expect(chip.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      const rule = name.startsWith("Guarded by");
      expect(chip.firstElementChild?.classList.contains("fill-current")).toBe(!rule);
      if (rule) expect(chip.firstElementChild?.getAttribute("fill")).toBe("none");
      expect(screen.getByTestId(`guard-chip-word-${id}`).className).toContain("hidden @md:inline");
      // After the item's first line.
      expect(before(screen.getByTestId(`item-toggle-${id}`), chip)).toBe(true);
    }
    expect(screen.queryByTestId("guard-chip-plain-1")).toBeNull();
  });

  const expanded = (id: string) => screen.getByTestId(`item-toggle-${id}`).getAttribute("aria-expanded");

  function checkJumpAndReturn(from: string, to: string, sourceOpen: boolean) {
    expect(document.activeElement).toBe(screen.getByTestId(`item-${to}`));
    expect(expanded(to)).toBe("true");
    expect(expanded(from)).toBe(String(sourceOpen));
    fireEvent.click(screen.getByRole("button", { name: `back to ${from}` }));
    expect(document.activeElement).toBe(screen.getByTestId(`item-${from}`));
    expect(expanded(from)).toBe(String(sourceOpen));
    expect(screen.queryByTestId("jump-back")).toBeNull();
  }

  test("a chip jumps to the other item even through a filter, leaving its own row as it was", () => {
    render(<Harness tree={GUARDED} />);
    open("door");
    fireEvent.click(screen.getByTestId("filter-test"));
    expect(screen.queryByTestId("item-door-2")).toBeNull();
    fireEvent.click(screen.getByTestId("guard-chip-door-1"));
    expect(within(screen.getByTestId("item-door-2")).getByText("shown despite filter")).toBeTruthy();
    checkJumpAndReturn("door-1", "door-2", false);
    fireEvent.click(screen.getByTestId("filter-test"));
    fireEvent.click(screen.getByTestId("guard-chip-door-2"));
    checkJumpAndReturn("door-2", "door-1", true);
  });

  test("missing partners remain named but only partners in the tree offer a jump", () => {
    const missing = ["door-2", "gate-1", "lock-11"];
    const files = GUARDED.files.map((file) => ({
      ...file,
      items: file.items.filter((item) => !missing.includes(item.id)),
    }));
    render(<Harness tree={{ ...GUARDED, files }} />);
    open("door", "gate", "lock");
    for (const [id, word, name] of [
      ["door-1", "Guarded", "Guarded by door-2 — approved, checked"],
      ["gate-2", "Not approved", "Guard of gate-1 — not approved, model changed since check"],
      ["gate-3", "Guard broken", "Guard, no rule read — cannot be read"],
    ] as const) {
      const mark = screen.getByRole("img", { name });
      expect(mark).toBe(screen.getByTestId(`guard-chip-${id}`));
      expect(mark.title).toBe(name);
      expect(mark.textContent).toBe(word);
      expect(mark.tabIndex).toBe(-1);
      fireEvent.click(mark);
      expect(expanded(id)).toBe("false");
    }
    const name = "Guarded by lock-10 — approved, code changed since check, lock-11 — changed since approval, not checked. Go to lock-10";
    const chip = screen.getByRole("button", { name });
    expect(chip.title).toBe(name);
    expect(chip.textContent).toBe("Guard changed");
    fireEvent.click(chip);
    checkJumpAndReturn("lock-4", "lock-10", false);
    expandItem("lock-4");
    expect(screen.getByTestId("guard-entry-lock-11").textContent).toContain("lock-11");
    expect(screen.queryByTestId("guard-link-lock-4-guarded-by-lock-11")).toBeNull();
  });

  test("a rule offers its guards in order, with focus returning on Escape and one jump per choice", () => {
    const absent = guard({ name: "lock-12", item: at("lock-12", "lock", 40), rule: at("lock-4", "lock", 12) });
    render(<Harness tree={{ ...GUARDED, guards: [...GUARDED.guards!, absent] }} />);
    open("lock", "plain");
    const chip = screen.getByTestId("guard-chip-lock-4");
    const choices = () => within(screen.getByRole("menu")).getAllByRole("menuitem");
    fireEvent.click(chip);
    const items = choices();
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/lock-10.*approved.*code changed since check/),
      expect.stringMatching(/lock-11.*changed since approval.*not checked/),
    ]);
    expect(expanded("lock-4")).toBe("false");
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(chip);
    expect(screen.getByTestId("file-toggle-plain").getAttribute("aria-current")).toBe("true");
    fireEvent.click(chip);
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByTestId("jump-back")).toBeNull();
    for (const [index, id] of ["lock-10", "lock-11"].entries()) {
      fireEvent.click(chip);
      fireEvent.click(choices()[index]!);
      expect(screen.queryByRole("menu")).toBeNull();
      checkJumpAndReturn("lock-4", id, false);
      expect(screen.getByTestId("file-toggle-plain").getAttribute("aria-current")).toBe("true");
    }
  });

  test("returning while choosing a guard dismisses the menu and leaves focus at the origin", () => {
    render(<Harness tree={GUARDED} />);
    open("lock");
    fireEvent.click(screen.getByTestId("guard-chip-lock-10"));
    fireEvent.click(screen.getByTestId("guard-chip-lock-4"));
    fireEvent.keyDown(screen.getAllByRole("menuitem")[0]!, { key: "ArrowLeft", altKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("item-lock-10"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("the citation block holds guarded by and guards rows beside unchanged citations", () => {
    render(<Harness tree={GUARDED} />);
    open("lock", "gate");
    expandItem("lock-4");
    const guardedBy = screen.getByTestId("guarded-by-lock-4");
    expect(guardedBy.textContent).toContain("guarded by");
    const first = screen.getByTestId("guard-entry-lock-10");
    const second = screen.getByTestId("guard-entry-lock-11");
    expect(before(first, second)).toBe(true);
    expect(first.textContent).toContain("approved");
    expect(first.textContent).toContain("1 permitted · 1 forbidden");
    // The check after the standing, in its tone, before the counts.
    const firstCheck = screen.getByTestId("guard-entry-check-lock-10");
    expect(firstCheck.textContent).toBe("code changed since check");
    expect(firstCheck.className).toContain("text-amber-700");
    expect(first.textContent).toBe("lock-10approvedcode changed since check1 permitted · 1 forbidden");
    expect(screen.getByTestId("guard-entry-check-lock-11").textContent).toBe("not checked");
    expect(screen.getByTestId("guard-entry-check-lock-11").className).toContain("text-neutral-500");
    expect(second.textContent).toContain("changed since approval");
    expect(second.textContent).toContain("1 permitted · 1 forbidden");
    // The guard's link in the test group's colour.
    const link = screen.getByTestId("guard-link-lock-4-guarded-by-lock-11");
    expect(link.className).toContain("text-teal-700");
    // Citations unchanged: both guard items still cite the rule.
    expect(screen.getByTestId("inbound-lock-4").textContent).toContain("lock-10");
    expect(screen.getByTestId("inbound-lock-4").textContent).toContain("lock-11");
    // The rows stand in the citation block, after its citation rows.
    const block = screen.getByTestId("citations-lock-4");
    expect(within(block).getByTestId("guard-rows-lock-4")).toBeTruthy();
    expect(before(screen.getByTestId("inbound-lock-4"), guardedBy)).toBe(true);

    // The guard entry jumps to its guard item.
    fireEvent.click(link);
    expect(document.activeElement).toBe(screen.getByTestId("item-lock-11"));
    const guards = screen.getByTestId("guards-row-lock-11");
    expect(guards.textContent).toContain("guards");
    const rule = screen.getByTestId("guard-link-lock-11-guards-lock-4");
    expect(rule.className).toContain("text-sky-700");
    expect(screen.getByTestId("cites-lock-11").textContent).toContain("lock-4");
    fireEvent.click(rule);
    expect(document.activeElement).toBe(screen.getByTestId("item-lock-4"));

    // A guard reading no rule says so; its block stands though it
    // cites nothing.
    expandItem("gate-3");
    expect(screen.getByTestId("guards-row-gate-3").textContent).toContain("no rule read");
    expect(screen.queryByTestId("cites-gate-3")).toBeNull();
  });

  test("a guard item's block holds its approval, cases, model, proofs, binding and kept faults", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Harness tree={GUARDED} onReadGuardFile={async () => A_TLA} />);
    open("lock", "gate");
    expandItem("lock-11");
    const approval = screen.getByTestId("guard-approval-lock-11");
    expect(approval.textContent).toContain("approval");
    expect(approval.textContent).toContain("changed since approval");
    // The command, copied and acknowledged in words.
    expect(screen.getByTestId("guard-command-lock-11").textContent).toBe("spex approve lock-11");
    fireEvent.click(screen.getByTestId("guard-copy-lock-11"));
    await waitFor(() =>
      expect(screen.getByTestId("guard-copy-lock-11").textContent).toBe("Copied ✓"),
    );
    expect(writeText).toHaveBeenCalledWith("spex approve lock-11");

    // Cases closed at first; open, numbered steps with params and
    // effect, or no steps read.
    const firstCase = screen.getByTestId("guard-case-lock-11-0");
    expect(firstCase.getAttribute("aria-expanded")).toBe("false");
    expect(firstCase.textContent).toContain("permitted");
    expect(firstCase.textContent).toContain("a second taker waits");
    expect(screen.queryByTestId("guard-steps-lock-11-0")).toBeNull();
    fireEvent.click(firstCase);
    // The case's own words stand beside its steps.
    expect(screen.getByTestId("guard-words-lock-11-0").textContent).toBe("ann takes, bob takes");
    expect(firstCase.getAttribute("aria-expanded")).toBe("true");
    const steps = [...screen.getByTestId("guard-steps-lock-11-0").querySelectorAll("code")].map(
      (code) => code.textContent,
    );
    expect(steps).toEqual([
      "1. take who=ann -> granted=true",
      "2. take who=bob note=none -> granted=false waiting=[bob, cy]",
      "3. leave",
    ]);
    const secondCase = screen.getByTestId("guard-case-lock-11-1");
    expect(secondCase.textContent).toContain("forbidden");
    fireEvent.click(secondCase);
    expect(screen.getByTestId("guard-steps-lock-11-1").textContent).toBe("no steps read");

    // The file rows by their file names.
    expect(screen.getByTestId("guard-model-lock-11").textContent).toBe("modela.tlab.tla");
    expect(screen.getByTestId("guard-proofs-lock-11").textContent).toBe("proofsa_proofs.tla");
    expect(screen.getByTestId("guard-binding-lock-11").textContent).toBe(
      "bindinglockbinding.mjsbinding.yaml",
    );
    // The review note is listed once, under its own name.
    expect(screen.getByTestId("guard-review-lock-11").textContent).toBe("review notereview.md");
    // What a person approves reads before the command that approves it.
    const rows = ["approval", "check", "covers", "cases", "review", "commands", "model", "proofs", "binding", "faults"];
    expect(
      [...screen.getByTestId("guard-block-lock-11").children].slice(0, rows.length).map((row) => row.getAttribute("data-testid")),
    ).toEqual(rows.map((row) => `guard-${row}-lock-11`));
    expect(screen.getByTestId("guard-faults-lock-11").textContent).toBe(
      "kept faultsgrants-twice.patch",
    );

    // Not approved: the command, no inputs; a problem in its own words
    // as code, and no file rows where none hold a file.
    expandItem("gate-2");
    expect(screen.getByTestId("guard-approval-gate-2").textContent).toContain("not approved");
    expect(screen.getByTestId("guard-command-gate-2").textContent).toBe("spex approve gate-2");
    expandItem("gate-3");
    expect(screen.getByTestId("guard-approval-gate-3").textContent).toContain("cannot be read");
    const problem = screen.getByTestId("guard-problem-gate-3");
    expect(problem.tagName.toLowerCase()).toBe("code");
    expect(problem.textContent).toBe("guards/bindings/nowhere: no such binding");
    expect(screen.queryByTestId("guard-command-gate-3")).toBeNull();
    for (const row of ["cases", "review", "model", "proofs", "binding", "faults"]) {
      expect(screen.queryByTestId(`guard-${row}-gate-3`)).toBeNull();
    }
    // A rule carries no guard block.
    expandItem("lock-4");
    expect(screen.queryByTestId("guard-block-lock-4")).toBeNull();
  });

  test("a guard item's block holds the check record row after its approval, phrased by the record's parts", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    type Checked = Guard["checked"];
    const withCheck = (checked: Checked): SpecTreeState => ({
      ...GUARDED,
      guards: GUARDED.guards!.map((entry) => (entry.name === "door-2" ? { ...entry, checked } : entry)),
    });
    const part = (model: Checked["model"], code: Checked["code"], faults: Checked["faults"] = "none"): Checked => ({
      model,
      code,
      faults,
      versions: model === "same" || model === "changed" ? VERSIONS : null,
      unreadable: null,
    });
    // The phrase table (spec-view-79), as the row reads it.
    const matrix: [Checked, string, string][] = [
      [part("same", "same", "same"), "checked", "text-emerald-700"],
      [part("same", "same", "changed"), "kept faults changed since check", "text-amber-700"],
      [part("same", "same", "none"), "kept faults not checked", "text-amber-700"],
      [part("same", "changed"), "code changed since check", "text-amber-700"],
      [part("same", "none"), "model checked only", "text-amber-700"],
      [part("changed", "same"), "model changed since check", "text-amber-700"],
      [part("changed", "none"), "model changed since check", "text-amber-700"],
      [part("none", "none"), "not checked", "text-neutral-500"],
      [part("none", "same"), "model not checked", "text-amber-700"],
      [part("none", "changed"), "model not checked", "text-amber-700"],
    ];
    for (const [checked, phrase, tone] of matrix) {
      const { unmount } = render(<Harness tree={withCheck(checked)} />);
      open("door");
      expandItem("door-2");
      const row = screen.getByTestId("guard-check-door-2");
      expect(row.firstElementChild?.textContent).toBe("check record");
      // Directly after the approval row (spec-view-70).
      expect(screen.getByTestId("guard-approval-door-2").nextElementSibling).toBe(row);
      const said = screen.getByTestId("guard-check-phrase-door-2");
      expect(said.textContent, `${checked.model}/${checked.code}/${checked.faults}`).toBe(phrase);
      expect(said.className).toContain(tone);
      // The versions of the model part, where the record holds one.
      const versions = screen.queryByTestId("guard-check-versions-door-2");
      if (checked.versions) expect(versions?.textContent).toBe("Spex 7.0.0 · TLC 2.19 · proofs 1.6.0");
      else expect(versions).toBeNull();
      expect(versions?.className ?? "text-neutral-500").toContain("text-neutral-500");
      // Both `spex verify` commands stand whatever the record says: one
      // that matches does not say the latest run passed (spec-view-81).
      expect(screen.getByTestId("guard-verify-door-2").textContent).toBe("spex verify door-2");
      expect(screen.getByTestId("guard-verify-all-door-2").textContent).toBe("spex verify");
      expect(screen.getByTestId("guard-verify-door-2").tagName.toLowerCase()).toBe("code");
      expect(screen.queryByTestId("guard-command-door-2")).toBeNull();
      expect(screen.queryByTestId("guard-check-unreadable-door-2")).toBeNull();
      unmount();
    }

    // A record that cannot be read counts as none, with its cause as
    // code; the command copies and acknowledges in words.
    const { unmount } = render(
      <Harness tree={withCheck({ ...part("none", "none"), unreadable: "not readable as JSON" })} />,
    );
    open("door");
    expandItem("door-2");
    expect(screen.getByTestId("guard-check-phrase-door-2").textContent).toBe("not checked");
    const unreadable = screen.getByTestId("guard-check-unreadable-door-2");
    expect(unreadable.textContent).toBe("checked.json cannot be read:not readable as JSON");
    expect(unreadable.querySelector("code")?.textContent).toBe("not readable as JSON");
    fireEvent.click(screen.getByTestId("guard-verify-copy-door-2"));
    await waitFor(() =>
      expect(screen.getByTestId("guard-verify-copy-door-2").textContent).toBe("Copied ✓"),
    );
    expect(writeText).toHaveBeenCalledWith("spex verify door-2");
    unmount();

    // A guard not read whole shows no check: no row, nothing in its
    // `guarded by` entry.
    render(<Harness tree={withCheck(part("unknown", "unknown", "unknown"))} />);
    open("door", "gate");
    expandItem("door-2");
    expect(screen.getByTestId("guard-approval-door-2")).toBeTruthy();
    expect(screen.queryByTestId("guard-check-door-2")).toBeNull();
    expandItem("door-1");
    expect(screen.queryByTestId("guard-entry-check-door-2")).toBeNull();
    expect(screen.getByTestId("guard-chip-door-1").getAttribute("aria-label")).toBe("Guarded by door-2 — approved. Go to door-2");
    expandItem("gate-3");
    expect(screen.queryByTestId("guard-check-gate-3")).toBeNull();
  });

  test("the covers row lists what an approval covers, its marks, a preview of each text, and each source in the reader", async () => {
    const META = "# meta\n\n### meta-1\n\nFirst.\n\n### meta-6\n\nEach item <!-- kept --> is GEARS.\n";
    const onReadRecord = vi.fn(async () => META);
    const onReadGuardFile = vi.fn(async () => A_TLA);
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.textContent ?? "");
    };
    try {
      render(<Harness tree={GUARDED} onReadRecord={onReadRecord} onReadGuardFile={onReadGuardFile} />);
      open("lock", "door");
      expandItem("lock-11");
      const row = screen.getByTestId("guard-covers-lock-11");
      expect(row.textContent).toContain("An approval records these items' words alone, as their files hold them when it runs.");
      expect(row.textContent).toContain("Text opened here is a preview: the outline's reading, which can differ. The source is what the approval records.");
      const read = (id: string) => screen.getByTestId(`guard-covered-lock-11-${id}`).textContent;
      expect(read("lock-11")).toBe("guard itemlock-11source");
      expect(read("lock-4")).toBe("rulelock-4changedsource");
      expect(read("lock-1")).toBe("citedlock-1source");
      expect(read("meta-6")).toBe("citedmeta-6addedsource");
      expect(read("lock-2")).toBe("lock-2gone");

      // An item of the outline opens in place, as the outline reads it.
      const toggle = screen.getByRole("button", { name: "guard item lock-11" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(toggle);
      expect(screen.getByTestId("guard-covered-text-lock-11-lock-11").textContent).toBe(
        "The lock's second guard. [[lock-4](#lock-4)]",
      );
      // Each opens its source in the reader, at its heading; one the
      // outline lacks has that alone.
      expect(screen.queryByRole("button", { name: "cited meta-6" })).toBeNull();
      const link = screen.getByRole("button", { name: "source of meta-6" });
      expect(link).toBe(screen.getByTestId("guard-file-lock-11-meta-6-specs/meta.md"));
      fireEvent.click(link);
      await waitFor(() => expect(screen.getByTestId("guard-file-text").textContent).toBe(META));
      expect(onReadRecord).toHaveBeenCalledWith("meta.md");
      expect(onReadGuardFile).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(scrolled).toContain("### meta-6\n\nEach item <!-- kept --> is GEARS.\n"),
      );
      fireEvent.click(screen.getByTestId("guard-file-back"));
      expect(document.activeElement).toBe(screen.getByTestId("guard-file-lock-11-meta-6-specs/meta.md"));
      expect(screen.getByTestId("guard-covered-text-lock-11-lock-11")).toBeTruthy();

      // An approved guard's items carry no mark.
      expandItem("door-2");
      expect(screen.getByTestId("guard-covered-door-2-door-1").textContent).toBe("ruledoor-1source");
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  // Where the outline ends an item before the library does, as its core
  // test shows of the same two texts (spec-view-76): the preview stops
  // early, and the source holds the later words at the heading's line.
  test.each([
    ["a heading inside a comment", "<!--\n### Notes\n-->", "\n\n<!--"],
    ["a deeper heading inside the item", "#### lock-5\n\nA retry is a second take.", ""],
  ])("a preview can stop early and its source holds the later words: %s", async (_name, between, tail) => {
    const statement = "The lock shall pass to the first waiting user.";
    const later = "This includes a retry after a timeout.";
    const text = `# lock\n\n## External Behavior\n\n### lock-1\n\nFree at first.\n\n### lock-4\n\n${statement}\n\n${between}\n\n${later}\n\n## Verification\n`;
    const tree: SpecTreeState = {
      ...GUARDED,
      files: GUARDED.files.map((file) => ({
        ...file,
        items: file.items.map((item) => (item.id === "lock-4" ? { ...item, text: `${statement}${tail}` } : item)),
      })),
      guards: GUARDED.guards!.map((entry) =>
        entry.name === "lock-11" ? { ...entry, rule: at("lock-4", "lock", 9) } : entry,
      ),
    };
    const onReadRecord = vi.fn(async () => text);
    const landed = await landings(async (scrolled) => {
      render(<Harness tree={tree} onReadRecord={onReadRecord} onReadGuardFile={async () => A_TLA} />);
      open("lock");
      expandItem("lock-11");
      fireEvent.click(screen.getByRole("button", { name: "rule lock-4" }));
      expect(screen.getByTestId("guard-covered-text-lock-11-lock-4").textContent).not.toContain(later);
      fireEvent.click(screen.getByRole("button", { name: "source of lock-4" }));
      await waitFor(() => expect(screen.getByTestId("guard-file-text").textContent).toBe(text));
      await waitFor(() => expect(scrolled.length).toBeGreaterThan(0));
    });
    expect(onReadRecord).toHaveBeenCalledWith("packages/lock.md");
    expect(landed.at(-1)).toMatch(/^### lock-4\n/);
    expect(landed.at(-1)).toContain(later);
  });

  test("the reader stands at the line the library gives, for the open still pending alone", async () => {
    // A quoted heading stands before the real one.
    const META = "# meta\n\n```text\n### meta-6\n```\n\n### meta-6\n\nSix.\n\n### meta-7\n\nSeven.\n";
    const tree: SpecTreeState = {
      ...GUARDED,
      guards: GUARDED.guards!.map((entry) =>
        entry.name === "lock-11"
          ? { ...entry, cited: [...entry.cited, { id: "meta-7", path: "specs/meta.md", line: 11 }] }
          : entry,
      ),
    };
    // Which reply comes first: the abandoned open's, or the pending one's.
    for (const order of [[0, 1], [1, 0]] as const) {
      const replies: ((text: string) => void)[] = [];
      const onReadRecord = () => new Promise<string>((resolve) => void replies.push(resolve));
      const landed = await landings(async (scrolled) => {
        render(<Harness tree={tree} onReadRecord={onReadRecord} onReadGuardFile={async () => A_TLA} />);
        open("lock");
        expandItem("lock-11");
        const link = (id: string) => screen.getByTestId(`guard-file-lock-11-${id}-specs/meta.md`);
        fireEvent.click(link("meta-6"));
        fireEvent.click(screen.getByTestId("guard-file-back"));
        fireEvent.click(link("meta-7"));
        scrolled.length = 0;
        for (const reply of order) {
          await act(async () => replies[reply]!(META));
          // The abandoned open's reply is not taken.
          if (reply === 0 && order[0] === 0) expect(screen.queryByTestId("guard-file-text")).toBeNull();
        }
        expect(screen.getByTestId("guard-file-text").textContent).toBe(META);
      });
      expect(landed).toEqual(["### meta-7\n\nSeven.\n"]);
      cleanup();
    }
    const landed = await landings(async (scrolled) => {
      render(<Harness tree={tree} onReadRecord={async () => META} onReadGuardFile={async () => A_TLA} />);
      open("lock");
      expandItem("lock-11");
      scrolled.length = 0;
      fireEvent.click(screen.getByTestId("guard-file-lock-11-meta-6-specs/meta.md"));
      await waitFor(() => expect(scrolled.length).toBeGreaterThan(0));
    });
    expect(landed).toEqual(["### meta-6\n\nSix.\n\n### meta-7\n\nSeven.\n"]);
  });

  test("the commands row names the folder, copies each command and re-reads the tree", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const onRefresh = vi.fn(async () => {});
    render(<Harness tree={GUARDED} projectPath="/work/lock" onRefresh={onRefresh} />);
    open("lock");
    expandItem("lock-11");
    const row = screen.getByTestId("guard-commands-lock-11");
    expect(screen.getByTestId("guard-folder-lock-11").textContent).toBe("/work/lock");
    expect(row.textContent).toContain("writes the approval record at once");
    expect(row.textContent).toContain("may change the check record");
    expect(row.textContent).toContain("Review and commit what changed.");
    for (const [copy, command] of [
      ["guard-copy-lock-11", "spex approve lock-11"],
      ["guard-verify-copy-lock-11", "spex verify lock-11"],
      ["guard-verify-all-copy-lock-11", "spex verify"],
    ] as const) {
      const control = screen.getByTestId(copy);
      expect(control.getAttribute("aria-label")).toBe(`Copy command ${command}`);
      fireEvent.click(control);
      await waitFor(() => expect(screen.getByTestId(copy).textContent).toBe("Copied ✓"));
      expect(writeText).toHaveBeenLastCalledWith(command);
    }
    // A copy that fails says so on its own control.
    writeText.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(screen.getByTestId("guard-copy-lock-11"));
    await waitFor(() => expect(screen.getByTestId("guard-copy-lock-11").textContent).toBe("Copy failed"));
    // The view's one refresh, at hand.
    fireEvent.click(screen.getByTestId("guard-refresh-lock-11"));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("guard-refresh-lock-11").textContent).toBe("reading…");
    expect(screen.getByTestId("specs-read-age").textContent).toBe("reading…");
  });

  test("the requests row opens onto texts to copy that name the guard and the project", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Harness tree={GUARDED} projectName="locks" projectPath="/work/lock" />);
    open("lock");
    expandItem("lock-11");
    const toggle = screen.getByTestId("guard-requests-lock-11-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("guard-requests-lock-11-text-explain")).toBeNull();
    fireEvent.click(toggle);
    const texts = {
      explain:
        "Explain this result for guard lock-11 against its rule and cases. Distinguish what Spex established from your diagnosis. Do not rerun the check or change the project.",
      resume:
        "Resume guard lock-11, with the guard skill. Leave the approval to me. If you do not have that skill, say so and stop.",
      suggest:
        "Suggest the rules most worth guarding in the project locks, with the guard-candidates skill. Change no file. If you do not have that skill, say so and stop.",
    };
    for (const [key, text] of Object.entries(texts)) {
      expect(screen.getByTestId(`guard-requests-lock-11-text-${key}`).textContent).toBe(text);
      fireEvent.click(screen.getByTestId(`guard-requests-lock-11-copy-${key}`));
      await waitFor(() =>
        expect(screen.getByTestId(`guard-requests-lock-11-copy-${key}`).textContent).toBe("Copied ✓"),
      );
      expect(writeText).toHaveBeenLastCalledWith(text);
    }
    // The announcement names the request, not its whole text.
    expect(liveText()).toBe("Copied Suggest rules to guard");
  });

  test("an unguarded behavior item alone offers how to begin, in a tree with guards and in one with none", () => {
    const placed: SpecTreeState = {
      ...GUARDED,
      guards: [],
      files: GUARDED.files.map((file) =>
        file.key === "plain" ? { ...file, placed: { name: "acme/plain", version: "1.0.0" } } : file,
      ),
    };
    const { unmount } = render(<Harness tree={GUARDED} projectName="locks" />);
    open("lock", "door", "plain");
    for (const id of ["lock-1", "lock-4", "lock-11", "door-1", "plain-1"]) expandItem(id);
    expect(screen.getByTestId("guard-start-plain-1")).toBeTruthy();
    for (const id of ["lock-4", "lock-11", "door-1"]) {
      expect(screen.queryByTestId(`guard-start-${id}`)).toBeNull();
    }
    const toggle = screen.getByTestId("guard-start-lock-1-toggle");
    expect(toggle.textContent).toBe("Guard this rule");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByTestId("guard-start-lock-1-text-draft").textContent).toBe(
      "Draft a guard for the rule lock-1 in specs/packages/lock.md, with the guard skill. Leave the approval to me. If you do not have that skill, say so and stop.",
    );
    expect(screen.getByTestId("guard-start-lock-1-text-suggest").textContent).toContain("in the project locks");
    unmount();

    // With no guard that is all there is, and a placed spec offers none.
    render(<Harness tree={placed} projectName="locks" />);
    open("lock", "plain");
    for (const id of ["lock-1", "lock-10", "plain-1"]) expandItem(id);
    expect(screen.getByTestId("guard-start-lock-1")).toBeTruthy();
    expect(screen.queryByTestId("guard-start-lock-10")).toBeNull();
    expect(screen.queryByTestId("guard-start-plain-1")).toBeNull();
    expect(screen.queryByTestId("filter-guarded")).toBeNull();
    expect(document.querySelectorAll('[data-testid^="guard-"]')).toHaveLength(2);
  });

  test("the way in follows the section kinds the core reads, in Chinese as in English", () => {
    const zh = (id: string, group: "external" | "internal" | "test", section: string) => ({
      ...specItem(id, "external", "锁应由一名用户持有。"),
      group,
      section,
    });
    const file = pkg("suo", [
      zh("suo-1", "external", "外部行为"),
      zh("suo-2", "internal", "内部行为"),
      zh("suo-3", "test", "验证"),
      // The core serves an item under an unexpected section, or under
      // none, as external at a guess.
      zh("suo-4", "external", "说明"),
      zh("suo-5", "external", ""),
    ]);
    const { unmount } = render(<Harness tree={{ ...GUARDED, files: [file], guards: [] }} projectName="locks" />);
    open("suo");
    for (const item of file.items) expandItem(item.id);
    const offered = () => file.items.map((item) => item.id).filter((id) => screen.queryByTestId(`guard-start-${id}`));
    expect(offered()).toEqual(["suo-1", "suo-2"]);
    // The headings read by their groups, as the English ones do.
    expect(screen.getByTestId("section-suo-1").textContent).toBe("External behavior · 1");
    expect(screen.getByTestId("section-suo-4").textContent).toBe("说明 · 1");
    unmount();
    render(
      <Harness
        tree={{ ...GUARDED, files: [{ ...file, placed: { name: "acme/suo", version: "1.0.0" } }], guards: [] }}
        projectName="locks"
      />,
    );
    open("suo");
    for (const item of file.items) expandItem(item.id);
    expect(offered()).toEqual([]);
  });

  test("a guard whose item the library found and the outline did not shows in a notice that opens its source", async () => {
    const text = "# lock\n\n ### lock-98\n\nThe lock's lost guard.\n";
    const onReadRecord = vi.fn(async () => text);
    const lost = Array.from({ length: 30 }, (_, index) =>
      guard({ name: `lost-${index}`, approval: { state: "unknown", changed: [], added: [], gone: [] }, problems: ["gone"] }),
    );
    const landed = await landings(async (scrolled) => {
      render(
        <Harness
          tree={{ ...GUARDED, guards: [...GUARDED.guards!, guard({ name: "lock-98", item: at("lock-98", "lock", 3) }), ...lost] }}
          onReadRecord={onReadRecord}
          onReadGuardFile={async () => A_TLA}
        />,
      );
      const notice = screen.getByTestId("guard-lost-lock-98");
      expect(notice.textContent?.trim()).toBe("The guard in guards/lock-98/ has no guard item in the outline. source");
      expect(within(screen.getByTestId("guard-lost-lost-0")).queryByRole("button")).toBeNull();
      // Every notice scrolls with the outline, graph shown or hidden.
      const scrollsWithOutline = () =>
        [...document.querySelectorAll('[data-testid^="guard-lost-"]')].every(
          (entry) => entry.parentElement === screen.getByTestId("specs-outline").parentElement,
        );
      expect(scrollsWithOutline()).toBe(true);
      expect(screen.getByTestId("specs-outline").parentElement?.className).toContain("overflow-y-auto");
      fireEvent.click(screen.getByTestId("view-graph"));
      expect(scrollsWithOutline()).toBe(true);
      const link = screen.getByRole("button", { name: "source of lock-98" });
      fireEvent.click(link);
      await waitFor(() => expect(scrolled.at(-1)).toBe(" ### lock-98\n\nThe lock's lost guard.\n"));
      fireEvent.click(screen.getByTestId("guard-file-back"));
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "source of lock-98" }));
    });
    expect(onReadRecord).toHaveBeenCalledWith("packages/lock.md");
    expect(landed.length).toBeGreaterThan(0);
  });

  test("a guard folder whose guard item is missing shows in a notice with the library's problem", () => {
    render(
      <Harness
        tree={{
          ...GUARDED,
          guards: [
            ...GUARDED.guards!,
            guard({
              name: "lock-99",
              approval: { state: "unknown", changed: [], added: [], gone: [] },
              problems: ["lock-99: no spec item has this ID"],
            }),
          ],
        }}
      />,
    );
    const notice = screen.getByTestId("guard-lost-lock-99");
    expect(notice.textContent?.trim()).toBe(
      "The guard in guards/lock-99/ has no guard item in the outline. lock-99: no spec item has this ID",
    );
    expect(document.querySelectorAll('[data-testid^="guard-lost-"]')).toHaveLength(1);
    cleanup();
    render(<Harness tree={GUARDED} />);
    expect(document.querySelectorAll('[data-testid^="guard-lost-"]')).toHaveLength(0);
  });

  test("an item an approval records names that guard apart from the guards protecting it", () => {
    render(
      <Harness
        tree={{
          ...GUARDED,
          guards: GUARDED.guards!.map((entry) =>
            entry.name === "lock-11"
              ? { ...entry, cited: [...entry.cited, at("gate-1", "gate", 8)], approval: { ...entry.approval, added: ["item gate-1"], gone: ["item plain-1"] } }
              : entry,
          ),
        }}
      />,
    );
    open("lock", "gate", "plain");
    for (const id of ["lock-1", "lock-4", "lock-11", "gate-1", "plain-1"]) expandItem(id);
    // The guard item's own block says it.
    expect(screen.queryByTestId("guard-approvals-lock-11")).toBeNull();
    // Cited alone: no guard checks it, yet its edit needs an approval.
    expect(screen.queryByTestId("guarded-by-lock-1")).toBeNull();
    expect(screen.queryByTestId("guard-chip-lock-1")).toBeNull();
    const cited = screen.getByTestId("guard-approvals-lock-1");
    expect(cited.textContent).toBe("approval oflock-11records this item: an edit here needs a new approval");
    // The rule: both rows, each guard whose approval records it.
    expect(screen.getByTestId("guarded-by-lock-4")).toBeTruthy();
    expect(screen.getByTestId("guard-approvals-lock-4").textContent).toContain("lock-10lock-11records");
    // Not approved, or added since: no approval records it.
    expect(screen.queryByTestId("guard-approvals-gate-1")).toBeNull();
    // Recorded but no longer covered: an edit there undoes nothing.
    expect(screen.queryByTestId("guard-approvals-plain-1")).toBeNull();
    fireEvent.click(screen.getByTestId("guard-link-lock-1-approval-of-lock-11"));
    expect(document.activeElement).toBe(screen.getByTestId("item-lock-11"));
  });

  test("a file's link opens the reader with its text; a fetch in flight and a failure show; Back restores focus", async () => {
    let fail = true;
    let release: (text: string) => void = () => {};
    const reads: string[] = [];
    const onReadGuardFile = (path: string) => {
      reads.push(path);
      if (reads.length === 1) {
        return new Promise<string>((resolve) => {
          release = resolve;
        });
      }
      if (fail) {
        fail = false;
        return Promise.reject(new Error("guards/lock-11/translations/a.tla: no such file"));
      }
      return Promise.resolve(A_TLA);
    };
    render(<Harness tree={GUARDED} onReadGuardFile={onReadGuardFile} />);
    open("lock");
    expandItem("lock-11");
    const path = "guards/lock-11/translations/a.tla";
    const link = screen.getByTestId(`guard-file-lock-11-model-${path}`);
    act(() => link.focus());
    fireEvent.click(link);
    const reader = screen.getByTestId("guard-file-reader");
    expect(within(reader).getByRole("heading").textContent).toBe(path);
    expect(reader.textContent).toContain("reading");
    expect(document.activeElement).toBe(screen.getByTestId("guard-file-back"));
    await act(async () => release(A_TLA));
    const text = screen.getByTestId("guard-file-text");
    expect(text.tagName.toLowerCase()).toBe("pre");
    expect(text.textContent).toBe(A_TLA);
    expect(screen.queryByTestId("reader-edit")).toBeNull();
    fireEvent.click(screen.getByTestId("guard-file-back"));
    expect(screen.queryByTestId("guard-file-reader")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId(`guard-file-lock-11-model-${path}`));

    // A failed read shows in words with a retry.
    fireEvent.click(screen.getByTestId(`guard-file-lock-11-model-${path}`));
    await waitFor(() =>
      expect(screen.getByTestId("guard-file-reader").textContent).toContain("no such file"),
    );
    fireEvent.click(screen.getByTestId("guard-file-retry"));
    await waitFor(() => expect(screen.getByTestId("guard-file-text").textContent).toBe(A_TLA));
    expect(reads).toEqual([path, path, path]);
  });

  test("Guarded only narrows to rules and guard items, with the filters and the search", () => {
    render(<Harness tree={GUARDED} />);
    const lens = screen.getByTestId("filter-guarded");
    expect(lens.textContent).toContain("Guarded only");
    expect(lens.textContent).toContain("5");
    expect(lens.getAttribute("aria-pressed")).toBe("false");
    // After the group filters.
    expect(before(screen.getByTestId("filter-test"), lens)).toBe(true);
    fireEvent.click(lens);
    expect(lens.getAttribute("aria-pressed")).toBe("true");
    expect(lens.className).toContain("text-neutral-800");
    // Packages holding none leave; those holding one auto-expand.
    expect(screen.queryByTestId("file-plain")).toBeNull();
    expect(screen.getByTestId("file-toggle-lock").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("item-lock-4")).toBeTruthy();
    expect(screen.queryByTestId("item-lock-1")).toBeNull();
    // With a group filter: the rules leave, the guard items stay.
    fireEvent.click(screen.getByTestId("filter-external"));
    expect(screen.queryByTestId("item-lock-4")).toBeNull();
    expect(screen.getByTestId("item-lock-11")).toBeTruthy();
    fireEvent.click(screen.getByTestId("filter-external"));
    // With the search: only what both show.
    fireEvent.change(searchInput(), { target: { value: "first" } });
    expect(screen.getByTestId("item-lock-4")).toBeTruthy();
    expect(screen.getByTestId("item-lock-10")).toBeTruthy();
    expect(screen.queryByTestId("item-lock-11")).toBeNull();
    expect(screen.queryByTestId("item-lock-1")).toBeNull();
    expect(screen.queryByTestId("file-door")).toBeNull();
    // Off again, and the expansion was never persisted.
    fireEvent.change(searchInput(), { target: { value: "" } });
    fireEvent.click(lens);
    expect(screen.getByTestId("file-plain")).toBeTruthy();
    expect(screen.getByTestId("file-toggle-lock").getAttribute("aria-expanded")).toBe("false");
    cleanup();
    render(<Harness />);
    expect(screen.queryByTestId("filter-guarded")).toBeNull();
  });

  test("each package counts its guards after its rollup in its worst standing's tone", () => {
    render(<Harness tree={GUARDED} />);
    const door = screen.getByTestId("guard-count-door");
    expect(door.textContent).toBe("Guards (1)");
    expect(door.className).toContain("text-neutral-500");
    expect(door.getAttribute("aria-label")).toBe("1 guard: 1 approved");
    const lock = screen.getByTestId("guard-count-lock");
    expect(lock.textContent).toBe("Guards (2)");
    expect(lock.className).toContain("text-amber-700");
    expect(lock.getAttribute("aria-label")).toBe("2 guards: 1 changed since approval, 1 approved");
    expect(lock.getAttribute("title")).toBe(lock.getAttribute("aria-label"));
    const gate = screen.getByTestId("guard-count-gate");
    expect(gate.textContent).toBe("Guards (2)");
    expect(gate.className).toContain("text-red-700");
    expect(gate.getAttribute("aria-label")).toBe("2 guards: 1 cannot be read, 1 not approved");
    expect(before(screen.getByTestId("rollup-lock"), lock)).toBe(true);
    expect(screen.queryByTestId("guard-count-plain")).toBeNull();
  });

  // DR-026 §3: each guard tone, computed against the surface.
  test("every guard tone clears its contrast floor in both themes", () => {
    render(<Harness tree={GUARDED} />);
    open("door", "lock", "gate");
    fireEvent.click(screen.getByTestId("filter-guarded"));
    // Tailwind's oklch tokens as sRGB, and the house's own.
    const TOKENS: Record<string, { light: string; dark: string }> = {
      "neutral-200": { light: "#e3ded5", dark: "#e3ded5" },
      "neutral-300": { light: "#d8d2c6", dark: "#d8d2c6" },
      "neutral-400": { light: "#a3a3a3", dark: "#a3a3a3" },
      "neutral-500": { light: "#696969", dark: "#949494" },
      "neutral-700": { light: "#404040", dark: "#404040" },
      "neutral-800": { light: "#262626", dark: "#262626" },
      "neutral-100": { light: "#efeae2", dark: "#efeae2" },
      "amber-700": { light: "#bb4d00", dark: "#bb4d00" },
      "amber-300": { light: "#ffd230", dark: "#ffd230" },
      "red-700": { light: "#c10007", dark: "#c10007" },
      "red-300": { light: "#ffa2a2", dark: "#ffa2a2" },
      "emerald-700": { light: "#007a55", dark: "#007a55" },
      "emerald-300": { light: "#5ee9b5", dark: "#5ee9b5" },
    };
    const SURFACE = { light: "#f7f4ef", dark: "#0a0a0a" };
    const luminance = (hex: string) => {
      const channel = (i: number) => {
        const value = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
    };
    const ratio = (a: string, b: string) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (high + 0.05) / (low + 0.05);
    };
    const paint = (
      classes: string,
      property: "text" | "border" | "bg",
      theme: "light" | "dark",
    ): string => {
      const pattern = new RegExp(
        `(^|\\s)${theme === "dark" ? "dark:" : ""}${property}-((neutral|amber|red|emerald)-(\\d+))(?=\\s|$)`,
        "g",
      );
      const last = [...classes.matchAll(pattern)].pop();
      if (!last) throw new Error(`no ${theme} ${property} token in "${classes}"`);
      const token = TOKENS[last[2]!];
      if (!token) throw new Error(`unknown token ${last[2]}`);
      return token[theme];
    };
    const chips = ["door-1", "lock-4", "gate-2", "gate-3"].map(
      (id) => screen.getByTestId(`guard-chip-${id}`).className,
    );
    const counts = ["door", "lock", "gate"].map(
      (key) => screen.getByTestId(`guard-count-${key}`).className,
    );
    const lens = screen.getByTestId("filter-guarded").className;
    // Each check's tone (spec-view-79): emerald, amber and the muted
    // neutral, from the guarded by entries.
    fireEvent.click(screen.getByTestId("filter-guarded"));
    expandItem("door-1");
    expandItem("lock-4");
    const checks = ["door-2", "lock-10", "lock-11"].map(
      (name) => screen.getByTestId(`guard-entry-check-${name}`).className,
    );
    expect(checks[0]).toContain("text-emerald-700");
    for (const theme of ["light", "dark"] as const) {
      const ground = SURFACE[theme];
      for (const chip of chips) {
        // The word: the 4.5:1 text floor; the outline: the 3:1 floor.
        expect(ratio(paint(chip, "text", theme), ground)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(paint(chip, "border", theme), ground)).toBeGreaterThanOrEqual(3);
      }
      for (const count of counts) {
        expect(ratio(paint(count, "text", theme), ground)).toBeGreaterThanOrEqual(4.5);
      }
      for (const check of checks) {
        // The muted neutral is one class, its token the house's own in
        // each theme.
        const text =
          theme === "dark" && !check.includes("dark:text-")
            ? TOKENS[/(?:^|\s)text-(neutral-\d+)/.exec(check)![1]!]!.dark
            : paint(check, "text", theme);
        expect(ratio(text, ground)).toBeGreaterThanOrEqual(4.5);
      }
      // The pressed lens, its ink on its own fill.
      expect(ratio(paint(lens, "text", theme), paint(lens, "bg", theme))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
