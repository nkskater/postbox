/**
 * Worker-thread pool for sandboxed guest code (request scripts and mock handlers).
 *
 * QuickJS runs synchronously, so guest code that computes blocks whichever thread runs it. Running it on
 * workers keeps the server's event loop free. The main thread keeps everything with side effects: host
 * requests (`pm.sendRequest`, `pm.execution.runRequest`) are bridged back here, so network policy,
 * redaction and persistence stay exactly where they were. A wall-clock backstop terminates a worker that
 * does not finish, and a shared flag interrupts busy guest code on cancellation.
 *
 * `SCRIPT_WORKERS=0` runs everything on the calling thread instead; a positive value sets the pool size.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MessageChannel, Worker, type MessagePort } from "node:worker_threads";
import type { HandlerInput } from "../mocks/handlers";
import { generateDynamic } from "../variables/dynamic";
import type { VariableScopes } from "../variables/resolver";
import type { ScriptContext, ScriptHost, ScriptLimits, SendRequestSpec } from "./sandbox";

export type WorkerJob =
  | {
      kind: "script";
      code: string;
      ctx: ScriptContext;
      options: {
        limits: ScriptLimits;
        secrets?: string[];
        source?: string;
        sendRequest: boolean;
        runRequest: boolean;
      };
    }
  | { kind: "mock-handler"; code: string; input: HandlerInput; options: { timeoutMs?: number } };

export type WorkerOutcome<T> =
  | { status: "done"; result: T }
  | { status: "timeout" }
  | { status: "cancelled" }
  | { status: "crashed"; message: string };

/** Messages exchanged with a worker. */
export type ToWorker =
  | { type: "run"; id: number; job: WorkerJob }
  | { type: "abort"; id: number }
  | { type: "reply"; callId: number; ok: true; value: unknown }
  | { type: "reply"; callId: number; ok: false; error: string };
export type FromWorker =
  | { type: "call"; id: number; callId: number; method: "sendRequest" | "runRequest"; args: unknown[] }
  | { type: "done"; id: number; result: unknown }
  | { type: "failed"; id: number; error: string };

/** Shared flags: [0] interrupts the running job, [1] signals a synchronous host reply. */
export const FLAG_INTERRUPT = 0;
export const FLAG_SYNC_REPLY = 1;
const IDLE_MS = 60_000;
const CANCEL_GRACE_MS = 2000;

interface Slot {
  worker: Worker;
  flags: Int32Array;
  sync: MessagePort;
  idleTimer?: ReturnType<typeof setTimeout>;
  /** Set while a job runs; receives the worker's messages and its exit. */
  task?: { onMessage: (message: FromWorker) => void; onExit: (message: string) => void };
}

type Mode = "auto" | "inline" | "workers";
let mode: Mode = process.env.SCRIPT_WORKERS?.trim() === "0" ? "inline" : "auto";
let sourcePromise: Promise<string> | undefined;
let quickjsEntry: string | null | undefined;
const idle: Slot[] = [];
let active = 0;
const waiting: ((slot: Slot | null) => void)[] = [];
/** Marks host calls made on behalf of a running job; jobs they start never wait for a free worker. */
const hostCall = new AsyncLocalStorage<true>();
let nextJobId = 0;

/** Choose where guest code runs: "workers" requires the pool, "inline" disables it, "auto" uses it when available. */
export function setScriptExecution(next: Mode): void {
  mode = next;
}

function poolSize(): number {
  const configured = Number(process.env.SCRIPT_WORKERS);
  if (Number.isSafeInteger(configured) && configured > 0) return Math.min(configured, 32);
  return Math.min(4, Math.max(2, availableParallelism()));
}

/**
 * The worker imports QuickJS by file URL: eval'd workers resolve bare names from the cwd otherwise. This is
 * the package's ES module entry, the build the server itself loads and the one standalone output keeps.
 */
function resolveQuickJS(): string | null {
  if (quickjsEntry !== undefined) return quickjsEntry;
  quickjsEntry = null;
  // The standalone server runs from its own directory; launchers may start it from next to server.js.
  for (const directory of [process.cwd(), process.argv[1] ? path.dirname(process.argv[1]) : ""]) {
    if (!directory) continue;
    try {
      const manifest = createRequire(path.join(directory, "package.json")).resolve(
        "quickjs-emscripten/package.json",
      );
      const { exports } = JSON.parse(readFileSync(manifest, "utf8")) as {
        exports?: { ".": { import?: string } };
      };
      const entry = path.join(path.dirname(manifest), exports?.["."]?.import ?? "dist/index.mjs");
      if (!existsSync(entry)) continue;
      quickjsEntry = pathToFileURL(entry).href;
      break;
    } catch {
      // try the next location
    }
  }
  return quickjsEntry;
}

async function workerSource(): Promise<string> {
  sourcePromise ??= import("./worker.generated").then((m) => m.WORKER_SOURCE).catch(() => "");
  return sourcePromise;
}

function createSlot(source: string, quickjs: string): Slot {
  const flags = new Int32Array(new SharedArrayBuffer(8));
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(source, {
    eval: true,
    name: "postbox-sandbox",
    workerData: { quickjs, flags, sync: port2 },
    transferList: [port2],
  });
  const slot: Slot = { worker, flags, sync: port1 };
  // Synchronous host functions (dynamic variables need Faker, which stays on this thread).
  port1.on("message", (name: unknown) => {
    port1.postMessage(typeof name === "string" ? (generateDynamic(name) ?? null) : null);
    Atomics.store(flags, FLAG_SYNC_REPLY, 1);
    Atomics.notify(flags, FLAG_SYNC_REPLY);
  });
  port1.unref();
  worker.on("message", (message: FromWorker) => slot.task?.onMessage(message));
  const exited = (message: string) => {
    discard(slot);
    slot.task?.onExit(message);
  };
  worker.on("error", (error) => exited(error?.message || "the sandbox worker failed"));
  worker.on("exit", (code) => exited(`the sandbox worker stopped (exit code ${code})`));
  return slot;
}

function discard(slot: Slot) {
  if (slot.idleTimer) clearTimeout(slot.idleTimer);
  const index = idle.indexOf(slot);
  if (index >= 0) idle.splice(index, 1);
  slot.sync.close();
  void slot.worker.terminate();
}

async function acquire(source: string, quickjs: string, nested: boolean): Promise<Slot> {
  const ready = idle.pop();
  if (ready) {
    if (ready.idleTimer) clearTimeout(ready.idleTimer);
    active++;
    return ready;
  }
  // A job started by a host call of a running job may not wait: its parent holds a worker.
  if (nested || active < poolSize()) {
    active++;
    return createSlot(source, quickjs);
  }
  // release() counts the job as active before handing over a worker (or null if it had to be discarded).
  const slot = await new Promise<Slot | null>((resolve) => waiting.push(resolve));
  return slot ?? createSlot(source, quickjs);
}

function release(slot: Slot | null) {
  active--;
  const next = waiting.shift();
  if (next) {
    // Hand the worker (or, if it was discarded, a fresh one) straight to the next waiting job.
    active++;
    next(slot);
    return;
  }
  if (!slot) return;
  if (active + idle.length >= poolSize()) {
    discard(slot);
    return;
  }
  slot.worker.unref();
  slot.idleTimer = setTimeout(() => discard(slot), IDLE_MS);
  slot.idleTimer.unref();
  idle.push(slot);
}

/**
 * Run a job on a pool worker. Returns undefined when workers are off or unavailable, in which case the
 * caller runs the job on its own thread.
 */
export async function runInWorker<T>(
  job: WorkerJob,
  options: { host?: ScriptHost; signal?: AbortSignal; hardLimitMs: number },
): Promise<WorkerOutcome<T> | undefined> {
  if (mode === "inline") return undefined;
  const source = await workerSource();
  const quickjs = resolveQuickJS();
  if (!source || !quickjs) {
    if (mode === "workers") return { status: "crashed", message: "the sandbox worker is not available" };
    mode = "inline";
    console.warn(
      `Script worker pool unavailable (${source ? "QuickJS not found" : "worker bundle missing"}); scripts run on the server thread.`,
    );
    return undefined;
  }
  const slot = await acquire(source, quickjs, hostCall.getStore() === true);
  slot.worker.ref();
  const id = ++nextJobId;
  const controller = new AbortController();
  const { host, signal } = options;
  let reusable = true;

  const outcome = await new Promise<WorkerOutcome<T>>((resolve) => {
    let settled = false;
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: WorkerOutcome<T>, keepWorker: boolean) => {
      if (settled) return;
      settled = true;
      reusable = keepWorker;
      clearTimeout(hardTimer);
      if (cancelTimer) clearTimeout(cancelTimer);
      signal?.removeEventListener("abort", onAbort);
      slot.task = undefined;
      resolve(value);
    };
    const hardTimer = setTimeout(() => {
      discard(slot);
      finish({ status: "timeout" }, false);
    }, options.hardLimitMs);
    const onAbort = () => {
      Atomics.store(slot.flags, FLAG_INTERRUPT, 1);
      slot.worker.postMessage({ type: "abort", id } satisfies ToWorker);
      cancelTimer = setTimeout(() => {
        discard(slot);
        finish({ status: "cancelled" }, false);
      }, CANCEL_GRACE_MS);
    };
    const reply = (message: ToWorker) => {
      if (!settled) slot.worker.postMessage(message);
    };
    slot.task = {
      onExit: (message) => finish({ status: "crashed", message }, false),
      onMessage: (message) => {
        if (message.id !== id) return;
        if (message.type === "done") finish({ status: "done", result: message.result as T }, true);
        else if (message.type === "failed") finish({ status: "crashed", message: message.error }, true);
        else if (message.type === "call") {
          const { callId, method, args } = message;
          hostCall
            .run(true, async () => {
              if (method === "sendRequest" && host?.sendRequest) {
                const [spec, scopes] = args as [SendRequestSpec, VariableScopes];
                return host.sendRequest(spec, controller.signal, scopes);
              }
              if (method === "runRequest" && host?.runRequest) {
                const [requestId, opts, scopes] = args as [
                  string,
                  { variables?: Record<string, unknown> },
                  VariableScopes,
                ];
                return host.runRequest(requestId, opts, controller.signal, scopes);
              }
              throw new Error(`${method} is not available here`);
            })
            .then(
              (value) => reply({ type: "reply", callId, ok: true, value }),
              (error: unknown) =>
                reply({
                  type: "reply",
                  callId,
                  ok: false,
                  error: error instanceof Error ? error.message : String(error),
                }),
            );
        }
      },
    };
    Atomics.store(slot.flags, FLAG_INTERRUPT, 0);
    try {
      slot.worker.postMessage({ type: "run", id, job } satisfies ToWorker);
    } catch (error) {
      finish({ status: "crashed", message: (error as Error).message }, true);
      return;
    }
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });

  controller.abort();
  if (!reusable) discard(slot);
  release(reusable ? slot : null);
  return outcome;
}
