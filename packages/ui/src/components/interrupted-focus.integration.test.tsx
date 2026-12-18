// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { IntentInfo, SessionInfo } from "@sublang/spex-core/protocol";
import { RunView } from "./RunView.js";
import { applyRecords, initialSessionView } from "../state/reducer.js";
import { useAppStore } from "../state/store.js";
import { CALLED_LANES, PLAYERS } from "../fixtures/sample-run.js";

const session: SessionInfo = {
  id: "interrupted-focus", projectId: "p1", projectPath: "/tmp/demo", createdAt: 0,
  live: false, endedAt: 1, players: PLAYERS, initialVisible: PLAYERS.map((player) => player.id),
  turns: 1, failed: false, turnActive: false, continuable: false,
  recovery: { state: "uncertain", input: "Saved request", discardable: true },
};
const intent: IntentInfo = {
  id: "next-intent", projectId: session.projectId, text: "The next request", createdAt: 2,
};
const submit = vi.fn(async () => {});
const recover = vi.fn(async () => {});
let previous: ReturnType<typeof useAppStore.getState>;
beforeEach(() => {
  previous = useAppStore.getState();
  submit.mockClear();
  recover.mockClear();
  useAppStore.setState({
    sessions: [session], views: { [session.id]: applyRecords(initialSessionView(PLAYERS), CALLED_LANES) },
    composers: { [session.id]: { draft: "Keep this draft", queued: [{ text: "Later request" }] } },
    collapsedLanes: {}, stagedIntents: {}, ledger: undefined, configState: undefined,
  });
});
afterEach(() => {
  cleanup();
  useAppStore.setState(previous, true);
});

/** Real Start/store wiring drives the rendered composer and recovery controls. */
function Conversation({ focusTurn }: { focusTurn?: number }) {
  const state = useAppStore();
  return <RunView session={state.sessions[0]!} view={state.views[session.id]!}
    composer={state.composers[session.id]!} connected focusTurn={focusTurn}
    onDraftChange={(draft) => state.setDraft(session.id, draft)} onRecover={recover}
    onSubmit={submit} onAbort={() => {}} onRemoveQueued={() => {}} onDismissError={() => {}} />;
}

test.each([false, true])("run-view-86: Start focuses the interrupted draft once (already open: %s)", async (alreadyOpen) => {
  const shown = alreadyOpen ? render(<Conversation />) : undefined;
  if (alreadyOpen) expect(document.activeElement).toBe(screen.getByRole("button", { name: "Restore" }));
  await act(async () => { await useAppStore.getState().stageDispatch(intent); });
  const opened = shown ?? render(<Conversation />);
  const field = screen.getByTestId("boss-composer") as HTMLTextAreaElement;
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe(intent.text);
  expect(field.disabled).toBe(false);
  expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("Saved request")).toBeTruthy();
  expect(screen.getByTestId("staged-intent-chip")).toBeTruthy();
  expect(useAppStore.getState().composers[session.id]!.queued).toEqual([{ text: "Later request" }]);
  expect(useAppStore.getState().stagedIntents[session.id]!.focusRequested).toBeUndefined();
  expect(submit).not.toHaveBeenCalled();
  expect(recover).not.toHaveBeenCalled();

  // Returning from a card or Now mounts the conversation with the chip
  // still attached, but Start's already-consumed handoff cannot beat Restore.
  opened.unmount();
  render(<Conversation focusTurn={1} />);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Restore" }));
  expect((screen.getByTestId("boss-composer") as HTMLTextAreaElement).value).toBe(intent.text);
  expect(screen.getByTestId("staged-intent-chip")).toBeTruthy();
});

test.each(["draft", "lane"])("run-view-8: uncertainty appearing in place preserves the selected %s", (selected) => {
  useAppStore.setState({ sessions: [{ ...session, recovery: undefined, continuable: true }] });
  render(<Conversation />);
  const field = screen.getByTestId("boss-composer") as HTMLTextAreaElement;
  field.setSelectionRange(2, 7);
  const control = selected === "draft" ? field : screen.getByRole("button", { name: "Collapse reviewer" });
  act(() => control.focus());
  act(() => useAppStore.setState({ sessions: [session] }));
  expect(screen.getByRole("button", { name: "Restore" })).toBeTruthy();
  expect(document.activeElement).toBe(control);
  expect(field.value).toBe("Keep this draft");
  expect([field.selectionStart, field.selectionEnd]).toEqual([2, 7]);
  expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
});

test("run-view-91: a fresh attention arrival focuses Restore over a retained staged chip", () => {
  useAppStore.setState({ stagedIntents: { [session.id]: { intentId: intent.id, title: "Next request" } } });
  const { rerender } = render(<Conversation />);
  const control = screen.getByRole("button", { name: "Collapse reviewer" });
  act(() => control.focus());
  rerender(<Conversation focusTurn={1} />);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Restore" }));
});

test("run-view-8: recovery mounting a composer in place preserves a selected lane", () => {
  useAppStore.setState({ sessions: [{ ...session, recovery: undefined, continuationReason: "History only" }] });
  render(<Conversation />);
  expect(screen.queryByTestId("boss-composer")).toBeNull();
  const control = screen.getByRole("button", { name: "Collapse reviewer" });
  act(() => control.focus());
  act(() => useAppStore.setState({ sessions: [session] }));
  expect(screen.getByTestId("boss-composer")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Restore" })).toBeTruthy();
  expect(document.activeElement).toBe(control);
});

test("run-view-110: recovery leaves Tab native and returns cancelled confirmation to Discard", () => {
  render(<Conversation />);
  const restore = screen.getByRole("button", { name: "Restore" });
  expect(document.activeElement).toBe(restore);
  expect(restore.tabIndex).toBe(0);
  expect(fireEvent.keyDown(restore, { key: "Tab" })).toBe(true);
  const discard = screen.getByRole("button", { name: "Discard" });
  expect(discard.tabIndex).toBe(0);
  expect(fireEvent.keyDown(discard, { key: "Tab", shiftKey: true })).toBe(true);
  fireEvent.click(discard);
  const cancel = screen.getByRole("button", { name: "Cancel" });
  expect(document.activeElement).toBe(cancel);
  fireEvent.keyDown(cancel, { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Discard" }));
  expect(recover).not.toHaveBeenCalled();
});

test.each(["active", "unknown"] as const)("run-view-125: external %s ownership takes focus before recovery", (externalWriter) => {
  useAppStore.setState({
    sessions: [{ ...session, externalWriter }],
    stagedIntents: { [session.id]: { intentId: intent.id, title: "Next request", focusRequested: true } },
  });
  render(<Conversation focusTurn={1} />);
  expect(document.activeElement).toBe(screen.getByTestId("session-external-owner"));
  expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
  expect(screen.queryByTestId("boss-composer")).toBeNull();
});
