// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The records repository on the Records surface over a mocked client
// (DR-275): connecting it with the reasons to confirm, what a refusal
// reads, changing and disconnecting it, Refresh and Sync all, a
// project's first sync, the projects not on this computer, and a row's
// panel giving focus back.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { RecordsConnectResult } from "@sublang/spex-core/protocol";

import { activateLanguage } from "../i18n.js";
import { SpexCommandError } from "../lib/client.js";
import { setClientForTests, useAppStore } from "../state/store.js";
import {
  KEY,
  NOW,
  OWN,
  RUNNING,
  answer,
  base,
  calls,
  commandMock,
  connectedTo,
  deliver,
  home,
  installClient,
  live,
  localRepo,
  notConnected,
  ownRepo,
  renderRecords,
  repo,
  repoState,
} from "../fixtures/records-surface.js";

const URL_ = "git@git.example:jane/records.git";
const ACCESS = "Everyone with access to this repository can read every conversation.";
const address = () => screen.getByTestId("records-address") as HTMLInputElement;
const button = (id: string) => screen.getByTestId(id) as HTMLButtonElement;
const failing = (message: string, command?: string) =>
  new SpexCommandError("refused", message, command ? { command } : undefined);
/** The inline confirm whose controls carry the id. */
const confirmOf = (id: string): HTMLElement => screen.getByTestId(`${id}-confirm`).parentElement!;
/** Answer one command specially, every other as the fixtures do. */
function answering(command: string, reply: (fields: Record<string, unknown>) => unknown): void {
  commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) =>
    type === command ? reply(fields) : answer(type, fields));
}
const enter = (value: string) => fireEvent.change(address(), { target: { value } });

beforeEach(installClient);
afterEach(() => {
  cleanup();
  setClientForTests(undefined);
  activateLanguage("en");
});

describe("RECORDS: connecting a records repository (space-163)", () => {
  test("not connected, the surface says what connecting does, what to create and who can read it, and names no host", async () => {
    await renderRecords(notConnected(), { open: false });
    const card = screen.getByTestId("records-not-connected");
    expect(card.textContent).toContain("Your other computers can then read these conversations.");
    expect(card.textContent).toContain("Create an empty private repository first");
    expect(card.textContent).toContain(ACCESS);
    expect(card.textContent).not.toMatch(/github|gitlab|bitbucket/i);
    expect(within(card).getAllByRole("textbox")).toEqual([address()]);
    expect(address().placeholder).toBe("");
    // Opening the surface moves no focus into the form, and nothing can
    // be sent before an address is entered.
    expect(document.activeElement).not.toBe(address());
    expect(button("records-connect-submit").disabled).toBe(true);
    // The rows stand beneath with nothing to sync them with.
    expect(screen.getByTestId(`records-row-${KEY}`)).toBeTruthy();
    expect(screen.queryByTestId(`records-row-state-${KEY}`)).toBeNull();
    expect(screen.queryByTestId(`records-row-act-${KEY}`)).toBeNull();
    fireEvent.click(screen.getByTestId(`records-repo-${KEY}`));
    expect(await screen.findByTestId("records-tree")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  test("Connect sends the address and reads Connecting… until the core answers, the surface then showing the repository", async () => {
    await renderRecords(notConnected(), { open: false });
    let settle!: (result: RecordsConnectResult) => void;
    answering("records.connect", () => new Promise((resolve) => { settle = resolve; }));
    enter(`  ${URL_} `);
    fireEvent.submit(screen.getByTestId("records-connect"));
    expect(button("records-connect-submit").textContent).toBe("Connecting…");
    expect(address().disabled).toBe(true);
    expect(calls("records.connect")).toEqual([{ url: URL_ }]);
    home.current = base();
    await act(async () => settle({ status: "connected" }));
    expect(screen.queryByTestId("records-not-connected")).toBeNull();
    expect(screen.getByTestId("records-url").textContent).toBe(home.current.repository!.url);
    expect(live()).toBe("Connected");
  });

  test("the core's reasons are confirmed in place, Cancel focused, and only Use it sends them confirmed", async () => {
    await renderRecords(notConnected(), { open: false });
    answering("records.connect", ({ confirmed }) => confirmed
      ? { status: "connected" }
      : { status: "confirm", reasons: [{ kind: "other_content", branches: ["main", "dev", "docs", "old", "x"] }] });
    enter(URL_);
    fireEvent.click(button("records-connect-submit"));
    const confirm = await screen.findByTestId("records-confirm");
    expect(confirm.textContent).toContain("This repository already holds other branches: main, dev, docs and 2 more. Spex leaves them alone.");
    expect(document.activeElement).toBe(within(confirm).getByRole("button", { name: "Cancel" }));
    fireEvent.click(document.activeElement!);
    expect(screen.queryByTestId("records-confirm")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(address()));
    expect(address().value).toBe(URL_);
    fireEvent.click(button("records-connect-submit"));
    fireEvent.click(within(await screen.findByTestId("records-confirm")).getByRole("button", { name: "Use it" }));
    await waitFor(() => expect(calls("records.connect")).toEqual([{ url: URL_ }, { url: URL_ }, { url: URL_, confirmed: true }]));
  });

  test("a refusal shows its message and its one terminal command, the address kept and focused", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await renderRecords(notConnected(), { open: false });
    answering("records.connect", () => { throw failing("Git couldn't sign in to git.example", `git ls-remote ${URL_}`); });
    enter(URL_);
    fireEvent.click(button("records-connect-submit"));
    const refused = await screen.findByTestId("records-connect-refused");
    expect(within(refused).getByRole("alert").textContent).toBe("Git couldn't sign in to git.example");
    expect(screen.getByTestId("records-connect-refused-command").textContent).toBe(`git ls-remote ${URL_}`);
    await waitFor(() => expect(document.activeElement).toBe(address()));
    fireEvent.click(within(refused).getByRole("button", { name: "Copy command" }));
    await waitFor(() => expect(within(refused).getByRole("button", { name: "Copy command" }).textContent).toBe("Copied"));
    expect(writeText).toHaveBeenCalledWith(`git ls-remote ${URL_}`);
    enter(`${URL_}2`);
    expect(screen.queryByTestId("records-connect-refused")).toBeNull();
  });
});

describe("RECORDS: the connected repository (space-163)", () => {
  test("it reads its address and who can read it; Refresh reads it again and its failure stands with its command", async () => {
    await renderRecords(base(), { open: false });
    const card = screen.getByTestId("records-connected");
    expect(screen.getByTestId("records-url").title).toBe(URL_);
    expect(card.textContent).toContain(ACCESS);
    const refresh = button("records-refresh");
    expect(refresh.title).toBe("Last refreshed 1m ago");
    fireEvent.click(refresh);
    await waitFor(() => expect(calls("records.refresh")).toEqual([{}]));
    deliver(base({ repository: connectedTo({ check: { phase: "running" } }) }));
    expect(refresh.textContent).toBe("Reading…");
    expect(refresh.disabled).toBe(true);
    deliver(base({ repository: connectedTo({ check: { phase: "failed", message: "Couldn't reach git.example", command: `git ls-remote ${URL_}` } }) }));
    const failed = screen.getByTestId("records-check-failed");
    expect(failed.textContent).toContain("Couldn't reach git.example");
    expect(screen.getByTestId("records-check-failed-command").textContent).toBe(`git ls-remote ${URL_}`);
    // A check nobody asked for is read, never announced.
    expect(within(failed).queryByRole("alert")).toBeNull();
  });

  test("Change… opens the address beneath, says what goes to the new repository, and gives focus back", async () => {
    await renderRecords(base(), { open: false });
    answering("records.connect", ({ confirmed }) => confirmed ? { status: "connected" } : { status: "confirm", reasons: [{ kind: "uploads", projects: 2 }] });
    fireEvent.click(button("records-change"));
    expect(address().value).toBe(URL_);
    await waitFor(() => expect(document.activeElement).toBe(address()));
    fireEvent.keyDown(address(), { key: "Escape" });
    expect(screen.queryByTestId("records-connect")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button("records-change")));
    fireEvent.click(button("records-change"));
    enter("git@git.example:jane/other.git");
    fireEvent.click(button("records-connect-submit"));
    const confirm = await screen.findByTestId("records-confirm");
    expect(confirm.textContent).toContain("Your global records and 2 synced projects will be sent to it.");
    // Escape answers the question first, then closes the form.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByTestId("records-confirm")).toBeNull();
    expect(screen.getByTestId("records-connect")).toBeTruthy();
    fireEvent.click(button("records-connect-submit"));
    fireEvent.click(within(await screen.findByTestId("records-confirm")).getByRole("button", { name: "Use it" }));
    await waitFor(() => expect(screen.queryByTestId("records-connect")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button("records-change")));
    expect(calls("records.connect").at(-1)).toEqual({ url: "git@git.example:jane/other.git", confirmed: true });
  });

  test("Disconnect asks inline, says nothing is deleted, and returns to the connecting form", async () => {
    await renderRecords(base(), { open: false });
    fireEvent.click(button("records-disconnect"));
    const confirm = confirmOf("records-disconnect");
    expect(confirm.textContent).toContain("Nothing is deleted here or in the repository");
    expect(document.activeElement).toBe(within(confirm).getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button("records-disconnect")));
    expect(calls("records.disconnect")).toHaveLength(0);
    fireEvent.click(button("records-disconnect"));
    home.current = notConnected();
    fireEvent.click(within(confirmOf("records-disconnect")).getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByTestId("records-not-connected")).toBeTruthy();
    expect(calls("records.disconnect")).toEqual([{}]);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("records-surface")));
  });

  test("Sync all syncs what has a branch, reads Syncing… while one runs, and rests where every sync waits for the reader", async () => {
    await renderRecords(base({}, [repo(), localRepo({ key: "b-spex" })]), { open: false });
    fireEvent.click(button("records-sync-all"));
    await waitFor(() => expect(calls("records.syncAll")).toEqual([{}]));
    deliver(repoState({ sync: RUNNING }));
    expect(button("records-sync-all").textContent).toBe("Syncing…");
    deliver(repoState({ sync: { ...RUNNING, quiet: true } }));
    expect(button("records-sync-all").disabled).toBe(false);
    deliver(base({ repositories: [ownRepo({ sync: { phase: "removed" } }), localRepo()] }));
    expect(button("records-sync-all").disabled).toBe(true);
  });

  test("a home whose Git is missing says so and offers no connection", async () => {
    await renderRecords(base({ git: { ok: false, guidance: "Install Git, then reopen Spex." } }), { open: false });
    expect(screen.getByTestId("records-no-git").textContent).toContain("Install Git, then reopen Spex.");
    expect(screen.queryByTestId("records-connected")).toBeNull();
    expect(screen.queryByTestId("records-projects")).toBeNull();
  });
});

describe("RECORDS: a project's first sync (space-163)", () => {
  const elsewhere = [{ branch: "project/academy", name: "academy" }, { branch: "project/infra", name: "infra" }];

  test("Sync… shows the branch to use, the reader's to change, and starts with it", async () => {
    await renderRecords(base({}, [localRepo()]), { open: false });
    expect(screen.getByTestId(`records-row-state-${KEY}`).textContent).toBe("On this computer only");
    const opener = button(`records-row-act-${KEY}`);
    expect(opener.textContent).toBe("Sync…");
    fireEvent.click(opener);
    const name = screen.getByTestId("records-branch-name") as HTMLInputElement;
    expect(name.value).toBe("project/academy");
    expect(document.activeElement).toBe(name);
    // Nothing to join, so nothing to choose between.
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.keyDown(name, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(calls("records.sync")).toHaveLength(0);
    fireEvent.click(opener);
    fireEvent.change(screen.getByTestId("records-branch-name"), { target: { value: "project/school" } });
    fireEvent.click(button("records-first-sync"));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, branch: { name: "project/school", existing: false } }]));
    await waitFor(() => expect(screen.queryByTestId(`records-first-${KEY}`)).toBeNull());
  });

  test("where the repository holds other projects, the one of the same name is chosen already", async () => {
    await renderRecords(base({ elsewhere }, [localRepo()]), { open: false });
    fireEvent.click(button(`records-row-act-${KEY}`));
    expect((screen.getByLabelText("One already there") as HTMLInputElement).checked).toBe(true);
    const pick = screen.getByTestId("records-branch-pick") as HTMLSelectElement;
    expect(pick.value).toBe("project/academy");
    expect(document.activeElement).toBe(pick);
    fireEvent.change(pick, { target: { value: "project/infra" } });
    fireEvent.click(button("records-first-sync"));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, branch: { name: "project/infra", existing: true } }]));
  });

  test("with no branch of its name a new one is offered first, an existing one chosen by hand", async () => {
    await renderRecords(base({ elsewhere: [elsewhere[1]!] }, [localRepo({ suggestedBranch: null })]), { open: false });
    fireEvent.click(button(`records-row-act-${KEY}`));
    expect((screen.getByLabelText("A new branch") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId("records-branch-name") as HTMLInputElement).value).toBe("");
    expect(button("records-first-sync").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("One already there"));
    expect(button("records-first-sync").disabled).toBe(true);
    fireEvent.change(screen.getByTestId("records-branch-pick"), { target: { value: "project/infra" } });
    expect(button("records-first-sync").disabled).toBe(false);
  });

  test("a refused first sync reads in the form, the name kept; one that stopped keeps its branch for Retry", async () => {
    await renderRecords(base({}, [localRepo()]), { open: false });
    commandMock.mockImplementationOnce(async () => { throw failing("Another project already uses this branch"); });
    fireEvent.click(button(`records-row-act-${KEY}`));
    fireEvent.click(button("records-first-sync"));
    expect((await screen.findByTestId("records-first-refused")).textContent).toContain("Another project already uses this branch");
    const name = screen.getByTestId("records-branch-name") as HTMLInputElement;
    expect(name.value).toBe("project/academy");
    await waitFor(() => expect(document.activeElement).toBe(name));
    fireEvent.click(button("records-first-sync"));
    await waitFor(() => expect(screen.queryByTestId(`records-first-${KEY}`)).toBeNull());
    deliver(base({}, [localRepo({ sync: { phase: "stopped", op: "sync", step: "push", cause: "unreachable", message: "Couldn't reach git.example", guidance: "Check the connection.", retry: true } })]));
    commandMock.mockClear();
    fireEvent.click(button(`records-row-act-${KEY}`));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, branch: { name: "project/academy", existing: false } }]));
    // The branch turned out taken: the row asks for one again.
    deliver(base({ elsewhere: [{ branch: "project/academy", name: "academy" }] }, [localRepo({ sync: { phase: "stopped", op: "sync", step: "check", cause: "refused", message: "The records repository has project/academy already", guidance: "Choose the branch again", retry: false } })]));
    expect(button(`records-row-act-${KEY}`).textContent).toBe("Sync…");
    fireEvent.click(button(`records-row-act-${KEY}`));
    expect((screen.getByLabelText("One already there") as HTMLInputElement).checked).toBe(true);
  });

  test("the global records ask for no branch", async () => {
    await renderRecords(base({ repositories: [ownRepo({ branch: null, lastSync: null }), localRepo()] }), { open: false });
    expect(screen.getByTestId(`records-row-state-${OWN}`).textContent).toBe("Never synced");
    fireEvent.click(screen.getByTestId(`records-row-more-${OWN}`));
    fireEvent.click(screen.getByTestId(`records-row-sync-${OWN}`));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: OWN }]));
  });
});

describe("RECORDS: projects not on this computer (space-163)", () => {
  const state = () => base({ elsewhere: [{ branch: "project/infra", name: "infra" }] });
  const row = () => screen.getByTestId("records-elsewhere-project/infra");

  test("each stands under its own heading with Open, which asks for a folder here", async () => {
    await renderRecords(state(), { open: false });
    expect(screen.getByRole("heading", { name: "Not on this computer" })).toBeTruthy();
    expect(within(row()).getByText("infra").title).toBe("project/infra");
    const open = within(row()).getByRole("button", { name: "Open infra" });
    fireEvent.click(open);
    const path = screen.getByTestId("records-open-project/infra-path") as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(path));
    fireEvent.keyDown(path, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(open));
    fireEvent.click(open);
    fireEvent.change(screen.getByTestId("records-open-project/infra-path"), { target: { value: "/code/infra" } });
    fireEvent.keyDown(screen.getByTestId("records-open-project/infra-path"), { key: "Enter" });
    await waitFor(() => expect(calls("records.open")).toEqual([{ branch: "project/infra", folder: "/code/infra" }]));
  });

  test("the native picker names the folder; a stopped open keeps its cause, its command and Retry", async () => {
    const pickDirectory = vi.fn(async () => "/code/infra");
    (window as { spexNative?: unknown }).spexNative = { pickDirectory };
    await renderRecords(state(), { open: false });
    fireEvent.click(within(row()).getByRole("button", { name: "Open infra" }));
    await waitFor(() => expect(calls("records.open")).toEqual([{ branch: "project/infra", folder: "/code/infra" }]));
    expect(pickDirectory).toHaveBeenCalledTimes(1);
    const opening = repo({ key: "infra-spex", name: "infra", branch: "project/infra", code: null, folder: null });
    deliver(base({}, [{ ...opening, sync: { ...RUNNING, op: "open", step: "check" } }]));
    expect(screen.getByTestId("records-row-state-infra-spex").textContent).toBe("Opening…");
    expect(screen.queryByTestId("records-row-pair-infra-spex")).toBeNull();
    deliver(base({}, [{ ...opening, sync: { phase: "stopped", op: "open", step: "check", cause: "reauth", message: "Git couldn't sign in", guidance: "Set up Git's sign-in.", command: `git ls-remote ${URL_}`, retry: true } }]));
    expect(screen.getByTestId("records-row-command-infra-spex").textContent).toBe(`git ls-remote ${URL_}`);
    fireEvent.click(button("records-row-act-infra-spex"));
    await waitFor(() => expect(calls("records.open")).toHaveLength(2));
  });

  test("one whose records are here already says how to sync them, and its branch is still there to choose", async () => {
    const guidance = "Choose Sync… on academy, then One already there and project/infra";
    await renderRecords(base({ elsewhere: [{ branch: "project/infra", name: "infra" }] }, [localRepo(), repo({
      key: "infra-spex", name: "infra", branch: "project/infra", code: null, folder: null,
      sync: { phase: "stopped", op: "open", step: "check", cause: "validation", message: "academy holds these records on this computer already", guidance, retry: false },
    })]), { open: false });
    expect(screen.queryByTestId("records-elsewhere")).toBeNull();
    expect(button("records-row-act-infra-spex").textContent).toBe("Details");
    fireEvent.click(button("records-row-act-infra-spex"));
    expect(screen.getByTestId("records-stopped").textContent).toContain(guidance);
    expect(screen.queryByTestId("records-retry")).toBeNull();
    fireEvent.click(button(`records-row-act-${KEY}`));
    fireEvent.click(screen.getByTestId("records-branch-existing"));
    fireEvent.change(screen.getByTestId("records-branch-pick"), { target: { value: "project/infra" } });
    fireEvent.click(button("records-first-sync"));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, branch: { name: "project/infra", existing: true } }]));
  });

  test("records here without their files pair with a chosen folder", async () => {
    (window as { spexNative?: unknown }).spexNative = { pickDirectory: vi.fn(async () => "/code/academy") };
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.rebind") return { id: KEY, name: "academy", path: fields.path, registeredAt: NOW };
      if (type === "project.list") return [];
      return answer(type, fields);
    });
    await renderRecords(base({}, [localRepo({ folder: null })]), { open: false });
    fireEvent.click(button(`records-row-pair-${KEY}`));
    await waitFor(() => expect(calls("project.rebind")).toEqual([{ projectId: KEY, path: "/code/academy" }]));
    // With a branch, the folder may still lack the code: the core pairs or
    // downloads it, as after an opening whose code stopped.
    commandMock.mockClear();
    deliver(base({}, [repo({ folder: null, sync: { phase: "stopped", op: "open", step: "code", cause: "unreachable", message: "Couldn't reach git.example", guidance: "Choose folder… for the code", retry: false } })]));
    fireEvent.click(button(`records-row-pair-${KEY}`));
    await waitFor(() => expect(calls("records.open")).toEqual([{ branch: "project/academy", folder: "/code/academy" }]));
    expect(calls("project.rebind")).toEqual([]);
  });
});

describe("RECORDS: a row's panel (DR-211)", () => {
  test("opening moves focus into it, Escape and Close give it back, and closing stops no sync", async () => {
    await renderRecords(repoState(), { open: false });
    const name = screen.getByTestId(`records-repo-${KEY}`);
    fireEvent.click(name);
    const panel = screen.getByTestId("records-repository");
    expect(document.activeElement).toBe(panel);
    deliver(repoState({ sync: RUNNING }));
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByTestId("records-repository")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(calls("records.cancel")).toHaveLength(0);
    fireEvent.click(name);
    fireEvent.click(button("records-repository-close"));
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  test("a project opened in this app offers Open project", async () => {
    useAppStore.setState({ projects: [{ id: KEY, name: "academy", path: "/code/academy", registeredAt: NOW, repository: { key: KEY, name: "academy" } }] });
    const { onOpenProject } = await renderRecords(base(), { open: false });
    fireEvent.click(button(`records-row-open-${KEY}`));
    expect(onOpenProject).toHaveBeenCalledWith(KEY);
  });

  test.each(["en", "zh"] as const)("every control of the forms reads at most 14 characters (%s)", async (language) => {
    activateLanguage(language);
    await renderRecords(base({ elsewhere: [{ branch: "project/infra", name: "infra" }] }, [localRepo()]), { open: false });
    fireEvent.click(button(`records-row-act-${KEY}`));
    fireEvent.click(button("records-change"));
    fireEvent.click(within(screen.getByTestId("records-elsewhere-project/infra")).getByRole("button"));
    for (const control of screen.getAllByRole("button")) {
      if (control.dataset.testid?.startsWith("records-repo-")) continue;
      expect((control.textContent ?? "").trim().length, control.textContent ?? "").toBeLessThanOrEqual(14);
    }
  });
});
