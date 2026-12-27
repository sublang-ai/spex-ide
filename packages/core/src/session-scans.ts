// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Which sessions the core reads again, and when (core-service-158). A
// clone's `sessions/` holds the sessions another host writes
// (core-service-60) beside the ones this core runs, and its watch reports
// every file of both. A file of a session this core holds is the core's
// own write and reads nothing; a file naming another session reads that
// session alone; anything else reads them all. One read runs at a time
// and at most one waits behind it: a change while one waits joins it at
// once, and changes still on their short wait join it as it starts, so a
// read slower than the changes arriving leaves no backlog.

/** The sessions one read covers: each one named, or every session of
 * every clone. */
export interface SessionScan {
  all: boolean;
  ids: ReadonlySet<string>;
}

export interface SessionScansOptions {
  /** Whether this core holds the session, so the files changing under
   * its name are its own writes. */
  holds: (sessionId: string) => boolean;
  /** Read these sessions again and publish what changed. */
  scan: (scan: SessionScan) => Promise<void>;
  /** Take one initial reading between scans, until none remain. */
  initial?: () => Promise<void> | undefined;
  /** How long a change waits for others to join it; later changes never
   * postpone the read past it. */
  delayMs?: number;
}

/** The files that are a session's own, by the session they name: its
 * root, replay and blob folders, provider hints, and its lease (DR-254). */
const SESSION_FILE = /^(?:([0-9a-f-]{36})\.(?:json|replay|blobs|hints\.json)|\.([0-9a-f-]{36})\.lock)$/;

/** What a changed file asks to be read: one session, every session, or
 * nothing — a Spex sidecar, a temporary file, a retired lease. */
function named(filename: string): { id: string } | "all" | undefined {
  if (filename.endsWith(".spex.json")) return undefined;
  const match = SESSION_FILE.exec(filename);
  if (match) return { id: match[1] ?? match[2] };
  // A root under a name no session has is read as before: with
  // everything.
  return filename.endsWith(".json") ? "all" : undefined;
}

interface Waiting {
  all: boolean;
  ids: Set<string>;
  /** What each caller asked to run before the read, with how to tell it
   * the read is done. */
  callers: { before?: () => Promise<void>; resolve: () => void; reject: (error: unknown) => void }[];
}

export class SessionScans {
  /** The changes reported on their short wait, which no read holds yet. */
  private noted: { all: boolean; ids: Set<string> } = { all: false, ids: new Set() };
  private timer?: NodeJS.Timeout;
  /** Who waits for the noted changes to be handed to a read. */
  private handedOver: (() => void)[] = [];
  private waiting?: Waiting;
  private running?: Promise<void>;
  private stopped = false;

  constructor(private readonly options: SessionScansOptions) {}

  start(): void { this.running ??= this.drain(); }

  /** A file changed in a clone's `sessions/`: the one named, where the
   * platform names one. */
  changed(filename: string | null): void {
    if (this.stopped) return;
    const what = filename === null ? "all" : named(filename);
    if (what === undefined) return;
    if (what !== "all" && this.options.holds(what.id)) return;
    // A read already waits behind the one running: the change is read
    // with it, which starts no sooner for any wait of its own.
    const into = this.waiting ?? this.noted;
    if (what === "all") into.all = true;
    else into.ids.add(what.id);
    if (this.waiting) return;
    // The wait is bounded even while a writer keeps writing: later
    // changes join this read instead of postponing it.
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.enqueue(this.handOver()).catch(() => {});
    }, this.options.delayMs ?? 150);
  }

  /** Read every session of every clone, `before` run first: done once a
   * read begun after this call has finished, failed where `before` or
   * that read failed. */
  all(before?: () => Promise<void>): Promise<void> {
    return this.enqueue({ all: true, ids: new Set() }, before);
  }

  /** Every change noted so far has been read, and every read asked for
   * has finished. */
  async settled(): Promise<void> {
    for (;;) {
      if (this.timer) await new Promise<void>((resolve) => { this.handedOver.push(resolve); });
      else if (this.running) await this.running;
      else return;
    }
  }

  /** No change is noted from now on; a read in flight finishes. */
  stop(): void {
    this.stopped = true;
    this.handOver();
  }

  /** The changes on their short wait, taken off it. */
  private handOver(): { all: boolean; ids: Set<string> } {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const noted = this.noted;
    this.noted = { all: false, ids: new Set() };
    for (const resolve of this.handedOver.splice(0)) resolve();
    return noted;
  }

  private enqueue(scan: SessionScan, before?: () => Promise<void>): Promise<void> {
    const waiting = this.waiting ??= { all: false, ids: new Set(), callers: [] };
    waiting.all ||= scan.all;
    for (const id of scan.ids) waiting.ids.add(id);
    const done = new Promise<void>((resolve, reject) => { waiting.callers.push({ before, resolve, reject }); });
    this.start();
    return done;
  }

  private async drain(): Promise<void> {
    // The caller's own turn ends first, so `running` stands before the
    // first read starts and a second caller joins it.
    await Promise.resolve();
    let scanned = false;
    try {
      for (;;) {
        const waiting = this.waiting;
        // Alternate when both have work. A busy writer may have queued
        // the next scan before its previous one even finished.
        const reading = (!waiting || scanned) && !this.stopped && this.options.initial?.();
        if (reading) {
          scanned = false;
          await reading;
          // A change already noted gets the next slot, even if its
          // coalescing timer has not expired yet.
          if (this.timer) void this.enqueue(this.handOver()).catch(() => {});
          continue;
        }
        if (!waiting) break;
        scanned = true;
        this.waiting = undefined;
        // Changes still on their short wait are read now, with this read.
        const noted = this.handOver();
        waiting.all ||= noted.all;
        for (const id of noted.ids) waiting.ids.add(id);
        const failed = new Map<object, unknown>();
        for (const caller of waiting.callers) {
          try { await caller.before?.(); }
          catch (error) { failed.set(caller, error); }
        }
        let fault: { error: unknown } | undefined;
        try { await this.options.scan({ all: waiting.all, ids: waiting.all ? new Set() : waiting.ids }); }
        catch (error) { fault = { error }; }
        for (const caller of waiting.callers) {
          if (failed.has(caller)) caller.reject(failed.get(caller));
          else if (fault) caller.reject(fault.error);
          else caller.resolve();
        }
      }
    } finally {
      this.running = undefined;
    }
  }
}

/** One inventory of the roots still to be read. A caller promotes its
 * dependency and joins the same reading as every other caller. */
export class SessionReadings {
  private readonly sessions = new Map<string, string[]>();
  private readonly projects = new Map<string, Set<string>>();
  private readonly requested = new Set<string>();
  private readonly requestedProjects = new Set<string>();
  private nextAfterRetry?: string;
  private cancelled?: Error;
  private readonly waits = new Map<string, { done: Promise<void>; release(): void }>();

  add(projectId: string, id: string): void {
    // Read one copy, but every clone holding it depends on the result.
    // Overlapping removals can rediscover the same surviving copy.
    let project = this.projects.get(projectId);
    if (project?.has(id)) return;
    const keys = this.sessions.get(id);
    if (keys) keys.push(projectId);
    else this.sessions.set(id, [projectId]);
    if (!project) this.projects.set(projectId, project = new Set());
    project.add(id);
  }

  projectIds(): string[] { return [...this.projects.keys()]; }
  hasProject(key: string): boolean { return this.projects.has(key); }
  inProject(key: string): Iterable<string> { return this.projects.get(key) ?? []; }
  has(id: string): boolean { return this.sessions.has(id); }

  prioritize(id: string): void {
    if (this.has(id)) this.requested.add(id);
  }

  next(): { id: string; keys: readonly string[] } | undefined {
    const project = this.requestedProjects.values().next().value;
    const id = this.nextAfterRetry ?? this.requested.values().next().value ??
      (project && this.projects.get(project)?.values().next().value) ?? this.sessions.keys().next().value;
    return id ? { id, keys: this.sessions.get(id)! } : undefined;
  }

  /** Give another root one turn before retrying even a requested
   * session. Repeated replacements rotate behind all its neighbours. */
  retry(id: string): void {
    const keys = this.sessions.get(id)!;
    this.sessions.delete(id);
    this.sessions.set(id, keys);
    this.nextAfterRetry = this.sessions.keys().next().value;
  }

  private async wait(id: string): Promise<void> {
    if (this.cancelled) throw this.cancelled;
    let reading = this.waits.get(id);
    if (!reading) {
      let release!: () => void;
      const done = new Promise<void>((resolve) => { release = resolve; });
      this.waits.set(id, reading = { done, release });
    }
    await reading.done;
    if (this.cancelled) throw this.cancelled;
  }

  waitForSession(id: string): Promise<void> {
    if (!this.has(id)) return Promise.resolve();
    this.prioritize(id);
    return this.wait(id);
  }

  waitForProject(key: string): Promise<void> {
    if (!this.projects.has(key)) return Promise.resolve();
    this.requestedProjects.add(key);
    return this.wait(key);
  }

  private release(id: string): void {
    this.waits.get(id)?.release();
    this.waits.delete(id);
  }

  /** Return the clones whose last outstanding reading just finished. */
  finish(id: string): string[] {
    const keys = this.sessions.get(id)!;
    this.nextAfterRetry = undefined;
    this.requested.delete(id);
    this.sessions.delete(id);
    this.release(id);
    const ready: string[] = [];
    for (const key of keys) {
      const project = this.projects.get(key)!;
      project.delete(id);
      if (project.size) continue;
      this.requestedProjects.delete(key);
      this.projects.delete(key);
      this.release(key);
      ready.push(key);
    }
    return ready;
  }

  stop(reason = new Error("Session reading stopped")): void {
    this.cancelled ??= reason;
    for (const id of this.waits.keys()) this.release(id);
  }
}
