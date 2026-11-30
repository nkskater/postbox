/**
 * Stand-in for `../variables/dynamic` inside sandbox pool workers: values come from the main thread,
 * which owns the Faker instance, through a blocking call so the guest's synchronous API is unchanged.
 */
import { receiveMessageOnPort, workerData, type MessagePort } from "node:worker_threads";
import { FLAG_SYNC_REPLY } from "./workers";

export { isDynamicVariable } from "../variables/dynamic-catalog";

export function generateDynamic(name: string): string | undefined {
  const { flags, sync } = workerData as { flags: Int32Array; sync: MessagePort };
  while (receiveMessageOnPort(sync)); // drop a reply that arrived after an earlier call timed out
  Atomics.store(flags, FLAG_SYNC_REPLY, 0);
  sync.postMessage(name);
  if (Atomics.wait(flags, FLAG_SYNC_REPLY, 0, 5000) === "timed-out") return undefined;
  const value = receiveMessageOnPort(sync)?.message;
  return typeof value === "string" ? value : undefined;
}
