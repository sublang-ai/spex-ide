// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { I18n } from "@lingui/core";
import type { MessageBoxSyncOptions } from "electron";

// A quit past cancellation and a signal share one shutdown (app-shell-39,
// DR-108). One Ctrl+C can arrive several times through the launchers.

/** Longer than the registry and disposal waits combined. This timer can
 * fire only when the app's event loop runs. Synchronous startup can
 * delay it even after a signal was handled, while the source runner's
 * independent wait runs from forwarding the signal (app-shell-26 §6). */
export const SHUTDOWN_BOUND_MS = 30_000;

const SIGNAL_STATUS = { SIGINT: 130, SIGTERM: 143 } as const;
export type StopSignal = keyof typeof SIGNAL_STATUS;

type Cancellable = { preventDefault(): void };

export class Shutdown {
  /** Both Quit and a direct close reach the window before beforeunload.
   * Asking at before-quit would be too late for a direct close. */
  guardWindow(
    window: { on(event: "close", listener: (event: Cancellable) => void): void },
    core: { activeTurnProjects(): string[] },
    reader: () => I18n,
    show: (options: MessageBoxSyncOptions) => number,
  ): void {
    window.on("close", (event) => {
      if (this.begun) return;
      const projects = core.activeTurnProjects();
      if (!projects.length) return;
      const i18n = reader();
      const choice = show({
        type: "warning",
        buttons: [i18n._("Keep running"), i18n._("Quit anyway")],
        defaultId: 0,
        cancelId: 0,
        message: i18n._("Quit while work is running?"),
        detail: i18n._(
          "Quitting stops work in these projects. Send a message later to continue each conversation.\n\n{projects}",
          { projects: projects.join("\n") },
        ),
      });
      if (choice !== 1) event.preventDefault();
    });
  }

  /** Direct close needs an explicit quit. Electron skips window-all-closed
   * for Quit and emits will-quit only after every window has closed. */
  handleQuit(app: {
    on(event: "window-all-closed", listener: () => void): void;
    on(event: "will-quit", listener: (event: Cancellable) => void): void;
    quit(): void;
  }): void {
    app.on("window-all-closed", () => app.quit());
    app.on("will-quit", (event) => {
      event.preventDefault();
      this.begin();
    });
  }

  /** The core from the moment it starts, when it takes the home; a
   * shutdown waits for that start, then stops it. */
  core: Promise<{ stop(): Promise<void> }> | undefined;
  private started = false;
  private finished = false;
  private signalStatus: number | undefined;

  constructor(
    /** End the process with this status, whatever a window says. */
    private readonly exit: (status: number) => void,
    private readonly boundMs = SHUTDOWN_BOUND_MS,
  ) {}

  /** Whether the app is ending: a start this cuts is no failure. */
  get begun(): boolean {
    return this.started;
  }

  /** The first signal's status is the one the app exits with. */
  signal(signal: StopSignal): void {
    this.signalStatus ??= SIGNAL_STATUS[signal];
    this.begin();
  }

  /** Begin the shutdown or join the one under way; `status` is the exit
   * status unless a signal comes. */
  begin(status = 0): void {
    if (this.started) return;
    this.started = true;
    const finish = (): void => {
      if (this.finished) return;
      this.finished = true;
      clearTimeout(bound);
      this.exit(this.signalStatus ?? status);
    };
    const bound = setTimeout(finish, this.boundMs);
    // A failed start or stop has nothing actionable left here.
    void this.stopCore().then(finish, finish);
  }

  private async stopCore(): Promise<void> {
    await (await this.core)?.stop();
  }
}
