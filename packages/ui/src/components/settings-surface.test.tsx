// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// SET coverage for the DR-019 surfaces: the Captain's row opening the
// shared agent editor and writing merge patches, and the per-adapter
// readiness panel naming the positions each adapter serves.

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

afterEach(cleanup);

const { commandMock } = vi.hoisted(() => ({ commandMock: vi.fn() }));

import { SettingsSurface } from "./SettingsSurface.js";
import {
  setClientForTests,
  useAppStore,
  safeStorageRemove,
  LANGUAGE_KEY,
} from "../state/store.js";
import { activateLanguage, i18n } from "../i18n.js";
import { keyLabel } from "../lib/shortcuts.js";
import type { ConfigState, ReadinessEntry } from "@sublang/spex-core/protocol";
import { OWN_KEY, PROJECT, home } from "../fixtures/playbooks.js";

// The language control writes the real store, which mirrors the choice
// and activates the catalog: put both back so no later test inherits a
// language it did not ask for.
afterEach(() => {
  setClientForTests(undefined);
  safeStorageRemove(LANGUAGE_KEY);
  useAppStore.setState({ language: { choice: null, resolved: "en" } });
  activateLanguage("en");
});

const CONFIG: ConfigState = {
  status: "valid",
  seeded: false,
  summary: {
    path: "/tmp/playbook.config.yaml",
    captain: {
      adapter: "claude",
      model: "claude-opus-4-8",
      effort: "high",
      permissions: { mode: "auto" },
    },
    players: [
      {
        id: "dev.coder",
        agent: { adapter: "claude", model: "claude-opus-5[1m]" },
        display: "claude-opus-5[1m]",
        boundBy: ["code.coder"],
      },
      {
        id: "dev.reviewer",
        agent: { adapter: "codex", model: "gpt-5.6-sol" },
        display: "gpt-5.6-sol",
        boundBy: ["code.reviewer"],
      },
    ],
    playbooks: [
      {
        id: "code",
        from: "@sublang/playbook/code/registry",
        command: "code",
        intent: "software development workflow",
        roles: {
          coder: { playerId: "dev.coder", display: "claude-opus-5[1m]" },
          reviewer: { playerId: "dev.reviewer", display: "gpt-5.6-sol" },
        },
        origin: "own",
      },
    ],
    standsAside: [],
  },
};

const READINESS: ReadinessEntry[] = [
  {
    adapter: "claude",
    ready: true,
    usedBy: ["captain", "dev.coder (code.coder)"],
    fastModeSupported: true, subagentModelSupported: true,
    defaultModels: { model: "claude-fable-5-2" },
  },
  {
    adapter: "codex",
    ready: false,
    requirement: "set OPENAI_API_KEY or sign in with the Codex CLI",
    usedBy: ["dev.reviewer (code.reviewer)"],
    fastModeSupported: false, subagentModelSupported: false,
  },
];

function renderSettings(readiness = READINESS) {
  useAppStore.setState({
    configState: CONFIG,
    readiness,
    refreshReadiness: vi.fn(async () => {}),
  });
  return render(<SettingsSurface />);
}

beforeEach(() => {
  commandMock.mockReset();
  commandMock.mockResolvedValue(CONFIG);
  setClientForTests({ command: commandMock } as never);
});

describe("SET: the Captain's row and its agent editor", () => {
  test("the captain renders as a chip on a collapsed row with no removal", () => {
    renderSettings();
    const section = screen.getByTestId("captain-section");
    expect(section.textContent).toContain("claude");
    expect(section.textContent).toContain("claude-opus-4-8");
    expect(section.textContent).toContain("high");
    // The row wears the players' shape (settings-1): an edit toggle,
    // no editor until it is asked for, and never a remove control.
    expect(within(section).queryByTestId("agent-editor")).toBeNull();
    const toggle = within(section).getByTestId("captain-edit");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(
      within(section).queryByRole("button", { name: /^Remove/ }),
    ).toBeNull();
  });

  test("editing the model writes a captain.set merge patch, closes the editor, and ticks on the row", async () => {
    renderSettings();
    const section = screen.getByTestId("captain-section");
    expect(within(section).queryByRole("status")).toBeNull();
    fireEvent.click(within(section).getByTestId("captain-edit"));
    expect(
      within(section).getByTestId("captain-edit").getAttribute("aria-expanded"),
    ).toBe("true");
    fireEvent.change(within(section).getByTestId("agent-model"), {
      target: { value: "claude-opus-4-8[1m]" },
    });
    fireEvent.click(within(section).getByTestId("agent-save"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalled());
    const [type, payload] = commandMock.mock.calls.find(([type]) => type === "config.edit")!;
    expect(type).toBe("config.edit");
    expect(payload.op.kind).toBe("captain.set");
    expect(payload.op.patch.model).toBe("claude-opus-4-8[1m]");
    // A merge patch never carries hand-written fields it did not edit.
    expect(payload.op.patch).not.toHaveProperty("instruction");
    // Saved, the editor folds back into the row, the row ticks in a
    // live region (settings-6), and the toggle takes the keyboard
    // (DR-010 §6).
    await vi.waitFor(() =>
      expect(within(section).queryByTestId("agent-editor")).toBeNull(),
    );
    expect(within(section).getByRole("status").textContent).toBe("Saved ✓");
    expect(document.activeElement).toBe(
      within(section).getByTestId("captain-edit"),
    );
  });

  test("Cancel and Escape close the Captain's editor without a write", () => {
    renderSettings();
    const section = screen.getByTestId("captain-section");
    fireEvent.click(within(section).getByTestId("captain-edit"));
    fireEvent.change(within(section).getByTestId("agent-model"), {
      target: { value: "claude-sonnet-5" },
    });
    fireEvent.click(within(section).getByTestId("agent-cancel"));
    expect(within(section).queryByTestId("agent-editor")).toBeNull();
    expect(commandMock.mock.calls.filter(([type]) => type !== "agent.capabilities")).toEqual([]);
    expect(document.activeElement).toBe(
      within(section).getByTestId("captain-edit"),
    );
    // Reopened, the draft starts from the file again.
    fireEvent.click(within(section).getByTestId("captain-edit"));
    expect(
      (within(section).getByTestId("agent-model") as HTMLInputElement).value,
    ).toBe("claude-opus-4-8");
    fireEvent.keyDown(within(section).getByTestId("agent-model"), {
      key: "Escape",
    });
    expect(within(section).queryByTestId("agent-editor")).toBeNull();
    expect(commandMock.mock.calls.filter(([type]) => type !== "agent.capabilities")).toEqual([]);
  });

  test("one row's editor stands open at a time, the Captain's and the players' alike", () => {
    renderSettings();
    fireEvent.click(screen.getByTestId("captain-edit"));
    expect(screen.getAllByTestId("agent-editor")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("player-edit-dev.coder"));
    expect(screen.getAllByTestId("agent-editor")).toHaveLength(1);
    expect(
      within(screen.getByTestId("player-row-dev.coder")).getByTestId(
        "agent-editor",
      ),
    ).toBeTruthy();
    expect(
      screen.getByTestId("captain-edit").getAttribute("aria-expanded"),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("captain-edit"));
    expect(
      within(screen.getByTestId("captain-section")).getByTestId("agent-editor"),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("player-row-dev.coder")).queryByTestId(
        "agent-editor",
      ),
    ).toBeNull();
  });
});

describe("SET: adapter readiness panel", () => {
  test("a standing card per agent, with its requirement and the positions it serves", () => {
    renderSettings();
    const claude = screen.getByTestId("agent-card-claude");
    expect(claude.textContent).toContain("Claude");
    // Positions render per DR-019: the Captain and each playbook role,
    // in brief with the whole list in the tooltip (settings-5).
    expect(claude.textContent).toMatch(/Captain/i);
    expect(within(claude).getByTestId("agent-users-claude").getAttribute("title")).toMatch(/coder/i);

    const codex = screen.getByTestId("agent-card-codex");
    // The core's requirement stands in the guidance's tooltip (settings-63).
    expect(within(codex).getByTestId("agent-fault-guidance").getAttribute("title")).toBe(
      "set OPENAI_API_KEY or sign in with the Codex CLI",
    );
    expect(codex.textContent).toMatch(/reviewer/i);
    // Deduped: no other entry for an adapter used twice.
    expect(screen.queryAllByTestId(/^agent-row-/)).toHaveLength(0);
  });

  test("re-check triggers a readiness refresh", () => {
    const refreshReadiness = vi.fn(async () => {});
    useAppStore.setState({
      configState: CONFIG,
      readiness: READINESS,
      refreshReadiness,
    });
    render(<SettingsSurface />);
    fireEvent.click(screen.getByRole("button", { name: /^Re-check$/i }));
    expect(refreshReadiness).toHaveBeenCalled();
  });

  test("Chinese installation guidance preserves supplied commands, paths and manual instructions beside a separate credential fault", () => {
    activateLanguage("zh");
    useAppStore.setState({ language: { choice: "zh", resolved: "zh" } });
    // The core has already localized its prose. The UI receives only
    // fault kinds and requirements, including more than one runtime fault.
    const requirements = [
      "claude 缺失或不可用。\n请在 /opt/Spex Runtime 中运行修复命令。\nNative executable missing (ENOENT).\nnpm install --prefix '/opt/Spex Runtime' @vendor/runtime@1.2.3",
      "请修复位于 /opt/Spex Runtime 的宿主应用 Spex。",
      "请按 /opt/Spex Runtime 的手动修复说明操作。\nAsk your administrator to restore /opt/Spex Runtime/bin/claude.",
    ];
    const credential = "在终端运行 claude 登录，或设置 ANTHROPIC_API_KEY";
    renderSettings([
      {
        ...READINESS[0]!,
        ready: false,
        faults: [
          ...requirements.map((requirement) => ({ kind: "runtime" as const, requirement })),
          { kind: "credential", requirement: credential },
        ],
        requirement: [...requirements, credential].join("；"),
      },
      READINESS[1]!,
    ]);

    expect(screen.getByRole("button", { name: "重新检查" })).toBeTruthy();
    const faults = within(screen.getByTestId("agent-faults-claude"));
    const runtime = faults.getAllByTestId("agent-fault-runtime");
    expect(runtime.map((line) => line.textContent)).toEqual(requirements);
    for (const line of runtime) {
      expect(within(line).getByTestId("agent-fault-core").textContent).toBe(line.textContent);
      expect(within(line).queryByTestId("agent-fault-guidance")).toBeNull();
    }
    const credentialLine = faults.getByTestId("agent-fault-credential");
    expect(credentialLine.textContent).toBe("这台电脑上没有登录，也没有设置 key。");
    expect(within(credentialLine).getByTestId("agent-fault-guidance").getAttribute("title")).toBe(credential);
    expect(within(credentialLine).queryByTestId("agent-fault-core")).toBeNull();
  });

  test.each([
    ["en", "codex is unsupported.\nThis platform is unsupported (freebsd-riscv64).\nUnsupported host freebsd/riscv64."],
    ["zh", "不支持 codex。\n不支持此平台（freebsd-riscv64）。\nUnsupported host freebsd/riscv64."],
  ] as const)("%s runtime guidance without a remedy gains no installation repair", (language, requirement) => {
    activateLanguage(language);
    useAppStore.setState({ language: { choice: language, resolved: language } });
    renderSettings([
      READINESS[0]!,
      {
        ...READINESS[1]!,
        ready: false,
        faults: [{ kind: "runtime", requirement }],
        requirement,
      },
    ]);

    const faults = within(screen.getByTestId("agent-faults-codex"));
    expect(faults.getAllByRole("listitem")).toHaveLength(1);
    expect(faults.getByTestId("agent-fault-runtime").textContent).toBe(requirement);
    expect(faults.queryByTestId("agent-fault-credential")).toBeNull();
    expect(faults.queryByRole("button")).toBeNull();
    expect(faults.queryByRole("link")).toBeNull();
    expect(faults.queryByTestId("agent-fault-guidance")).toBeNull();
  });

  test("another adapter preserves installation guidance line breaks and wraps long paths", () => {
    const requirement = "opencode is missing or unavailable.\nRun the repair commands in /opt/Spex Runtime.\nnpm ci --include=optional";
    renderSettings([
      ...READINESS,
      { adapter: "opencode", ready: false, usedBy: [], requirement, fastModeSupported: false, subagentModelSupported: false },
    ]);

    const guidance = within(screen.getByTestId("agent-row-opencode")).getByText(requirement, { normalizer: (text) => text });
    expect(guidance.textContent).toBe(requirement);
    expect(guidance.classList.contains("whitespace-pre-wrap")).toBe(true);
    expect(guidance.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
  });
});

describe("SET: the session-player roster", () => {
  test("a chosen alias stays in the config and the chips show its specific model", async () => {
    const summary = CONFIG.summary!;
    const catalog = { status: "available", models: [{ id: "opus", name: "Opus", resolvedModel: "claude-opus-5-5" }] };
    commandMock.mockImplementation(async (type, payload) => {
      if (type === "agent.options") return {
        adapter: payload.adapter, effortValues: ["high"], subagentEffortValues: [],
        discovery: payload.adapter === "claude" ? catalog : { status: "available", models: [] },
      };
      if (type === "config.edit") {
        useAppStore.setState({ configState: {
          ...CONFIG, summary: { ...summary, captain: { ...summary.captain, ...payload.op.patch } },
        } as ConfigState });
      }
      return CONFIG;
    });
    const prior = useAppStore.getState().connection;
    onTestFinished(() => useAppStore.setState({ connection: prior }));
    useAppStore.setState({ connection: "open", configState: {
      ...CONFIG, summary: { ...summary, players: [
        { ...summary.players[0]!, agent: { adapter: "claude", model: "opus" } },
      ] },
    } as ConfigState, readiness: READINESS });
    render(<SettingsSurface />);
    const words = "claude · claude-opus-5-5";
    expect(await within(screen.getByTestId("player-row-dev.coder")).findByLabelText(`dev.coder: ${words} (ready)`)).toBeTruthy();
    expect(commandMock.mock.calls.filter(([type, data]) => type === "agent.options" && data.adapter === "claude")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("captain-edit"));
    fireEvent.click(await screen.findByTestId("agent-model-trigger"));
    fireEvent.click(screen.getByRole("option", { name: "Opus claude-opus-5-5" }));
    fireEvent.click(screen.getByTestId("agent-save"));
    await vi.waitFor(() => expect(screen.queryByTestId("agent-editor")).toBeNull());
    expect(commandMock).toHaveBeenCalledWith("config.edit", {
      op: { kind: "captain.set", patch: expect.objectContaining({ model: "opus" }) },
    });
    expect(within(screen.getByTestId("captain-row")).getByTestId("agent-chip").title).toContain(words);
  });

  test("each lane prints its id, its agent, and the roles it answers", () => {
    renderSettings();
    const row = screen.getByTestId("player-row-dev.coder");
    // Its name and mark, its id in the tooltip (run-view-177).
    expect(screen.getByTestId("player-name-dev.coder").textContent).toBe("Ccoder");
    expect(screen.getByTestId("player-name-dev.coder").getAttribute("title")).toBe("dev.coder");
    // The lane's own agent, with the adapter's readiness (DR-032).
    expect(
      within(row).getByLabelText(
        "dev.coder: claude · claude-opus-5[1m] (ready)",
      ),
    ).toBeTruthy();
    expect(within(row).getByTestId("player-bound-dev.coder").textContent).toBe(
      "code.coder",
    );
  });

  test("editing a lane writes a player.set merge patch", async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId("player-edit-dev.coder"));
    const row = screen.getByTestId("player-row-dev.coder");
    fireEvent.change(within(row).getByTestId("agent-model"), {
      target: { value: "claude-opus-5" },
    });
    fireEvent.click(within(row).getByTestId("agent-save"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", {
        op: {
          kind: "player.set",
          playerId: "dev.coder",
          // Identity keys only: a lane's adapter and permissions live
          // here, never in a role binding (DR-032).
          patch: expect.objectContaining({ model: "claude-opus-5" }),
        },
      }),
    );
  });

  test("removing a bound lane is refused in the core's own words", async () => {
    commandMock.mockImplementation(async (_type: string, payload: unknown) => {
      const op = (payload as { op: { kind: string } }).op;
      if (op.kind === "player.delete") {
        throw new Error("dev.coder still answers code.coder");
      }
      return CONFIG;
    });
    renderSettings();
    fireEvent.click(screen.getByTestId("player-delete-dev.coder"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await vi.waitFor(() =>
      expect(
        screen.getByTestId("player-error-dev.coder").textContent,
      ).toContain("dev.coder still answers code.coder"),
    );
  });

  test("adding a Codex player submits the primary model received from its core and no subagent model", async () => {
    renderSettings(READINESS.map((entry) =>
      entry.adapter === "codex" ? { ...entry, defaultModels: { model: "gpt-6-astra" } } : entry));
    fireEvent.click(screen.getByTestId("player-add"));
    fireEvent.change(screen.getByTestId("player-add-id"), { target: { value: "dev.docs" } });
    const form = within(screen.getByTestId("player-add-form"));
    fireEvent.click(form.getByTestId("agent-adapter-codex"));
    fireEvent.click(form.getByTestId("agent-save"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("config.edit", {
      op: { kind: "player.set", playerId: "dev.docs", patch: {
        adapter: "codex", model: "gpt-6-astra",
        permissions: { mode: "auto" },
      } },
    }));
  });

  test("adding a lane names it and gives it a whole block", async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId("player-add"));
    fireEvent.change(screen.getByTestId("player-add-id"), {
      target: { value: "dev.docs" },
    });
    const form = screen.getByTestId("player-add-form");
    fireEvent.click(within(form).getByTestId("agent-save"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", {
        op: {
          kind: "player.set",
          playerId: "dev.docs",
          // [settings-27] The primary model alone (DR-272).
          patch: { adapter: "claude", model: "claude-fable-5-2", effort: "high", permissions: { mode: "auto" } },
        },
      }),
    );
  });

  test.each(["unknown", "third-party"] as const)("adding a Claude player uses the core’s provider defaults with a %s base URL", async (state) => {
    renderSettings(READINESS.map((entry) => entry.adapter === "claude"
      ? { ...entry, defaultModels: {}, baseUrl: state === "unknown" ? { state } : { state, host: "provider.example" } } : entry));
    fireEvent.click(screen.getByTestId("player-add"));
    fireEvent.change(screen.getByTestId("player-add-id"), { target: { value: "dev.docs" } });
    const form = within(screen.getByTestId("player-add-form"));
    fireEvent.click(form.getByTestId("agent-save"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("config.edit", {
      op: { kind: "player.set", playerId: "dev.docs", patch: {
        adapter: "claude", effort: "high", permissions: { mode: "auto" },
      } },
    }));
  });
});

describe("settings-46: your personal file, and the players to set up", () => {
  afterEach(() => useAppStore.setState({ projects: [], records: undefined }));

  test("a player a binding names and the roster lacks plays on the Captain's agent, and Add creates it from the Captain's block", async () => {
    useAppStore.setState({ projects: [PROJECT], records: home() });
    useAppStore.setState({
      configState: {
        ...CONFIG,
        summary: {
          ...CONFIG.summary!,
          // The default `dev.<role>` of a playbook no entry binds, which
          // the roster lacks: the composition flags it (core-service-2).
          players: [
            ...CONFIG.summary!.players,
            {
              id: "dev.inspector",
              agent: CONFIG.summary!.captain,
              display: "claude-opus-5[1m]",
              boundBy: ["inspect.inspector"],
              toSetUp: true,
            },
          ],
        },
        // A project's entry naming a player the roster lacks; one the
        // roster holds is no player to set up.
        missingPlayers: [
          { player: "dev.triager", repository: PROJECT.id, roles: [{ playbook: "triage", role: "triager" }] },
          { player: "dev.coder", repository: PROJECT.id, roles: [{ playbook: "code", role: "coder" }] },
        ],
      } as ConfigState,
      readiness: READINESS,
      refreshReadiness: vi.fn(async () => {}),
    });
    render(<SettingsSurface />);
    for (const [id, position] of [["dev.inspector", "inspect.inspector"], ["dev.triager", "triage.triager"]] as const) {
      const row = screen.getByTestId(`player-row-${id}`);
      expect(row.dataset.toSetUp).toBe("true");
      const note = within(row).getByTestId(`player-setup-${id}`);
      expect(note.textContent).toBe("Plays on the Captain's agent");
      expect(note.title).toBe(`Answers ${position}`);
      // Nothing to edit or remove before it is set up.
      expect(within(row).queryByTestId(`player-edit-${id}`)).toBeNull();
      expect(within(row).queryByTestId(`player-delete-${id}`)).toBeNull();
    }
    // The project names no project file as editable, and no project.
    expect(document.body.textContent).not.toContain("Named by");
    expect(screen.getAllByTestId("player-row-dev.coder")).toHaveLength(1);
    expect(screen.getByTestId("player-row-dev.coder").dataset.toSetUp).toBeUndefined();
    fireEvent.click(screen.getByTestId("player-setup-add-dev.triager"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", {
        op: {
          kind: "player.set",
          playerId: "dev.triager",
          patch: { adapter: "claude", model: "claude-opus-4-8", effort: "high", permissions: { mode: "auto" } },
        },
      }),
    );
  });

  test("a project's own composition flags the default players of a playbook it alone places, merged with the global ones", async () => {
    const captain = CONFIG.summary!.captain;
    const toSetUp = (id: string, boundBy: string[]) => ({ id, agent: captain, display: "claude-opus-4-8", boundBy, toSetUp: true });
    useAppStore.setState({
      projects: [PROJECT],
      records: home(),
      configState: {
        ...CONFIG,
        summary: { ...CONFIG.summary!, players: [...CONFIG.summary!.players, toSetUp("dev.host", ["review.host"])] },
      } as ConfigState,
      // A package added to the project, its triage running on its
      // default players; no written entry names them (settings-46).
      projectConfigs: {
        [PROJECT.id]: {
          ...CONFIG,
          summary: {
            ...CONFIG.summary!,
            players: [
              ...CONFIG.summary!.players,
              toSetUp("dev.host", ["review.host"]),
              toSetUp("dev.triager", ["triage.triager"]),
              toSetUp("dev.verifier", ["triage.verifier"]),
            ],
          },
        } as ConfigState,
      },
      readiness: READINESS,
      refreshReadiness: vi.fn(async () => {}),
    });
    render(<SettingsSurface />);
    for (const [id, position] of [["dev.host", "review.host"], ["dev.triager", "triage.triager"], ["dev.verifier", "triage.verifier"]] as const) {
      const rows = screen.getAllByTestId(`player-row-${id}`);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.dataset.toSetUp).toBe("true");
      expect(within(rows[0]!).getByTestId(`player-setup-${id}`).textContent).toBe("Plays on the Captain's agent");
      expect(within(rows[0]!).getByTestId(`player-setup-${id}`).title).toBe(`Answers ${position}`);
    }
    // The roster's own players stand as they are.
    expect(screen.getByTestId("player-row-dev.coder").dataset.toSetUp).toBeUndefined();
    fireEvent.click(screen.getByTestId("player-setup-add-dev.verifier"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", {
        op: { kind: "player.set", playerId: "dev.verifier", patch: { adapter: "claude", model: "claude-opus-4-8", effort: "high", permissions: { mode: "auto" } } },
      }),
    );
    useAppStore.setState({ projectConfigs: {} });
  });

  test("Settings reads each project's composition the broadcasts have not brought", async () => {
    useAppStore.setState({ projects: [PROJECT], records: home(), projectConfigs: {}, connection: "open" });
    renderSettings();
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("config.get", { projectId: PROJECT.id }));
    useAppStore.setState({ projectConfigs: {} });
  });

  test("the surface names the file it writes by its path alone, offering no project's file as editable here", () => {
    useAppStore.setState({ records: home() });
    renderSettings();
    // No spex repository named, and no sentence about a project's file:
    // a project's playbooks and bindings are its Playbooks tab's.
    expect(screen.queryByTestId("settings-scope")).toBeNull();
    expect(document.body.textContent).not.toContain(OWN_KEY);
    expect(document.body.textContent).not.toContain("Your personal config");
    expect(document.body.innerHTML).not.toContain("A project's playbooks and role bindings are edited in Playbooks");
    expect(screen.getByTitle("Shared with the playbook CLI — edits made outside appear here").textContent).toBe(CONFIG.summary!.path);
  });
});

describe("settings-6: every edit acknowledges in place", () => {
  test("a notification select is disabled in flight, then ticks", async () => {
    let land!: (value: unknown) => void;
    commandMock.mockImplementation(
      () => new Promise((resolve) => (land = resolve)),
    );
    renderSettings();
    const [select] = within(
      screen.getByTestId("notifications-section"),
    ).getAllByRole("combobox") as HTMLSelectElement[];
    fireEvent.change(select, { target: { value: "bell" } });
    expect(select.disabled).toBe(true);
    expect(
      screen.queryByTestId("notification-saved-player_finished"),
    ).toBeNull();
    land(CONFIG);
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    expect(
      screen.getByTestId("notification-saved-player_finished").textContent,
    ).toBe("Saved ✓");
  });

  test.each([
    ["en", "The desktop app always notifies you when a session’s first pending question or first unresolved failure appears in “Needs attention”. The three controls below apply to other events."],
    ["zh", "当某个会话的首个待答问题或首个未解决的失败出现在“需要关注”列表中时，桌面应用都会发送通知。下方三个选项只控制其他事件的通知。"],
  ] as const)("%s explains which notifications the three controls govern", (language, explanation) => {
    activateLanguage(language);
    useAppStore.setState({ language: { choice: language, resolved: language } });
    renderSettings();
    const section = within(screen.getByTestId("notifications-section"));
    expect(section.getByText(explanation)).toBeTruthy();
    expect(section.getAllByRole("combobox")).toHaveLength(3);
  });

  test("an unset notification reads the value the app applies, and a change writes that event alone", async () => {
    commandMock.mockImplementation(async () => CONFIG);
    renderSettings();
    expect(CONFIG.summary?.notifications).toBeUndefined();
    const selects = within(
      screen.getByTestId("notifications-section"),
    ).getAllByRole("combobox") as HTMLSelectElement[];
    expect(selects.map((select) => select.value)).toEqual(["off", "desktop", "off"]);
    commandMock.mockClear();
    fireEvent.change(selects[1]!, { target: { value: "off" } });
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("config.edit", {
      op: { kind: "notifications.set", prefs: { turn_finished: "off" } },
    }));
  });

  test("the language control lists the three choices, shows the home's, and ticks", async () => {
    let land!: (value: unknown) => void;
    commandMock.mockImplementation(
      () => new Promise((resolve) => (land = resolve)),
    );
    setClientForTests({ command: commandMock } as never);
    useAppStore.setState({ language: { choice: "en", resolved: "en" } });
    renderSettings();
    const section = screen.getByTestId("language-section");
    // System, English and 简体中文 — the two languages in their own
    // words (settings-37).
    expect(
      within(section)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["System", "English", "简体中文"]);
    const select = within(section).getByTestId(
      "language-select",
    ) as HTMLSelectElement;
    // The home's stored choice, not the language the page resolved to.
    expect(select.value).toBe("en");
    fireEvent.change(select, { target: { value: "zh" } });
    expect(commandMock).toHaveBeenCalledWith("language.set", {
      language: "zh",
    });
    expect(select.disabled).toBe(true);
    expect(within(section).queryByTestId("language-saved")).toBeNull();
    land({ language: "zh" });
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    // The page is in 简体中文 by the time it ticks, so the tick is read
    // from the catalog rather than pinned to the English words.
    expect(within(section).getByTestId("language-saved").textContent).toBe(
      i18n._("Saved ✓"),
    );
    expect(select.value).toBe("zh");
  });
});

describe("settings-9: a seeded starter config says so once", () => {
  test("the header names the created file; a loaded one says nothing", () => {
    useAppStore.setState({
      configState: { ...CONFIG, seeded: true },
      readiness: READINESS,
      refreshReadiness: vi.fn(async () => {}),
    });
    const { unmount } = render(<SettingsSurface />);
    expect(screen.getByTestId("config-seeded").textContent).toContain(
      "Created a starter config at /tmp/playbook.config.yaml",
    );
    unmount();
    // A reseed reads as an update, never a creation (DR-156).
    useAppStore.setState({ configState: { ...CONFIG, seeded: false, reseeded: true } });
    const reseeded = render(<SettingsSurface />);
    expect(screen.getByTestId("config-seeded").textContent).toBe(
      "Updated the starter config at /tmp/playbook.config.yaml for the current sign-ins",
    );
    reseeded.unmount();
    renderSettings();
    expect(screen.queryByTestId("config-seeded")).toBeNull();
  });
});

describe("settings-10: the shortcut sheet and the mode guidance", () => {
  test("the sheet lists every binding with this platform's modifier", () => {
    renderSettings();
    const sheet = screen.getByTestId("shortcuts-section");
    const rows = within(sheet).getAllByRole("row").slice(1);
    expect(rows.length).toBeGreaterThan(8);
    expect(rows[0].textContent).toContain(keyLabel("P"));
    expect(rows[0].textContent).toContain("Switch or add a project");
    expect(sheet.textContent).toContain("Escape");
    expect(sheet.textContent).toContain("Shift+Enter");
    // The box the sheet scrolls in is itself a named keyboard stop
    // (run-view-50): at a phone's width it overflows sideways.
    const box = within(sheet).getByRole("group", { name: "Keyboard shortcuts" });
    expect(box.getAttribute("tabindex")).toBe("0");
    expect(box.className).toContain("overflow-x-auto");
  });

  test("the permission mode explains its stakes", () => {
    renderSettings();
    const section = screen.getByTestId("captain-section");
    fireEvent.click(within(section).getByTestId("captain-edit"));
    expect(within(section).getByTestId("agent-mode-help").textContent).toMatch(
      /^auto:/,
    );
    fireEvent.change(within(section).getByTestId("agent-mode"), {
      target: { value: "bypass" },
    });
    expect(within(section).getByTestId("agent-mode-help").textContent).toBe(
      "bypass: no permission prompts — sandboxed repos only",
    );
  });
});

describe("settings-24: a missing config names the remedy and retries", () => {
  test("the copy names the path, the folder, and a Retry that refreshes", async () => {
    const refresh = vi.fn(async () => {});
    useAppStore.setState({
      configState: { status: "missing", path: "/tmp/playbook.config.yaml" },
      readiness: [],
      refreshReadiness: vi.fn(async () => {}),
      refresh,
    });
    render(<SettingsSurface />);
    const box = screen.getByTestId("config-broken");
    expect(box.textContent).toContain(
      "Spex could not create a starter config at /tmp/playbook.config.yaml — check the folder is writable, then retry.",
    );
    expect(box.textContent).not.toContain("Fix the file in your editor");
    fireEvent.click(screen.getByTestId("config-retry"));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});

describe("settings-1, DR-038: fast mode is visible and switchable", () => {
  test("the captain chip wears the mark and the editor offers the switch", () => {
    useAppStore.setState({
      configState: {
        ...CONFIG,
        summary: {
          ...CONFIG.summary,
          captain: { ...CONFIG.summary.captain, fastMode: true },
        },
      },
      readiness: READINESS,
      refreshReadiness: vi.fn(async () => {}),
    });
    render(<SettingsSurface />);
    const section = screen.getByTestId("captain-section");
    const chip = within(section).getByTestId("agent-chip");
    expect(within(chip).getByTitle("fast mode").textContent).toBe("⚡");
    expect(chip.getAttribute("aria-label")).toContain("fast mode");
    fireEvent.click(within(section).getByTestId("captain-edit"));
    expect(
      (within(section).getByTestId("agent-fast-mode") as HTMLInputElement)
        .checked,
    ).toBe(true);
    // A lane not in fast mode wears no mark; codex declares none, so
    // its editor offers no switch.
    const reviewer = screen.getByTestId("player-row-dev.reviewer");
    expect(within(reviewer).queryByTitle("fast mode")).toBeNull();
    fireEvent.click(screen.getByTestId("player-edit-dev.reviewer"));
    expect(within(reviewer).queryByTestId("agent-fast-mode")).toBeNull();
  });
});

describe("settings-1, DR-093: the Captain's subagent model", () => {
  test("the editor offers it where the adapter serves one and writes it in the captain.set patch", async () => {
    renderSettings();
    // codex serves none, so its lane's editor offers no field.
    const reviewer = screen.getByTestId("player-row-dev.reviewer");
    fireEvent.click(screen.getByTestId("player-edit-dev.reviewer"));
    expect(within(reviewer).queryByTestId("agent-subagent-model")).toBeNull();

    const section = screen.getByTestId("captain-section");
    fireEvent.click(within(section).getByTestId("captain-edit"));
    fireEvent.change(within(section).getByTestId("agent-subagent-model"), {
      target: { value: "claude-sonnet-5-5" },
    });
    fireEvent.click(within(section).getByTestId("agent-save"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", expect.objectContaining({
        op: expect.objectContaining({ kind: "captain.set", patch: expect.objectContaining({ subagentModel: "claude-sonnet-5-5" }) }),
      })),
    );
  });
});

describe("settings-1, DR-095: the Captain's subagent effort", () => {
  test("the editor pairs it with the subagent model, offers Agent chooses first, and writes it in the captain.set patch", async () => {
    const load = useAppStore.getState().loadAgentOptions;
    onTestFinished(() => useAppStore.setState({ loadAgentOptions: load }));
    useAppStore.setState({ loadAgentOptions: async (adapter) => ({
      adapter, effortValues: ["low", "high", "ultracode"], fastModeSupported: true, subagentModelSupported: adapter === "claude",
      subagentEffortValues: adapter === "claude" ? ["low", "high"] : [], discovery: { status: "unavailable", reason: "Fixture" },
    }) });
    renderSettings();
    const section = screen.getByTestId("captain-section");
    fireEvent.click(within(section).getByTestId("captain-edit"));
    const effort = within(section).getByTestId("agent-subagent-effort") as HTMLSelectElement;
    await vi.waitFor(() =>
      expect([...effort.options].map((option) => option.textContent)).toEqual(["Agent chooses", "low", "high"]),
    );
    expect((within(section).getByTestId("agent-subagent-model") as HTMLInputElement).placeholder).toBe("Agent chooses");
    fireEvent.change(effort, { target: { value: "high" } });
    fireEvent.click(within(section).getByTestId("agent-save"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("config.edit", expect.objectContaining({
        op: expect.objectContaining({ kind: "captain.set", patch: expect.objectContaining({ subagentEffort: "high" }) }),
      })),
    );
  });
});

describe("settings-53: Settings opened at an agent's row", () => {
  function renderAt(agentRow: string, onAgentRowShown = vi.fn()) {
    useAppStore.setState({
      configState: CONFIG,
      readiness: READINESS,
      refreshReadiness: vi.fn(async () => {}),
    });
    Element.prototype.scrollIntoView = vi.fn();
    return { onAgentRowShown, ...render(<SettingsSurface agentRow={agentRow} onAgentRowShown={onAgentRowShown} />) };
  }
  const expanded = (testId: string) => screen.getByTestId(testId).getAttribute("aria-expanded");

  test("the Captain's row opens, every other stays closed", async () => {
    const { onAgentRowShown } = renderAt("captain");
    await vi.waitFor(() => expect(expanded("captain-edit")).toBe("true"));
    expect(expanded("player-edit-dev.coder")).toBe("false");
    expect(expanded("player-edit-dev.reviewer")).toBe("false");
    expect(onAgentRowShown).toHaveBeenCalledTimes(1);
  });

  test("a player's row opens and comes into view", async () => {
    renderAt("dev.reviewer");
    await vi.waitFor(() => expect(expanded("player-edit-dev.reviewer")).toBe("true"));
    expect(expanded("captain-edit")).toBe("false");
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  test("a player the roster lacks opens no editor, and the ask is taken once", async () => {
    const { onAgentRowShown, unmount } = renderAt("docs.reviewer");
    await vi.waitFor(() => expect(onAgentRowShown).toHaveBeenCalledTimes(1));
    expect(expanded("captain-edit")).toBe("false");
    expect(expanded("player-edit-dev.coder")).toBe("false");
    unmount();
    // A later visit asks for nothing and opens as the reader left it.
    render(<SettingsSurface />);
    expect(expanded("player-edit-dev.reviewer")).toBe("false");
  });
  test("an adapter's agent card comes into view once, and a later visit scrolls nowhere", async () => {
    useAppStore.setState({ configState: CONFIG, readiness: READINESS, refreshReadiness: vi.fn(async () => {}) });
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: HTMLElement) {
      scrolled.push(this.dataset.testid ?? "");
    });
    const onAgentCardShown = vi.fn();
    const { unmount } = render(<SettingsSurface agentCard="codex" onAgentCardShown={onAgentCardShown} />);
    // settings-70: that card, once.
    await vi.waitFor(() => expect(onAgentCardShown).toHaveBeenCalledTimes(1));
    expect(scrolled).toEqual(["agent-card-codex"]);
    expect(expanded("captain-edit")).toBe("false");
    unmount();
    render(<SettingsSurface />);
    expect(scrolled).toEqual(["agent-card-codex"]);
  });
});

describe("settings-78, settings-79, settings-80: agents set for this computer", () => {
  const valid = CONFIG as Extract<ConfigState, { status: "valid" }>;
  /** The coder set here: its row carries what runs, the global apart. */
  const here: ConfigState = {
    ...valid,
    summary: {
      ...valid.summary,
      players: valid.summary.players.map((player) =>
        player.id === "dev.coder" ? { ...player, agent: { adapter: "codex", model: "gpt-6-sol" } } : player),
      globalAgents: { "dev.coder": valid.summary.players[0]!.agent },
    },
  };
  function show(configState: ConfigState) {
    useAppStore.setState({ configState, readiness: READINESS, refreshReadiness: vi.fn(async () => {}) });
    return render(<SettingsSurface />);
  }

  test("the row is marked and shows what this computer runs; no other is", () => {
    show(here);
    const row = screen.getByTestId("player-row-dev.coder");
    expect(within(row).getByTestId("player-here-dev.coder").textContent).toBe("Only on this computer");
    expect(row.textContent).toContain("gpt-6-sol");
    expect(screen.queryByTestId("player-here-dev.reviewer")).toBeNull();
    expect(screen.queryByTestId("captain-here")).toBeNull();
  });

  test("each scope writes its own block, and Same as global removes this computer's", async () => {
    show(here);
    fireEvent.click(screen.getByTestId("player-edit-dev.coder"));
    fireEvent.click(screen.getByTestId("agent-scope-all"));
    const all = within(screen.getByTestId("agent-form-all"));
    fireEvent.change(all.getByTestId("agent-model"), { target: { value: "claude-next" } });
    fireEvent.click(all.getByTestId("agent-save"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenLastCalledWith("config.edit", {
      op: { kind: "player.set", playerId: "dev.coder", patch: expect.objectContaining({ adapter: "claude", model: "claude-next" }) },
    }));
    // A landed save closes the editor.
    await vi.waitFor(() => expect(screen.queryByTestId("agent-editor")).toBeNull());
    fireEvent.click(screen.getByTestId("player-edit-dev.coder"));
    fireEvent.click(screen.getByTestId("agent-same-as-global"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenLastCalledWith("config.edit", {
      op: { kind: "computer.agent.set", agentId: "dev.coder", patch: null },
    }));
  });

  test("the Captain is set for this computer from its row, and a new player's editor offers no scope", async () => {
    show(CONFIG);
    fireEvent.click(screen.getByTestId("captain-edit"));
    fireEvent.click(screen.getByTestId("agent-scope-computer"));
    fireEvent.click(within(screen.getByTestId("agent-form-computer")).getByTestId("agent-save"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenLastCalledWith("config.edit", {
      op: { kind: "computer.agent.set", agentId: "captain", patch: expect.objectContaining({ adapter: "claude", model: "claude-opus-4-8" }) },
    }));
    await vi.waitFor(() => expect(screen.queryByTestId("agent-editor")).toBeNull());
    fireEvent.click(screen.getByTestId("player-add"));
    expect(screen.queryByTestId("agent-scope-all")).toBeNull();
  });

  test("a broken config lists each agent set here with the way back", async () => {
    show({ status: "invalid", path: "/tmp/playbook.config.yaml", errors: ["On this computer only: bad"], computerAgents: ["captain", "dev.coder"] } as ConfigState);
    const box = screen.getByTestId("config-broken");
    expect(within(box).getByTestId("broken-agent-captain").textContent).toContain("Only on this computer");
    fireEvent.click(within(box).getByTestId("broken-agent-global-dev.coder"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenLastCalledWith("config.edit", {
      op: { kind: "computer.agent.set", agentId: "dev.coder", patch: null },
    }));
  });
});
