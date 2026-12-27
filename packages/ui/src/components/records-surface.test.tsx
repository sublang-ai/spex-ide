// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Records surface over a mocked client (DR-275): what re-reads it;
// Files & history with its repairs (space-46..space-56); a project's
// changes, its syncs and their one next act, choices, the explorer,
// reveal and copy, the copy law (space-27) and the roles assistive
// technology needs (space-44). Connecting, a first sync and the projects
// not on this computer are records-connect.test.tsx's.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { RecordsState, SessionInfo } from "@sublang/spex-core/protocol";

import { RecordsSurface } from "./RecordsSurface.js";
import { activateLanguage, i18n } from "../i18n.js";
import { SpexCommandError } from "../lib/client.js";
import { deliverServerMessageForTests, setClientForTests, useAppStore } from "../state/store.js";
import {
  CHOICES,
  CLONE,
  CONFLICTS,
  GIT_WORDS,
  HOME,
  INCOMING_INTENT,
  INCOMING_SESSION,
  INTENT_ID,
  KEY,
  MERGE_DIAGNOSTIC,
  NOW,
  OWN,
  REFUSED,
  RUNNING,
  SESSION_UNIT,
  SETTINGS_UNIT,
  answer,
  base,
  calls,
  commandMock,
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
  strayRemote,
} from "../fixtures/records-surface.js";

/** The opened row's one overflow control, "More", opened where it
 * stands closed (DR-209). */
function openMore(key: string = KEY): HTMLElement {
  const id = `records-row-more-${key}`;
  if (!screen.queryByTestId(`${id}-menu`)) fireEvent.click(screen.getByTestId(id));
  return screen.getByTestId(`${id}-menu`);
}
const phrase = (key: string = KEY): string => screen.getByTestId(`records-row-state-${key}`).textContent ?? "";
/** The row's one act beside its phrase. */
const act1 = (key: string = KEY): HTMLButtonElement => screen.getByTestId(`records-row-act-${key}`) as HTMLButtonElement;
/** The inline confirm whose controls carry the id. */
const confirmOf = (id: string): HTMLElement => screen.getByTestId(`${id}-confirm`).parentElement!;
const button = (id: string): HTMLButtonElement => screen.getByTestId(id) as HTMLButtonElement;

beforeEach(installClient);

afterEach(() => {
  cleanup();
  setClientForTests(undefined);
  vi.useRealTimers();
  activateLanguage("en");
});

describe("RECORDS: re-reads on events, never on a timer (space-2)", () => {
  test.each([
    { command: "records.disconnect", invoke: () => useAppStore.getState().recordsDisconnect() },
    { command: "records.stop", invoke: () => useAppStore.getState().recordsStop(KEY) },
    { command: "records.repair.decline", invoke: () => useAppStore.getState().recordsRepairDecline("repair", true) },
  ])("space-106, space-107: $command keeps a newer broadcast over its delayed reply and applies a current reply", async ({ command, invoke }) => {
    const old = repoState({ sync: RUNNING });
    const done = repoState({ sync: { phase: "done", at: NOW, sent: 1, received: 0, pushed: true } });
    await renderRecords(old);
    expect(phrase()).toBe("Sending…");
    let resolve!: (state: RecordsState) => void;
    let response = new Promise<RecordsState>((settle) => { resolve = settle; });
    commandMock.mockImplementation((type: string, fields: Record<string, unknown> = {}) =>
      type === command ? response : answer(type, fields));
    let pending!: Promise<unknown>;
    act(() => { pending = invoke(); });
    deliver(done);
    await act(async () => {
      resolve(old);
      await pending;
    });
    expect(useAppStore.getState().records).toBe(done);
    expect(act1().textContent).toBe("Sync");
    expect(act1().disabled).toBe(false);

    // No announcement overtakes this request: its reply still applies.
    const current = repoState({ sync: { phase: "done", at: NOW + 1, sent: 2, received: 1, pushed: true } });
    response = new Promise<RecordsState>((settle) => { resolve = settle; });
    act(() => { pending = invoke(); });
    await act(async () => {
      resolve(current);
      await pending;
    });
    expect(useAppStore.getState().records).toBe(current);
  });

  test("window focus re-reads; a records.state broadcast replaces the state wholesale, the opened project staying open", async () => {
    await renderRecords(base({}, [localRepo()]));
    expect(calls("records.get")).toHaveLength(1);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(calls("records.get")).toHaveLength(2));
    expect(phrase()).toBe("On this computer only");
    // Nothing to send or receive, its last sync is its phrase.
    deliver(repoState({ local: [], incoming: [] }));
    expect(phrase()).toBe("Synced 2h ago");
    expect(screen.queryByTestId(`records-row-act-${KEY}`)).toBeNull();
    // Something to receive outranks it, something to send both.
    deliver(repoState({ local: [] }));
    expect(phrase()).toBe("Newer in the repository");
    deliver(repoState());
    expect(phrase()).toBe("9 records to sync");
    expect(act1().textContent).toBe("Sync");
    expect(screen.getByTestId("records-repository")).toBeTruthy();
  });

  /** A session of the shown project as `session.state` carries it. */
  const sessionInfo = (over: Partial<SessionInfo> = {}): SessionInfo =>
    ({ id: "s1", projectId: KEY, projectPath: "/tmp/p1", createdAt: NOW, live: false, endedAt: NOW, players: [], initialVisible: [], turns: 1, failed: false, ...over }) as SessionInfo;
  const announce = (...messages: Parameters<typeof deliverServerMessageForTests>[0][]) =>
    act(() => {
      for (const message of messages) deliverServerMessageForTests(message);
    });
  const wait = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  test("space-131: session, ledger and configuration announcements re-read once, debounced by 300 ms, never on a timer", async () => {
    useAppStore.setState({ sessions: [sessionInfo()] });
    await renderRecords(repoState());
    const before = calls("records.get").length;
    vi.useFakeTimers();
    announce(
      { type: "session.state", session: sessionInfo({ turns: 2 }) },
      { type: "session.removed", sessionId: "s9", projectId: KEY },
      { type: "intents.changed", projectIds: [KEY] },
      { type: "config.state", state: { status: "missing", seeded: false, path: "/x" } as never },
    );
    wait(299);
    expect(calls("records.get")).toHaveLength(before);
    wait(1);
    expect(calls("records.get")).toHaveLength(before + 1);
    // Silence keeps it silent: a minute later, nothing has re-read.
    wait(60_000);
    expect(calls("records.get")).toHaveLength(before + 1);
  });

  test("space-131: a running turn's records re-read nothing; its start and settle, this page's intent and a new session re-read once", async () => {
    useAppStore.setState({ sessions: [sessionInfo()] });
    await renderRecords(repoState());
    let count = calls("records.get").length;
    const reread = (times: number) => {
      wait(300);
      count += times;
      expect(calls("records.get")).toHaveLength(count);
    };
    vi.useFakeTimers();

    // The turn starts: its first announcement re-reads (space-2).
    const running = sessionInfo({ live: true, turnActive: true, endedAt: null, turns: 2, title: "Fix it" });
    announce({ type: "session.state", session: running });
    reread(1);

    // Its records announce the same turn, and the ledger moves with
    // them: nothing re-reads while it runs (space-29).
    announce(
      { type: "session.state", session: { ...running, agentActiveMs: { captain: 10 } } },
      { type: "intents.changed", projectIds: [KEY] },
      { type: "session.state", session: { ...running, agentActiveMs: { captain: 20 } } },
      { type: "intents.changed", projectIds: [KEY] },
    );
    reread(0);
    wait(60_000);
    expect(calls("records.get")).toHaveLength(count);

    // An intent this page queues re-reads once the core accepts it.
    await act(async () => {
      await useAppStore.getState().queueIntent({ projectId: KEY, text: "Queued during the turn" });
    });
    expect(calls("intent.queue")).toHaveLength(1);
    reread(1);

    // A ledger change of a project with no running turn still re-reads,
    // alone or batched with the running one's.
    announce({ type: "intents.changed", projectIds: ["other"] });
    reread(1);
    announce({ type: "intents.changed", projectIds: [KEY, "other"] });
    reread(1);

    // The turn settles: one re-read shows what it stored.
    announce({ type: "session.state", session: { ...running, live: false, turnActive: false, endedAt: NOW + 1 } });
    reread(1);

    // A session the store never held re-reads on its first announcement.
    announce({ type: "session.state", session: sessionInfo({ id: "s2", turns: 0 }) });
    reread(1);
  });
});

describe("RECORDS: what needs fixing (space-1, space-46..space-56)", () => {
  const unpaired = (over: Record<string, unknown> = {}) => ({
    kind: "repository" as const,
    repository: "jane/infra-spex",
    name: "infra-spex",
    projectName: "Infra",
    group: "jane",
    directories: ["/code/infra"],
    sessions: 5,
    key: "jane/infra-spex|/code/infra",
    checked: [{ path: "/code/infra", here: true, repo: true }],
    proposal: { path: "/code/infra", from: "recorded" as const },
    ...over,
  });

  test("Files & history counts notices and opens neutral review, with a pending merge read in plain words", async () => {
    await renderRecords(
      repoState(
        { mergePending: true },
        {
          diagnostics: [
            { file: "workspace/jane/academy-spex/sessions/x.json", reason: "recorded at /Users/jane/code/infra", blocking: false },
            MERGE_DIAGNOSTIC,
          ],
        },
      ),
    );
    const issues = screen.getByTestId("records-issues");
    expect(issues.textContent).toBe("⚠Files & history (2)");
    expect(issues.className).toContain("amber");
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    fireEvent.click(issues);
    const list = screen.getByTestId("records-issues-list");
    expect(screen.getByRole("region", { name: "Review notices" })).toBe(list);
    expect(list.className).not.toContain("amber");
    expect(screen.getByTestId("records-issues-heading").textContent).toBe("Review notices");
    expect(list.textContent).toContain("Finish or abort the merge in your terminal");
    expect(list.textContent).not.toContain("MERGE_HEAD");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(list.textContent).toContain("sessions/x.json");
    expect(screen.getByTestId("records-merge-note").textContent).toContain("Finish or abort the merge in your terminal");
    fireEvent.click(screen.getByTestId("records-issues-close"));
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(issues));
    expect(issues.textContent).toBe("⚠Files & history (2)");
    fireEvent.click(issues);
    fireEvent.keyDown(screen.getByTestId("records-issues-close"), { key: "Escape" });
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
  });

  test("closing blocking review preserves its warning and a new blocker reopens it", async () => {
    const diagnostic = { file: "/records/home.yaml", reason: "could not read saved data", blocking: true };
    const initial = repoState({}, { diagnostics: [diagnostic] });
    await renderRecords(initial, { open: false });
    expect(screen.getByTestId("records-issues-heading").textContent).toBe("Needs attention");
    fireEvent.click(screen.getByTestId("records-issues-close"));
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    const review = screen.getByTestId("records-issues");
    await waitFor(() => expect(document.activeElement).toBe(review));
    expect(review.textContent).toBe("⚠Files & history (1)");
    expect(review.getAttribute("aria-expanded")).toBe("false");
    deliver({ ...initial, diagnostics: [{ ...diagnostic }] });
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    deliver(repoState({}, { diagnostics: [diagnostic, { ...diagnostic, file: "/records/new.yaml" }] }));
    expect(screen.getByTestId("records-issues-heading").textContent).toBe("Needs attention");
    expect(review.textContent).toBe("⚠Files & history (2)");
    expect(calls("records.repair.decline")).toHaveLength(0);
  });

  test.each(["en", "zh"] as const)("storage diagnostics in %s explain the next step and disclose technical details only on request", async (language) => {
    activateLanguage(language);
    const words = {
      heading: `⚠${i18n._("Files & history ({count})", { count: 2 })}`,
      generic: i18n._("Saved data needs attention"),
      repair: i18n._("Spex could not use this saved file."),
      blocking: i18n._("This must be resolved before using the affected data."),
      details: i18n._("Technical details"),
    };
    const diagnostics: RecordsState["diagnostics"] = [
      // Technical text never chooses a remedy.
      { file: "/records/home.yaml", reason: "unsupported legacy schema 1", blocking: true },
      { file: "/records/other.json", reason: "<script>diagnostic text</script>", blocking: false },
    ];
    await renderRecords(repoState({}, { diagnostics }), { open: false });
    expect(screen.getByTestId("records-issues").textContent).toBe(words.heading);
    expect(screen.getByTestId("records-issues").getAttribute("aria-expanded")).toBe("true");
    const rows = screen.getAllByTestId("records-diagnostic");
    expect(rows).toHaveLength(diagnostics.length);
    const summaries = [words.generic, words.generic];
    const guidance = [words.repair, words.repair];
    for (const [index, row] of rows.entries()) {
      const entry = diagnostics[index]!;
      expect(within(row).getByText(summaries[index]!).closest("details")).toBeNull();
      expect(within(row).getByText(guidance[index]!).closest("details")).toBeNull();
      const impact = within(row).queryByTestId("records-diagnostic-impact");
      if (entry.blocking) expect(impact?.textContent).toBe(words.blocking);
      else expect(impact).toBeNull();
      const details = row.querySelector("details")!;
      expect(details.open).toBe(false);
      expect(within(row).getByText(entry.file).closest("details")).toBe(details);
      expect(within(row).getByText(entry.reason).closest("details")).toBe(details);
      fireEvent.click(within(row).getByText(words.details));
      expect(details.open).toBe(true);
      expect(details.textContent).toContain(entry.file);
      expect(details.textContent).toContain(entry.reason);
    }
    expect(screen.getByTestId("records-issues-list").querySelector("script")).toBeNull();
    expect(calls("project.rebind")).toHaveLength(0);
  });

  test("a named project groups saved work and proposes only the existing folder the core checked (space-46, space-53, space-47)", async () => {
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.rebind") return { id: "jane/infra-spex", name: "infra", path: fields.path, registeredAt: 1 };
      if (type === "project.list") return [];
      return (await import("../fixtures/records-surface.js")).answer(type, fields);
    });
    const { onOpenProject } = await renderRecords(
      repoState({}, { diagnostics: [{ file: "workspace/jane/infra-spex", reason: "no working folder pairs it", blocking: false, repair: unpaired() }] }),
      { open: false },
    );
    // Displaying it settles nothing: it still counts (space-54).
    expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (1)");
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    expect(row.dataset.kind).toBe("repository");
    // The actual project name heads its conversation group; the
    // historical folder is separate evidence (space-46).
    expect(within(row).getByTestId("records-repair-title").textContent).toBe("Infra");
    expect(row.textContent).not.toContain("infra-spex");
    expect(within(row).getByTestId("records-repair-folder").textContent).toBe("Previously used folder/code/infra");
    expect(screen.getByTestId("records-issues-list").textContent).toContain("Conversation history is saved on this computer. To work on a project again, locate its files.");
    expect(row.textContent).not.toContain("To work on");
    // Its controls, in their order (space-47).
    expect(within(row).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Use /code/infra",
      "Locate folder…",
      "Dismiss",
    ]);

    // One gesture pairs the records with the folder, their key naming the
    // project, the recorded folders riding as aliases.
    fireEvent.click(within(row).getByRole("button", { name: "Use /code/infra" }));
    await waitFor(() =>
      expect(calls("project.rebind")).toEqual([
        { projectId: "jane/infra-spex", path: "/code/infra", aliases: ["/code/infra"] },
      ]),
    );
    const resolved = await screen.findByTestId("records-repair-resolved");
    expect(resolved.textContent).toContain("Project folder saved: /code/infra");
    fireEvent.click(within(resolved).getByRole("button", { name: "Open project" }));
    expect(onOpenProject).toHaveBeenCalledWith("jane/infra-spex");
  });

  test.each(["en", "zh"] as const)("DR-281: space-46 previews and counts arrive without Refresh in %s", async (language) => {
    activateLanguage(language);
    const reading = language === "en" ? "Reading sessions…" : "正在读取会话…";
    const task = (over: Record<string, unknown>) => repoState({}, { diagnostics: [{
      file: "workspace/jane/infra-spex", reason: "no folder", blocking: false, repair: unpaired(over),
    }] });
    const { onOpenSession } = await renderRecords(task({ reading: true, sessions: 0 }), { open: false });
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    expect(row.textContent).toContain(reading);
    const conversations = [{ id: "infra-plan", title: "Plan an upgrade" }];
    deliver(task({ reading: true, sessions: 4, conversations }));
    expect(row.textContent).not.toContain("4");
    expect(row.textContent).not.toContain(i18n._("and {count} more", { count: 3 }));
    fireEvent.click(within(row).getByRole("button", { name: "Plan an upgrade" }));
    expect(onOpenSession).not.toHaveBeenCalled();
    expect(screen.queryByTestId("records-conversation-error")).toBeNull();

    act(() => useAppStore.setState({ sessions: [{
      id: "infra-plan", projectId: "jane/infra-spex", projectPath: "/code/infra",
      createdAt: NOW, live: false, endedAt: NOW, players: [], initialVisible: [], turns: 1, failed: false,
    }] }));
    expect(onOpenSession).toHaveBeenCalledWith("infra-plan");
    fireEvent.click(within(row).getByTestId("records-repair-choose"));
    const field = within(row).getByTestId("records-repair-path");
    fireEvent.change(field, { target: { value: "/my/infra" } });
    expect(row.textContent).not.toContain("4");
    deliver(task({ sessions: 5, conversations: [...conversations, { title: "Review the upgrade" }] }));
    expect(row.textContent).not.toContain(reading);
    expect(row.textContent).toContain(language === "en" ? "5 saved conversations" : "已保存 5 段会话");
    expect(row.textContent).toContain("Review the upgrade");
    expect(row.textContent).toContain(i18n._("and {count} more", { count: 3 }));
    expect((field as HTMLInputElement).value).toBe("/my/infra");
    expect(document.activeElement).toBe(field);
    expect(onOpenSession).toHaveBeenCalledTimes(1);
  });

  test("saved work is optional, recognizable, and one folder choice includes every conversation", async () => {
    const repair = unpaired({
      name: "slalph-spex", group: "slalph", projectName: undefined,
      sessions: 5, proposal: undefined,
      directories: ["/Users/jane/Projects", "/old/other"],
      checked: [{ path: "/Users/jane/Projects", here: true, repo: false }],
      conversations: [
        { id: "onboarding", title: "Plan the onboarding flow", updatedAt: NOW },
        { updatedAt: NOW - 86_400_000 },
        {},
      ],
    });
    await renderRecords(repoState({}, { diagnostics: [{ file: "workspace/slalph/slalph-spex", reason: "no working folder", blocking: false, repair }] }), { open: false });
    const review = screen.getByRole("button", { name: "Files & history — 1 notice" });
    expect(review.className).toContain("amber");
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    fireEvent.click(review);
    const row = screen.getByTestId("records-repair");
    expect(screen.getAllByTestId("records-repair")).toHaveLength(1);
    expect(row.textContent).not.toContain("slalph");
    expect(within(row).getByTestId("records-repair-title").textContent).toBe("Earlier conversations");
    expect(row.textContent).toContain("5 saved conversations");
    expect(screen.getByTestId("records-issues-list").textContent).toContain("Conversation history is saved on this computer. You can read the conversations now. To work on a project again, locate its files.");
    expect(screen.getByTestId("records-issues-list").className).not.toContain("amber");
    expect(row.textContent).not.toContain("You can read");
    expect(screen.getByTestId("records-issues-list").textContent).not.toContain("If you don’t have");
    expect(within(row).getByTestId("records-repair-folder").textContent).toBe("Previously used folders~/Projects/old/other");
    expect(row.textContent).toContain("Plan the onboarding flow");
    expect(row.textContent).toContain("Conversation saved");
    expect(row.textContent).toContain("Untitled conversation");
    expect(row.textContent).toContain("and 2 more");
    const conversations = within(row).getByRole("list", { name: "Saved conversations" });
    expect(within(conversations).getAllByRole("listitem")).toHaveLength(3);
    expect(conversations.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(3);
    expect(within(conversations).getAllByRole("button")).toHaveLength(1);
    const details = row.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(within(row).getByText("This is not the main folder of a Git project.").closest("details")).toBe(details);
    fireEvent.click(within(row).getByRole("button", { name: "Locate folder…" }));
    const field = within(row).getByLabelText("Project folder on this computer") as HTMLInputElement;
    expect(field.value).toBe("");
    expect(row.textContent).toContain("Select the existing folder used for this work. This does not create or download a project.");
    expect(row.textContent).toContain("This folder will be used for all 5 conversations listed here.");
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(within(row).getByRole("button", { name: "Locate folder…" })));
    expect(calls("project.rebind")).toHaveLength(0);
  });

  test("each named project keeps its own conversation history and folder choice, even when names match", async () => {
    const first = unpaired({ repository: "one/atlas-spex", key: "one-atlas", projectName: "Atlas", proposal: undefined, directories: ["/code/first-atlas"], sessions: 1, conversations: [{ id: "first-chat", title: "Plan the Atlas release", updatedAt: NOW }] });
    const second = unpaired({ repository: "two/atlas-spex", key: "two-atlas", projectName: "Atlas", proposal: undefined, directories: ["/code/second-atlas"], sessions: 2, conversations: [{ id: "second-chat", title: "Review the project guide", updatedAt: NOW }] });
    const unknown = unpaired({ repository: "jane/jane-spex", key: "earlier-work", projectName: undefined, proposal: undefined, directories: ["/code/other"], sessions: 1, conversations: [{ id: "earlier-chat", title: "Explore an idea" }] });
    const diagnostics = [first, second, unknown].map((repair) => ({ file: `workspace/${repair.repository}`, reason: "no working folder", blocking: false, repair }));
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.rebind") return { id: fields.projectId, name: "Atlas", path: fields.path, registeredAt: 1 };
      if (type === "project.list") return [];
      return answer(type, fields);
    });
    const indexed: SessionInfo[] = ([[first, "first-chat"], [second, "second-chat"], [unknown, "earlier-chat"]] as const).map(([repair, id]) => ({
      id, projectId: repair.repository, projectPath: repair.directories[0]!,
      createdAt: NOW, live: false, endedAt: NOW, players: [], initialVisible: [], turns: 1, failed: false,
    }));
    useAppStore.setState({ sessions: indexed });
    const { onOpenSession } = await renderRecords(repoState({}, { diagnostics }), { open: false });
    fireEvent.click(screen.getByTestId("records-issues"));
    const rows = screen.getAllByTestId("records-repair");
    expect(rows.map((row) => within(row).getByTestId("records-repair-title").textContent)).toEqual(["Atlas", "Atlas", "Earlier conversations"]);
    expect(rows[0]!.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    // Reading a conversation needs no folder selection, even when its project is unpaired.
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Review the project guide" }));
    expect(onOpenSession).toHaveBeenCalledWith("second-chat");
    expect(calls("project.rebind")).toHaveLength(0);
    expect(screen.queryByTestId("records-repair-path")).toBeNull();
    // A later removal leaves the old preview visible until Refresh.
    // It must stay on Records, never opening a previously selected conversation.
    act(() => deliverServerMessageForTests({ type: "session.removed", sessionId: "second-chat", projectId: "two/atlas-spex" }));
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Review the project guide" }));
    expect(onOpenSession).toHaveBeenCalledTimes(1);
    expect(within(rows[1]!).getByTestId("records-conversation-error").textContent).toBe("This conversation is no longer listed. Refresh this list and try again.");
    expect(calls("project.rebind")).toHaveLength(0);
    act(() => useAppStore.setState({ sessions: indexed }));
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Review the project guide" }));
    expect(onOpenSession).toHaveBeenCalledTimes(2);
    expect(within(rows[1]!).queryByTestId("records-conversation-error")).toBeNull();
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Locate folder…" }));
    expect(rows[1]!.textContent).toContain("Where are this project’s files?");
    expect(rows[1]!.textContent).toContain("This folder will be used for all 2 conversations listed here.");
    fireEvent.change(within(rows[1]!).getByLabelText("Project folder on this computer"), { target: { value: "/restored/atlas" } });
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Use this folder" }));
    await screen.findByTestId("records-repair-resolved");
    expect(calls("project.rebind")).toEqual([{ projectId: "two/atlas-spex", path: "/restored/atlas", aliases: ["/code/second-atlas"] }]);
    expect(screen.getAllByTestId("records-repair")).toEqual([rows[0], rows[2]]);
    expect(within(rows[0]!).getByRole("button", { name: "Plan the Atlas release" })).toBeTruthy();
    expect(within(rows[2]!).getByRole("button", { name: "Explore an idea" })).toBeTruthy();
    expect(calls("records.repair.decline")).toHaveLength(0);
  });

  test("a folder choice keeps validation beside that field, preserves the draft, and prevents duplicate submission", async () => {
    let resolve!: (value: unknown) => void;
    let reject!: (reason: Error) => void;
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.rebind") return new Promise((yes, no) => { resolve = yes; reject = no; });
      if (type === "project.list") return [];
      return answer(type, fields);
    });
    await renderRecords(repoState({}, { diagnostics: [{ file: "workspace/jane/infra-spex", reason: "no folder", blocking: false, repair: unpaired({ proposal: undefined }) }] }), { open: false });
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    fireEvent.click(within(row).getByRole("button", { name: "Locate folder…" }));
    const field = within(row).getByLabelText("Project folder on this computer") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "/code/parent" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(calls("project.rebind")).toHaveLength(1);
    expect(field.disabled).toBe(true);
    expect((within(row).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("records-issues-close") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("records-issues") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("records-issues-close"));
    fireEvent.keyDown(screen.getByTestId("records-issues-list"), { key: "Escape" });
    expect(screen.getByTestId("records-repair-path")).toBe(field);
    await act(async () => reject(new Error("/code/parent is not the main folder of a Git project. Choose an existing project folder.")));
    const error = within(row).getByRole("alert");
    expect(field.value).toBe("/code/parent");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toContain(error.id);
    expect((screen.getByTestId("records-issues-close") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(field, { target: { value: "/code/parent/infra" } });
    expect(field.getAttribute("aria-invalid")).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "Use this folder" }));
    await act(async () => resolve({ id: "jane/infra-spex", name: "infra", path: "/code/parent/infra", registeredAt: 1 }));
    expect((await screen.findByTestId("records-repair-resolved")).textContent).toContain("Project folder saved: /code/parent/infra");
    expect(calls("project.rebind")).toEqual([
      { projectId: "jane/infra-spex", path: "/code/parent", aliases: ["/code/infra"] },
      { projectId: "jane/infra-spex", path: "/code/parent/infra", aliases: ["/code/infra"] },
    ]);
  });

  test("a repair stays answerable while the project's records sync: the sync refuses nothing (space-47, space-21)", async () => {
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.rebind") return { id: KEY, name: "academy", path: fields.path, registeredAt: 1 };
      if (type === "project.list") return [];
      return (await import("../fixtures/records-surface.js")).answer(type, fields);
    });
    const repair = unpaired({ repository: KEY, name: KEY.split("/").pop(), key: `${KEY}|/code/infra` });
    await renderRecords(
      repoState(
        { sync: { ...RUNNING, step: "apply", cancelable: false } },
        { diagnostics: [{ file: `workspace/${KEY}`, reason: "no working folder pairs it", blocking: false, repair }] },
      ),
      { open: false },
    );
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    const add = within(row).getByTestId("records-repair-use") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    expect((within(row).getByRole("button", { name: "Locate folder…" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(add);
    await waitFor(() => expect(calls("project.rebind")).toEqual([{ projectId: KEY, path: "/code/infra", aliases: ["/code/infra"] }]));
  });

  test("a project folder whose records are missing offers Remove project, behind an inline confirm (space-46, projects-9)", async () => {
    const { answer } = await import("../fixtures/records-surface.js");
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "project.remove") return null;
      if (type === "project.list") return [];
      return answer(type, fields);
    });
    const repair = {
      kind: "folder" as const,
      repository: "jane/old-spex",
      directories: ["/code/old"],
      sessions: 0,
      key: "folder|/code/old",
    };
    await renderRecords(
      repoState({}, { diagnostics: [{ file: "home.yaml", reason: "/code/old names a clone that is missing", blocking: false, repair }] }),
      { open: false },
    );
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    expect(row.dataset.kind).toBe("folder");
    expect(row.textContent).toContain("/code/old");
    expect(row.textContent).toContain("The saved work for this folder is no longer on this computer.");
    expect(within(row).queryByTestId("records-repair-use")).toBeNull();
    // The Overview tab's word for the same act (projects-9, DR-172).
    expect(within(row).getByTestId("records-repair-remove").textContent).toBe("Remove project");
    fireEvent.click(within(row).getByRole("button", { name: "Remove project" }));
    expect(row.textContent).toContain("Remove this project? Its files stay.");
    // Cancel is the safe default (DR-010 §4).
    expect(document.activeElement).toBe(within(row).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(calls("project.remove")).toEqual([{ projectId: "jane/old-spex", confirm: true }]),
    );
    const resolved = await screen.findByTestId("records-repair-resolved");
    expect(resolved.textContent).toContain("/code/old · removed");
    expect(within(resolved).queryByRole("button", { name: "Open project" })).toBeNull();
  });

  test.each([
    { here: false, unknown: false, finding: "a missing folder" },
    { here: true, unknown: false, finding: "a parent folder that is not a Git project" },
    { here: true, unknown: true, finding: "a folder whose check timed out" },
  ])("$finding offers the folder editor without claiming that files were deleted (space-53)", async ({ here, unknown }) => {
    const repair = unpaired({
      directories: ["/gone/worktree"],
      sessions: 2,
      key: "jane/infra-spex|/gone/worktree",
      checked: [{ path: "/gone/worktree", here, repo: false, ...(unknown ? { unknown: true } : {}) }],
      proposal: undefined,
    });
    await renderRecords(repoState({}, { diagnostics: [{ file: "workspace/jane/infra-spex", reason: "no working folder pairs it", blocking: false, repair }] }), { open: false });
    fireEvent.click(screen.getByTestId("records-issues"));
    const row = screen.getByTestId("records-repair");
    expect(within(row).getByTestId("records-repair-title").textContent).toBe("Infra");
    expect(within(row).queryByText("This is not the main folder of a Git project.") !== null).toBe(here && !unknown);
    expect(within(row).queryByText("This folder was not found.") !== null).toBe(!here && !unknown);
    expect(within(row).queryByTestId("records-repair-use")).toBeNull();
    expect(within(row).getAllByRole("button").map((button) => button.textContent)).toEqual(["Locate folder…", "Dismiss"]);
    // "Locate folder…" opens the row as an editor over the recorded path:
    // "Use this folder" and Cancel, Escape cancelling, its note a phrase
    // (space-47).
    fireEvent.click(within(row).getByRole("button", { name: "Locate folder…" }));
    const path = within(row).getByLabelText("Project folder on this computer") as HTMLInputElement;
    expect(path.value).toBe("");
    expect(row.textContent).toContain("Select the existing folder used for this work. This does not create or download a project.");
    expect(within(row).getByTestId("records-repair-submit").textContent).toBe("Use this folder");
    fireEvent.change(path, { target: { value: "" } });
    fireEvent.click(within(row).getByTestId("records-repair-submit"));
    expect(within(row).getByRole("alert").textContent).toBe("Choose an existing project folder");
    fireEvent.keyDown(path, { key: "Escape" });
    expect(within(row).queryByTestId("records-repair-submit")).toBeNull();
    expect(screen.getByTestId("records-issues-list")).toBeTruthy();
    fireEvent.click(within(row).getByRole("button", { name: "Locate folder…" }));
    fireEvent.keyDown(within(row).getByRole("button", { name: "Cancel" }), { key: "Escape" });
    expect(within(row).queryByTestId("records-repair-submit")).toBeNull();
    expect(screen.getByTestId("records-issues-list")).toBeTruthy();
    expect(document.activeElement).toBe(within(row).getByRole("button", { name: "Locate folder…" }));
    expect(calls("project.rebind")).toHaveLength(0);
  });

  test.each(["en", "zh"] as const)("dismissed saved work stays reachable through a named neutral control in %s", async (language) => {
    activateLanguage(language);
    const repair = unpaired({
      checked: [{ path: "/code/infra", here: false, repo: false }],
      proposal: undefined,
      declined: NOW - 60_000,
    });
    await renderRecords(repoState({}, { diagnostics: [{ file: "workspace/jane/infra-spex", reason: "no working folder pairs it", blocking: false, repair }] }), { open: false });
    // It counts as no issue, but the control stays reachable — and
    // with nothing unanswered it stops wearing attention's colour.
    const issues = screen.getByTestId("records-issues");
    expect(issues.textContent).toBe(i18n._("Files & history"));
    expect(issues.title).toBe("");
    expect(issues.getAttribute("aria-label")).toBe(i18n._("Files & history"));
    expect(issues.className).not.toContain("amber");
    fireEvent.click(issues);
    expect(screen.getByTestId("records-issues-list").className).not.toContain("amber");
    const dismissed = screen.getByTestId("records-dismissed") as HTMLDetailsElement;
    expect(dismissed.open).toBe(false);
    expect(dismissed.querySelector("summary")?.textContent).toBe(i18n._("Dismissed ({count})", { count: 1 }));
    expect(screen.queryByTestId("records-folder-review")).toBeNull();
    fireEvent.click(dismissed.querySelector("summary")!);
    const row = screen.getByTestId("records-repair-declined");
    expect(within(row).getByTestId("records-repair-title").textContent).toBe("Infra");
    expect(row.textContent).not.toContain("For later");
    expect(within(row).getByRole("button", { name: i18n._("Locate folder…") })).toBeTruthy();
    expect(within(row).queryByRole("button", { name: i18n._("Dismiss") })).toBeNull();
    expect(within(row).getByRole("button", { name: i18n._("Show again") })).toBeTruthy();
  });

  test("Dismiss reduces the core count, keeps unrelated notices, and conversation return requests reopen dismissed tasks", async () => {
    const repairs = [unpaired(), unpaired({ repository: "jane/docs-spex", key: "docs", projectName: "Docs" })];
    const deferred = new Set<string>();
    let otherNotice = true;
    const report = (): RecordsState => repoState({}, { diagnostics: [
      ...repairs.map((repair) => ({ file: `workspace/${repair.repository}`, reason: "no folder", blocking: false,
        repair: deferred.has(repair.key) ? { ...repair, declined: NOW } : repair })),
      ...(otherNotice ? [{ file: "/older.json", reason: "unsupported format", blocking: false }] : []),
    ] });
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "records.repair.decline") {
        deferred.add(String(fields.repair));
        home.current = report();
        return home.current;
      }
      return answer(type, fields);
    });
    const { view, onOpenSession, onOpenProject } = await renderRecords(report(), { open: false });
    expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (3)");
    fireEvent.click(screen.getByTestId("records-issues"));
    fireEvent.click(within(screen.getAllByTestId("records-repair")[0]!).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (2)"));
    const notice = screen.getByTestId("records-deferred-notice");
    expect(notice.textContent).toBe("Moved to Dismissed in Records → Files & history. Your conversations are kept.");
    expect(notice.closest(".sr-only")).toBeNull();
    fireEvent.click(within(screen.getByTestId("records-repair")).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (1)"));
    expect(screen.getByTestId("records-diagnostic")).toBeTruthy();
    expect(screen.getAllByTestId("records-deferred-notice")).toHaveLength(1);
    otherNotice = false;
    deliver(report());
    expect(screen.getByTestId("records-issues").textContent).toBe("Files & history");
    fireEvent.click(screen.getByTestId("records-issues"));
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    const consume = vi.fn();
    view.rerender(<RecordsSurface onOpenSession={onOpenSession} onOpenProject={onOpenProject} reviewRequest={1} onReviewOpened={consume} />);
    expect((screen.getByTestId("records-dismissed") as HTMLDetailsElement).open).toBe(true);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("records-repair-declined")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Locate folder…" })).toHaveLength(2);
    view.rerender(<RecordsSurface onOpenSession={onOpenSession} onOpenProject={onOpenProject} onReviewOpened={consume} />);
    fireEvent.click(screen.getByTestId("records-issues"));
    expect(screen.queryByTestId("records-issues-list")).toBeNull();
    view.rerender(<RecordsSurface onOpenSession={onOpenSession} onOpenProject={onOpenProject} reviewRequest={2} onReviewOpened={consume} />);
    expect((screen.getByTestId("records-dismissed") as HTMLDetailsElement).open).toBe(true);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(calls("project.rebind")).toHaveLength(0);
  });

  test("diagnostics and a blocking repair have no dismissal control, including an old declined blocker", async () => {
    const diagnostics: RecordsState["diagnostics"] = [
      { file: "/old/no-capability.json", reason: "unsupported format", blocking: false },
      { file: "/unknown.json", reason: "unsupported legacy schema 1", blocking: false },
      { file: "/folder.json", reason: "missing folder", blocking: false },
      { file: "/blocked.json", reason: "blocked import", blocking: true },
      { file: "/blocked-repair", reason: "blocked folder", blocking: true, repair: unpaired({ declined: NOW }) },
    ];
    await renderRecords(repoState({}, { diagnostics, issues: 5 }), { open: false });
    expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (5)");
    expect(screen.queryByTestId("records-dismissed")).toBeNull();
    expect(screen.getAllByTestId("records-diagnostic")).toHaveLength(4);
    expect(screen.queryByTestId("records-notice-dismiss")).toBeNull();
    expect(screen.queryByTestId("records-repair-decline")).toBeNull();
    expect(screen.getByTestId("records-repair")).toBeTruthy();
    expect(screen.getByTestId("records-folder-review").className).toContain("amber");
  });

  test("active outcomes keep their places and focus while dismissed repairs move into their own section", async () => {
    const pair = (name: string) => ({
      file: `workspace/jane/${name}-spex`, reason: "no working folder", blocking: false,
      repair: unpaired({ repository: `jane/${name}-spex`, projectName: name, key: name,
        directories: [`/code/${name}`], proposal: { path: `/code/${name}`, from: "recorded" as const } }),
    });
    const rows = { infra: pair("infra"), slc: pair("slc"), docs: pair("docs") };
    type Name = keyof typeof rows;
    const standing = new Map<Name, "open" | "declined">([["infra", "open"], ["slc", "open"], ["docs", "open"]]);
    const report = (): RecordsState => repoState({}, {
      diagnostics: [...standing].map(([name, how]) =>
        how === "declined" ? { ...rows[name], repair: { ...rows[name].repair, declined: NOW } } : rows[name]),
    });
    commandMock.mockImplementation(async (type: string, fields: Record<string, unknown> = {}) => {
      if (type === "records.repair.decline") {
        standing.set(fields.repair as Name, fields.declined ? "declined" : "open");
        return home.current = report();
      }
      if (type === "project.rebind") {
        const name = (Object.keys(rows) as Name[]).find((entry) => rows[entry].repair.repository === fields.projectId)!;
        standing.delete(name);
        home.current = report();
        return { id: fields.projectId, name, path: fields.path, registeredAt: 1 };
      }
      if (type === "project.list") return [];
      return answer(type, fields);
    });
    const { onOpenProject } = await renderRecords(report(), { open: false });
    fireEvent.click(screen.getByTestId("records-issues"));
    const items = () => within(screen.getByTestId("records-folder-review")).getAllByRole("listitem");
    const at = (index: number) => items()[index]!;
    fireEvent.click(within(at(0)).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (2)"));
    const dismissed = screen.getByTestId("records-dismissed") as HTMLDetailsElement;
    expect(dismissed.open).toBe(false);
    expect(items()).toHaveLength(2);
    expect(at(0).textContent).toContain("slc");
    expect(live()).toBe("Moved to Dismissed in Records → Files & history. Your conversations are kept.");
    await waitFor(() => expect(document.activeElement).toBe(dismissed.querySelector("summary")));

    fireEvent.click(within(at(1)).getByTestId("records-repair-use"));
    await waitFor(() => expect(at(1).dataset.testid).toBe("records-repair-resolved"));
    expect(at(1).textContent).toContain("Project folder saved: /code/docs");
    expect(screen.getByTestId("records-issues").textContent).toBe("⚠Files & history (1)");
    await waitFor(() => expect(document.activeElement).toBe(within(at(0)).getByTestId("records-repair-use")));
    deliver(home.current);
    expect(items().map((item) => item.dataset.testid)).toEqual(["records-repair", "records-repair-resolved"]);

    fireEvent.click(screen.getByTestId("records-refresh"));
    await waitFor(() => expect(items()).toHaveLength(1));
    expect(at(0).textContent).toContain("slc");
    fireEvent.click(within(at(0)).getByTestId("records-repair-use"));
    await waitFor(() => expect(at(0).dataset.testid).toBe("records-repair-resolved"));
    expect(screen.getByTestId("records-issues").textContent).toBe("Files & history");
    const openSlc = within(at(0)).getByRole("button", { name: "Open project" });
    await waitFor(() => expect(document.activeElement).toBe(openSlc));
    fireEvent.click(openSlc);
    expect(onOpenProject).toHaveBeenCalledWith("jane/slc-spex");

    fireEvent.click(dismissed.querySelector("summary")!);
    fireEvent.click(within(screen.getByTestId("records-repair-declined")).getByTestId("records-repair-use"));
    await waitFor(() => expect(screen.queryByTestId("records-dismissed")).toBeNull());
    const infraOutcome = items().find((row) => row.textContent?.includes("/code/infra"))!;
    expect(infraOutcome.dataset.testid).toBe("records-repair-resolved");
    await waitFor(() => expect(document.activeElement).toBe(within(infraOutcome).getByRole("button", { name: "Open project" })));
    expect(home.current.diagnostics).toEqual([]);
    expect(items()).toHaveLength(2);
    fireEvent.click(screen.getByTestId("records-refresh"));
    await waitFor(() => expect(screen.queryByTestId("records-issues-list")).toBeNull());
  });

});

describe("RECORDS: changes (space-7, space-8, space-10)", () => {
  test("local units group by kind in order with their labels and details; a session row opens its session", async () => {
    const { onOpenSession } = await renderRecords(repoState());
    const list = screen.getByTestId("records-local-list");
    const headings = within(list).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Sessions", "Intents", "Authoring", "Packages", "Settings", "Code", "Sync rules", "Other"]);
    const session = screen.getByTestId("records-unit-mine-sessions/s1");
    expect(session.textContent).toContain("Fix the login redirect");
    expect(session.textContent).toContain("12 turns");
    expect(session.textContent).toContain("updated");
    fireEvent.click(within(session).getByRole("button", { name: "Open session" }));
    expect(onOpenSession).toHaveBeenCalledWith("s1");
    // A deleted session offers nothing to open; an intent row offers no
    // diff, the environment one does (space-10).
    const deleted = screen.getByTestId("records-unit-mine-sessions/s9");
    expect(deleted.textContent).toContain("deleted");
    expect(within(deleted).queryByRole("button", { name: "Open session" })).toBeNull();
    const intent = screen.getByTestId(`records-unit-mine-intents/${INTENT_ID}`);
    expect(intent.textContent).toContain("Tighten the expiry tests");
    expect(within(intent).queryByRole("button", { name: "View diff" })).toBeNull();
    expect(screen.getByTestId("records-unit-mine-authoring/triage").textContent).toContain("Triage incoming issues");
    expect(within(screen.getByTestId("records-unit-mine-environment")).getByRole("button", { name: "View diff" })).toBeTruthy();
    expect(within(screen.getByTestId("records-unit-mine-project.json")).getByRole("button", { name: "View diff" })).toBeTruthy();
    expect(within(screen.getByTestId("records-unit-mine-.gitignore")).getByRole("button", { name: "View diff" })).toBeTruthy();
    expect(within(screen.getByTestId("records-unit-mine-notes.txt")).getByRole("button", { name: "View diff" })).toBeTruthy();
  });

  test("a side with nothing waiting takes no room", async () => {
    await renderRecords(repoState({ local: [], incoming: [INCOMING_INTENT] }));
    expect(screen.getByRole("heading", { name: "To receive (1)" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^To send/ })).toBeNull();
  });

  test("View diff shows the line diff in place for the right side and Hide diff removes it", async () => {
    await renderRecords(repoState({ incoming: [{ ...SETTINGS_UNIT }] }));
    const row = screen.getByTestId("records-unit-mine-config/playbook.config.yaml");
    fireEvent.click(within(row).getByRole("button", { name: "View diff" }));
    const diffId = "records-diff-mine-config/playbook.config.yaml";
    await waitFor(() => expect(screen.getByTestId(diffId).textContent).toContain("+new: 2"));
    const diff = screen.getByTestId(diffId);
    expect(diff.textContent).toContain("-old: 1");
    expect(diff.textContent).toContain("Changes on this computer");
    expect(calls("records.diff")).toEqual([{ repository: KEY, unit: "config/playbook.config.yaml", path: "config/playbook.config.yaml", side: "mine" }]);
    fireEvent.click(within(row).getByRole("button", { name: "Hide diff" }));
    expect(screen.queryByTestId("records-diff-mine-config/playbook.config.yaml")).toBeNull();
    const incoming = screen.getByTestId("records-unit-remote-config/playbook.config.yaml");
    fireEvent.click(within(incoming).getByRole("button", { name: "View diff" }));
    await waitFor(() => expect(calls("records.diff")).toHaveLength(2));
    expect(calls("records.diff")[1]).toEqual({ repository: KEY, unit: "config/playbook.config.yaml", path: "config/playbook.config.yaml", side: "remote" });
    await waitFor(() => expect(screen.getByTestId("records-diff-remote-config/playbook.config.yaml").textContent).toContain("Changes in the repository"));
  });

  test("a record changed on both sides is marked on the incoming row alone until the reader chooses (space-8)", async () => {
    await renderRecords(repoState({ conflicts: [CONFLICTS[0]!], incoming: [INCOMING_INTENT] }));
    expect(screen.getAllByTestId("records-choose-sessions/s1")).toHaveLength(1);
    expect(screen.getByTestId("records-unit-remote-sessions/s1").textContent).toContain("choose");
    expect(screen.getByTestId("records-unit-mine-sessions/s1").textContent).not.toContain("choose");
    expect(screen.getByRole("heading", { name: "To receive (2)" })).toBeTruthy();
  });

  test("records too large to sync are named with their size, everything else syncing", async () => {
    await renderRecords(repoState({ local: [], incoming: [], tooLarge: [{ unit: "sessions/s7", label: "Import the archive", size: 73_400_320 }] }));
    expect(phrase()).toBe("1 record too large to sync");
    expect(act1().textContent).toBe("Details");
    const card = screen.getByTestId("records-too-large");
    expect(card.textContent).toContain("Import the archive");
    expect(card.textContent).toContain("70 MB");
    expect(card.textContent).toContain("They stay on this computer; everything else syncs");
  });
});

describe("RECORDS: syncing from the row (space-11, space-12, space-15, space-16)", () => {
  test("Sync sends the command naming the project's records and the rail names each step while it runs", async () => {
    await renderRecords(repoState());
    fireEvent.click(act1());
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
    // Accepted, it stays busy until the state moves (DR-010 §3).
    expect(act1().textContent).toBe("Syncing…");
    expect(act1().disabled).toBe(true);
    deliver(repoState({ sync: { ...RUNNING, step: "compare", cancelable: false } }));
    expect(phrase()).toBe("Comparing…");
    expect(screen.queryByTestId(`records-row-act-${KEY}`)).toBeNull();
    expect(screen.getByTestId("records-step-line").textContent).toBe("Comparing…");
    expect(screen.getByTestId("records-step-save").getAttribute("data-state")).toBe("done");
    expect(screen.getByTestId("records-step-check").getAttribute("data-state")).toBe("done");
    expect(screen.getByTestId("records-step-compare").getAttribute("data-state")).toBe("current");
    expect(screen.getByTestId("records-step-push").getAttribute("data-state")).toBe("upcoming");
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(live()).toBe("academy · Comparing…");
    deliver(repoState({ sync: RUNNING }));
    expect(live()).toBe("academy · Sending…");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(calls("records.cancel")).toEqual([{ repository: KEY }]));
    deliver(repoState({ local: [], incoming: [], lastSync: { at: Date.now(), sent: 5, received: 4 }, sync: { phase: "done", at: NOW, sent: 5, received: 4, pushed: true } }));
    expect(live()).toBe("academy · Synced · 5 sent · 4 received");
    expect(screen.getByTestId("records-last-sync").textContent).toBe("Synced just now · 5 sent · 4 received");
  });

  test("a project with nothing waiting still syncs from its menu and its tab", async () => {
    await renderRecords(repoState({ local: [], incoming: [] }));
    fireEvent.click(within(openMore()).getByTestId(`records-row-sync-${KEY}`));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
    deliver(repoState({ local: [], incoming: [], sync: { phase: "done", at: NOW, sent: 0, received: 0, pushed: true } }));
    fireEvent.click(screen.getByTestId("records-sync"));
    await waitFor(() => expect(calls("records.sync")).toHaveLength(2));
  });

  test("a pending merge disables Sync with the reason; a stale blocking diagnostic leaves it usable", async () => {
    await renderRecords(repoState({ mergePending: true }));
    expect(act1().disabled).toBe(true);
    expect(button("records-sync").disabled).toBe(true);
    expect(screen.getByTestId("records-merge-note").textContent).toBe("Finish or abort the merge in your terminal");
    cleanup();
    // Save validates the files as they stand, so a displayed diagnostic,
    // perhaps fixed since, stops nothing here.
    await renderRecords(repoState({}, { diagnostics: [{ file: `workspace/${KEY}/intents/x.json`, reason: "malformed intent", blocking: true }] }));
    expect(screen.getByTestId("records-issues-list")).toBeTruthy();
    fireEvent.click(act1());
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
  });

  test("a refusal from the core lands in the row, its terminal command copyable", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await renderRecords(repoState(), { open: false });
    commandMock.mockImplementationOnce(async () => {
      throw new SpexCommandError("busy", 'Wait for "Fix the login redirect"', { command: "git status" });
    });
    fireEvent.click(act1());
    const refused = await screen.findByTestId(`records-row-refused-${KEY}`);
    expect(refused.textContent).toContain("Wait for");
    fireEvent.click(within(refused).getByRole("button", { name: "Copy command" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("git status"));
    expect(act1().disabled).toBe(false);
  });

  test("a stopped sync shows the step, the cause, its guidance, its one command and Retry (space-15)", async () => {
    await renderRecords(repoState({ sync: REFUSED }), { open: false });
    expect(phrase()).toBe("Sending stopped — Git couldn't sign in to git.example");
    expect(screen.getByTestId(`records-row-state-${KEY}`).getAttribute("data-tone")).toBe("stopped");
    // The command is in the panel, so the row's act opens it.
    expect(act1().textContent).toBe("Details");
    fireEvent.click(act1());
    const card = screen.getByTestId("records-stopped");
    expect(card.textContent).toContain(REFUSED.guidance);
    expect(within(card).getByTestId("records-stopped-command").textContent).toContain(REFUSED.command);
    fireEvent.click(within(card).getByTestId("records-retry"));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
  });

  test("a stop at Save over a refused file keeps Retry on the row and on the card (space-15, space-120)", async () => {
    const refused = {
      phase: "stopped", op: "sync", step: "save", cause: "validation", retry: true,
      message: "intents/x.json: malformed intent", guidance: "Nothing was saved. Fix or remove the file, then sync again.",
    } as const;
    await renderRecords(repoState({ sync: refused }));
    expect(act1().textContent).toBe("Retry");
    expect(act1().disabled).toBe(false);
    fireEvent.click(act1());
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
    fireEvent.click(within(screen.getByTestId("records-stopped")).getByTestId("records-retry"));
    await waitFor(() => expect(calls("records.sync")).toHaveLength(2));
  });

  test("a stop a later sync may clear reads calmly with Retry on the row", async () => {
    const passing = { phase: "stopped", op: "sync", step: "check", cause: "unreachable", message: "Couldn't reach git.example", guidance: "Check the connection.", retry: true } as const;
    await renderRecords(repoState({ sync: passing }));
    expect(screen.getByTestId(`records-row-state-${KEY}`).getAttribute("data-tone")).toBe("idle");
    expect(screen.getByTestId("records-stopped").className).toContain("amber");
    fireEvent.click(act1());
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
  });

  test("a quiet sync marks its row and moves neither the live region, focus nor the panel", async () => {
    await renderRecords(repoState({ local: [] }));
    const quiet = { ...RUNNING, quiet: true };
    deliver(repoState({ local: [], sync: quiet }));
    expect(screen.getByRole("img", { name: "Syncing in the background" })).toBe(screen.getByTestId(`records-quiet-${KEY}`));
    expect(phrase()).toBe("Newer in the repository");
    expect(act1().disabled).toBe(false);
    expect(screen.queryByTestId("records-rail")).toBeNull();
    deliver(repoState({ local: [], incoming: [], sync: { phase: "done", at: NOW, sent: 2, received: 1, pushed: true } }));
    expect(screen.queryByTestId(`records-quiet-${KEY}`)).toBeNull();
    expect(live()).toBe("");
    // One that stops at a choice says so on the row and opens nothing.
    fireEvent.click(screen.getByTestId("records-repository-close"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId(`records-repo-${KEY}`)));
    deliver(repoState({ local: [], sync: quiet }));
    deliver(repoState({ local: [], conflicts: CONFLICTS, sync: CHOICES }));
    expect(phrase()).toBe("Changed here and in the repository");
    expect(live()).toBe("");
    expect(screen.queryByTestId("records-repository")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId(`records-repo-${KEY}`));
  });

  test("records started separately offer Combine…, confirmed inline with Cancel focused (space-13)", async () => {
    await renderRecords(repoState({ sync: { phase: "unrelated" } }), { open: false });
    expect(phrase()).toBe("Started separately");
    expect(act1().textContent).toBe("Resolve");
    fireEvent.click(act1());
    const card = screen.getByTestId("records-unrelated");
    fireEvent.click(within(card).getByRole("button", { name: "Combine…" }));
    const confirm = confirmOf("records-combine");
    expect(document.activeElement).toBe(within(confirm).getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByTestId("records-combine-confirm")).toBeNull();
    expect(screen.getByTestId("records-repository")).toBeTruthy();
    expect(calls("records.sync")).toHaveLength(0);
    fireEvent.click(within(card).getByRole("button", { name: "Combine…" }));
    fireEvent.click(within(confirmOf("records-combine")).getByRole("button", { name: "Combine" }));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, join: true }]));
    expect(document.body.textContent).not.toMatch(/\b(Join|Merge histories|Unrelated history)\b/);
  });

  test("a removed branch offers Stop syncing and Send again; the global records only the latter", async () => {
    await renderRecords(repoState({ sync: { phase: "removed" } }));
    expect(phrase()).toBe("Removed from the repository");
    const card = screen.getByTestId("records-removed");
    expect(card.textContent).toContain("The records are still on this computer");
    fireEvent.click(within(card).getByRole("button", { name: "Send again" }));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY, pushAgain: true }]));
    deliver(repoState({ sync: { ...RUNNING } }));
    deliver(repoState({ sync: { phase: "removed" } }));
    fireEvent.click(within(screen.getByTestId("records-removed")).getByRole("button", { name: "Stop syncing" }));
    await waitFor(() => expect(calls("records.stop")).toEqual([{ repository: KEY }]));
    cleanup();
    await renderRecords(base({ repositories: [ownRepo({ sync: { phase: "removed" } })] }), { open: false });
    fireEvent.click(act1(OWN));
    expect(screen.queryByRole("button", { name: "Stop syncing" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
  });

  test("waiting deletions are listed and only the reader's Sync applies them", async () => {
    await renderRecords(repoState({ local: [], incoming: [{ ...INCOMING_SESSION, change: "deleted" }], sync: { phase: "deletions" } }), { open: false });
    expect(phrase()).toBe("Deletions waiting");
    expect(act1().textContent).toBe("Details");
    fireEvent.click(act1());
    expect(calls("records.sync")).toHaveLength(0);
    expect(screen.getByTestId("records-unit-remote-sessions/s2").textContent).toContain("deleted");
    fireEvent.click(within(screen.getByTestId("records-deletions")).getByRole("button", { name: "Sync" }));
    await waitFor(() => expect(calls("records.sync")).toEqual([{ repository: KEY }]));
  });

  test("Stop syncing on a synced project stands in its menu, never on the global records", async () => {
    await renderRecords(repoState(), { open: false });
    const stop = within(openMore()).getByTestId(`records-row-stop-${KEY}`);
    expect(stop.textContent).toBe("Stop syncing");
    fireEvent.click(stop);
    await waitFor(() => expect(calls("records.stop")).toEqual([{ repository: KEY }]));
    expect(within(openMore(OWN)).queryByText("Stop syncing")).toBeNull();
  });

  test("controls are disabled while disconnected", async () => {
    await renderRecords(repoState());
    act(() => useAppStore.setState({ connection: "closed" }));
    for (const id of [`records-row-more-${KEY}`, `records-row-act-${KEY}`, "records-sync", "records-refresh", "records-sync-all", "records-change", "records-disconnect"]) {
      expect(button(id).disabled, id).toBe(true);
    }
  });
});

describe("RECORDS: choices (space-9, space-17, space-18)", () => {
  const choicesState = (over: Partial<Parameters<typeof repo>[0]> = {}) =>
    repoState({ local: [], incoming: [INCOMING_INTENT], conflicts: CONFLICTS, sync: CHOICES, ...over });
  const radio = (group: string, name: RegExp) =>
    within(screen.getByRole("radiogroup", { name: group })).getByLabelText(name) as HTMLInputElement;

  test("the row's Resolve opens the picker, each conflict a radio group with nothing preselected; Apply waits for every choice", async () => {
    await renderRecords(choicesState(), { open: false });
    expect(phrase()).toBe("Changed here and in the repository");
    fireEvent.click(act1());
    expect(screen.getByRole("heading", { name: "Choose for 2 conflicts" })).toBeTruthy();
    // What else arrives is listed apart from what the picker asks about.
    expect(screen.getByRole("heading", { name: "To receive (1)" })).toBeTruthy();
    const session = screen.getByRole("radiogroup", { name: "Fix the login redirect" });
    const settings = screen.getByRole("radiogroup", { name: "Settings changed" });
    for (const group of [session, settings]) {
      for (const input of within(group).getAllByRole("radio")) expect((input as HTMLInputElement).checked).toBe(false);
    }
    expect(within(session).getByLabelText(/Keep this computer's/).parentElement?.textContent).toContain("updated 2h ago · 12 turns");
    expect(within(session).getByLabelText(/Take the repository's/).parentElement?.textContent).toContain("updated 5h ago · 9 turns");
    expect(within(settings).getAllByRole("button", { name: "View diff" })).toHaveLength(2);
    expect(within(session).queryByRole("button", { name: "View diff" })).toBeNull();
    expect(button("records-apply").disabled).toBe(true);
    expect(screen.getByTestId("records-chosen").textContent).toBe("0 of 2 chosen");
    fireEvent.click(radio("Fix the login redirect", /Take the repository's/));
    expect(screen.getByTestId("records-chosen").textContent).toBe("1 of 2 chosen");
    expect(button("records-apply").disabled).toBe(true);
    fireEvent.click(radio("Settings changed", /Keep this computer's/));
    expect(button("records-apply").disabled).toBe(false);
  });

  test("arrow keys move within a group, and All here / All there fill every row", async () => {
    await renderRecords(choicesState());
    const session = screen.getByRole("radiogroup", { name: "Fix the login redirect" });
    const [mine, remote] = within(session).getAllByRole("radio") as [HTMLInputElement, HTMLInputElement];
    mine.focus();
    fireEvent.keyDown(mine, { key: "ArrowDown" });
    expect(remote.checked).toBe(true);
    expect(document.activeElement).toBe(remote);
    fireEvent.keyDown(remote, { key: "ArrowUp" });
    expect(mine.checked).toBe(true);
    expect(document.activeElement).toBe(mine);
    expect(screen.getByTestId("records-chosen").textContent).toBe("1 of 2 chosen");
    fireEvent.click(screen.getByRole("button", { name: "All there" }));
    expect(screen.getByTestId("records-chosen").textContent).toBe("2 of 2 chosen");
    for (const group of screen.getAllByRole("radiogroup")) {
      expect((within(group).getByLabelText(/Take the repository's/) as HTMLInputElement).checked).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: "All here" }));
    for (const group of screen.getAllByRole("radiogroup")) {
      expect((within(group).getByLabelText(/Keep this computer's/) as HTMLInputElement).checked).toBe(true);
    }
  });

  test("Apply asks one inline confirm with Cancel focused; Escape keeps the choices; confirming syncs with them", async () => {
    await renderRecords(choicesState());
    fireEvent.click(radio("Fix the login redirect", /Take the repository's/));
    fireEvent.click(radio("Settings changed", /Keep this computer's/));
    fireEvent.click(button("records-apply"));
    const confirm = confirmOf("records-apply");
    expect(confirm.textContent).toContain("Take the repository's version of 1 record?");
    expect(confirm.textContent).toContain("stays in Git history");
    expect(confirm.textContent).toContain("loses its resume hints");
    expect(document.activeElement).toBe(within(confirm).getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByTestId("records-apply-confirm")).toBeNull();
    expect(screen.getByTestId("records-chosen").textContent).toBe("2 of 2 chosen");
    expect(calls("records.sync")).toHaveLength(0);
    fireEvent.click(button("records-apply"));
    fireEvent.click(within(confirmOf("records-apply")).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(calls("records.sync")).toEqual([
      { repository: KEY, choices: { "sessions/s1": "remote", "config/playbook.config.yaml": "mine" } },
    ]));
  });

  test("choices stand while the row is closed, and a completed sync drops them", async () => {
    await renderRecords(choicesState());
    fireEvent.click(radio("Fix the login redirect", /Take the repository's/));
    fireEvent.click(screen.getByTestId("records-repository-close"));
    fireEvent.click(act1());
    expect(screen.getByTestId("records-chosen").textContent).toBe("1 of 2 chosen");
    deliver(repoState({ sync: { phase: "done", at: NOW, sent: 1, received: 1, pushed: true } }));
    deliver(choicesState());
    expect(screen.getByTestId("records-chosen").textContent).toBe("0 of 2 chosen");
  });

  test("a combine that needs choices takes them alone: the core still combines", async () => {
    await renderRecords(repoState({ sync: { phase: "unrelated" } }));
    fireEvent.click(screen.getByTestId("records-combine"));
    fireEvent.click(within(confirmOf("records-combine")).getByRole("button", { name: "Combine" }));
    await waitFor(() => expect(calls("records.sync")).toHaveLength(1));
    deliver(choicesState({ conflicts: [CONFLICTS[1]!] }));
    fireEvent.click(radio("Settings changed", /Keep this computer's/));
    fireEvent.click(button("records-apply"));
    fireEvent.click(within(confirmOf("records-apply")).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(calls("records.sync")[1]).toEqual({ repository: KEY, choices: { "config/playbook.config.yaml": "mine" } }));
  });

  test("a deletion against a change reads 'deleted' on the deleting side", async () => {
    await renderRecords(choicesState({
      conflicts: [{
        unit: SESSION_UNIT,
        mine: { change: "deleted", diff: false },
        remote: { change: "updated", at: NOW - 60 * 60_000, detail: "13 turns", diff: false },
      }],
    }));
    expect(radio("Fix the login redirect", /Keep this computer's/).parentElement?.textContent).toContain("deleted");
    expect(radio("Fix the login redirect", /Take the repository's/).parentElement?.textContent).toContain("updated 1h ago · 13 turns");
  });

  test("a sync stopped at Apply keeps the picker with the refused record marked, and Apply sends the new choices", async () => {
    await renderRecords(repoState({
      conflicts: CONFLICTS,
      sync: {
        phase: "stopped", op: "sync", step: "apply", cause: "validation", retry: true,
        message: "Settings changed: playbook.config.yaml is not valid YAML",
        guidance: "Choose the other version, or fix the file.",
      },
    }));
    expect(screen.getByTestId("records-conflict-config/playbook.config.yaml").getAttribute("data-marked")).toBe("1");
    expect(screen.getByTestId("records-conflict-sessions/s1").getAttribute("data-marked")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All here" }));
    fireEvent.click(button("records-apply"));
    fireEvent.click(within(confirmOf("records-apply")).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(calls("records.sync")).toEqual([
      { repository: KEY, choices: { "sessions/s1": "mine", "config/playbook.config.yaml": "mine" } },
    ]));
  });
});

describe("RECORDS: the explorer (space-23, space-24, space-25)", () => {
  async function openExplore(state: RecordsState = repoState()) {
    const rendered = await renderRecords(state);
    fireEvent.click(screen.getByRole("tab", { name: "Explore" }));
    await screen.findByTestId("records-tree");
    await screen.findByTestId("records-node-project.json");
    return rendered;
  }

  test("the tree is one ARIA tree over the repository's clone with a single focus stop, every entry annotated", async () => {
    await openExplore();
    expect(calls("records.tree")[0]).toEqual({ repository: KEY });
    const tree = screen.getByRole("tree", { name: "Files in academy" });
    expect(screen.getByTestId("records-repository").textContent).toContain(CLONE);
    const items = within(tree).getAllByRole("treeitem");
    expect(items.filter((item) => item.tabIndex === 0)).toHaveLength(1);
    expect(screen.getByTestId("records-node-project.json").textContent).toContain("where the code is");
    expect(screen.getByTestId("records-node-project.json").textContent).toContain("Shared");
    // The environment's files read by their file names, never the
    // catalog's nouns (space-23, DR-172).
    expect(screen.getByTestId("records-node-spex.yaml").textContent).not.toContain("spec package requests");
    expect(screen.getByTestId("records-node-spex.yaml").textContent?.match(/spex\.yaml/g)).toHaveLength(2);
    expect(screen.getByTestId("records-node-packages").textContent).toContain("installed packages");
    // No catalog noun stands in the tree: manifest, request, lock, lease
    // (DR-172).
    expect(tree.textContent).not.toMatch(/manifest|request|lease|spec package lock|sidecar|staging|marker/);
    expect(screen.getByTestId("records-node-packages").textContent).toContain("Stays here");
    expect(screen.getByTestId("records-node-README.md").textContent).toContain("Not a Spex file");
    expect(screen.getByTestId("records-node-README.md").textContent).toContain("Not yet shared");
    expect(screen.getByTestId("records-node-sessions").textContent).toContain("4 entries");
    // An empty directory of a tracked kind reads not yet shared, never
    // "Stays here" (space-23).
    const intents = screen.getByTestId("records-node-intents");
    expect(intents.textContent).toContain("0 entries");
    expect(intents.textContent).toContain("Not yet shared");
    expect(intents.querySelector("[data-sync]")?.getAttribute("data-sync")).toBe("pending");
    const git = screen.getByTestId("records-node-.git");
    expect(git.textContent).toContain("Git data");
    expect(git.getAttribute("aria-expanded")).toBeNull();
    fireEvent.click(git);
    expect(calls("records.tree").some((fields) => fields.path === ".git")).toBe(false);
    expect(screen.getByTestId("records-preview").textContent).toContain("not shown");
  });

  test("space-1: Explore records and the row's name open their tabs directly beneath the owning row", async () => {
    await renderRecords(repoState(), { open: false });
    fireEvent.click(within(openMore()).getByTestId(`records-row-explore-${KEY}`));
    expect(await screen.findByTestId("records-tree")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Explore" }).getAttribute("aria-selected")).toBe("true");
    expect(calls("records.tree")[0]).toEqual({ repository: KEY });
    let row = screen.getByTestId(`records-row-${KEY}`);
    let records = screen.getByTestId("records-repository");
    expect(records.parentElement).toBe(row);
    expect(row.lastElementChild).toBe(records);
    expect(screen.getAllByTestId("records-repository")).toHaveLength(1);
    cleanup();
    await renderRecords(repoState());
    expect(screen.getByRole("tab", { name: "Sync" }).getAttribute("aria-selected")).toBe("true");
    row = screen.getByTestId(`records-row-${KEY}`);
    records = screen.getByTestId("records-repository");
    expect(records.parentElement).toBe(row);
    expect(row.lastElementChild).toBe(records);
    expect(screen.getAllByTestId("records-repository")).toHaveLength(1);
    fireEvent.click(screen.getByTestId(`records-repo-${OWN}`));
    expect(screen.getByTestId("records-repository").parentElement).toBe(screen.getByTestId(`records-row-${OWN}`));
    expect(screen.getByTestId(`records-repo-${KEY}`).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByTestId("records-repository")).toHaveLength(1);
  });

  test("'Stays on this computer' names the eight families with one reason each", async () => {
    await openExplore();
    const panel = screen.getByTestId("records-privacy");
    fireEvent.click(within(panel).getByRole("button"));
    const text = panel.textContent ?? "";
    for (const family of [
      "provider hints",
      "in-use files",
      "installed packages and skills for agents",
      "where projects live",
      "preferences",
      "credentials",
      "migration receipts and inputs",
      "temporary files",
    ]) {
      expect(text).toContain(family);
    }
    expect(text).toContain("this computer's sign-in to package registries");
    expect(text).toContain("resume tokens for this computer's agent conversations; they work nowhere else");
    expect(text).toContain("copies installed from spex.lock; every computer installs its own");
    expect(within(panel).getByTestId("records-privacy-toggle").textContent).toBe("Stays on this computer");
    expect(text).not.toMatch(/\b(device|machine|instance)\b/);
  });

  test("a session's chunk directory stays under its one session node", async () => {
    await openExplore();
    fireEvent.click(screen.getByTestId("records-node-sessions"));
    const session = await screen.findByTestId("records-node-session:s1");
    fireEvent.click(session);
    const chunks = screen.getByTestId("records-node-sessions/s1.chunks");
    expect(chunks.getAttribute("aria-level")).toBe("3");
    expect(chunks.textContent).toContain("session history");
    fireEvent.click(chunks);
    const chunk = await screen.findByTestId(`records-node-sessions/s1.chunks/${"a".repeat(64)}`);
    expect(chunk.getAttribute("aria-level")).toBe("4");
    expect(screen.getAllByTestId("records-node-session:s1")).toHaveLength(1);
  });

  test("arrow keys move, disclose and collapse; a session's files group under one node titled by the session", async () => {
    const { onOpenSession } = await openExplore();
    const tree = screen.getByRole("tree", { name: "Files in academy" });
    const sessions = screen.getByTestId("records-node-sessions");
    sessions.focus();
    fireEvent.keyDown(tree, { key: "ArrowRight" });
    expect(sessions.getAttribute("aria-expanded")).toBe("true");
    const node = await screen.findByTestId("records-node-session:s1");
    expect(calls("records.tree").at(-1)).toEqual({ repository: KEY, path: "sessions" });
    expect(node.textContent).toContain("Fix the login redirect");
    expect(screen.getByTestId("records-node-session:s2").textContent).toContain("Draft the release notes");
    fireEvent.keyDown(tree, { key: "ArrowDown" });
    expect(document.activeElement).toBe(node);
    fireEvent.keyDown(tree, { key: "ArrowRight" });
    expect(node.getAttribute("aria-expanded")).toBe("true");
    // A session's parts read by what they are: its file and its
    // transcript, never a manifest or records (DR-172).
    const manifest = screen.getByTestId("records-node-sessions/s1.json");
    expect(manifest.textContent).toContain("session file");
    expect(manifest.textContent).not.toContain("manifest");
    expect(screen.getByTestId("records-node-sessions/s1.records.jsonl").textContent).toContain("transcript");
    expect(manifest.textContent).toContain("Shared");
    expect(screen.getByTestId("records-node-sessions/s1.hints.json").textContent).toContain("provider hints");
    expect(screen.getByTestId("records-node-sessions/s1.hints.json").textContent).toContain("Stays here");
    expect(screen.getByTestId("records-node-sessions/s1.records.jsonl").getAttribute("aria-level")).toBe("3");
    fireEvent.keyDown(tree, { key: "ArrowRight" });
    expect(document.activeElement).toBe(manifest);
    fireEvent.keyDown(tree, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(node);
    fireEvent.keyDown(tree, { key: "ArrowLeft" });
    expect(node.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(tree, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("records-node-.git"));
    fireEvent.keyDown(tree, { key: "Home" });
    expect(document.activeElement).toBe(sessions);
    // The session node offers Open session.
    fireEvent.keyDown(tree, { key: "ArrowDown" });
    fireEvent.keyDown(tree, { key: "Enter" });
    fireEvent.click(within(screen.getByTestId("records-preview")).getByRole("button", { name: "Open session" }));
    expect(onOpenSession).toHaveBeenCalledWith("s1");
    expect(within(tree).getAllByRole("treeitem").filter((item) => item.tabIndex === 0)).toHaveLength(1);
  });

  test("the preview shows JSON pretty-printed, JSONL by records with Open session, Markdown rendered, a cut, a binary and a withheld file", async () => {
    const { onOpenSession } = await openExplore();
    fireEvent.click(screen.getByTestId("records-node-project.json"));
    const json = await screen.findByTestId("records-preview-text");
    expect(json.textContent).toContain('"remote": "git@github.com:jane/academy.git"');
    expect(calls("records.read").at(-1)).toEqual({ repository: KEY, path: "project.json" });
    expect(screen.getByTestId("records-preview").textContent).toContain("4.1 KB");
    fireEvent.click(screen.getByTestId("records-node-sessions"));
    await screen.findByTestId("records-node-session:s1");
    fireEvent.click(screen.getByTestId("records-node-session:s1"));
    fireEvent.click(screen.getByTestId("records-node-sessions/s1.records.jsonl"));
    const jsonl = await screen.findByTestId("records-preview-jsonl");
    expect(jsonl.textContent).toContain("3 records");
    expect(jsonl.textContent).toContain("reads better as a conversation");
    expect(screen.getByTestId("records-preview-owner").textContent).toBe('"Fix the login redirect"');
    fireEvent.click(within(jsonl).getByRole("button", { name: "Open session" }));
    expect(onOpenSession).toHaveBeenCalledWith("s1");
    const reads = calls("records.read").length;
    fireEvent.click(screen.getByTestId("records-node-sessions/s1.hints.json"));
    expect(screen.getByTestId("records-preview-withheld").textContent).toBe("May hold provider tokens — not shown");
    expect(calls("records.read")).toHaveLength(reads);
    fireEvent.click(screen.getByTestId("records-node-README.md"));
    await screen.findByTestId("records-preview-markdown");
    expect(screen.getByRole("heading", { name: "Hello" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("records-node-spex.yaml"));
    await waitFor(() => expect(screen.getByTestId("records-preview").textContent).toContain("First 2,000 lines shown"));
    fireEvent.click(screen.getByTestId("records-node-notes.bin"));
    expect(screen.getByTestId("records-preview").textContent).toContain("binary file · 8.8 KB");
    fireEvent.click(screen.getByTestId("records-node-packages"));
    expect(screen.getByTestId("records-preview").textContent).toContain("installed packages · 1 entry");
  });

  test("a read the core withheld is known by its kind, whatever language its reason speaks", async () => {
    await openExplore();
    fireEvent.click(screen.getByTestId("records-node-sessions"));
    await screen.findByTestId("records-node-session:s2");
    fireEvent.click(screen.getByTestId("records-node-session:s2"));
    // The entry says text, so the read goes out and comes back
    // withheld with a reason in the home's language (space-24).
    fireEvent.click(screen.getByTestId("records-node-sessions/s2.json"));
    const withheld = await screen.findByTestId("records-preview-withheld");
    expect(withheld.textContent).toBe("May hold provider tokens — not shown");
    expect(screen.getByTestId("records-preview").textContent).not.toContain("可能包含提供方令牌");
  });

  test("the tree/preview divider is a separator nudged by arrow keys and remembered", async () => {
    await openExplore();
    const divider = screen.getByRole("separator", { name: "Resize the tree pane" });
    expect(divider.getAttribute("aria-valuenow")).toBe("40");
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    expect(useAppStore.getState().recordsSplit).toBe(42);
    fireEvent.keyDown(divider, { key: "Home" });
    expect(useAppStore.getState().recordsSplit).toBe(40);
    fireEvent.keyDown(divider, { key: "ArrowLeft" });
    expect(divider.getAttribute("aria-valuenow")).toBe("38");
  });
});

describe("RECORDS: reveal and copy (space-26)", () => {
  test("with the native bridge the clone reveals in the file manager; a path it refuses says so", async () => {
    const revealPath = vi.fn<(path: string) => Promise<boolean>>().mockResolvedValue(true);
    (window as { spexNative?: unknown }).spexNative = { pickDirectory: vi.fn(), revealPath };
    await renderRecords(repoState());
    fireEvent.click(screen.getByRole("tab", { name: "Explore" }));
    const reveal = screen.getByTestId("records-clone-path-reveal");
    expect(reveal.getAttribute("aria-label")).toMatch(/^Show in (Finder|folder)$/);
    fireEvent.click(reveal);
    expect(revealPath).toHaveBeenLastCalledWith(CLONE);
    revealPath.mockResolvedValueOnce(false);
    fireEvent.click(reveal);
    await waitFor(() => expect(live()).toBe("Couldn't show it in the file manager"));
  });

  test("with no clipboard access Copy path falls back to a selectable read-only field", async () => {
    await renderRecords(repoState());
    fireEvent.click(screen.getByRole("tab", { name: "Explore" }));
    expect(screen.queryByTestId("records-clone-path-reveal")).toBeNull();
    fireEvent.click(screen.getByTestId("records-clone-path-copy"));
    const field = screen.getByTestId("records-clone-path-field") as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(CLONE);
    expect(live()).toBe("Copy unavailable — select the path");
  });

  test("with clipboard access Copy path acknowledges the copy in words", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await renderRecords(repoState());
    fireEvent.click(screen.getByRole("tab", { name: "Explore" }));
    const copy = screen.getByTestId("records-clone-path-copy");
    expect(copy.getAttribute("aria-label")).toBe("Copy path");
    fireEvent.click(copy);
    await waitFor(() => expect(live()).toBe(`Copied ${CLONE}`));
    expect(writeText).toHaveBeenCalledWith(CLONE);
    expect(copy.parentElement?.textContent).toContain("Copied");
  });
});

/** The words the surface never shows for its things (space-27). */
const BANNED_WORDS =
  /\b(spaces?|instances?|hosts?|sites?|subgroups?|namespaces?|spex repositor(y|ies)|clones?|units?|placements?|devices?|machines?|seats?|tickets?)\b/i;

describe("RECORDS: copy and roles (space-27, space-28, space-44)", () => {
  const states = (): RecordsState[] => [
    notConnected(),
    base({ elsewhere: [{ branch: "project/infra", name: "infra" }] }, [localRepo()]),
    repoState(),
    repoState({ conflicts: CONFLICTS, sync: CHOICES }),
    repoState({ sync: { ...RUNNING, step: "apply", cancelable: false } }),
    repoState({ sync: RUNNING }),
    repoState({ mergePending: true, sync: { phase: "unrelated" } }, { diagnostics: [MERGE_DIAGNOSTIC] }),
    repoState({ sync: { phase: "removed" } }),
    repoState({ sync: { phase: "deletions" } }),
    repoState({ sync: { phase: "stopped", op: "sync", step: "push", cause: "rejected", message: "The repository changed again", guidance: "Sync again.", retry: true } }),
    repoState({ tooLarge: [{ unit: "sessions/s7", label: "Import the archive", size: 73_400_320 }], sync: { phase: "done", at: NOW, sent: 1, received: 2, pushed: true } }),
  ];

  test("no visible text says ours, theirs, HEAD, origin/spex or MERGE_HEAD, or names this computer or its records by another word", async () => {
    for (const state of states()) {
      await renderRecords(state);
      const issues = screen.queryByTestId("records-issues");
      if (issues) fireEvent.click(issues);
      const read = () => {
        const text = document.body.textContent ?? "";
        expect(text).not.toMatch(GIT_WORDS);
        expect(text).not.toMatch(BANNED_WORDS);
        expect(strayRemote(text)).toBe(false);
      };
      read();
      const explore = screen.queryByRole("tab", { name: "Explore" });
      if (explore) fireEvent.click(explore);
      await screen.findByTestId("records-tree");
      read();
      cleanup();
    }
  });

  test.each(["en", "zh"] as const)("every control reads at most 14 characters, its busy form included (%s)", async (language) => {
    activateLanguage(language);
    for (const state of states()) {
      await renderRecords(state);
      for (const control of screen.getAllByRole("button")) {
        // A project's row is a row, its words its own (space-28).
        if (control.dataset.testid?.startsWith("records-repo-")) continue;
        const text = (control.textContent ?? "").trim();
        // A disclosure's heading is no control label.
        if (["records-issues", "records-privacy-toggle"].includes(control.dataset.testid ?? "")) continue;
        expect(text.length, `"${text}"`).toBeLessThanOrEqual(14);
      }
      cleanup();
    }
  });

  test("space-1: the surface omits the storage-root footer while opened records retain their path controls", async () => {
    await renderRecords(repoState(), { open: false });
    expect(screen.queryByTestId("records-home")).toBeNull();
    expect(screen.queryByTitle(HOME)).toBeNull();
    expect(screen.queryByText(/^Spex keeps this computer's files in /)).toBeNull();
    fireEvent.click(screen.getByTestId(`records-repo-${KEY}`));
    fireEvent.click(screen.getByRole("tab", { name: "Explore" }));
    expect(within(screen.getByTestId("records-repository")).getByTestId("records-clone-path-copy")).toBeTruthy();
  });

  test("the surface, the groups, the tabs, the tree, the picker's groups and the live region are named for assistive technology", async () => {
    await renderRecords(repoState({ incoming: [SESSION_UNIT], conflicts: [CONFLICTS[0]], sync: CHOICES }));
    expect(screen.getByRole("region", { name: "Records" })).toBeTruthy();
    // The panel is named by the row's name, its `-spex` dropped (space-1).
    expect(screen.getByRole("region", { name: "academy" })).toBe(screen.getByTestId("records-repository"));
    expect(screen.getByRole("tablist", { name: "Views of academy" })).toBeTruthy();
    const syncTab = screen.getByRole("tab", { name: "Sync" });
    const exploreTab = screen.getByRole("tab", { name: "Explore" });
    expect(syncTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "Sync" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Fix the login redirect" })).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    syncTab.focus();
    fireEvent.keyDown(syncTab, { key: "ArrowRight" });
    expect(exploreTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(exploreTab);
    await screen.findByRole("tree", { name: "Files in academy" });
    expect(screen.getByRole("tabpanel", { name: "Explore" })).toBeTruthy();
    expect(screen.getByRole("separator", { name: "Resize the tree pane" })).toBeTruthy();
  });
});
