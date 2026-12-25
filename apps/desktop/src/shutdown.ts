// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The desktop's one shutdown (app-shell-39, DR-108), apart from Electron
// so its rule is tested without launching the app. A quit and a signal
// begin it or join it; the process ends once the core has stopped or the
// bound has passed. Nothing hurries it: one Ctrl+C can be delivered more
// than once, by the terminal and by each launcher passing it on.

/** Longer than a start may wait for a registry, ten seconds
 * (environments-102), and the core's own stop, fifteen
 * (core-service-39), can take one after the other. The source runner's
 * wait (scripts/desktop-runner.mjs, app-shell-26 §6) is longer still. */
export const SHUTDOWN_BOUND_MS = 30_000;

export const SIGNAL_STATUS = { SIGINT: 130, SIGTERM: 143 } as const;

export interface ShutdownEffects {
  /** Stop the core, waiting for one still starting. */
  stop(): Promise<void>;
  /** End the app as a quit does. */
  quit(): void;
  /** End the app with this status. */
  exit(status: number): void;
  boundMs?: number;
}

export class Shutdown {
  private status: number | undefined;
  private started = false;
  private finished = false;

  constructor(private readonly effects: ShutdownEffects) {}

  /** Whether the app is ending: a start this cuts is no failure. */
  get begun(): boolean {
    return this.started;
  }

  /** Whether the core has stopped or the bound has passed, so the app
   * may end. */
  get over(): boolean {
    return this.finished;
  }

  /** Begin the shutdown or join the one under way. The first status
   * given is the one the app exits with; none is a quit. */
  begin(status?: number): void {
    this.status ??= status;
    if (this.finished) this.end();
    if (this.started) return;
    this.started = true;
    const finish = (): void => {
      if (this.finished) return;
      this.finished = true;
      clearTimeout(bound);
      this.end();
    };
    const bound = setTimeout(finish, this.effects.boundMs ?? SHUTDOWN_BOUND_MS);
    // A failed stop has nothing actionable left at the end of the app.
    void this.effects.stop().then(finish, finish);
  }

  private end(): void {
    if (this.status === undefined) this.effects.quit();
    else this.effects.exit(this.status);
  }
}
