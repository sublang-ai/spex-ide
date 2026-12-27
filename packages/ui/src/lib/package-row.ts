// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The way to a package's row (playbook-library-93, applets-1, DR-176):
// "Its package" beneath the Add form and an applet's "from <package>"
// line show the page the package's environment is managed on — the
// project's Packages tab for a project's package, the Playbooks surface
// for a global one — then bring the row into view once it draws.

import { useAppStore } from "../state/store.js";

/** A link or Add waits for its destination in the right environment.
 * Ordinary tab changes leave the open authoring session alone. */
export type PackageTarget = { repository: string } & (
  | { kind: "new" | "empty" }
  | { kind: "row"; name: string }
  | { kind: "added"; id: string }
);

function request(target: PackageTarget): void {
  const state = useAppStore.getState();
  if (state.openDraftId && state.drafts[state.openDraftId]?.projectId === target.repository) state.closeDraft();
  useAppStore.setState({ packageTarget: target });
}

export function openProjectPackages(projectId: string, kind: "new" | "empty"): void {
  request({ repository: projectId, kind });
  useAppStore.getState().setWorkspaceTab(projectId, "packages");
}

export function openPackageRow(place: { projectId: string } | { global: string; show?: () => void }, name: string): void {
  const repository = "projectId" in place ? place.projectId : place.global;
  request({ repository, kind: "row", name });
  if ("projectId" in place) useAppStore.getState().setWorkspaceTab(repository, "packages");
  else place.show?.();
}

export function usePackageTarget(repository: string | undefined): PackageTarget | undefined {
  return useAppStore((state) => state.packageTarget?.repository === repository ? state.packageTarget : undefined);
}

export function consumeTarget(target: PackageTarget): boolean {
  if (useAppStore.getState().packageTarget !== target) return false;
  useAppStore.setState({ packageTarget: undefined });
  return true;
}

/** Wait for the actual element, whichever of the package and playbook
 * reads completes first. A ref can attach more than once. */
export function revealTarget(target: PackageTarget, node: HTMLElement | null): boolean {
  if (!node || !consumeTarget(target)) return false;
  node.scrollIntoView?.({ block: "center" });
  return true;
}
