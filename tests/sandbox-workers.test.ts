import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { runHandler, runHandlerInline, type HandlerInput } from "@/core/mocks/handlers";
import { runCollection } from "@/core/runner/runner";
import { runScript, runScriptInline, type SandboxResponse, type ScriptContext } from "@/core/scripts/sandbox";
import { DEFAULT_RUN_OPTIONS, DEFAULT_SETTINGS, type FolderNode, type RequestNode } from "@/core/types";
import { emptyScopes } from "@/core/variables/resolver";
import { startTestServer, type TestServer } from "./helpers/server";

process.env.DATABASE_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "postbox-workers-")),
  "db.sqlite",
);

const ctx = (partial: Partial<ScriptContext> = {}): ScriptContext => ({
  scopes: emptyScopes(),
  request: { url: "https://example.com/a", method: "GET", headers: [] },
  info: { eventName: "prerequest", iteration: 0, iterationCount: 1, requestName: "r", requestId: "r1" },
  ...partial,
});
const handlerInput: HandlerInput = {
  request: { method: "GET", path: "/slow", query: [], headers: {}, body: "" },
  example: null,
  state: {},
  count: 1,
  session: "s",
  mockId: "m",
  handlerId: "h",
};
const response = (body: string): SandboxResponse => ({
  code: 200,
  status: "OK",
  headers: [],
  body,
  responseTime: 1,
  responseSize: body.length,
});

/** Longest gap between 10 ms interval ticks while `work` runs: how long the event loop was blocked. */
async function longestStall<T>(work: () => Promise<T>): Promise<{ result: T; stall: number }> {
  let last = performance.now();
  let stall = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    stall = Math.max(stall, now - last);
    last = now;
  }, 10);
  try {
    const result = await work();
    stall = Math.max(stall, performance.now() - last);
    return { result, stall };
  } finally {
    clearInterval(timer);
  }
}

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
  // Load the worker bundle and start a worker before measuring.
  expect((await runScript("pm.variables.set('warm', 1)", ctx())).error).toBeUndefined();
});
afterAll(() => server.close());

describe("sandbox worker pool", () => {
  it("keeps the event loop ticking while a CPU-bound script runs to its time limit", async () => {
    const { result, stall } = await longestStall(() =>
      runScript("while (true) {}", ctx(), { limits: { timeoutMs: 1000 } }),
    );
    expect(result.error).toBe("Script exceeded the time limit of 1000 ms");
    expect(stall).toBeLessThan(100);

    // The same script on the calling thread blocks it for the whole limit, so the measurement is meaningful.
    const inline = await longestStall(() =>
      runScriptInline("while (true) {}", ctx(), { limits: { timeoutMs: 300 } }),
    );
    expect(inline.stall).toBeGreaterThan(250);
  });

  it("keeps the event loop ticking while a long computation finishes", async () => {
    const { result, stall } = await longestStall(() =>
      runScript("var s = 0; for (var i = 0; i < 1e7; i++) s += i; pm.variables.set('sum', s);", ctx()),
    );
    expect(result.error).toBeUndefined();
    expect(result.scopes.local.sum).toBe("49999995000000");
    expect(stall).toBeLessThan(100);
  });

  it("reports the time and memory limits with the same messages as the in-process sandbox", async () => {
    const spin = "while (true) {}";
    const grow = "var a = []; while (true) a.push(new Array(100000).fill(1));";
    const limits = { timeoutMs: 200, memoryBytes: 8 * 1024 * 1024 };
    for (const code of [spin, grow]) {
      const [worker, inline] = await Promise.all([
        runScript(code, ctx(), { limits }),
        runScriptInline(code, ctx(), { limits }),
      ]);
      expect(worker.error).toBeDefined();
      expect(worker.error).toBe(inline.error);
    }
    expect((await runScript(grow, ctx(), { limits })).error).toBe("Script exceeded the memory limit of 8 MB");
  });

  it("bridges pm.sendRequest, dynamic variables, vault access and console redaction to the main thread", async () => {
    const seen: string[] = [];
    const result = await runScript(
      `
      const res = await pm.sendRequest("https://example.com/item");
      pm.environment.set("item", res.json().id);
      pm.environment.set("guid", pm.variables.replaceIn("{{$guid}}"));
      pm.vault.set("token", "rotated");
      console.log("secret is", "s3cret");
      pm.test("sent", () => pm.expect(res.code).to.equal(200));
      `,
      ctx({
        scopes: { ...emptyScopes(), vault: { token: "old", other: "hidden" }, vaultScripts: ["token"] },
      }),
      {
        secrets: ["s3cret"],
        host: {
          sendRequest: async (spec) => {
            seen.push(spec.url);
            return response('{"id":42}');
          },
        },
      },
    );
    expect(result.error).toBeUndefined();
    expect(seen).toEqual(["https://example.com/item"]);
    expect(result.scopes.environment.item).toBe("42");
    expect(String(result.scopes.environment.guid)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(result.vaultChanges).toEqual({ token: "rotated" });
    expect(result.scopes.vault).toEqual({ token: "rotated", other: "hidden" });
    expect(result.tests).toMatchObject([{ name: "sent", passed: true }]);
    expect(result.logs[0].message).not.toContain("s3cret");
  });

  it("runs nested requests' scripts even when every worker is busy", async () => {
    const previous = process.env.SCRIPT_WORKERS;
    process.env.SCRIPT_WORKERS = "1";
    try {
      const host = {
        runRequest: async () => {
          const child = await runScript("pm.environment.set('child', 'ran')", ctx());
          return { response: response("{}"), scopes: child.scopes };
        },
      };
      const parents = await Promise.all(
        [1, 2].map(() =>
          runScript(
            "const r = await pm.execution.runRequest('child'); pm.environment.set('done', true);",
            ctx(),
            { host },
          ),
        ),
      );
      for (const parent of parents) {
        expect(parent.error).toBeUndefined();
        expect(parent.scopes.environment.done).toBe("true");
      }
    } finally {
      if (previous === undefined) delete process.env.SCRIPT_WORKERS;
      else process.env.SCRIPT_WORKERS = previous;
    }
  });

  it("cancels a busy script promptly and the pool keeps working afterwards", async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    const started = performance.now();
    const { result, stall } = await longestStall(() =>
      runScript("while (true) {}", ctx(), { signal: controller.signal, limits: { timeoutMs: 10_000 } }),
    );
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result.error).toBeDefined();
    expect(stall).toBeLessThan(100);
    expect((await runScript("pm.variables.set('after', 1)", ctx())).scopes.local.after).toBe("1");
  });

  it("answers /api/health promptly while a collection whose scripts spin is running", async () => {
    const spin = (name: string): RequestNode => ({
      kind: "request",
      id: name,
      name,
      method: "GET",
      url: `${server.url}/echo`,
      params: [],
      headers: [],
      body: { mode: "none" },
      auth: { type: "inherit" },
      preRequestScript: "while (true) {}",
      testScript: "",
      settings: { ...DEFAULT_SETTINGS },
    });
    const root: FolderNode = {
      kind: "folder",
      id: "root",
      name: "Spinning",
      auth: { type: "none" },
      headers: [],
      preRequestScript: "",
      testScript: "",
      children: [spin("a"), spin("b"), spin("c")],
    };
    const run = runCollection({
      root,
      scopes: emptyScopes(),
      options: DEFAULT_RUN_OPTIONS,
      scriptLimits: { timeoutMs: 1000 },
    });
    // Two concurrent probes, due 200 ms into the run (mid-script): measured from when they were due,
    // so a blocked event loop that delays the probes themselves counts against them. A blocked loop
    // would make them about 800 ms late; the 250 ms bound leaves room for slow CI runners.
    const due = performance.now() + 200;
    const probe = () =>
      new Promise<{ status: number; late: number }>((resolve) =>
        setTimeout(() => resolve({ status: health().status, late: performance.now() - due }), 200),
      );
    const checks = await Promise.all([probe(), probe()]);
    for (const check of checks) {
      expect(check.status).toBe(200);
      expect(check.late).toBeLessThan(250);
    }
    const { summary } = await run;
    expect(summary.totalRequests).toBe(3);
  });

  it("runs mock handlers on a worker with the same time limit message", async () => {
    const { result, stall } = await longestStall(() =>
      runHandler("while (true) {}", handlerInput, { timeoutMs: 500 }),
    );
    expect(result).toMatchObject({ ok: false, error: "The handler ran longer than 500 ms" });
    expect(stall).toBeLessThan(100);
    const inline = await runHandlerInline("while (true) {}", handlerInput, { timeoutMs: 100 });
    expect(inline).toMatchObject({ ok: false, error: "The handler ran longer than 100 ms" });
    expect(await runHandler("return { status: 201, json: { ok: true } };", handlerInput)).toMatchObject({
      ok: true,
      result: { status: 201, json: { ok: true } },
    });
  });
});
