// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { parentPort, Worker, workerData } from "node:worker_threads";
import { createSessionStore, type SharedSessionStore } from "@sublang/playbook/session-store";

type Options = Parameters<typeof createSessionStore>[0];
type Method = "readManifest" | "validate" | "exportBundle";
type Request = { id: number; options: Options; method: Method; args: Parameters<SharedSessionStore["validate"]> };
type Reply = { id: number } & (
  | { value: unknown }
  | { error: Error; details: object[] }
);

// Structured clone preserves Error.cause but drops custom fields, including
// the storageVersion that Playbook attaches to a nested refusal.
function* causes(error: Error) {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) yield cause;
}

if (parentPort && workerData === "session-reader") {
  const port = parentPort;
  port.on("message", async ({ id, options, method, args }: Request) => {
    let value: unknown;
    try {
      const store = createSessionStore(options);
      value = method === "validate" ? await store.validate(...args) : await store[method](args[0]);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      const details = Array.from(causes(error), (item) => ({ ...item, name: item.name }));
      port.postMessage({ id, error, details });
      return;
    }
    port.postMessage({ id, value });
  });
}

/** One lazy worker for a core's unleased reads across all clones. Leases
 * and their operations stay with the original Playbook store. */
export class SessionReader {
  private worker?: Worker;
  private closing?: Promise<void>;
  private nextId = 0;
  private readonly pending = new Map<number, (reply?: Reply) => void>();

  get closed(): boolean { return this.closing !== undefined; }

  store(options: Options): SharedSessionStore {
    const direct = createSessionStore(options);
    return {
      ...direct,
      readManifest: (...args) => this.read(options, "readManifest", args, () => direct.readManifest(...args)),
      validate: (...args) => this.read(options, "validate", args, () => direct.validate(...args)),
      exportBundle: async (...args) => {
        const bundle = await this.read(options, "exportBundle", args, () => direct.exportBundle(...args));
        // Node clones Buffers as Uint8Arrays. Restore the two byte views.
        const buffer = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        return { ...bundle, manifest: buffer(bundle.manifest), replay: buffer(bundle.replay) };
      },
    };
  }

  private createWorker(): Worker {
    return new Worker(new URL(import.meta.url), { workerData: "session-reader" });
  }

  private start(): Worker {
    const worker = this.createWorker();
    worker.on("message", (reply: Reply) => {
      const finish = this.pending.get(reply.id);
      this.pending.delete(reply.id);
      if (!this.pending.size) worker.unref();
      finish?.(reply);
    });
    // An uncaught error terminates the worker. Handle both that failure
    // and an unexpected clean exit once, after its final messages.
    worker.on("error", () => {});
    worker.on("messageerror", () => { void worker.terminate(); });
    worker.on("exit", () => {
      this.worker = undefined;
      this.release();
    });
    worker.unref();
    return worker;
  }

  private release(): void {
    for (const finish of this.pending.values()) finish();
    this.pending.clear();
  }

  private async read<T>(options: Options, method: Method, args: Request["args"], direct: () => Promise<T>): Promise<T> {
    if (this.closing) throw new Error("Session reader closed");
    const id = ++this.nextId;
    const reply = await new Promise<Reply | undefined>((resolve) => {
      try {
        const worker = this.worker ??= this.start();
        worker.postMessage({ id, options, method, args } satisfies Request);
        worker.ref();
        this.pending.set(id, resolve);
      } catch {
        resolve(undefined);
      }
    });
    if (this.closing) throw new Error("Session reader closed");
    if (!reply) return direct();
    if ("error" in reply) {
      let index = 0;
      for (const cause of causes(reply.error)) Object.assign(cause, reply.details[index++]);
      throw reply.error;
    }
    return reply.value as T;
  }

  close(): Promise<void> {
    this.closing ??= this.worker ? this.worker.terminate().then(() => {}) : Promise.resolve();
    this.release();
    return this.closing;
  }
}
