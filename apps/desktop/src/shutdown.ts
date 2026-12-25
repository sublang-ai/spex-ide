// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The desktop's one shutdown (app-shell-39, DR-108), apart from Electron
// so its rule is tested without launching the app. A quit nothing can
// cancel any more and a signal begin it or join it; the process ends once
// the core has stopped or the bound has passed. Nothing hurries it: one
// Ctrl+C can be delivered more than once, by the terminal and by each
// launcher passing it on.

/** Longer than a start may wait for a registry, ten seconds
 * (environments-102), and the core's own stop, fifteen
 * (core-service-39), can take one after the other. It runs from when the
 * app handles the request; the source runner's longer wait
 * (scripts/desktop-runner.mjs, app-shell-26 §6) runs from when the
 * signal is passed on. */
export const SHUTDOWN_BOUND_MS = 30_000;

const SIGNAL_STATUS = { SIGINT: 130, SIGTERM: 143 } as const;
export type StopSignal = keyof typeof SIGNAL_STATUS;

export class Shutdown {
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
