// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The "Skill folders" disclosure where the app shows it: over the user's
// folders at the end of the Agents section (settings-77) and over a
// project's beneath its packages (playbook-library-136), through the real
// store against a client whose replies the test holds.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { SkillFolder } from "@sublang/spex-core/protocol";

import { AgentCards } from "./AgentCards.js";
import { PackagesTab } from "./PackagesTab.js";
import { PROJECT, PROJECT_ENVIRONMENT, READINESS, home } from "../fixtures/playbooks.js";
import { setClientForTests, useAppStore } from "../state/store.js";

interface Read {
  projectId?: string;
  /** For a project, with the working folder the core read. */
  reply(folders: SkillFolder[], projectPath?: string): Promise<void>;
  fail(message: string): Promise<void>;
}

/** The `skills.get` requests sent, each answered by the test. */
let reads: Read[];

beforeEach(() => {
  reads = [];
  const command = vi.fn((type: string, fields: { projectId?: string }) => {
    if (type === "skills.get") {
      return new Promise((resolve, reject) => {
        reads.push({
          ...fields,
          reply: (folders, projectPath) => act(async () => resolve({ folders, ...(projectPath === undefined ? {} : { projectPath }) })),
          fail: (message) => act(async () => reject(new Error(message))),
        });
      });
    }
    if (type === "environment.get") return Promise.resolve(PROJECT_ENVIRONMENT);
    if (type === "readiness.get") return Promise.resolve(READINESS);
    if (type === "environment.playbooks") return Promise.resolve({ project: [], own: [] });
    if (type === "agent.options") return Promise.reject(new Error("no catalog"));
    return Promise.resolve(null);
  });
  setClientForTests({ command } as never);
  useAppStore.setState({ connection: "open", configState: undefined, readiness: READINESS, projects: [PROJECT], records: home(), environments: {}, environmentErrors: {} });
});

afterEach(() => {
  cleanup();
  setClientForTests(undefined);
});

const read = (label: string, skills: string[], over: Partial<Extract<SkillFolder, { state: "read" }>> = {}): SkillFolder =>
  ({ path: `/abs/${label}`, label, adapters: ["claude"], state: "read", skills, unread: [], ...over });

const box = () => screen.getByTestId("skill-folders");
const toggle = () => within(box()).getByRole("button", { name: "Skill folders" });
const refresh = () => within(box()).getByRole<HTMLButtonElement>("button", { name: "Refresh" });
const folder = (label: string) => within(box()).getByTestId(`skill-folder-${label}`);
const lines = (label: string) => within(folder(label)).queryAllByRole("listitem").map((line) => line.textContent);

const CLOSING = "Spex reads only these folders. An agent may load skills from elsewhere, skip some of those listed, or use a different copy with the same name.";
const ELSEWHERE = "A project's skill folders are on its Packages tab.";

describe("settings-77: the user's skill folders", () => {
  test("the section reads nothing until the disclosure opens, which reads once, as Refresh does", async () => {
    render(<AgentCards />);
    await act(async () => {});
    expect(screen.getByTestId("agents-section").lastElementChild).toBe(box());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByTestId("agents-recheck"));
    await act(async () => {});
    expect(reads).toHaveLength(0);

    fireEvent.click(toggle());
    expect(reads.map(({ projectId }) => projectId)).toEqual([undefined]);
    expect(box().textContent).toContain("Reading…");
    expect(refresh().disabled).toBe(true);
    await reads[0]!.reply([
      read("~/.claude/skills", ["my-notes", "tidy"], { unread: [{ name: "gone", cause: "broken_link" }, { name: "shut", cause: "denied" }], limit: 1000 }),
      read("~/.agents/skills", [], { adapters: ["codex", "opencode"] }),
    ]);
    expect(lines("~/.claude/skills")).toEqual(["my-notes", "tidy", "gone · A link that leads nowhere", "shut · No permission to read it"]);
    expect(folder("~/.claude/skills").textContent).toContain("Only the first 1,000 entries by name were looked at");
    expect(within(folder("~/.claude/skills")).getByText("~/.claude/skills").title).toBe("/abs/~/.claude/skills");
    // A folder that holds nothing stands, with the agents it serves.
    expect(folder("~/.agents/skills").textContent).toBe("~/.agents/skillsCodex and opencodeNo skills");
    expect(box().textContent).toContain(ELSEWHERE);
    expect(box().textContent).toContain(CLOSING);
    expect(toggle().textContent).toBe("Skill folders");

    fireEvent.click(refresh());
    expect(refresh().disabled).toBe(true);
    fireEvent.click(refresh());
    expect(reads).toHaveLength(2);
    await reads[1]!.reply([
      { path: "/home/me/.claude/skills", label: "~/.claude/skills", adapters: ["claude"], state: "absent" },
      { path: "/home/me/.agents/skills", label: "~/.agents/skills", adapters: ["codex"], state: "unread", cause: "not_folder" },
    ]);
    expect(folder("~/.claude/skills").textContent).toContain("No such folder");
    expect(folder("~/.agents/skills").textContent).toContain("Not a folder");
    expect(box().textContent).not.toContain("my-notes");

    // A read that fails leaves no earlier list standing as current.
    fireEvent.click(refresh());
    await reads[2]!.fail("connection closed");
    expect(within(box()).getByRole("alert").textContent).toBe("connection closed");
    expect(within(box()).queryByTestId("skill-folder-~/.claude/skills")).toBeNull();
    expect(refresh().disabled).toBe(false);

    // Whether an entry that was not read is a skill is not known, so its
    // folder is not called empty.
    fireEvent.click(refresh());
    await reads[3]!.reply([read("~/.claude/skills", [], { unread: [{ name: "shut", cause: "denied" }] })]);
    expect(folder("~/.claude/skills").textContent).not.toContain("No skills");
  });

  test("a reply for a disclosure closed since, or over an earlier connection, fills nothing", async () => {
    render(<AgentCards />);
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(reads).toHaveLength(2);
    await reads[0]!.reply([read("~/.claude/skills", ["early"])]);
    expect(box().textContent).not.toContain("early");
    expect(refresh().disabled).toBe(true);
    await reads[1]!.reply([read("~/.claude/skills", ["late"])]);
    expect(lines("~/.claude/skills")).toEqual(["late"]);

    // Closing drops what was read, and a reply that finds it closed.
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(box().textContent).toContain("Reading…");
    expect(box().textContent).not.toContain("late");
    fireEvent.click(toggle());
    await reads[2]!.reply([read("~/.claude/skills", ["closed"])]);
    fireEvent.click(toggle());
    expect(box().textContent).not.toContain("closed");
    await reads[3]!.reply([read("~/.claude/skills", ["again"])]);

    fireEvent.click(refresh());
    act(() => useAppStore.setState({ connection: "closed" }));
    act(() => useAppStore.setState({ connection: "open" }));
    await reads[4]!.reply([read("~/.claude/skills", ["former"])]);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(box().textContent).toBe("Skill folders");
    expect(reads).toHaveLength(5);
  });
});

describe("playbook-library-136: a project's skill folders", () => {
  test("they stand apart beneath the packages and read once opened", async () => {
    render(<PackagesTab project={PROJECT} />);
    await screen.findByTestId("environment-section");
    expect(screen.getByTestId("packages-project").contains(box())).toBe(false);
    expect(screen.getByTestId("packages-project").compareDocumentPosition(box())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(reads).toHaveLength(0);
    fireEvent.click(toggle());
    expect(reads.map(({ projectId }) => projectId)).toEqual([PROJECT.id]);
    await reads[0]!.reply([read(".claude/skills", ["house-style"], { unread: [{ name: "far", cause: "outside" }] }), read(".agents/skills", [])], PROJECT.path);
    expect(lines(".claude/skills")).toEqual(["house-style", "far · A link that leads out of the project's folder"]);
    expect(folder(".agents/skills").textContent).toContain("No skills");
    expect(box().textContent).toContain(CLOSING);
    expect(box().textContent).not.toContain(ELSEWHERE);

    // Nothing the environment does reads them again.
    act(() => useAppStore.setState({ environments: { [PROJECT.id]: { ...PROJECT_ENVIRONMENT } } }));
    expect(reads).toHaveLength(1);
  });

  test.each([
    ["another project", { ...PROJECT, id: "me/other-spex" }],
    ["the project paired with another folder", { ...PROJECT, path: "/work/elsewhere" }],
  ])("a late reply cannot fill %s", async (_what, next) => {
    const view = render(<PackagesTab project={PROJECT} />);
    fireEvent.click(toggle());
    view.rerender(<PackagesTab project={next} />);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle());
    await reads[0]!.reply([read(".claude/skills", ["theirs"])], PROJECT.path);
    expect(box().textContent).not.toContain("theirs");
    await reads[1]!.reply([read(".claude/skills", ["ours"])], next.path);
    expect(lines(".claude/skills")).toEqual(["ours"]);
  });

  test("a reply that read another folder than the page shows is dropped, with what an earlier one showed", async () => {
    // The project was paired elsewhere and the page still lists it here.
    const elsewhere = { ...PROJECT, path: "/work/elsewhere" };
    const view = render(<PackagesTab project={PROJECT} />);
    fireEvent.click(toggle());
    await reads[0]!.reply([read(".claude/skills", ["theirs"])], elsewhere.path);
    expect(within(box()).queryByTestId("skill-folder-.claude/skills")).toBeNull();
    expect(box().textContent).not.toContain("Reading…");
    expect(refresh().disabled).toBe(false);

    fireEvent.click(refresh());
    await reads[1]!.reply([read(".claude/skills", ["ours"])], PROJECT.path);
    expect(lines(".claude/skills")).toEqual(["ours"]);
    fireEvent.click(refresh());
    await reads[2]!.reply([read(".claude/skills", ["theirs"])], elsewhere.path);
    expect(within(box()).queryByTestId("skill-folder-.claude/skills")).toBeNull();

    // The list of projects that follows closes it over the new folder.
    view.rerender(<PackagesTab project={elsewhere} />);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle());
    await reads[3]!.reply([read(".claude/skills", ["theirs"])], elsewhere.path);
    expect(lines(".claude/skills")).toEqual(["theirs"]);
  });
});
