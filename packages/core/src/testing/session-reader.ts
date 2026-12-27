// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import type { TestContext } from "node:test";
import { MessageChannel, parentPort, Worker, workerData } from "node:worker_threads";
import { SessionReader } from "../session-reader.js";

// The real reader's listener above starts Playbook's validation. Hold
// its thread at the first await, before any result can reach the core.
if (parentPort && workerData === "session-reader") {
  parentPort.on("message", ({ held, notice }) => {
    if (!held) return;
    notice.postMessage(true);
    notice.close();
    Atomics.wait(held, 0, 0, 60_000);
  });
}

/** Hold just the first matching validation, even if the worker is lost. */
export function holdValidation(t: TestContext, sessionId: string, matches = (_sessionsDir: string) => true) {
  const held = new Int32Array(new SharedArrayBuffer(4));
  const release = () => {
    Atomics.store(held, 0, 1);
    Atomics.notify(held, 0);
  };
  t.after(release);
  let arrive!: (worker: Worker) => void;
  const reached = new Promise<Worker>((resolve) => { arrive = resolve; });
  let sent = false;
  const prototype = SessionReader.prototype as unknown as { createWorker(): Worker };
  t.mock.method(prototype, "createWorker", () => {
    const worker = new Worker(new URL(import.meta.url), { workerData: "session-reader" });
    const post = worker.postMessage.bind(worker);
    worker.postMessage = (request, transfers) => {
      if (sent || request.method !== "validate" || request.args[0] !== sessionId || !matches(request.options.sessionsDir)) {
        return post(request, transfers);
      }
      sent = true;
      const { port1, port2 } = new MessageChannel();
      port1.once("message", () => arrive(worker));
      post({ ...request, held, notice: port2 }, [port2]);
    };
    return worker;
  });
  return { reached, release };
}

/** Pause a single validation, leaving the worker available for other
 * sessions. Holding the completed result simulates a stale reply in flight. */
export function pauseValidation(t: Pick<TestContext, "mock"> & { after(release: () => void): void },
  sessionId: string, when: "before" | "after") {
  let arrive!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((resolve) => { arrive = resolve; });
  const wait = new Promise<void>((resolve) => { release = resolve; });
  t.after(release);
  let paused = false;
  const store = SessionReader.prototype.store;
  t.mock.method(SessionReader.prototype, "store", function (this: SessionReader, options: Parameters<typeof store>[0]) {
    const shared = store.call(this, options);
    const validate: typeof shared.validate = async (...args) => {
      if (paused || args[0] !== sessionId) return shared.validate(...args);
      paused = true;
      if (when === "after") {
        const result = await shared.validate(...args);
        arrive();
        await wait;
        return result;
      }
      arrive();
      await wait;
      return shared.validate(...args);
    };
    return { ...shared, validate };
  });
  return { reached, release };
}
