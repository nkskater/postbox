/**
 * Entry point of a sandbox pool worker (bundled by `npm run build:sandbox` into worker.generated.ts).
 * Runs one job at a time on this thread; host requests are forwarded to the main thread.
 */
import { parentPort, workerData } from "node:worker_threads";
import { runHandlerInline } from "../mocks/handlers";
import { runScriptInline } from "./sandbox";
import { FLAG_INTERRUPT, type FromWorker, type ToWorker } from "./workers";

const port = parentPort!;
const flags = (workerData as { flags: Int32Array }).flags;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let nextCallId = 0;
let current: { id: number; controller: AbortController } | undefined;

const post = (message: FromWorker) => port.postMessage(message);

port.on("message", (message: ToWorker) => {
  if (message.type === "reply") {
    const call = pending.get(message.callId);
    if (!call) return;
    pending.delete(message.callId);
    if (message.ok) call.resolve(message.value);
    else call.reject(new Error(message.error));
    return;
  }
  if (message.type === "abort") {
    if (current?.id === message.id) current.controller.abort();
    return;
  }
  void run(message.id, message.job);
});

async function run(id: number, job: Extract<ToWorker, { type: "run" }>["job"]) {
  const controller = new AbortController();
  current = { id, controller };
  const call = (method: "sendRequest" | "runRequest", args: unknown[]) =>
    new Promise<never>((resolve, reject) => {
      const callId = ++nextCallId;
      pending.set(callId, { resolve: resolve as (value: unknown) => void, reject });
      post({ type: "call", id, callId, method, args });
    });
  try {
    let result: unknown;
    if (job.kind === "script") {
      const { sendRequest, runRequest, ...options } = job.options;
      result = await runScriptInline(job.code, job.ctx, {
        ...options,
        signal: controller.signal,
        interrupted: () => Atomics.load(flags, FLAG_INTERRUPT) === 1,
        host: {
          sendRequest: sendRequest
            ? (spec, _signal, scopes) => call("sendRequest", [spec, scopes])
            : undefined,
          runRequest: runRequest
            ? (requestId, opts, _signal, scopes) => call("runRequest", [requestId, opts, scopes])
            : undefined,
        },
      });
    } else {
      result = await runHandlerInline(job.code, job.input, job.options);
    }
    post({ type: "done", id, result });
  } catch (error) {
    post({ type: "failed", id, error: (error as Error)?.message ?? String(error) });
  } finally {
    if (current?.id === id) current = undefined;
    for (const [callId, waiting] of pending) {
      pending.delete(callId);
      waiting.reject(new Error("Script finished"));
    }
  }
}
