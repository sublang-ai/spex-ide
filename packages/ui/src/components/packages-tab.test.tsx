// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// playbook-library-94 over a simulated document: a project's Packages
// tab rendering the project's packages alone under "Packages" through
// the real store, against a stand-in client answering as the core does —
// its registry chooser, the account there and one "Add…"; each row's
// name, version, source glyph, what it provides and its standing, the
// required package under the one requiring it; a default
// playbook's package an ordinary row with Remove; one Update before
// "Add…" with what it moved; the chips, with Place skills again; Remove
// in the overflow; a row expanding
// to what its release provides, a support artifact unlisted, a
// playbook's line reading its command with no act, the spec's line
// saying where it stands under specs/ with each waiting link's Add;
// Add…'s Registry, Folder and Git tabs with a receipt carrying no act;
// Publish from a folder package's overflow; every control standing while
// that spex repository syncs and while the core installs, every command
// naming the project's spex repository, the heading naming none
// (playbook-library-92, playbook-library-93, playbook-library-113,
// playbook-library-119, DR-176). The global environment's packages are
// rendered as the Playbooks surface heads them, beside the tab where a
// case compares the two pages: each sends its own commands and holds its
// own Add…, registry and receipt (playbook-library-122).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CommandResults, EnvironmentPackage, EnvironmentState, RegistryState } from "@sublang/spex-core/protocol";

import { EnvironmentSection } from "./EnvironmentSection.js";
import { PlaybooksSurface } from "./PlaybooksSurface.js";
import { PackagesTab } from "./PackagesTab.js";
import { SpexCommandError } from "../lib/client.js";
import { deliverServerMessageForTests, setClientForTests, useAppStore } from "../state/store.js";
import {
  CONFIG_STATE,
  OWN_ENVIRONMENT,
  OWN_KEY,
  PROJECT,
  PROJECT_ENVIRONMENT,
  PROJECT_ID,
  READINESS,
  available,
  environment,
  home,
  specPackage,
} from "../fixtures/playbooks.js";

const commandMock = vi.fn();
/** The public registry, as `registry.get` naming no origin replies. */
const REGISTRY = "https://spex.example";
const OTHER_REGISTRY = "https://packages.example";

const LISTS: CommandResults["environment.playbooks"] = {
  project: [
    available({ id: "triage", package: "acme/triage", version: "1.2.3", source: "registry", repository: PROJECT_ID, placedBy: ["project"] }),
    available({ id: "code", roles: ["coder", "reviewer"], repository: PROJECT_ID, placedBy: ["project", "own"] }),
  ],
  own: [available({ id: "code", roles: ["coder", "reviewer"], placedBy: ["project", "own"] })],
};

function account(signedIn: boolean, over: Partial<RegistryState> = {}): RegistryState {
  return {
    origin: REGISTRY,
    displayName: "Spex Example",
    account: signedIn ? { id: "registry", login: "me" } : null,
    signIn: { phase: "idle" },
    error: null,
    ...over,
  };
}

let environments: Record<string, EnvironmentState>;

function seed(over: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  useAppStore.setState({
    connection: "open",
    configState: CONFIG_STATE,
    readiness: READINESS,
    projects: [PROJECT],
    currentProjectId: PROJECT_ID,
    records: home(),
    registryAccounts: { [REGISTRY]: account(true) },
    playbookLists: undefined,
    environments: {},
    environmentErrors: {},
    workspaceTabs: {},
    drafts: {},
    draftsLoaded: true,
    openDraftId: undefined,
    packageTarget: undefined,
    ...over,
  });
}

/** The project's packages on its Packages tab (playbook-library-92). */
const projectSection = () => within(screen.getByTestId("packages-project"));
/** The global packages as the Playbooks surface heads them
 * (playbook-library-122). */
const globalSection = () => within(screen.getByTestId("surface-packages"));

async function renderTab(over: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  seed(over);
  const view = render(<PackagesTab project={PROJECT} />);
  await screen.findByTestId("env-package-acme/triage");
  return view;
}

/** The project's Packages tab and, beside it, the global packages as
 * the Playbooks surface heads them: two pages, each with its own
 * registry, account, Add… and receipt. */
async function renderBoth(over: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  seed(over);
  const view = render(
    <>
      <PackagesTab project={PROJECT} />
      <EnvironmentSection repository={OWN_KEY} />
    </>,
  );
  await screen.findByTestId("env-package-acme/triage");
  await vi.waitFor(() => globalSection().getByTestId("env-package-sublang/code"));
  return view;
}

/** Deliver the state the core broadcasts for a spex repository. */
function update(repository: string, state: EnvironmentState) {
  environments[repository] = state;
  act(() => deliverServerMessageForTests({ type: "environment.state", repository, state }));
}

/** Retry is the action beside the cause, never also part of its prose. */
function onlyRetry(notice: HTMLElement) {
  expect(notice.textContent?.match(/Retry/g)).toHaveLength(1);
  return within(notice).getByRole("button", { name: "Retry" });
}

/** Open a row's overflow and choose one of its entries. */
function choose(section: ReturnType<typeof within>, name: string, entry: "remove" | "publish") {
  fireEvent.click(section.getByTestId(`env-more-${name}`));
  fireEvent.click(section.getByTestId(`env-${entry}-${name}`));
}

/** Open a heading's Add… on one of its tabs. */
function openAdd(section: ReturnType<typeof within>, tab: "registry" | "folder" | "git" = "registry") {
  fireEvent.click(section.getByTestId("add-open"));
  fireEvent.click(section.getByTestId(`add-from-${tab}`));
}

beforeEach(() => {
  environments = {
    [PROJECT_ID]: { ...PROJECT_ENVIRONMENT, registry: { origin: REGISTRY } },
    [OWN_KEY]: { ...OWN_ENVIRONMENT, registry: { origin: REGISTRY } },
  };
  commandMock.mockReset();
  commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
    switch (type) {
      case "environment.playbooks":
        return LISTS;
      case "environment.get":
        return environments[String(params?.repository)];
      case "environment.search":
        return {
          packages: [
            { name: "acme/triage", description: "Sort issues into labels", versions: ["1.2.3", "1.2.0"] },
            { name: "acme/tidy", description: null, versions: ["0.3.0"] },
          ],
        };
      case "environment.request":
      case "environment.remove":
      case "environment.install":
        return { accepted: true };
      case "environment.registry.set":
        return environments[String(params?.repository)];
      case "registry.get": {
        const origin = params?.origin === undefined ? REGISTRY : String(params.origin);
        return (
          useAppStore.getState().registryAccounts?.[origin] ??
          account(false, { origin, displayName: origin === OTHER_REGISTRY ? "Packages Example" : "Spex Example" })
        );
      }
      case "registry.signin.start":
        return { flow: "device", userCode: "ABCD-EFGH", verificationUri: `${REGISTRY}/device?code=ABCD-EFGH`, expiresAt: 0, interval: 5 };
      case "registry.signin.cancel":
        return { stopped: true };
      case "registry.signout":
        return account(false);
      case "records.get":
        return home();
      default:
        return null;
    }
  });
  setClientForTests({ command: commandMock } as unknown as Parameters<typeof setClientForTests>[0]);
});

afterEach(() => {
  cleanup();
  setClientForTests(undefined);
  delete (window as { spexNative?: unknown }).spexNative;
});

describe("playbook-library-94: each heading and its rows", () => {
  test("playbook-library-130: the global reset waits while disconnected and becomes enabled once connected", async () => {
    environments[OWN_KEY] = {
      ...environment({ repository: OWN_KEY }),
      error: "Your global playbooks were set up by an earlier version of Spex.",
      resetAvailable: true,
    };
    seed({ connection: "closed", environments });
    render(<EnvironmentSection repository={OWN_KEY} />);
    const reset = globalSection().getByTestId("environment-reset") as HTMLButtonElement;
    // [playbook-library-122] the reset is the one package action.
    expect(globalSection().queryByTestId("environment-update")).toBeNull();
    expect(globalSection().queryByRole("button", { name: "Retry" })).toBeNull();
    expect(reset.disabled).toBe(true);
    expect(commandMock).not.toHaveBeenCalledWith("environment.reset", expect.anything());
    act(() => useAppStore.setState({ connection: "open" }));
    await vi.waitFor(() => expect(reset.disabled).toBe(false));
  });

  test.each([
    [PROJECT_ID, projectSection, "Packages", "acme/triage"],
    [OWN_KEY, globalSection, "Playbooks", "sublang/code"],
  ] as const)("Retry rereads %s after a spex.yaml refusal and restores the cards", async (repository, section, heading, name) => {
    const repaired = environments[repository]!;
    const error = "spex.yaml cannot be read: permission denied — fix the file";
    environments[repository] = environment({ repository, error });
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type, params) => {
      if (type === "environment.playbooks" && environments[repository]?.error) return { project: [], own: [] };
      return base(type, params);
    });
    seed();
    render(repository === PROJECT_ID ? <PackagesTab project={PROJECT} /> : <PlaybooksSurface />);
    const alert = await section().findByTestId("environment-error");
    expect(alert.textContent).toContain(error);
    expect(section().queryByTestId("registry-chooser")).toBeNull();
    const retry = onlyRetry(alert);
    retry.focus();
    commandMock.mockClear();
    fireEvent.click(retry);
    expect(retry.textContent).toBe("Retrying…");
    await within(alert).findByRole("button", { name: "Retry" });
    expect(document.activeElement).toBe(retry);

    environments[repository] = repaired;
    fireEvent.click(retry);
    const row = await section().findByTestId(`env-package-${name}`);
    await within(row).findByTestId(/^playbook-card-/);
    expect(section().queryByTestId("environment-error")).toBeNull();
    expect(document.activeElement).toBe(section().getByRole("heading", { name: heading }));
    expect(commandMock.mock.calls.filter(([type]) => type.startsWith("environment."))).toEqual([
      ["environment.get", { repository }],
      ["environment.get", { repository }],
      ["environment.playbooks", repository === PROJECT_ID ? { projectId: PROJECT_ID } : {}],
    ]);
  });

  test("a repaired environment leaves focus where the reader moved it", async () => {
    const repaired = environments[PROJECT_ID]!;
    environments[PROJECT_ID] = environment({ repository: PROJECT_ID, error: "spex.yaml cannot be read" });
    seed();
    render(<PackagesTab project={PROJECT} />);
    const retry = onlyRetry(await projectSection().findByTestId("environment-error"));
    retry.focus();
    environments[PROJECT_ID] = repaired;
    fireEvent.click(retry);
    const add = projectSection().getByTestId("add-open");
    add.focus();
    await projectSection().findByTestId("env-package-acme/triage");
    expect(document.activeElement).toBe(add);
  });

  test.each([
    ["requests", "spex.yaml: format 1 requires review; set format: 2; run an explicit update (through the IDE for its global environment) — Use spex migrate for format 2 package folders. Correct the requests, then run spex update."],
    ["lock", "spex.lock format 1 requires reviewed format 2 requests — Check the project requests, then run spex update."],
  ])("a project's earlier-format refusal for %s retains its CLI guidance and offers no global reset", async (_input, refusal) => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      error: refusal,
      // A project never offers reset, even if a client receives this flag.
      resetAvailable: true,
    };
    await renderTab();
    expect(projectSection().getByTestId("environment-error").textContent).toBe(refusal);
    expect(projectSection().queryByTestId("environment-reset")).toBeNull();
    expect(commandMock).not.toHaveBeenCalledWith("environment.reset", expect.anything());
  });

  test("the project's packages stand under Packages alone, with its registry, its account and one Add…, naming no spex repository", async () => {
    // A package only the global environment requests.
    environments[OWN_KEY] = {
      ...environments[OWN_KEY]!,
      requests: { ...OWN_ENVIRONMENT.requests, "me/notes": { kind: "registry", version: "^0.2.0" } },
      packages: [...OWN_ENVIRONMENT.packages, specPackage({ name: "me/notes", version: "0.2.0" })],
    };
    await renderTab();
    // [playbook-library-92] one heading, "Packages", and nothing of the
    // global environment under any heading.
    const tab = screen.getByTestId("packages-tab");
    expect(screen.getAllByTestId("environment-section")).toHaveLength(1);
    expect(within(tab).getAllByRole("heading", { name: "Packages" }).map((heading) => heading.textContent)).toEqual(["Packages"]);
    expect(screen.queryByTestId("packages-personal")).toBeNull();
    expect(screen.queryByTestId("env-package-me/notes")).toBeNull();
    expect(commandMock).not.toHaveBeenCalledWith("environment.get", { repository: OWN_KEY });
    // [playbook-library-92] the heading names no spex repository.
    const project = projectSection().getByTestId("environment-section");
    expect(project.textContent).not.toContain(PROJECT_ID);
    expect(project.textContent).not.toContain(OWN_KEY);
    expect(project.textContent).not.toContain("-spex");
    expect(project.textContent).not.toMatch(/environment|request|resolve|this device/i);
    // [playbook-library-119] it carries the registry and the account
    // there; [playbook-library-92] and one Add….
    expect(projectSection().getByTestId("registry-chooser").textContent).toBe("Registry: Spex Example");
    expect(projectSection().getByTestId("registry-login").textContent).toBe("@me");
    expect(projectSection().getAllByTestId("add-open").map((control) => control.textContent)).toEqual(["Add…"]);
    // [playbook-library-26] no retired word, the rows opened too.
    for (const name of ["acme/triage", "sublang/code"]) {
      const row = projectSection().getByTestId(`env-package-${name}`);
      const card = await within(row).findByTestId(/^playbook-card-/);
      fireEvent.click(projectSection().getByRole("button", { name: `What ${name} provides` }));
      expect(within(row).getByTestId(/^playbook-card-/)).toBe(card);
    }
    expect(tab.textContent).not.toMatch(/Enable|Disable|Personal|built in/);
  });

  test("the global packages stand under the Playbooks surface's header, with their registry, the account there and one Add…, naming no spex repository", async () => {
    environments[OWN_KEY] = {
      ...environments[OWN_KEY]!,
      requests: { ...OWN_ENVIRONMENT.requests, "me/notes": { kind: "path", path: "spex-packages/me/notes" } },
      packages: [
        ...OWN_ENVIRONMENT.packages,
        specPackage({ name: "me/notes", version: "0.2.0", source: { kind: "path", detail: "spex-packages/me/notes" } }),
      ],
    };
    seed();
    render(<EnvironmentSection repository={OWN_KEY} />);
    // [playbook-library-122] read for the global environment alone.
    const code = await globalSection().findByTestId("env-package-sublang/code");
    expect(commandMock).toHaveBeenCalledWith("environment.get", { repository: OWN_KEY });
    expect(commandMock).not.toHaveBeenCalledWith("environment.get", { repository: PROJECT_ID });
    // The surface's own header.
    const heading = globalSection().getByRole("heading");
    expect(heading.tagName).toBe("H1");
    expect(heading.textContent).toBe("Playbooks");
    // A heading explains nothing (DR-069), and no reach is named but
    // Global (playbook-library-26).
    expect(heading.title).toBe("");
    const section = screen.getByTestId("surface-packages");
    expect(section.textContent).not.toContain(OWN_KEY);
    expect(section.textContent).not.toContain("-spex");
    expect(section.textContent).not.toMatch(/Personal|environment|request|resolve/i);
    // [playbook-library-119] [playbook-library-122]
    expect(globalSection().getByTestId("registry-chooser").textContent).toBe("Registry: Spex Example");
    expect(globalSection().getByTestId("registry-login").textContent).toBe("@me");
    expect(globalSection().getAllByTestId("add-open").map((control) => control.textContent)).toEqual(["Add…"]);
    // [playbook-library-92] a default playbook's package as an ordinary
    // row with Remove; [playbook-library-113] a path request's overflow offers
    // Publish, a registry request's none.
    expect(within(code).getByTestId("env-source-sublang/code").title).toBe("From the registry · any 1.x");
    fireEvent.click(globalSection().getByTestId("env-more-sublang/code"));
    expect(globalSection().getByTestId("env-remove-sublang/code").title).toBe(
      "Removes sublang/code from spex.yaml and uninstalls it. Conversations started with its playbooks stay readable but cannot continue without it.",
    );
    expect(globalSection().queryByTestId("env-publish-sublang/code")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(globalSection().getByTestId("env-more-me/notes"));
    expect(globalSection().getByTestId("env-publish-me/notes").textContent).toBe("Publish");
    expect(globalSection().getByTestId("env-remove-me/notes")).toBeTruthy();
  });

  test("a row reads its name, version, source glyph, what it provides and its standing; a required package stands under its requirer; a default playbook's package is a row as any other", async () => {
    await renderTab();
    // [playbook-library-92] a package spex.yaml names.
    const triage = projectSection().getByTestId("env-package-acme/triage");
    expect(within(triage).getByTestId("env-version-acme/triage").textContent).toBe("1.2.3");
    const glyph = within(triage).getByTestId("env-source-acme/triage");
    expect(glyph.title).toBe("From the registry · any 1.x");
    expect(glyph.getAttribute("aria-label")).toBe("From the registry · any 1.x");
    expect(within(triage).getByTestId("env-provides-acme/triage").textContent).toBe("1 spec · 1 playbook");
    expect(within(triage).getByTestId("env-installed-acme/triage").textContent).toBe("Installed");
    expect(within(triage).queryByTestId("env-install-acme/triage")).toBeNull();

    // [playbook-library-92] the package it requires stands under it,
    // its files missing with Install.
    const labels = projectSection().getByTestId("env-package-acme/labels");
    expect(labels.style.marginInlineStart).toBe("1.25rem");
    expect(triage.compareDocumentPosition(labels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(labels).getByTestId("env-source-acme/labels").title).toBe("From the registry");
    expect(within(labels).getByTestId("env-provides-acme/labels").textContent).toBe("1 skill");
    expect(within(labels).getByTestId("env-installed-acme/labels").textContent).toBe("Files missing");
    expect(labels.textContent).not.toContain("required by");
    // A required package has no overflow: only what spex.yaml names is removed.
    expect(within(labels).queryByTestId("env-more-acme/labels")).toBeNull();

    // [playbook-library-92] a folder package this computer lacks.
    const tools = projectSection().getByTestId("env-package-acme/local-tools");
    expect(within(tools).getByTestId("env-source-acme/local-tools").title).toBe("From folder spex-packages/local-tools");
    const missing = within(tools).getByTestId("env-installed-acme/local-tools");
    expect(missing.textContent).toBe("Files missing");
    expect(missing.title).toBe("Not on this computer: spex-packages/local-tools");
    fireEvent.click(within(tools).getByTestId("env-install-acme/local-tools"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("environment.install", { repository: PROJECT_ID }));

    // [playbook-library-92] a default playbook's package: a row as any
    // other, with Remove in its overflow.
    const code = projectSection().getByTestId("env-package-sublang/code");
    expect(within(code).getByTestId("env-version-sublang/code").textContent).toBe("1.0.0");
    expect(within(code).getByTestId("env-source-sublang/code").title).toBe("From the registry · any 1.x");
    expect(within(code).getByTestId("env-provides-sublang/code").textContent).toBe("1 playbook");
    expect(within(code).getByTestId("env-installed-sublang/code").textContent).toBe("Installed");
    expect(within(code).getByTestId("env-more-sublang/code")).toBeTruthy();
  });

  test("a package spex.yaml names without a version yet reads a dash and Not installed; refused for want of a sign-in, Not installed · private with Sign in", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      requests: { ...PROJECT_ENVIRONMENT.requests, "private/notes": { kind: "registry", version: "~1.2.0" } },
    };
    await renderTab();
    const row = projectSection().getByTestId("env-package-private/notes");
    const version = within(row).getByTestId("env-version-private/notes");
    expect(version.textContent).toBe("—");
    expect(version.title).toBe("no version yet");
    expect(within(row).getByTestId("env-source-private/notes").title).toBe("From the registry · any 1.2.x");
    expect(within(row).queryByTestId("env-provides-private/notes")).toBeNull();
    expect(within(row).getByTestId("env-installed-private/notes").textContent).toBe("Not installed");

    // [playbook-library-92] signed out there, a failure the state lists
    // no refusal for — an outage, a requirement no version meets — reads
    // Not installed, with no Sign in.
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(false) }));
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, error: "Spex Example could not be reached — Spex keeps trying" });
    expect(within(row).getByTestId("env-installed-private/notes").textContent).toBe("Not installed");
    expect(within(row).queryByTestId("env-signin-private/notes")).toBeNull();
    // A refusal listing another package leaves this one Not installed.
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, unresolved: { error: "acme/other is not shared with you at Spex Example — ask its owner", refused: ["acme/other"] } });
    expect(within(row).getByTestId("env-installed-private/notes").textContent).toBe("Not installed");
    expect(within(row).queryByTestId("env-signin-private/notes")).toBeNull();

    // [playbook-library-92] the state lists it among the packages the
    // registry refused for want of a grant: Not installed · private.
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, unresolved: { error: "private/notes is not shared with you at Spex Example — ask its owner", refused: ["private/notes"] } });
    expect(within(row).getByTestId("env-installed-private/notes").textContent).toBe("Not installed · private");
    const signIn = within(row).getByTestId("env-signin-private/notes");
    expect(signIn.textContent).toBe("Sign in");
    expect(signIn.title).toBe("For publishing and private packages");
    fireEvent.click(signIn);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: REGISTRY }));
    // The failure still shows its cause in place.
    expect(projectSection().getByTestId("environment-unresolved").textContent).toContain("not shared with you at Spex Example");
  });

  test("Git source tooltips use the display summary through live state updates", async () => {
    const withSource = (repository: string): EnvironmentState => ({
      ...environments[PROJECT_ID]!,
      requests: { "acme/triage": { kind: "git", repository, rev: "v1", path: "pkg" } },
      packages: PROJECT_ENVIRONMENT.packages
        .filter((pkg) => pkg.name === "acme/triage")
        .map((pkg) => ({ ...pkg, source: { kind: "git" as const, detail: repository } })),
    });
    environments[PROJECT_ID] = withSource("the remote");
    await renderTab();
    const source = projectSection().getByTestId("env-source-acme/triage");
    expect(source.title).toBe("From Git the remote at v1");
    for (const label of ["Spex Example", "https://example.test/acme/flows.git"]) {
      update(PROJECT_ID, withSource(label));
      expect(source.title).toBe(`From Git ${label} at v1`);
    }
    expect(projectSection().getByTestId("environment-section").innerHTML).not.toContain("secret-user");
  });

  test("an empty spex.yaml says so; on the Playbooks surface, No playbooks yet above Add…", async () => {
    environments[PROJECT_ID] = environment({ repository: PROJECT_ID });
    seed();
    const view = render(<PackagesTab project={PROJECT} />);
    expect((await projectSection().findByTestId("environment-empty")).textContent).toBe("No packages yet");
    view.unmount();
    // [playbook-library-122] the global environment requesting nothing.
    environments[OWN_KEY] = environment({ repository: OWN_KEY });
    render(<EnvironmentSection repository={OWN_KEY} />);
    const empty = await globalSection().findByTestId("playbooks-surface-empty");
    expect(empty.querySelector("p")!.textContent).toBe("No playbooks yet");
    // The surface's one Add… stands beneath the words.
    const [add] = globalSection().getAllByTestId("add-open");
    expect(globalSection().getAllByTestId("add-open")).toHaveLength(1);
    expect(empty.contains(add!)).toBe(true);
    expect(empty.querySelector("p")!.compareDocumentPosition(add!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(globalSection().queryByTestId("environment-empty")).toBeNull();
  });
});

describe("playbook-library-94: the chips", () => {
  test("spex.yaml, spex.lock not committed stands on the project's heading while its files are not both in the code's HEAD", async () => {
    environments[PROJECT_ID] = { ...environments[PROJECT_ID]!, committed: false };
    await renderBoth();
    const chip = projectSection().getByTestId("environment-uncommitted");
    expect(chip.textContent).toBe("spex.yaml, spex.lock not committed");
    expect(chip.title).toBe("Commit them with the code so every member installs the same packages");
    // [playbook-library-92] a commit holding both: the chip goes.
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, committed: true });
    expect(projectSection().queryByTestId("environment-uncommitted")).toBeNull();
    // The global environment syncs with its records and never reads it.
    update(OWN_KEY, { ...environments[OWN_KEY]!, committed: null });
    expect(globalSection().queryByTestId("environment-uncommitted")).toBeNull();
  });

  test("spex.yaml changed stands while the lock is stale, a conflict listed beneath it", async () => {
    environments[PROJECT_ID] = { ...environments[PROJECT_ID]!, stale: ["acme/tidy added"] };
    await renderTab();
    const stale = projectSection().getByTestId("environment-stale");
    expect(stale.textContent).toBe("spex.yaml changed");
    expect(stale.title).toBe("acme/tidy added");
    expect(within(stale.parentElement!).queryByRole("button")).toBeNull();

    // The state the core broadcasts replaces the last wholesale: the
    // lock current again, a conflict now stands.
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      stale: null,
      conflicts: [
        {
          name: "acme/labels",
          requirements: [
            { by: "acme/triage", requirement: "^0.4.0" },
            { by: "acme/local-tools", requirement: "^1.0.0" },
          ],
        },
        { name: "acme/tidy", requirements: [{ by: "spex.yaml", requirement: "^2.0.0" }] },
      ],
    });
    // Each package with what asks for it, joined as the interface
    // language lists them (localization-5).
    expect(projectSection().getByTestId("environment-conflicts").textContent).toBe(
      "No version fits every package: acme/labels (^0.4.0 by acme/triage and ^1.0.0 by acme/local-tools) and acme/tidy (^2.0.0 by spex.yaml)",
    );
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, conflicts: null });
    expect(projectSection().queryByTestId("environment-stale")).toBeNull();
  });

  test("Not in the agents' folders names each skill and package with its reason, Place skills again installing; no chip once nothing is left out", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      unexported: { skipped: [{ name: "lint", folder: ".agents/skills" }], outside: [".claude/skills"], missing: ["acme/local-tools"] },
    };
    await renderTab();
    const chip = projectSection().getByTestId("environment-unexported");
    expect(chip.textContent).toContain("Not in the agents' folders");
    expect(projectSection().getByTestId("environment-unexported-.agents/skills-lint").textContent).toBe(
      "lint — .agents/skills holds a folder of yours by that name",
    );
    // A link that leads out of the project took nothing.
    expect(projectSection().getByTestId("environment-unexported-outside-.claude/skills").textContent).toBe(
      ".claude/skills — A link that leads outside the project — nothing was placed through it",
    );
    expect(projectSection().getByTestId("environment-unexported-package-acme/local-tools").textContent).toBe(
      "acme/local-tools — Its files are not on this computer",
    );
    const again = projectSection().getByTestId("environment-place-skills");
    expect(again.textContent).toBe("Place skills again");
    fireEvent.click(again);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("environment.install", { repository: PROJECT_ID }));
    expect(commandMock).not.toHaveBeenCalledWith("environment.resolve", expect.anything());
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, unexported: undefined });
    expect(projectSection().queryByTestId("environment-unexported")).toBeNull();
  });
});

describe("playbook-library-94: Remove", () => {
  test("Remove carries its consequence as its tooltip and removes a package nothing requires at once", async () => {
    await renderTab();
    fireEvent.click(projectSection().getByTestId("env-more-acme/triage"));
    const remove = projectSection().getByTestId("env-remove-acme/triage");
    expect(remove.textContent).toBe("Remove");
    expect(remove.title).toBe("Removes acme/triage from spex.yaml and uninstalls it. Conversations started with its playbooks stay readable but cannot continue without it.");
    fireEvent.click(remove);
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.remove", { repository: PROJECT_ID, name: "acme/triage" }),
    );
    expect(projectSection().getByTestId("env-package-acme/triage").textContent).not.toContain("Keep");
    // [playbook-library-92] a default playbook's package as any other.
    choose(projectSection(), "sublang/code", "remove");
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.remove", { repository: PROJECT_ID, name: "sublang/code" }),
    );
  });

  test("a package another package requires asks Remove or Keep; Keep writes nothing", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      requests: { ...PROJECT_ENVIRONMENT.requests, "acme/labels": { kind: "registry", version: "^0.4.0" } },
      packages: PROJECT_ENVIRONMENT.packages.map((pkg) => (pkg.name === "acme/labels" ? { ...pkg, direct: true } : pkg)),
    };
    await renderTab();
    const row = projectSection().getByTestId("env-package-acme/labels");
    choose(projectSection(), "acme/labels", "remove");
    expect(row.textContent).toContain("Required by acme/triage");
    const keep = within(row).getByRole("button", { name: "Keep" });
    expect(document.activeElement).toBe(keep);
    fireEvent.click(keep);
    expect(commandMock).not.toHaveBeenCalledWith("environment.remove", expect.anything());
    expect(document.activeElement).toBe(projectSection().getByTestId("env-more-acme/labels"));
    choose(projectSection(), "acme/labels", "remove");
    fireEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.remove", { repository: PROJECT_ID, name: "acme/labels" }),
    );
  });
});

/** What the core's dry run of a request by path reads of each folder's
 * meta.yaml (environments-15): its name and version, nulls where it
 * names none, or a refusal. */
function foldersRead(folders: Record<string, { name: string | null; version: string | null } | Error>) {
  const base = commandMock.getMockImplementation()!;
  commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
    if (type === "environment.request" && params?.dryRun === true) {
      const path = (params.request as { path: string }).path;
      const read = folders[path] ?? { name: null, version: null };
      if (read instanceof Error) throw read;
      return { accepted: true, preview: read };
    }
    return base(type, params);
  });
}

/** The requests sent that write spex.yaml, no dry run among them. */
const writes = () => commandMock.mock.calls.filter(([type, params]) => type === "environment.request" && params?.dryRun !== true);

describe("playbook-library-94: a row's artifacts", () => {
  test("a row expands to one line per artifact; a playbook's line reads its command and carries no act", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      packages: environments[PROJECT_ID]!.packages.map((pkg) =>
        pkg.name === "acme/triage"
          ? { ...pkg, exports: [{ name: "triage", artifact: "triage" }, { name: "acme-triage", artifact: "triage-spec" }] }
          : pkg,
      ),
    };
    await renderTab();
    const row = projectSection().getByTestId("env-package-acme/triage");
    // [playbook-library-92] a disclosure with its accessible name,
    // folded at first.
    const disclosure = within(row).getByRole("button", { name: "What acme/triage provides" });
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    expect(within(row).queryByTestId("env-artifacts-acme/triage")).toBeNull();
    fireEvent.click(disclosure);
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    const lines = within(row).getByTestId("env-artifacts-acme/triage");
    expect(disclosure.getAttribute("aria-controls")).toBe(lines.id);
    // [playbook-library-92] one line per artifact: the playbook by its
    // command, running with its package and carrying no act; the spec
    // placed as a skill marked with the language it is shown in, its
    // tooltip naming the language it has no text in.
    const playbook = within(lines).getByTestId("env-artifact-acme/triage-triage");
    expect(playbook.textContent).toBe("/triage");
    expect(within(playbook).queryByRole("button")).toBeNull();
    const spec = within(lines).getByTestId("env-artifact-acme/triage-triage-spec");
    expect(spec.textContent).toBe("spec · placed as a skillEnglish");
    expect(within(spec).getByTestId("env-fallback-acme/triage-triage-spec").title).toBe("No Simplified Chinese text yet");
    expect(within(playbook).queryByTestId("env-fallback-acme/triage-triage")).toBeNull();
    // Nothing is written by opening a row.
    expect(commandMock).not.toHaveBeenCalledWith("config.edit", expect.anything());
    // A row with nothing to show has no disclosure.
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      requests: { ...environments[PROJECT_ID]!.requests, "private/notes": { kind: "registry", version: "~1.2.0" } },
    });
    expect(within(projectSection().getByTestId("env-package-private/notes")).queryByRole("button", { name: /provides$/ })).toBeNull();
  });

  test("on the Playbooks surface a package's playbook line reads the command the global list names, carrying no act", async () => {
    environments[OWN_KEY] = {
      ...environments[OWN_KEY]!,
      requests: { ...OWN_ENVIRONMENT.requests, "acme/notes": { kind: "registry", version: "^0.2.0" } },
      packages: [
        ...OWN_ENVIRONMENT.packages,
        specPackage({
          name: "acme/notes",
          version: "0.2.0",
          artifacts: [{ id: "note", kind: "playbook", language: "en", fallback: false, provided: true }],
          exports: [{ name: "note", artifact: "note" }],
        }),
      ],
    };
    // The lists as the Playbooks surface reads them, for no project.
    seed({
      playbookLists: {
        project: null,
        own: [available({ id: "note", command: "jot", roles: ["Writer"], package: "acme/notes", version: "0.2.0", source: "registry" })],
        projectId: null,
      },
    });
    render(<EnvironmentSection repository={OWN_KEY} />);
    const row = await globalSection().findByTestId("env-package-acme/notes");
    fireEvent.click(within(row).getByRole("button", { name: "What acme/notes provides" }));
    const line = within(row).getByTestId("env-artifact-acme/notes-note");
    expect(line.textContent).toBe("/jot");
    expect(within(line).queryByRole("button")).toBeNull();
    // A read for a project's tab binds as that project would, and names
    // nothing here: the line falls back to the artifact's id.
    act(() =>
      useAppStore.setState({
        playbookLists: { project: [], own: [available({ id: "note", command: "jot", package: "acme/notes" })], projectId: PROJECT_ID },
      }),
    );
    expect(line.textContent).toBe("/note");
    expect(commandMock).not.toHaveBeenCalledWith("config.edit", expect.anything());
  });

  test("skills read placed for your agents or not placed, the spec placed as a skill, an applet its page opening its tab", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      requests: {
        ...PROJECT_ENVIRONMENT.requests,
        "acme/kit": { kind: "registry", version: "^1.0.0" },
        "acme/away": { kind: "registry", version: "^1.0.0" },
      },
      packages: [
        ...PROJECT_ENVIRONMENT.packages,
        specPackage({
          name: "acme/kit",
          artifacts: [
            { id: "greet", kind: "skill", language: "en", fallback: false, provided: true },
            { id: "kit", kind: "spec", language: "en", fallback: false, provided: true },
            { id: "report", kind: "applet", language: null, fallback: false, provided: true },
            { id: "review", kind: "skill", language: "en", fallback: true, provided: true },
            { id: "notes", kind: "source", language: "en", fallback: false, provided: true },
          ],
          exports: [
            { name: "acme-kit", artifact: "kit" },
            { name: "greet", artifact: "greet" },
            { name: "review", artifact: "review" },
          ],
        }),
        specPackage({
          name: "acme/away",
          artifacts: [
            { id: "away", kind: "skill", language: "en", fallback: false, provided: true },
            { id: "board", kind: "applet", language: null, fallback: false, provided: true },
          ],
          exports: [{ name: "away", artifact: "away" }],
          installed: false,
        }),
      ],
    };
    await renderTab();
    const kit = projectSection().getByTestId("env-package-acme/kit");
    // [playbook-library-92] what it provides counts what has a line and
    // an act: a source is not counted.
    expect(within(kit).getByTestId("env-provides-acme/kit").textContent).toBe("1 spec · 2 skills · 1 applet");
    fireEvent.click(within(kit).getByRole("button", { name: "What acme/kit provides" }));
    const lines = within(kit).getByTestId("env-artifacts-acme/kit");
    // [playbook-library-92] every skill placed: one line naming them;
    // a source has no line of its own.
    expect(within(lines).getByTestId("env-skills-placed-acme/kit").textContent).toBe(
      "skills: greet, review · placed for your agentsEnglish",
    );
    expect(within(lines).queryByTestId("env-skills-unplaced-acme/kit")).toBeNull();
    expect(within(lines).getByTestId("env-artifact-acme/kit-kit").textContent).toBe("spec · placed as a skill");
    expect(within(lines).queryByTestId("env-artifact-acme/kit-notes")).toBeNull();
    expect(within(lines).getAllByRole("listitem")).toHaveLength(3);
    // [playbook-library-92] an applet's page opens its tab (applets-1).
    const applet = within(lines).getByTestId("env-artifact-acme/kit-report");
    expect(applet.textContent).toBe("report·its page");
    fireEvent.click(within(applet).getByRole("button", { name: "Open report" }));
    expect(useAppStore.getState().workspaceTabs[PROJECT_ID]).toBe(`applet:${PROJECT_ID}:report`);
    // A skill the last placing kept out of an agent folder reads not
    // placed beside the others; the spec's skill missed reads so too.
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      unexported: { skipped: [{ name: "review", folder: ".agents/skills" }, { name: "acme-kit", folder: ".claude/skills" }], outside: [], missing: [] },
    });
    expect(within(lines).getByTestId("env-skills-placed-acme/kit").textContent).toBe("skill: greet · placed for your agents");
    expect(within(lines).getByTestId("env-skills-unplaced-acme/kit").textContent).toBe("skill: review · not placedEnglish");
    expect(within(lines).getByTestId("env-artifact-acme/kit-kit").textContent).toBe("spec · not placed");
    // Nor does any read placed while an agent folder's link leads out of
    // the project.
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, unexported: { skipped: [], outside: [".claude"], missing: [] } });
    expect(within(lines).queryByTestId("env-skills-placed-acme/kit")).toBeNull();
    // A package whose files are not here: its skills not placed, its
    // applet with no page to open.
    const away = projectSection().getByTestId("env-package-acme/away");
    fireEvent.click(within(away).getByRole("button", { name: "What acme/away provides" }));
    expect(within(away).getByTestId("env-skills-unplaced-acme/away").textContent).toBe("skill: away · not placed");
    expect(within(away).getByTestId("env-artifact-acme/away-board").textContent).toBe("board");
    expect(within(away).queryByRole("button", { name: "Open board" })).toBeNull();
  });

  test("on the Packages tab the spec's line says where it stands in specs/, its waiting links each with Add requesting that package; a support skill is unlisted and uncounted; on the Playbooks surface the spec reads placed as a skill", async () => {
    // A spec package whose skill is its spec's support, not provided
    // (environments-6), its spec placed with links waiting for two
    // packages this specs/ lacks (environments-41).
    const glossary = (over: Partial<EnvironmentPackage> = {}) =>
      specPackage({
        name: "acme/glossary",
        artifacts: [
          { id: "glossary", kind: "spec", language: "en", fallback: false, provided: true },
          { id: "define", kind: "skill", language: "en", fallback: false, provided: false },
        ],
        exports: [{ name: "acme-glossary", artifact: "glossary" }],
        ...over,
      });
    const placement = (spec: NonNullable<NonNullable<EnvironmentPackage["placement"]>["spec"]>) => {
      update(PROJECT_ID, {
        ...environments[PROJECT_ID]!,
        packages: environments[PROJECT_ID]!.packages.map((pkg) => (pkg.name === "acme/glossary" ? glossary({ placement: { spec } }) : pkg)),
      });
    };
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      requests: { ...PROJECT_ENVIRONMENT.requests, "acme/glossary": { kind: "registry", version: "^1.0.0" } },
      packages: [
        ...PROJECT_ENVIRONMENT.packages,
        glossary({
          placement: {
            spec: {
              state: "placed",
              path: "specs/packages/glossary.md",
              waiting: [
                { name: "acme/tidy", count: 1 },
                { name: "acme/terms", count: 3 },
              ],
            },
          },
        }),
      ],
    };
    // The global environment requests it too: its spec is placed as a
    // skill, the state naming no placement under specs/.
    environments[OWN_KEY] = {
      ...environments[OWN_KEY]!,
      requests: { ...OWN_ENVIRONMENT.requests, "acme/glossary": { kind: "registry", version: "^1.0.0" } },
      packages: [...OWN_ENVIRONMENT.packages, glossary()],
    };
    // The first lookup fails. The request after Retry runs until the test lets it.
    let offline = true;
    let finish: () => void = () => {};
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
      if (type === "environment.search" && offline) throw new Error("Spex Example could not be reached — check the connection");
      if (type === "environment.request") return new Promise((resolve) => (finish = () => resolve({ accepted: true })));
      return base(type, params);
    });
    await renderBoth();
    const row = projectSection().getByTestId("env-package-acme/glossary");
    // [playbook-library-92] what it provides counts the spec alone: its
    // spec's support skill is not counted.
    expect(within(row).getByTestId("env-provides-acme/glossary").textContent).toBe("1 spec");
    fireEvent.click(within(row).getByRole("button", { name: "What acme/glossary provides" }));
    const lines = within(row).getByTestId("env-artifacts-acme/glossary");
    // [playbook-library-92] the spec's line reads its path under specs/;
    // the support skill has no line.
    const spec = within(lines).getByTestId("env-artifact-acme/glossary-glossary");
    expect(spec.getAttribute("data-kind")).toBe("spec");
    expect(spec.textContent).toBe("spec · in specs/packages/glossary.md");
    expect(within(lines).queryByTestId("env-skills-placed-acme/glossary")).toBeNull();
    expect(within(lines).queryByTestId("env-skills-unplaced-acme/glossary")).toBeNull();
    expect(within(lines).queryByText(/define/)).toBeNull();
    // [playbook-library-92] a line per package its links wait for, after
    // the spec's, one link and several read in their own words.
    expect(within(lines).getAllByRole("listitem").map((item) => item.getAttribute("data-testid"))).toEqual([
      "env-artifact-acme/glossary-glossary",
      "env-waiting-acme/glossary-acme/tidy",
      "env-waiting-acme/glossary-acme/terms",
    ]);
    expect(within(lines).getByTestId("env-waiting-acme/glossary-acme/tidy").textContent).toBe("1 link waits for acme/tidy·Add");
    expect(within(lines).getByTestId("env-waiting-acme/glossary-acme/terms").textContent).toBe("3 links wait for acme/terms·Add");

    // [playbook-library-92] Add requests the package as Add…'s registry
    // tab does: found by name, at the requirement its result stands at
    // first, reading as running until the request returns, and the
    // receipt reads what it added.
    const add = within(lines).getByTestId("env-waiting-add-acme/glossary-acme/tidy") as HTMLButtonElement;
    expect(add.title).toBe("Adds acme/tidy to spex.yaml and installs it");
    fireEvent.click(add);
    const waiting = within(lines).getByTestId("env-waiting-acme/glossary-acme/tidy");
    expect((await within(waiting).findByRole("alert")).textContent).toBe("Spex Example could not be reached — check the connection");
    expect(onlyRetry(waiting)).toBe(add);
    expect(commandMock).not.toHaveBeenCalledWith("environment.request", expect.anything());
    offline = false;
    add.focus();
    fireEvent.click(add);
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.request", {
        repository: PROJECT_ID,
        name: "acme/tidy",
        request: { kind: "registry", version: "^0.3.0" },
      }),
    );
    expect(commandMock).toHaveBeenCalledWith("environment.search", { repository: PROJECT_ID, query: "acme/tidy" });
    expect(add.textContent).toBe("Adding…");
    expect(add.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(add);
    expect(commandMock.mock.calls.filter(([type]) => type === "environment.search")).toHaveLength(2);
    await act(async () => finish());
    expect(add.textContent).toBe("Add");
    expect(add.getAttribute("aria-disabled")).toBe("false");
    expect(document.activeElement).toBe(add);
    expect(projectSection().getByTestId("add-note").textContent).toBe("Added acme/tidy");
    // [playbook-library-92] the receipt counts what the package provides
    // once the lock holds it, its support skill uncounted.
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      requests: { ...environments[PROJECT_ID]!.requests, "acme/tidy": { kind: "registry", version: "^0.3.0" } },
      packages: [
        ...environments[PROJECT_ID]!.packages,
        specPackage({
          name: "acme/tidy",
          version: "0.3.0",
          artifacts: [
            { id: "tidy", kind: "spec", language: "en", fallback: false, provided: true },
            { id: "sort", kind: "skill", language: "en", fallback: false, provided: false },
          ],
        }),
      ],
    });
    expect(projectSection().getByTestId("add-note").textContent).toBe("Added acme/tidy 0.3.0 · 1 spec");
    // [playbook-library-92] a package the registry's search does not
    // list is not requested at once: it reads in place as Add… reads a
    // typed name it does not list, a version taking its requirement and
    // Add requesting it as typed, the heading's receipt following.
    commandMock.mockClear();
    fireEvent.click(within(lines).getByTestId("env-waiting-add-acme/glossary-acme/terms"));
    const unlisted = await within(lines).findByTestId("env-waiting-acme/glossary-acme/terms-request");
    expect(within(unlisted).getByTestId("env-waiting-acme/glossary-acme/terms-name").textContent).toBe(
      "acme/terms · not listed publicly",
    );
    expect(within(lines).queryByTestId("env-waiting-error-acme/glossary-acme/terms")).toBeNull();
    expect(writes()).toEqual([]);
    const version = within(unlisted).getByTestId("env-waiting-acme/glossary-acme/terms-version");
    expect(document.activeElement).toBe(version);
    const submit = within(unlisted).getByTestId("env-waiting-acme/glossary-acme/terms-request-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(version, { target: { value: " ^2.0.0 " } });
    fireEvent.click(submit);
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.request", {
        repository: PROJECT_ID,
        name: "acme/terms",
        request: { kind: "registry", version: "^2.0.0" },
      }),
    );
    await act(async () => finish());
    expect(projectSection().getByTestId("add-note").textContent).toBe("Added acme/terms");

    // [playbook-library-92] the spec's line as the state reads each other
    // placement, no link waiting.
    placement({ state: "edited", path: "specs/packages/glossary.md", waiting: [] });
    expect(spec.textContent).toBe("spec · edited in specs/ — left as yours");
    expect(within(lines).queryByTestId("env-waiting-acme/glossary-acme/tidy")).toBeNull();
    placement({ state: "edited", path: "specs/packages/glossary.md", waiting: [], waitingVersion: "1.1.0" });
    expect(spec.textContent).toBe("spec · edited in specs/ — left as yours · 1.1.0 waiting");
    placement({ state: "blocked", path: "specs/terms/glossary.md", waiting: [] });
    expect(spec.textContent).toBe("spec · not placed — specs/ holds glossary.md already");
    placement({ state: "blocked", path: "specs/packages", outside: true, waiting: [] });
    expect(spec.textContent).toBe("spec · not placed — specs/packages leads outside the project");
    placement({ state: "no-specs", path: "specs/packages/glossary.md", waiting: [] });
    expect(spec.textContent).toBe("spec · needs specs/ — scaffold first");
    expect(within(lines).getAllByRole("listitem")).toHaveLength(1);

    // [playbook-library-92] on the Playbooks surface, the spec placed as
    // a skill, the support skill again unlisted and uncounted.
    const own = globalSection().getByTestId("env-package-acme/glossary");
    expect(within(own).getByTestId("env-provides-acme/glossary").textContent).toBe("1 spec");
    fireEvent.click(within(own).getByRole("button", { name: "What acme/glossary provides" }));
    const ownLines = within(own).getByTestId("env-artifacts-acme/glossary");
    expect(within(ownLines).getByTestId("env-artifact-acme/glossary-glossary").textContent).toBe("spec · placed as a skill");
    expect(within(ownLines).getAllByRole("listitem")).toHaveLength(1);
  });

  test("a core that says nothing of what a release provides has every artifact read as provided", async () => {
    // An older core sends no `provided` flag (environments-1).
    const unflagged = (id: string, kind: EnvironmentPackage["artifacts"][number]["kind"]) =>
      ({ id, kind, language: "en", fallback: false }) as EnvironmentPackage["artifacts"][number];
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      requests: { ...PROJECT_ENVIRONMENT.requests, "acme/old": { kind: "registry", version: "^1.0.0" } },
      packages: [
        ...PROJECT_ENVIRONMENT.packages,
        specPackage({
          name: "acme/old",
          artifacts: [unflagged("old", "spec"), unflagged("help", "skill")],
          exports: [{ name: "help", artifact: "help" }],
        }),
      ],
    };
    await renderTab();
    const row = projectSection().getByTestId("env-package-acme/old");
    expect(within(row).getByTestId("env-provides-acme/old").textContent).toBe("1 spec · 1 skill");
    fireEvent.click(within(row).getByRole("button", { name: "What acme/old provides" }));
    const lines = within(row).getByTestId("env-artifacts-acme/old");
    expect(within(lines).getByTestId("env-skills-placed-acme/old").textContent).toBe("skill: help · placed for your agents");
    // Nor does it say where the spec stands under specs/: the line reads
    // as before.
    expect(within(lines).getByTestId("env-artifact-acme/old-old").textContent).toBe("spec · not placed");
  });
});

describe("playbook-library-94: Add…", () => {
  test.each(["registry", "folder", "git"] as const)("the %s form has visible Cancel, with the same dismissal and focus return as Escape or clicking outside", async (tab) => {
    await renderTab();
    const section = projectSection();
    const opener = section.getByTestId("add-open");
    const fieldId = tab === "registry" ? "registry-query" : tab === "folder" ? "folder-request-path" : "git-request-name";
    opener.focus();
    openAdd(section, tab);
    const field = section.getByTestId(fieldId) as HTMLInputElement;
    const initial = field.value;
    field.focus();
    fireEvent.change(field, { target: { value: "unsubmitted-draft" } });
    const cancel = within(section.getByTestId("add-packages")).getByRole("button", { name: "Cancel" });
    cancel.focus();
    fireEvent.click(cancel);
    expect(section.queryByTestId("add-packages")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(opener);
    const reopened = section.getByTestId(fieldId) as HTMLInputElement;
    expect(reopened.value).toBe(initial);
    reopened.focus();
    fireEvent.keyDown(reopened, { key: "Escape" });
    expect(section.queryByTestId("add-packages")).toBeNull();
    expect(document.activeElement).toBe(opener);

    fireEvent.click(opener);
    section.getByTestId(fieldId).focus();
    fireEvent.mouseDown(document.body);
    expect(section.queryByTestId("add-packages")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(commandMock).not.toHaveBeenCalledWith("environment.request", expect.anything());
  });

  test.each(["resolve", "reject"] as const)("a submitted add stays visible until it %ss, then dismissal returns to Add…", async (outcome) => {
    const base = commandMock.getMockImplementation()!;
    let finish!: () => void;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) => {
      if (type === "environment.request") return new Promise((resolve, reject) => {
        finish = () => outcome === "resolve" ? resolve({ accepted: true }) : reject(new Error("Package unavailable"));
      });
      return base(type, params);
    });
    await renderTab();
    const section = projectSection();
    const opener = section.getByTestId("add-open");
    opener.focus();
    openAdd(section, "git");
    for (const [id, value] of [["name", "acme/flows"], ["url", "https://example.test/acme/flows.git"], ["rev", "v1.0.0"]]) {
      fireEvent.change(section.getByTestId(`git-request-${id}`), { target: { value } });
    }
    const submit = section.getByTestId("git-request-submit");
    submit.focus();
    fireEvent.click(submit);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    const cancel = section.getByTestId("add-cancel") as HTMLButtonElement;
    expect(cancel.disabled).toBe(true);
    expect(opener).toHaveProperty("disabled", true);
    fireEvent.click(cancel);
    fireEvent.click(opener);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.mouseDown(document.body);
    expect(section.getByTestId("add-packages")).toBeTruthy();
    expect(section.getByTestId("add-from-registry")).toHaveProperty("disabled", true);
    expect(commandMock.mock.calls.filter(([type]) => type === "environment.request")).toHaveLength(1);

    await act(async () => finish());
    if (outcome === "reject") {
      expect(section.getByTestId("git-request-error").textContent).toBe("Package unavailable");
      expect((section.getByTestId("git-request-name") as HTMLInputElement).value).toBe("acme/flows");
      expect(cancel.disabled).toBe(false);
      cancel.focus();
      fireEvent.click(cancel);
    } else expect(section.getByTestId("add-note").textContent).toContain("Added acme/flows");
    expect(section.queryByTestId("add-packages")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  test("Retry repeats a failed registry search without editing the query", async () => {
    await renderTab();
    openAdd(projectSection());
    const base = commandMock.getMockImplementation()!;
    let offline = true;
    commandMock.mockImplementation(async (type, params) => {
      if (type === "environment.search" && offline) throw new Error("Spex Example could not be reached — check the connection");
      return base(type, params);
    });
    const query = "acme/tri";
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: query } });
    const alert = await projectSection().findByTestId("registry-error");
    fireEvent.change(projectSection().getByTestId("known-package-version"), { target: { value: "^1.2.3" } });
    offline = false;
    commandMock.mockClear();
    const retry = onlyRetry(alert);
    retry.focus();
    fireEvent.click(retry);
    expect(document.activeElement).toBe(projectSection().getByTestId("registry-query"));
    expect(projectSection().getByText("Searching…")).toBeTruthy();
    expect(await projectSection().findByTestId("registry-result-acme/triage")).toBeTruthy();
    expect(commandMock).toHaveBeenCalledWith("environment.search", { repository: PROJECT_ID, query });
    expect(projectSection().getByDisplayValue("^1.2.3")).toBeTruthy();
    expect(projectSection().queryByTestId("registry-error")).toBeNull();
  });

  test("the Registry tab searches the heading's registry, reads each version's requirement, adds the chosen one, and the receipt reads what arrived with no further act", async () => {
    await renderBoth();
    openAdd(projectSection());
    const popover = projectSection().getByTestId("add-packages");
    expect(within(popover).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Registry", "Folder", "Git"]);
    const query = projectSection().getByTestId("registry-query") as HTMLInputElement;
    expect(query.placeholder).toBe("Search, or type org/name");
    fireEvent.change(query, { target: { value: "tri" } });
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.search", { repository: PROJECT_ID, query: "tri" }),
    );
    const result = await projectSection().findByTestId("registry-result-acme/triage");
    // The description stands on its own line beneath the name, clamped,
    // its whole text the title.
    const description = within(result).getByTitle("Sort issues into labels");
    expect(description.textContent).toBe("Sort issues into labels");
    expect(description.parentElement).toBe(result);
    expect(description.className).toContain("line-clamp-2");
    const versions = within(result).getByTestId("registry-version-acme/triage") as HTMLSelectElement;
    expect([...versions.options].map((option) => [option.value, option.textContent])).toEqual([
      ["^1.2.3", "1.2.3 and newer 1.x"],
      ["1.2.3", "1.2.3 exactly"],
      ["^1.2.0", "1.2.0 and newer 1.x"],
      ["1.2.0", "1.2.0 exactly"],
    ]);
    // A major-zero version's series is its minor.
    const tidy = within(projectSection().getByTestId("registry-result-acme/tidy")).getByTestId("registry-version-acme/tidy") as HTMLSelectElement;
    expect([...tidy.options].map((option) => option.textContent)).toEqual(["0.3.0 and newer 0.3.x", "0.3.0 exactly"]);
    fireEvent.change(versions, { target: { value: "1.2.0" } });
    fireEvent.click(within(result).getByTestId("registry-add-acme/triage"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.request", {
        repository: PROJECT_ID,
        name: "acme/triage",
        request: { kind: "registry", version: "1.2.0" },
      }),
    );
    // [playbook-library-92] the popover closes on the receipt.
    expect((await projectSection().findByTestId("add-note")).textContent).toBe("Added acme/triage 1.2.3 · 1 spec · 1 playbook");
    expect(projectSection().queryByTestId("add-packages")).toBeNull();
    // [playbook-library-92] it provides a playbook, which runs at once:
    // the receipt carries no act, nothing is written, no tab opens.
    expect(within(projectSection().getByTestId("add-receipt")).queryByRole("button")).toBeNull();
    expect(projectSection().queryByTestId("add-note-enable")).toBeNull();
    expect(commandMock).not.toHaveBeenCalledWith("config.edit", expect.anything());
    expect(useAppStore.getState().workspaceTabs[PROJECT_ID]).toBeUndefined();

    // [playbook-library-122] the Playbooks surface's Add… searches the
    // global environment's registry.
    commandMock.mockClear();
    openAdd(globalSection());
    fireEvent.change(globalSection().getByTestId("registry-query"), { target: { value: "tidy" } });
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.search", { repository: OWN_KEY, query: "tidy" }),
    );
    expect(commandMock).not.toHaveBeenCalledWith("environment.search", expect.objectContaining({ repository: PROJECT_ID }));
  });

  test("the receipt reads the name alone until the lock holds the package, then its version and what it provides", async () => {
    await renderTab();
    openAdd(projectSection());
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: "tidy" } });
    const result = await projectSection().findByTestId("registry-result-acme/tidy");
    fireEvent.click(within(result).getByTestId("registry-add-acme/tidy"));
    expect((await projectSection().findByTestId("add-note")).textContent).toBe("Added acme/tidy");
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      requests: { ...environments[PROJECT_ID]!.requests, "acme/tidy": { kind: "registry", version: "^0.3.0" } },
      packages: [...environments[PROJECT_ID]!.packages, specPackage({ name: "acme/tidy", version: "0.3.0", artifacts: [{ id: "tidy", kind: "skill", language: "en", fallback: false, provided: true }] })],
    });
    expect(projectSection().getByTestId("add-note").textContent).toBe("Added acme/tidy 0.3.0 · 1 skill");
    expect(within(projectSection().getByTestId("add-receipt")).queryByRole("button")).toBeNull();
  });

  test("a package of several playbooks: the receipt counts them with no act, and its row lists each by its command with none", async () => {
    await renderTab();
    openAdd(projectSection());
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: "tidy" } });
    fireEvent.click(within(await projectSection().findByTestId("registry-result-acme/tidy")).getByTestId("registry-add-acme/tidy"));
    await projectSection().findByTestId("add-note");
    update(PROJECT_ID, {
      ...environments[PROJECT_ID]!,
      requests: { ...environments[PROJECT_ID]!.requests, "acme/tidy": { kind: "registry", version: "^0.3.0" } },
      packages: [
        ...environments[PROJECT_ID]!.packages,
        specPackage({
          name: "acme/tidy",
          version: "0.3.0",
          artifacts: [
            { id: "sort", kind: "playbook", language: "en", fallback: false, provided: true },
            { id: "sweep", kind: "playbook", language: "en", fallback: false, provided: true },
          ],
        }),
      ],
    });
    expect(projectSection().getByTestId("add-note").textContent).toBe("Added acme/tidy 0.3.0 · 2 playbooks");
    expect(within(projectSection().getByTestId("add-receipt")).queryByRole("button")).toBeNull();
    const row = projectSection().getByTestId("env-package-acme/tidy");
    fireEvent.click(within(row).getByRole("button", { name: "What acme/tidy provides" }));
    const lines = within(row).getByTestId("env-artifacts-acme/tidy");
    expect(within(lines).getAllByRole("listitem").map((line) => line.textContent)).toEqual(["/sort", "/sweep"]);
    expect(within(lines).queryByRole("button")).toBeNull();
    expect(commandMock).not.toHaveBeenCalledWith("config.edit", expect.anything());
  });

  test("an add the core refuses shows its cause in place", async () => {
    await renderTab();
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
      if (type === "environment.request") throw new Error("acme/tidy has no release meeting ^0.3.0");
      return base(type, params);
    });
    openAdd(projectSection());
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: "tidy" } });
    const result = await projectSection().findByTestId("registry-result-acme/tidy");
    fireEvent.click(within(result).getByTestId("registry-add-acme/tidy"));
    expect((await projectSection().findByTestId("registry-add-error-acme/tidy")).textContent).toBe(
      "acme/tidy has no release meeting ^0.3.0",
    );
    expect(projectSection().queryByTestId("add-note")).toBeNull();
  });

  test("Retry reads a folder again after permissions change without adding it", async () => {
    const path = "vendor/tools";
    const folders = { [path]: new Error("Cannot read meta.yaml — check permissions") };
    foldersRead(folders);
    await renderTab();
    openAdd(projectSection(), "folder");
    const field = projectSection().getByTestId("folder-request-path") as HTMLInputElement;
    fireEvent.change(field, { target: { value: path } });
    const alert = await projectSection().findByTestId("folder-request-refusal");
    expect(alert.textContent).toContain(folders[path].message);
    const retry = onlyRetry(alert);
    retry.focus();
    foldersRead({ [path]: { name: "acme/tools", version: "1.0.0" } });
    commandMock.mockClear();
    fireEvent.click(retry);
    expect(field.value).toBe(path);
    expect(document.activeElement).toBe(field);
    expect(projectSection().getByTestId("folder-request-reading")).toBeTruthy();
    expect((await projectSection().findByTestId("folder-request-derived")).textContent).toBe("acme/tools");
    expect(commandMock.mock.calls).toEqual([
      ["environment.request", { repository: PROJECT_ID, request: { kind: "path", path }, dryRun: true }],
    ]);
  });

  test("the Folder tab starts from spex-packages/, reads the name and version from the folder's meta.yaml, asks for a name only where it names none, and refuses a bad name before anything is sent", async () => {
    foldersRead({
      "spex-packages/acme/tools": { name: "acme/tools", version: "0.1.0" },
      // A meta.yaml naming another package than its path suggests.
      "vendor/tools": { name: "acme/vendored", version: "2.0.0" },
      "vendor/bare": { name: null, version: null },
      "../out": new Error("../out is outside the project folder"),
    });
    await renderTab();
    openAdd(projectSection(), "folder");
    const form = projectSection().getByTestId("folder-request");
    expect(form.textContent).toContain(`Folder inside ${PROJECT.path}`);
    const path = projectSection().getByTestId("folder-request-path") as HTMLInputElement;
    expect(path.value).toBe("spex-packages/");
    // The prefill alone reads nothing and adds nothing.
    expect((projectSection().getByTestId("folder-request-submit") as HTMLButtonElement).disabled).toBe(true);
    expect(commandMock).not.toHaveBeenCalledWith("environment.request", expect.anything());

    // [playbook-library-92] a package under development: the core's dry
    // run reads its meta.yaml (environments-15), writing nothing; its
    // name and version show, and no name is asked for.
    fireEvent.change(path, { target: { value: "spex-packages/acme/tools/" } });
    expect(projectSection().getByTestId("folder-request-reading").textContent).toBe("Reading meta.yaml…");
    expect((projectSection().getByTestId("folder-request-submit") as HTMLButtonElement).disabled).toBe(true);
    expect((await projectSection().findByTestId("folder-request-derived")).textContent).toBe("acme/tools");
    expect(projectSection().getByTestId("folder-request-version").textContent).toBe("0.1.0");
    expect(commandMock).toHaveBeenCalledWith("environment.request", {
      repository: PROJECT_ID,
      request: { kind: "path", path: "spex-packages/acme/tools" },
      dryRun: true,
    });
    expect(projectSection().queryByTestId("folder-request-name")).toBeNull();
    expect(writes()).toEqual([]);
    fireEvent.click(projectSection().getByTestId("folder-request-submit"));
    await vi.waitFor(() =>
      expect(writes()).toEqual([
        ["environment.request", { repository: PROJECT_ID, name: "acme/tools", request: { kind: "path", path: "spex-packages/acme/tools" } }],
      ]),
    );
    expect((await projectSection().findByTestId("add-note")).textContent).toBe("Added acme/tools");

    // Anywhere else the name is meta.yaml's, not the path's.
    commandMock.mockClear();
    openAdd(projectSection(), "folder");
    fireEvent.change(projectSection().getByTestId("folder-request-path"), { target: { value: "vendor/tools" } });
    expect((await projectSection().findByTestId("folder-request-derived")).textContent).toBe("acme/vendored");
    expect(projectSection().getByTestId("folder-request-version").textContent).toBe("2.0.0");
    expect(projectSection().queryByTestId("folder-request-name")).toBeNull();
    fireEvent.click(projectSection().getByTestId("folder-request-submit"));
    await vi.waitFor(() =>
      expect(writes()).toEqual([
        ["environment.request", { repository: PROJECT_ID, name: "acme/vendored", request: { kind: "path", path: "vendor/tools" } }],
      ]),
    );
    expect((await projectSection().findByTestId("add-note")).textContent).toBe("Added acme/vendored");

    // A folder the core refuses says why in place, asks no name and adds nothing.
    commandMock.mockClear();
    openAdd(projectSection(), "folder");
    fireEvent.change(projectSection().getByTestId("folder-request-path"), { target: { value: "../out" } });
    expect((await projectSection().findByTestId("folder-request-refusal")).textContent).toContain("../out is outside the project folder");
    expect(projectSection().queryByTestId("folder-request-name")).toBeNull();
    expect((projectSection().getByTestId("folder-request-submit") as HTMLButtonElement).disabled).toBe(true);

    // [playbook-library-92] a meta.yaml naming no package: a name field,
    // a bad name refused before anything is sent.
    fireEvent.change(projectSection().getByTestId("folder-request-path"), { target: { value: "vendor/bare" } });
    const name = await projectSection().findByTestId("folder-request-name");
    expect(name.title).toBe("No name in its meta.yaml");
    expect(projectSection().queryByTestId("folder-request-derived")).toBeNull();
    expect(projectSection().queryByTestId("folder-request-refusal")).toBeNull();
    fireEvent.change(name, { target: { value: "Acme/Tools" } });
    fireEvent.click(projectSection().getByTestId("folder-request-submit"));
    expect((await projectSection().findByTestId("folder-request-error")).textContent).toBe("Use org/name: lowercase words joined by hyphens");
    expect(writes()).toEqual([]);
    fireEvent.change(projectSection().getByTestId("folder-request-name"), { target: { value: "acme/bare" } });
    fireEvent.click(projectSection().getByTestId("folder-request-submit"));
    await vi.waitFor(() =>
      expect(writes()).toEqual([
        ["environment.request", { repository: PROJECT_ID, name: "acme/bare", request: { kind: "path", path: "vendor/bare" } }],
      ]),
    );
  });

  test("on the Playbooks surface, the Folder tab asks for a folder inside the global packages' folder and adds the path there", async () => {
    foldersRead({ "spex-packages/me/notes": { name: "me/notes", version: "0.2.0" } });
    await renderBoth();
    openAdd(globalSection(), "folder");
    expect(globalSection().getByTestId("folder-request").textContent).toContain(`Folder inside ${OWN_ENVIRONMENT.pathRoot}`);
    fireEvent.change(globalSection().getByTestId("folder-request-path"), { target: { value: "spex-packages/me/notes" } });
    // Read and sent at the global environment, never the project's.
    expect((await globalSection().findByTestId("folder-request-derived")).textContent).toBe("me/notes");
    expect(commandMock).toHaveBeenCalledWith("environment.request", {
      repository: OWN_KEY,
      request: { kind: "path", path: "spex-packages/me/notes" },
      dryRun: true,
    });
    fireEvent.click(globalSection().getByTestId("folder-request-submit"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.request", {
        repository: OWN_KEY,
        name: "me/notes",
        request: { kind: "path", path: "spex-packages/me/notes" },
      }),
    );
    expect(commandMock).not.toHaveBeenCalledWith("environment.request", expect.objectContaining({ repository: PROJECT_ID }));
  });

  test("the Folder tab waits for a folder on this computer: a state naming none disables it, saying which", async () => {
    environments[PROJECT_ID] = { ...environments[PROJECT_ID]!, pathRoot: null };
    environments[OWN_KEY] = { ...environments[OWN_KEY]!, pathRoot: null };
    await renderBoth();
    fireEvent.click(projectSection().getByTestId("add-open"));
    const folder = projectSection().getByTestId("add-from-folder") as HTMLButtonElement;
    expect(folder.disabled).toBe(true);
    expect(folder.title).toBe("The project folder is not on this computer");
    fireEvent.click(globalSection().getByTestId("add-open"));
    const own = globalSection().getByTestId("add-from-folder") as HTMLButtonElement;
    expect(own.disabled).toBe(true);
    expect(own.title).toBe("The folder of your global packages is not on this computer");
  });

  test("the Git tab adds a repository at a branch or tag by the package's name", async () => {
    await renderTab();
    openAdd(projectSection(), "git");
    fireEvent.change(projectSection().getByTestId("git-request-name"), { target: { value: "acme/flows" } });
    fireEvent.change(projectSection().getByTestId("git-request-url"), { target: { value: "https://example.test/acme/flows.git" } });
    fireEvent.change(projectSection().getByTestId("git-request-rev"), { target: { value: "v0.2.0" } });
    fireEvent.click(projectSection().getByTestId("git-request-submit"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.request", {
        repository: PROJECT_ID,
        name: "acme/flows",
        request: { kind: "git", git: "https://example.test/acme/flows.git", rev: "v0.2.0" },
      }),
    );
  });
});

describe("playbook-library-92, playbook-library-117: a name the registry does not list", () => {
  const name = "private/notes";
  async function typeName(section = projectSection(), typed = name) {
    openAdd(section);
    fireEvent.change(section.getByTestId("registry-query"), { target: { value: typed } });
    return section.findByTestId("known-package-request");
  }

  test.each(["1.2.3", "^1.2.3", "~1.2.3"])("reads as one row and adds %s as typed without a further search", async (version) => {
    await renderTab();
    const row = await typeName();
    expect(within(row).getByTestId("known-package-name").textContent).toBe(`${name} · not listed publicly`);
    expect(projectSection().queryByTestId("registry-none")).toBeNull();
    const searches = commandMock.mock.calls.filter(([type]) => type === "environment.search").length;
    fireEvent.change(within(row).getByTestId("known-package-version"), { target: { value: `  ${version}  ` } });
    fireEvent.click(within(row).getByTestId("known-package-request-submit"));
    expect((await projectSection().findByTestId("add-note")).textContent).toBe(`Added ${name}`);
    expect(commandMock).toHaveBeenCalledWith("environment.request", {
      repository: PROJECT_ID, name, request: { kind: "registry", version },
    });
    expect(commandMock.mock.calls.filter(([type]) => type === "environment.search")).toHaveLength(searches);
    // Never presented as installed.
    expect(projectSection().queryByTestId(`env-installed-${name}`)).toBeNull();
  });

  test("an empty version holds Add; the core's refusal of a requirement shows in place; a listed name offers no such row", async () => {
    await renderTab();
    const row = await typeName();
    const submit = within(row).getByTestId("known-package-request-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(row).getByTestId("known-package-version"), { target: { value: "   " } });
    expect(submit.disabled).toBe(true);
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
      if (type === "environment.request") throw new Error('"*" is not a version requirement: use 1.2.3, ^1.2.3 or ~1.2.3');
      return base(type, params);
    });
    fireEvent.change(within(row).getByTestId("known-package-version"), { target: { value: "*" } });
    fireEvent.click(submit);
    expect((await projectSection().findByTestId("known-package-request-error")).textContent).toContain("not a version requirement");
    expect(projectSection().queryByTestId("add-note")).toBeNull();
    // A name the search lists adds from its own row.
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: "acme/triage" } });
    await projectSection().findByTestId("registry-result-acme/triage");
    await vi.waitFor(() => expect(projectSection().queryByTestId("known-package-request")).toBeNull());
  });

  test.each(["resolve", "reject"])("a delayed %s stays with the heading that sent it", async (outcome) => {
    const base = commandMock.getMockImplementation()!;
    let finish!: () => void;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) => {
      if (type === "environment.request" && params?.repository === PROJECT_ID) {
        return new Promise((resolve, reject) => {
          finish = () => (outcome === "resolve" ? resolve({ accepted: true }) : reject(new Error("old destination refusal")));
        });
      }
      return base(type, params);
    });
    await renderBoth();
    const row = await typeName();
    fireEvent.change(within(row).getByTestId("known-package-version"), { target: { value: "1.2.3" } });
    fireEvent.click(within(row).getByTestId("known-package-request-submit"));
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    // The Playbooks surface holds an Add… of its own, empty.
    const own = await typeName(globalSection());
    expect((within(own).getByTestId("known-package-version") as HTMLInputElement).value).toBe("");
    await act(async () => finish());
    // The delayed outcome lands in the page that sent it, never the other.
    expect(globalSection().queryByTestId("add-note")).toBeNull();
    expect(globalSection().queryByTestId("known-package-request-error")).toBeNull();
    if (outcome === "resolve") {
      expect(projectSection().getByTestId("add-note").textContent).toBe(`Added ${name}`);
    } else {
      expect(projectSection().getByTestId("known-package-request-error").textContent).toBe("old destination refusal");
    }
    fireEvent.change(within(own).getByTestId("known-package-version"), { target: { value: "~1.2.3" } });
    fireEvent.click(within(own).getByTestId("known-package-request-submit"));
    await globalSection().findByTestId("add-note");
    expect(commandMock).toHaveBeenCalledWith("environment.request", {
      repository: OWN_KEY, name, request: { kind: "registry", version: "~1.2.3" },
    });
  });
});

describe("playbook-library-94: nothing waits on the core's other work", () => {
  test("every control stays available while the project's records sync: the sync refuses nothing", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      unexported: { skipped: [{ name: "lint", folder: ".agents/skills" }], outside: [], missing: [] },
    };
    await renderTab({ records: home({ syncing: PROJECT_ID }) });
    expect(projectSection().queryByTestId("environment-progress")).toBeNull();
    const controls = [
      "env-more-acme/triage",
      "env-more-acme/local-tools",
      "env-install-acme/local-tools",
      "environment-place-skills",
      "environment-update",
      "add-open",
      "registry-chooser",
      "registry-signout",
    ].map((id) => projectSection().getByTestId(id) as HTMLButtonElement);
    for (const control of controls) {
      expect(control.disabled, control.dataset.testid).toBe(false);
      expect(control.title, control.dataset.testid).not.toMatch(/sync/i);
    }
    // [playbook-library-92] the acts inside a row's overflow and inside
    // Add… stand too: Remove and Publish, each Add… tab and a result's Add.
    fireEvent.click(projectSection().getByTestId("env-more-acme/local-tools"));
    for (const id of ["env-remove-acme/local-tools", "env-publish-acme/local-tools"]) {
      const entry = projectSection().getByTestId(id) as HTMLButtonElement;
      expect(entry.disabled, id).toBe(false);
      expect(entry.title, id).not.toMatch(/sync/i);
    }
    fireEvent.click(projectSection().getByTestId("env-more-acme/local-tools"));
    fireEvent.click(projectSection().getByTestId("add-open"));
    for (const id of ["add-from-registry", "add-from-folder", "add-from-git"]) {
      expect((projectSection().getByTestId(id) as HTMLButtonElement).disabled, id).toBe(false);
    }
    fireEvent.change(projectSection().getByTestId("registry-query"), { target: { value: "tri" } });
    const add = within(await projectSection().findByTestId("registry-result-acme/triage")).getByTestId("registry-add-acme/triage") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(projectSection().getByTestId("add-open"));
    fireEvent.click(projectSection().getByTestId("env-install-acme/local-tools"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("environment.install", { repository: PROJECT_ID }));
  });

  test("the core's work reads in place as progress, holding no control; a failure shows its cause", async () => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      busy: "installing",
      unexported: { skipped: [{ name: "lint", folder: ".agents/skills" }], outside: [], missing: [] },
    };
    await renderTab();
    expect(projectSection().getByTestId("environment-progress").textContent).toBe("Installing…");
    for (const id of ["add-open", "environment-update", "environment-place-skills", "env-more-acme/triage", "env-install-acme/labels"]) {
      expect((projectSection().getByTestId(id) as HTMLButtonElement).disabled, id).toBe(false);
    }
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, busy: "resolving" });
    expect(projectSection().getByTestId("environment-progress").textContent).toBe("Updating…");
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, busy: null, error: "acme/labels 0.4.0: a file's digest does not match the lock" });
    expect(projectSection().queryByTestId("environment-progress")).toBeNull();
    expect(projectSection().getByTestId("environment-error").textContent).toBe("acme/labels 0.4.0: a file's digest does not match the lock");
    expect((projectSection().getByTestId("add-open") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("playbook-library-94: one Update", () => {
  const reason = "acme/triage: Spex Example could not be reached — check the connection, then choose Update";
  const failure = "acme/labels is withdrawn at Spex Example — Update picks another version";

  /** Have `environment.resolve` answer once the test ends it. */
  function heldUpdate(): { end(refusal?: Error): void } {
    let resolve!: (value: unknown) => void;
    let reject!: (cause: Error) => void;
    const reply = new Promise((ok, no) => { resolve = ok; reject = no; });
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => type === "environment.resolve" ? reply : base(type, params));
    return { end: (refusal) => (refusal ? reject(refusal) : resolve({ completed: true })) };
  }

  /** The project's environment with a package at another version. */
  const at = (name: string, over: Partial<EnvironmentPackage>): EnvironmentState => ({
    ...environments[PROJECT_ID]!,
    packages: environments[PROJECT_ID]!.packages.map((pkg) => (pkg.name === name ? { ...pkg, ...over } : pkg)),
  });

  test("stands before Add… in every state that requests a package or whose lock is stale, and nowhere else", async () => {
    await renderTab();
    const clean = { ...environments[PROJECT_ID]!, stale: null, conflicts: null, error: null };
    const nothing = environment({ repository: PROJECT_ID });
    for (const state of [
      clean,
      { ...clean, unresolved: { error: reason } },
      { ...clean, packages: [], unresolved: { error: reason } },
      { ...clean, error: failure },
      { ...clean, unresolved: { error: reason }, error: failure },
      { ...clean, stale: ["spex.yaml changed"], unresolved: { error: reason }, error: failure },
      { ...nothing, stale: ["spex.yaml changed"] },
    ]) {
      update(PROJECT_ID, state);
      const [button, ...more] = projectSection().getAllByTestId("environment-update");
      expect(more).toHaveLength(0);
      expect(button!.textContent).toBe("Update");
      expect(button!.title).toBe("Installs the newest versions spex.yaml allows — a changed playbook may need a new session");
      expect(button!.nextElementSibling!.contains(projectSection().getByTestId("add-open"))).toBe(true);
      // The failures stand above the rows, carrying no control.
      for (const [id, text] of [["environment-unresolved", state.unresolved?.error], ["environment-error", state.error]] as const) {
        const alert = projectSection().queryByTestId(id);
        expect(alert?.textContent).toBe(text ?? undefined);
        const rows = projectSection().queryByTestId("environment-packages");
        if (alert && rows) expect(alert.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    }
    update(PROJECT_ID, nothing);
    expect(projectSection().queryByTestId("environment-update")).toBeNull();
    expect(projectSection().getByTestId("add-open")).toBeTruthy();
  });

  test("stays pending until its own operation ends, then names each package that moved; pressed again it reads Up to date", async () => {
    await renderTab();
    const before = environments[PROJECT_ID]!;
    const button = () => projectSection().getByTestId("environment-update") as HTMLButtonElement;
    const held = heldUpdate();
    fireEvent.click(button());
    expect(commandMock).toHaveBeenCalledWith("environment.resolve", { repository: PROJECT_ID, wait: true });
    expect(commandMock).not.toHaveBeenCalledWith("environment.install", expect.anything());
    // The state may be broadcast ahead of the reply, which alone ends it.
    const moved = at("acme/triage", { version: "1.3.0" });
    update(PROJECT_ID, { ...moved, busy: "installing" });
    expect(button().textContent).toBe("Updating…");
    expect(button().disabled).toBe(true);
    expect(projectSection().queryByTestId("update-note")).toBeNull();
    expect((projectSection().getByTestId("add-open") as HTMLButtonElement).disabled).toBe(false);
    // What it did is read from the state it leaves: one package at a new
    // version, one of the same version from another source, one new.
    environments[PROJECT_ID] = {
      ...moved,
      packages: [
        ...moved.packages.map((pkg) => (pkg.name === "acme/labels" ? { ...pkg, source: { ...pkg.source, detail: "https://other.example" } } : pkg)),
        specPackage({ name: "acme/tidy", version: "0.3.0" }),
      ],
    };
    held.end();
    const note = await projectSection().findByTestId("update-note");
    const labels = before.packages.find((pkg) => pkg.name === "acme/labels")!.version;
    expect(note.textContent).toMatch(/^Updated /);
    for (const text of ["acme/triage 1.3.0", `acme/labels ${labels}`, "acme/tidy 0.3.0"]) expect(note.textContent).toContain(text);
    expect(note.textContent!.match(/acme\//g)).toHaveLength(3);
    expect(projectSection().getByTestId("env-version-acme/triage").textContent).toBe("1.3.0");
    expect(button().disabled).toBe(false);

    fireEvent.click(button());
    await vi.waitFor(() => expect(projectSection().getByTestId("update-note").textContent).toBe("Up to date"));
    // Add… takes the note's place with its own.
    fireEvent.click(projectSection().getByTestId("add-open"));
    expect(projectSection().queryByTestId("update-note")).toBeNull();
  });

  test("a 502 during Update points back to Update and clears after it succeeds", async () => {
    await renderTab();
    const clean = environments[PROJECT_ID]!;
    const error = "Updating stopped: acme/triage: spex.sublang.ai returned an invalid error response (502) — choose Update";
    const first = heldUpdate();
    fireEvent.click(projectSection().getByRole("button", { name: "Update" }));
    environments[PROJECT_ID] = { ...clean, unresolved: { error } };
    first.end(new SpexCommandError("invalid_request", error));
    expect((await projectSection().findByTestId("environment-unresolved")).textContent).toBe(error);
    expect(projectSection().queryByRole("button", { name: "Retry" })).toBeNull();
    const second = heldUpdate();
    fireEvent.click(projectSection().getByRole("button", { name: "Update" }));
    environments[PROJECT_ID] = clean;
    second.end();
    expect((await projectSection().findByTestId("update-note")).textContent).toBe("Up to date");
    expect(projectSection().queryByTestId("environment-unresolved")).toBeNull();
    expect(commandMock.mock.calls.filter(([type]) => type === "environment.resolve")).toHaveLength(2);
  });

  test.each([
    ["a failed resolution", { unresolved: { error: reason } }, "environment-unresolved"],
    ["a failed installation", { error: failure }, "environment-error"],
    ["a conflict", { conflicts: [{ name: "acme/labels", requirements: [{ by: "spex.yaml", requirement: "^2.0.0" }] }] }, "environment-conflicts"],
    ["the failure it refuses with", { error: "Moving spex.yaml and spex.lock into the project folder did not finish" }, "environment-error", "conflict"],
  ])("a refusal the state reports as %s shows once and changes no row", async (_, left, shown, code = "invalid_request") => {
    await renderTab();
    const rows = projectSection().getByTestId("environment-packages").textContent;
    const held = heldUpdate();
    fireEvent.click(projectSection().getByTestId("environment-update"));
    environments[PROJECT_ID] = { ...environments[PROJECT_ID]!, ...left };
    held.end(new SpexCommandError(code, "error" in left ? left.error : "unresolved" in left ? left.unresolved.error : "No version fits every package: acme/labels (spex.yaml: ^2.0.0) — change or remove one"));
    await projectSection().findByTestId(shown);
    await vi.waitFor(() => expect((projectSection().getByTestId("environment-update") as HTMLButtonElement).disabled).toBe(false));
    expect(projectSection().queryByTestId("environment-refusal")).toBeNull();
    expect(projectSection().queryByTestId("update-note")).toBeNull();
    expect(projectSection().getByTestId("environment-packages").textContent).toBe(rows);
  });

  test("a refusal the state does not report shows beside a standing failure", async () => {
    environments[PROJECT_ID] = { ...environments[PROJECT_ID]!, error: failure };
    await renderTab();
    const held = heldUpdate();
    fireEvent.click(projectSection().getByTestId("environment-update"));
    held.end(new SpexCommandError("conflict", "spex.yaml changed meanwhile"));
    expect((await projectSection().findByTestId("environment-refusal")).textContent).toBe("spex.yaml changed meanwhile");
    expect(projectSection().getByTestId("environment-error").textContent).toBe(failure);
    expect(projectSection().queryByTestId("update-note")).toBeNull();
  });
});

describe("playbook-library-119: each heading's registry and the account there", () => {
  test("an unfinished sign-in offers Sign in without an account read retry", async () => {
    await renderTab();
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(false, {
      error: "Sign-in to Spex Example did not finish — Sign in again", errorSource: "signIn",
    }) }));
    expect(projectSection().getByTestId("registry-signin")).toBeTruthy();
    expect(within(projectSection().getByTestId("registry-account-error")).queryByRole("button")).toBeNull();
  });

  test.each([
    ["project heading", projectSection, "registry-account-error", "registry-chooser"],
    ["global heading", globalSection, "registry-account-error", "registry-chooser"],
    ["private package", projectSection, "env-package-error-private/notes", "env-more-private/notes"],
  ] as const)("Retry at the %s reads the selected registry again and clears its notices", async (_, section, notice, focusTarget) => {
    environments[PROJECT_ID] = {
      ...environments[PROJECT_ID]!,
      registry: { origin: OTHER_REGISTRY },
      requests: { ...PROJECT_ENVIRONMENT.requests, "private/notes": { kind: "registry", version: "~1.2.0" } },
      refused: ["private/notes"],
    };
    environments[OWN_KEY] = { ...environments[OWN_KEY]!, registry: { origin: OTHER_REGISTRY } };
    const error = "Packages Example could not be reached — check the connection";
    const base = commandMock.getMockImplementation()!;
    let online = false;
    commandMock.mockImplementation(async (type, params) => {
      if (type !== "registry.get" || params?.origin !== OTHER_REGISTRY) return base(type, params);
      const state = account(online, { origin: OTHER_REGISTRY, displayName: "Packages Example", error: online ? null : error, errorSource: online ? undefined : "read" });
      deliverServerMessageForTests({ type: "registry.state", state });
      return state;
    });
    await renderBoth();
    const alert = await section().findByTestId(notice);
    expect(alert.textContent).toContain(error);
    online = true;
    commandMock.mockClear();
    const retry = onlyRetry(alert);
    retry.focus();
    fireEvent.click(retry);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.get", { origin: OTHER_REGISTRY }));
    for (const heading of [projectSection(), globalSection()]) {
      expect((await heading.findByTestId("registry-login")).textContent).toBe("@me");
      expect(heading.queryByTestId("registry-account-error")).toBeNull();
    }
    expect(projectSection().queryByTestId("env-package-error-private/notes")).toBeNull();
    expect(document.activeElement).toBe(section().getByTestId(focusTarget));
    expect(commandMock).not.toHaveBeenCalledWith("registry.signin.start", expect.anything());
  });

  test.each(["absent", "opens", "refuses", "rejects"] as const)(
    "playbook-library-120: registry browser sign-in leaves the records alone and its link keeps its native action when the bridge %s",
    async (bridge) => {
      const url = `${REGISTRY}/login/app?client_id=spex&state=registry-flow&redirect_uri=http%3A%2F%2F127.0.0.1%3A4311%2Fcallback`;
      const openExternal = vi.fn<(url: string) => Promise<boolean>>().mockImplementation(async () => {
        if (bridge === "rejects") throw new Error("Could not open the browser");
        return bridge === "opens";
      });
      if (bridge !== "absent") (window as { spexNative?: unknown }).spexNative = { openExternal };
      const base = commandMock.getMockImplementation()!;
      commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) =>
        type === "registry.signin.start" ? { flow: "browser", url } : base(type, params),
      );
      const records = home();
      await renderTab({ records, registryAccounts: { [REGISTRY]: account(false) } });
      fireEvent.click(projectSection().getByTestId("registry-signin"));
      const link = (await projectSection().findByTestId("registry-signin-link")) as HTMLAnchorElement;
      expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: REGISTRY });
      expect(link.href).toBe(url);
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noreferrer");
      expect(link.textContent).toBe("Open Spex Example");
      expect(projectSection().getByTestId("registry-signin").textContent).toBe("Signing in…");
      expect(projectSection().getByTestId("registry-signin")).toHaveProperty("disabled", true);
      expect(projectSection().getByTestId("registry-cancel")).toBeTruthy();
      if (bridge !== "absent") await vi.waitFor(() => expect(openExternal).toHaveBeenCalledExactlyOnceWith(url));
      // The complete flow URL remains usable after a refused or failed
      // automatic open, without passing the click through that bridge.
      expect(fireEvent.click(link)).toBe(true);
      expect(openExternal).toHaveBeenCalledTimes(bridge === "absent" ? 0 : 1);
      expect(useAppStore.getState().records).toBe(records);
    },
  );

  test("the chooser lists the public registry, the one spex.yaml names where that is another, and Other…", async () => {
    await renderBoth();
    const entries = () => [...projectSection().getByTestId("registry-chooser-menu").querySelectorAll("button")].map((entry) => entry.textContent);
    // A spex.yaml naming the public registry: it alone, checked, then
    // Other…; no other origin stands as a registry.
    fireEvent.click(projectSection().getByTestId("registry-chooser"));
    await vi.waitFor(() => expect(entries()).toEqual(["✓Spex Example", "Other…"]));
    expect(commandMock).toHaveBeenCalledWith("registry.get", {});
    fireEvent.click(projectSection().getByTestId("registry-chooser"));

    // A spex.yaml naming another registry: the public one, then that
    // one by its display name, checked.
    update(PROJECT_ID, { ...environments[PROJECT_ID]!, registry: { origin: OTHER_REGISTRY } });
    await vi.waitFor(() => expect(projectSection().getByTestId("registry-chooser").textContent).toBe("Registry: Packages Example"));
    fireEvent.click(projectSection().getByTestId("registry-chooser"));
    await vi.waitFor(() => expect(entries()).toEqual(["Spex Example", "✓Packages Example", "Other…"]));
    const menu = projectSection().getByTestId("registry-chooser-menu");
    expect(within(menu).getByTestId(`registry-choice-${OTHER_REGISTRY}`).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(menu).getByTestId(`registry-choice-${REGISTRY}`));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.registry.set", { repository: PROJECT_ID, origin: REGISTRY }),
    );
    // [playbook-library-119] the Playbooks surface's choice is its own.
    expect(commandMock).not.toHaveBeenCalledWith("environment.registry.set", expect.objectContaining({ repository: OWN_KEY }));
    expect(globalSection().getByTestId("registry-chooser").textContent).toBe("Registry: Spex Example");
    fireEvent.click(globalSection().getByTestId("registry-chooser"));
    expect([...globalSection().getByTestId("registry-chooser-menu").querySelectorAll("button")].map((entry) => entry.textContent)).toEqual([
      "✓Spex Example",
      "Other…",
    ]);
  });

  test("Other… reveals a field for a registry's address; a refusal shows in place", async () => {
    await renderTab();
    fireEvent.click(projectSection().getByTestId("registry-chooser"));
    fireEvent.click(projectSection().getByTestId("registry-choice-other"));
    const field = projectSection().getByTestId("registry-address") as HTMLInputElement;
    expect(field.getAttribute("aria-label")).toBe("Registry address");
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) => {
      if (type === "environment.registry.set" && params?.origin === "https://nowhere.test") throw new Error("spex.yaml changed meanwhile, retry.");
      return base(type, params);
    });
    fireEvent.change(field, { target: { value: "https://nowhere.test" } });
    fireEvent.click(projectSection().getByTestId("registry-use"));
    expect((await projectSection().findByTestId("registry-account-error")).textContent).toBe("spex.yaml changed meanwhile, retry");
    fireEvent.change(field, { target: { value: "https://registry.test" } });
    fireEvent.click(projectSection().getByTestId("registry-use"));
    await vi.waitFor(() =>
      expect(commandMock).toHaveBeenCalledWith("environment.registry.set", { repository: PROJECT_ID, origin: "https://registry.test" }),
    );
    await vi.waitFor(() => expect(projectSection().queryByTestId("registry-address")).toBeNull());
  });

  test("signed in reads @login with Sign out; signed out, Sign in starts a cancellable sign-in continuing in the browser", async () => {
    await renderTab();
    expect(projectSection().getByTestId("registry-login").textContent).toBe("@me");
    fireEvent.click(projectSection().getByTestId("registry-signout"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signout", { origin: REGISTRY }));
    // Signing out of the registry leaves the records repository connected.
    expect(commandMock).not.toHaveBeenCalledWith("records.disconnect", expect.anything());

    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(false) }));
    expect(projectSection().queryByTestId("registry-login")).toBeNull();
    const signIn = projectSection().getByTestId("registry-signin");
    expect(signIn.textContent).toBe("Sign in");
    expect(signIn.title).toBe("For publishing and private packages");
    fireEvent.click(signIn);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: REGISTRY }));
    act(() =>
      deliverServerMessageForTests({
        type: "registry.state",
        state: account(false, { signIn: { phase: "running", flow: "device", userCode: "ABCD-EFGH", verificationUri: `${REGISTRY}/device?code=ABCD-EFGH` } }),
      }),
    );
    expect(projectSection().getByTestId("registry-signin").textContent).toBe("Signing in…");
    expect(projectSection().getByTestId("registry-signin-finish").textContent).toContain("Continue in your browser");
    expect(projectSection().getByTestId("registry-signin-link").textContent).toBe("Open Spex Example");
    fireEvent.click(projectSection().getByTestId("registry-cancel"));
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.cancel", { origin: REGISTRY }));
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(true) }));
    expect(projectSection().getByTestId("registry-login").textContent).toBe("@me");
    expect(projectSection().queryByTestId("registry-signin-finish")).toBeNull();
  });
});

describe("playbook-library-113: Publish a folder package from its row", () => {
  const NAME = "acme/triage";
  const PATH = "spex-packages/current";
  const PREVIEW = {
    instance: { origin: REGISTRY, name: "Spex Example" },
    name: NAME,
    version: "1.2.3",
    files: ["meta.yaml", "specs/en/triage.md", "skills/en/tidy/SKILL.md"],
    orgVerified: true,
  };
  const receipt = { name: NAME, version: "1.2.3", url: `${REGISTRY}/${NAME}` };
  const row = () => within(projectSection().getByTestId(`env-package-${NAME}`));
  const local = (): EnvironmentState => ({
    ...PROJECT_ENVIRONMENT,
    // The current request, not its older registry lock, owns the folder.
    requests: { ...PROJECT_ENVIRONMENT.requests, [NAME]: { kind: "path", path: PATH } },
    stale: ["acme/triage changed"],
    pathRoot: "/project",
    registry: { origin: REGISTRY },
  });
  function publishingReplies() {
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) =>
      type === "environment.publish"
        ? params?.dryRun ? { accepted: true, preview: PREVIEW } : { accepted: true }
        : base(type, params));
  }
  async function confirm(name = NAME) {
    const target = within(projectSection().getByTestId(`env-package-${name}`));
    choose(projectSection(), name, "publish");
    const summary = await target.findByTestId("publish-summary");
    fireEvent.click(within(summary).getByTestId("publish-confirm"));
    await vi.waitFor(() => expect(target.queryByTestId("publish-summary")).toBeNull());
  }

  test("the overflow offers Publish on a folder package alone; its preview names the registry, the package, the version, the files and the org; Cancel uploads nothing", async () => {
    environments[PROJECT_ID] = local();
    publishingReplies();
    await renderTab();
    // A required package has no overflow, and a default playbook's package's, a
    // registry request, offers Remove and no Publish.
    expect(projectSection().queryByTestId("env-more-acme/labels")).toBeNull();
    fireEvent.click(projectSection().getByTestId("env-more-sublang/code"));
    expect(projectSection().getByTestId("env-remove-sublang/code")).toBeTruthy();
    expect(projectSection().queryByTestId("env-publish-sublang/code")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });

    choose(projectSection(), NAME, "publish");
    const summary = await row().findByTestId("publish-summary");
    // By name: the core reads the current request's folder (environments-10).
    expect(commandMock).toHaveBeenCalledWith("environment.publish", { repository: PROJECT_ID, name: NAME, dryRun: true }, { timeoutMs: 35_000 });
    const destination = within(summary).getByTestId("publish-target");
    expect(destination.textContent).toBe(`Publish ${NAME} 1.2.3 to Spex Example`);
    expect(destination.title).toBe(REGISTRY);
    expect(within(summary).getByTestId("publish-count").textContent).toBe("3 files");
    expect(within(summary).getByTestId("publish-files").textContent).toContain("skills/en/tidy/SKILL.md");
    expect(within(summary).getByTestId("publish-account").textContent).toBe("as @me in acme");
    fireEvent.click(within(summary).getByTestId("publish-cancel"));
    expect(row().queryByTestId("publish")).toBeNull();
    expect(document.activeElement).toBe(row().getByTestId(`env-more-${NAME}`));
    expect(commandMock.mock.calls.some(([type, params]) => type === "environment.publish" && !params.dryRun)).toBe(false);

    // A registry or Git request, or no folder here: no Publish.
    for (const request of [{ kind: "registry" as const, version: "^1.2.0" }, { kind: "git" as const, repository: "remote", rev: "main" }]) {
      update(PROJECT_ID, { ...local(), requests: { ...local().requests, [NAME]: request } });
      fireEvent.click(row().getByTestId(`env-more-${NAME}`));
      expect(row().queryByTestId(`env-publish-${NAME}`)).toBeNull();
      fireEvent.keyDown(window, { key: "Escape" });
    }
    update(PROJECT_ID, { ...local(), pathRoot: null });
    fireEvent.click(row().getByTestId(`env-more-${NAME}`));
    expect(row().queryByTestId(`env-publish-${NAME}`)).toBeNull();
  });

  test("a stored outage points back to Publish for a fresh preview without uploading", async () => {
    const message = `${NAME}: Spex Example could not be reached — check the connection, then choose Publish`;
    environments[PROJECT_ID] = { ...local(), publishError: message };
    publishingReplies();
    await renderTab();
    expect(projectSection().getByTestId("environment-publish-error").textContent).toBe(message);
    fireEvent.click(row().getByTestId(`env-more-${NAME}`));
    const publish = row().getByRole("menuitem", { name: "Publish" });
    fireEvent.click(publish);
    expect(await row().findByTestId("publish-summary")).toBeTruthy();
    expect(commandMock.mock.calls.some(([type, params]) => type === "environment.publish" && !params.dryRun)).toBe(false);
  });

  test("success reads the published version linking its page; a retained success cannot hide two identical refusals, and a different package can succeed", async () => {
    let state = local();
    environments[PROJECT_ID] = state;
    publishingReplies();
    await renderTab();
    await confirm();
    update(PROJECT_ID, (state = { ...state, published: receipt, error: null }));
    expect(row().getByTestId("publish-done").textContent).toBe("Published 1.2.3");
    expect(row().getByTestId("publish-link").getAttribute("href")).toBe(receipt.url);
    const refusal = "the registry refused acme/triage 1.2.3: that version exists";
    for (let attempt = 0; attempt < 2; attempt++) {
      await confirm();
      update(PROJECT_ID, (state = { ...state, busy: "publishing" }));
      expect(row().getByTestId("publish-button").textContent).toBe("Publishing…");
      expect(row().queryByTestId("publish-done")).toBeNull();
      expect(row().queryByTestId("publish-error")).toBeNull();
      update(PROJECT_ID, (state = { ...state, busy: null, publishError: refusal }));
      expect(row().getByTestId("publish-error").textContent).toBe(refusal);
      expect(row().queryByTestId("publish-done")).toBeNull();
    }
    // [playbook-library-93] a receipt stands only on the package it
    // names: another folder package's publish succeeds on its own row.
    const other = "acme/local-tools";
    const otherRow = within(projectSection().getByTestId(`env-package-${other}`));
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation(async (type: string, params?: Record<string, unknown>) =>
      type === "environment.publish" && params?.dryRun
        ? { accepted: true, preview: { ...PREVIEW, name: other } }
        : base(type, params));
    await confirm(other);
    expect(commandMock).toHaveBeenCalledWith("environment.publish", { repository: PROJECT_ID, name: other }, { timeoutMs: 35_000 });
    update(PROJECT_ID, { ...state, publishError: undefined, published: { ...receipt, name: other, url: `${REGISTRY}/${other}` } });
    expect(otherRow.getByTestId("publish-done").textContent).toBe("Published 1.2.3");
    expect(otherRow.getByTestId("publish-link").getAttribute("href")).toBe(`${REGISTRY}/${other}`);
    expect(row().queryByTestId("publish-done")).toBeNull();
  });

  test("the overflow's Publish asks for the preview once: Checking… stands disabled until the summary takes the button's place", async () => {
    environments[PROJECT_ID] = local();
    let finish!: (reply: { accepted: true; preview: typeof PREVIEW }) => void;
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) =>
      type === "environment.publish" && params?.dryRun
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : base(type, params));
    await renderTab();
    choose(projectSection(), NAME, "publish");
    // The choice itself asks: no Publish of the control's own to press.
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    const checking = row().getByTestId("publish-button");
    expect(checking.textContent).toBe("Checking…");
    expect((checking as HTMLButtonElement).disabled).toBe(true);
    expect(row().queryByTestId("publish-summary")).toBeNull();
    await act(async () => {
      finish({ accepted: true, preview: PREVIEW });
    });
    // The summary replaces the button; nothing asked a second time.
    expect(row().getByTestId("publish-summary")).not.toBeNull();
    expect(row().queryByTestId("publish-button")).toBeNull();
    expect(commandMock.mock.calls.filter(([type, params]) => type === "environment.publish" && params.dryRun)).toHaveLength(1);
  });

  test("a changed path discards a delayed preview; a changed registry or a sign-out discards an open one, Sign in to publish taking Publish's place", async () => {
    environments[PROJECT_ID] = local();
    let finish!: (reply: { accepted: true; preview: typeof PREVIEW }) => void;
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) =>
      type === "environment.publish" && params?.dryRun
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : base(type, params));
    await renderTab();
    choose(projectSection(), NAME, "publish");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    update(PROJECT_ID, { ...local(), requests: { ...local().requests, [NAME]: { kind: "path", path: "spex-packages/replacement" } } });
    await act(async () => {
      finish({ accepted: true, preview: PREVIEW });
    });
    // The preview goes with the folder it was for; Publish asks again.
    expect(row().queryByTestId("publish-summary")).toBeNull();
    expect(commandMock.mock.calls.filter(([type, params]) => type === "environment.publish" && params.dryRun)).toHaveLength(1);
    expect(row().getByTestId("publish-button").textContent).toBe("Publish");

    publishingReplies();
    choose(projectSection(), NAME, "publish");
    await row().findByTestId("publish-summary");
    // A change of the records repository is not the registry's.
    act(() => useAppStore.setState({ records: { ...home(), repository: null } }));
    expect(row().queryByTestId("publish-summary")).not.toBeNull();
    update(PROJECT_ID, { ...local(), registry: { origin: "https://second.test" } });
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(true, { origin: "https://second.test" }) }));
    expect(row().queryByTestId("publish-summary")).toBeNull();
    choose(projectSection(), NAME, "publish");
    await row().findByTestId("publish-summary");
    // Signed out at that registry, the open preview goes with the
    // account it would have published as.
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(false, { origin: "https://second.test" }) }));
    expect(row().queryByTestId("publish-summary")).toBeNull();
    const signIn = row().getByTestId("publish-signin");
    expect(signIn.textContent).toBe("Sign in to publish");
    fireEvent.click(signIn);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: "https://second.test" }));
  });

  test("switching registry account identity discards a publish preview even when both accounts have the same login", async () => {
    environments[PROJECT_ID] = local();
    publishingReplies();
    await renderTab();
    choose(projectSection(), NAME, "publish");
    await row().findByTestId("publish-summary");
    const records = useAppStore.getState().records;
    act(() => deliverServerMessageForTests({
      type: "registry.state",
      state: account(true, { account: { id: "another-registry-account", login: "me" } }),
    }));
    expect(row().queryByTestId("publish-summary")).toBeNull();
    expect(row().queryByTestId("publish-confirm")).toBeNull();
    expect(row().getByTestId("publish-button").textContent).toBe("Publish");
    expect(useAppStore.getState().records).toBe(records);
    expect(commandMock.mock.calls.some(([type, params]) => type === "environment.publish" && !params.dryRun)).toBe(false);
  });

  test.each([
    { lands: "signed in", reply: () => account(true) },
    { lands: "signed out", reply: () => account(false) },
    { lands: "as a failure", reply: () => new Error("Spex Example could not be reached.") },
  ])("until the account at the registry is read, Publish waits as Checking… and nothing judges it; the read landing $lands decides", async ({ lands, reply }) => {
    environments[PROJECT_ID] = local();
    publishingReplies();
    // The core answers each read of the account once released, its state
    // broadcast first as the core sends it, or the read failing.
    const reads: (() => void)[] = [];
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) =>
      type === "registry.get" && params?.origin === REGISTRY
        ? new Promise((resolve, reject) =>
            reads.push(() => {
              const answer = reply();
              if (answer instanceof Error) return reject(answer);
              deliverServerMessageForTests({ type: "registry.state", state: answer });
              resolve(answer);
            }),
          )
        : base(type, params));
    await renderTab({ registryAccounts: {} });
    fireEvent.click(projectSection().getByTestId(`env-more-${NAME}`));
    const entry = projectSection().getByTestId(`env-publish-${NAME}`);
    expect(entry.textContent).toBe("Publish");
    fireEvent.click(entry);
    const waiting = row().getByTestId("publish-button") as HTMLButtonElement;
    expect(waiting.textContent).toBe("Checking…");
    expect(waiting.disabled).toBe(true);
    expect(row().queryByTestId("publish-signin")).toBeNull();
    expect(commandMock.mock.calls.some(([type]) => type === "environment.publish" || type === "registry.signin.start")).toBe(false);

    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await act(async () => {
      for (const land of reads.splice(0)) land();
    });
    const dryRuns = () => commandMock.mock.calls.filter(([type, params]) => type === "environment.publish" && params?.dryRun);
    if (lands === "signed in") {
      // One ask for the preview, its summary in the button's place.
      await row().findByTestId("publish-summary");
      expect(row().queryByTestId("publish-button")).toBeNull();
      expect(dryRuns()).toHaveLength(1);
      expect(commandMock).not.toHaveBeenCalledWith("registry.signin.start", expect.anything());
      return;
    }
    // Sign in to publish in Publish's place, its sign-in started only
    // when chosen, nothing previewed.
    const signIn = await row().findByTestId("publish-signin");
    expect(signIn.textContent).toBe("Sign in to publish");
    expect(row().queryByTestId("publish-button")).toBeNull();
    if (lands === "as a failure") {
      const alert = row().getByTestId("publish-signin-error");
      expect(alert.textContent).toContain("Spex Example could not be reached");
      onlyRetry(alert);
    }
    expect(commandMock).not.toHaveBeenCalledWith("registry.signin.start", expect.anything());
    expect(dryRuns()).toHaveLength(0);
    fireEvent.click(signIn);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: REGISTRY }));
  });

  test("a failed read of one registry's account judges no other: a changed registry waits for its own read", async () => {
    environments[PROJECT_ID] = local();
    publishingReplies();
    // The first registry's read fails; the second's is held until released.
    const reads: (() => void)[] = [];
    const base = commandMock.getMockImplementation()!;
    commandMock.mockImplementation((type: string, params?: Record<string, unknown>) =>
      type === "registry.get" && params?.origin === REGISTRY
        ? Promise.reject(new Error("Spex Example could not be reached."))
        : type === "registry.get" && params?.origin === OTHER_REGISTRY
          ? new Promise((resolve) =>
              reads.push(() => {
                const answer = account(true, { origin: OTHER_REGISTRY, displayName: "Packages Example" });
                deliverServerMessageForTests({ type: "registry.state", state: answer });
                resolve(answer);
              }),
            )
          : base(type, params));
    await renderTab({ registryAccounts: {} });
    choose(projectSection(), NAME, "publish");
    expect((await row().findByTestId("publish-signin-error")).textContent).toContain("Spex Example could not be reached");
    update(PROJECT_ID, { ...local(), registry: { origin: OTHER_REGISTRY } });
    // Nothing judges the second registry before its own read lands.
    expect(row().queryByTestId("publish-signin")).toBeNull();
    expect(row().queryByTestId("publish-signin-error")).toBeNull();
    expect(row().getByTestId("publish").textContent).toBe("Loading registry…");
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await act(async () => {
      for (const land of reads.splice(0)) land();
    });
    expect((await row().findByTestId("publish-button")).textContent).toBe("Publish");
    expect(commandMock).not.toHaveBeenCalledWith("registry.signin.start", expect.anything());
  });

  test("signed out at the registry, the overflow reads Sign in to publish in Publish's place and starts the sign-in", async () => {
    environments[PROJECT_ID] = local();
    await renderTab();
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(false) }));
    fireEvent.click(projectSection().getByTestId(`env-more-${NAME}`));
    const entry = projectSection().getByTestId(`env-publish-${NAME}`);
    expect(entry.textContent).toBe("Sign in to publish");
    fireEvent.click(entry);
    await vi.waitFor(() => expect(commandMock).toHaveBeenCalledWith("registry.signin.start", { origin: REGISTRY }));
    // Nothing is previewed before the account can publish.
    expect(commandMock.mock.calls.some(([type]) => type === "environment.publish")).toBe(false);
    expect(row().getByTestId("publish-signin").textContent).toBe("Signing in…");
    // Signed in, the row offers its Publish again, the preview asked for
    // only by pressing it.
    act(() => deliverServerMessageForTests({ type: "registry.state", state: account(true) }));
    expect(row().getByTestId("publish-button").textContent).toBe("Publish");
    expect(commandMock.mock.calls.some(([type]) => type === "environment.publish")).toBe(false);
  });
});
