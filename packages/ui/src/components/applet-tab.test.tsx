// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// An applet's tab over a simulated document and a stand-in client
// (applets-1, applets-2, DR-176): the line above the page reads "from
// <package> <version>" — the tab itself names the applet — and opens
// the package's row where its environment is managed: on the project's
// Packages tab for the project's package, on the Playbooks surface for a
// global one.

import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { DraftInfo } from "@sublang/spex-core/protocol";

import { EnvironmentSection } from "./EnvironmentSection.js";
import { AppletTab } from "./AppletTab.js";
import { useAppStore } from "../state/store.js";
import type { SpexClient } from "../lib/client.js";
import { environment, OWN_KEY, PROJECT_ID, specPackage } from "../fixtures/playbooks.js";

const originalScroll = Element.prototype.scrollIntoView;

afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = originalScroll;
  useAppStore.setState({ workspaceTabs: {}, environments: {}, drafts: {}, openDraftId: undefined, packageTarget: undefined });
});

const client = {
  command: vi.fn(async () => ({ path: "/applets/cap/" })),
} as unknown as SpexClient;

function showPackages(repository: string, name: string) {
  const { container } = render(
    <EnvironmentSection repository={repository} projectId={repository === PROJECT_ID ? PROJECT_ID : undefined} />,
  );
  return within(container).getByTestId(`env-package-${name}`);
}

describe("applets-2: the line names the package the applet comes from", () => {
  test.each([
    { destination: "project Packages tab", repository: PROJECT_ID, id: "report", name: "acme/report", version: "1.2.0", label: "from acme/report 1.2.0" },
    { destination: "global Playbooks surface", repository: OWN_KEY, id: "board", name: "me/board", version: null, label: "from me/board" },
  ])("the line sets aside an open draft and reveals the row on the $destination", async ({ repository, id, name, version, label }) => {
    const tab = `applet:${repository}:${id}`;
    const draft: DraftInfo = {
      id: "triage", projectId: repository, instance: "00000000-0000-4000-8000-000000000001",
      createdAt: 1, touchedAt: 2, firstLine: "Triage", activity: "idle", state: "draft",
      queued: [], player: null, agent: { adapter: "claude" }, ready: true, failures: 0,
    };
    const packages = [specPackage({ name, version })];
    useAppStore.setState({
      workspaceTabs: { [PROJECT_ID]: tab },
      drafts: { [draft.id]: draft },
      openDraftId: draft.id,
      environments: {
        [PROJECT_ID]: environment({ repository: PROJECT_ID, packages }),
        [OWN_KEY]: environment({ repository: OWN_KEY, packages }),
      },
    });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const onShowGlobal = vi.fn();
    render(
      <AppletTab
        applet={{ tab, repository, id, package: name, version }}
        project={PROJECT_ID}
        client={() => client}
        coreUrl="ws://127.0.0.1:4100/ws"
        connected
        onShowGlobal={onShowGlobal}
      />,
    );
    const line = screen.getByTestId("applet-source");
    expect(line.textContent).toBe(label);
    expect(line.tagName).toBe("BUTTON");
    fireEvent.click(line);
    const state = useAppStore.getState();
    expect(state.openDraftId).toBeUndefined();
    expect(state.drafts[draft.id]).toEqual(draft);
    expect(state.workspaceTabs[PROJECT_ID]).toBe(repository === PROJECT_ID ? "packages" : tab);
    expect(onShowGlobal).toHaveBeenCalledTimes(repository === OWN_KEY ? 1 : 0);

    // The other environment draws the same package first.
    const other = showPackages(repository === PROJECT_ID ? OWN_KEY : PROJECT_ID, name);
    const row = showPackages(repository, name);
    await vi.waitFor(() => expect(scroll.mock.contexts).toContain(row));
    expect(scroll.mock.contexts).not.toContain(other);
    expect(useAppStore.getState().packageTarget).toBeUndefined();
  });
});
