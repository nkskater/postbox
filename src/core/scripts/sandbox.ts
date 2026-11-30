import type { ModuleSnapshot } from "../packages/model";
import type { Visualization } from "../visualizer/model";
/**
 * Script sandbox: runs pre-request / test scripts inside a fresh QuickJS (WASM)
 * runtime with memory, stack and wall-clock limits. The guest has no access to
 * Node APIs; it can only call the host functions defined below.
 */
import { randomBytes } from "node:crypto";
import {
  getQuickJS,
  type QuickJSContext,
  type QuickJSDeferredPromise,
  type QuickJSHandle,
  type VmCallResult,
} from "quickjs-emscripten";
import type { AuthConfig, ConsoleEntry, CookieInfo, TestResult } from "../types";
import type { VariableScopes } from "../variables/resolver";
import { redactSecrets } from "../variables/resolver";
import { generateDynamic } from "../variables/dynamic";
import { CONSOLE_LEVELS, describeIssues, sandboxStateSchema, sendRequestSpecSchema } from "../schemas";
import { BOOTSTRAP_SOURCE } from "./bootstrap";
import { LIBRARY_LOADER_SOURCE } from "./library-loader";
import { runInWorker } from "./workers";

// One shared host chunk; only requested units cross into each fresh guest runtime.
let librariesSource: Promise<typeof import("./libraries.generated")> | undefined;
const loadLibraries = () => (librariesSource ??= import("./libraries.generated"));

export type ScriptEvent = "prerequest" | "test";

export interface SandboxHeader {
  key: string;
  value: string;
  disabled?: boolean;
}

/** Request as seen by scripts (Postman's shape, simplified). */
export interface SandboxRequest {
  id?: string;
  name?: string;
  url: string;
  method: string;
  headers: SandboxHeader[];
  body?: Record<string, unknown> | null;
  auth?: unknown;
}

export interface SandboxResponse {
  code: number;
  status: string;
  headers: SandboxHeader[];
  body: string;
  bodyBase64?: string;
  responseTime: number;
  responseSize: number;
  cookies?: CookieInfo[];
}

export interface ScriptInfo {
  eventName: ScriptEvent;
  iteration: number;
  iterationCount: number;
  requestName: string;
  requestId: string;
  location?: string[];
  locationCurrent?: string;
}

export interface ScriptContext {
  scriptModules?: ModuleSnapshot;
  visualization?: Visualization | null;
  scopes: VariableScopes;
  request: SandboxRequest;
  response?: SandboxResponse;
  info: ScriptInfo;
  cookies?: CookieInfo[];
  variableOverrides?: Record<string, string>;
}

/** Request object passed to pm.sendRequest (Postman request-definition shape). */
export interface SendRequestSpec {
  url: string;
  method: string;
  header: SandboxHeader[];
  auth?: AuthConfig;
  body: {
    mode?: string;
    raw?: string;
    urlencoded?: SandboxHeader[];
    formdata?: SandboxHeader[];
    graphql?: unknown;
  } | null;
}

export interface ScriptHost {
  sendRequest?: (
    spec: SendRequestSpec,
    signal?: AbortSignal,
    scopes?: VariableScopes,
  ) => Promise<SandboxResponse>;
  runRequest?: (
    requestId: string,
    options: { variables?: Record<string, unknown> },
    signal?: AbortSignal,
    scopes?: VariableScopes,
  ) => Promise<
    SandboxResponse | null | { response: SandboxResponse | null; scopes: VariableScopes; error?: string }
  >;
}

export interface ScriptLimits {
  timeoutMs: number;
  memoryBytes: number;
  maxHostRequests: number;
  maxTimers: number;
}

export const DEFAULT_LIMITS: ScriptLimits = {
  timeoutMs: Number(process.env.SCRIPT_TIMEOUT_MS) || 5000,
  memoryBytes: (Number(process.env.SCRIPT_MEMORY_MB) || 32) * 1024 * 1024,
  maxHostRequests: 100,
  maxTimers: 1000,
};

export interface ScriptResult {
  visualization?: Visualization | null;
  visualizationSet?: boolean;
  scopes: VariableScopes;
  request: SandboxRequest;
  tests: TestResult[];
  logs: ConsoleEntry[];
  error?: string;
  /** undefined = not set, null = stop the run, string = jump to request with that name */
  nextRequest?: string | null;
  nextRequestSet: boolean;
  skipRequest: boolean;
  /** Vault secrets the script replaced with pm.vault.set (names that allow script access only). */
  vaultChanges?: Record<string, string>;
}

export interface RunScriptOptions {
  host?: ScriptHost;
  signal?: AbortSignal;
  limits?: Partial<ScriptLimits>;
  /** Values redacted from console output. */
  secrets?: string[];
  /** Label used for console entries, e.g. "Collection pre-request". */
  source?: string;
  /** Polled while guest code runs; true stops it like an aborted signal (set across threads by the worker pool). */
  interrupted?: () => boolean;
}

let quickjsPromise: ReturnType<typeof getQuickJS> | null = null;
const loadQuickJS = () => (quickjsPromise ??= getQuickJS());

/**
 * Run a single script. Never throws for script errors; they are returned in `error`.
 * Scripts run on a worker thread so a busy script cannot stall the server; the main thread keeps
 * the host functions (requests, network policy, persistence) and terminates a worker that overruns.
 */
export async function runScript(
  code: string,
  ctx: ScriptContext,
  opts: RunScriptOptions = {},
): Promise<ScriptResult> {
  if (!code.trim() || opts.signal?.aborted) return runScriptInline(code, ctx, opts);
  const limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const timeoutMs = Number.isSafeInteger(limits.timeoutMs) && limits.timeoutMs > 0 ? limits.timeoutMs : 5000;
  const outcome = await runInWorker<ScriptResult>(
    {
      kind: "script",
      code,
      ctx,
      options: {
        limits,
        secrets: opts.secrets,
        source: opts.source,
        sendRequest: Boolean(opts.host?.sendRequest),
        runRequest: Boolean(opts.host?.runRequest),
      },
    },
    // Setup (5 s) and bundled-library loading (5 s) have their own budgets on top of the script limit.
    { host: opts.host, signal: opts.signal, hardLimitMs: timeoutMs + 15_000 },
  );
  if (!outcome) return runScriptInline(code, ctx, opts);
  if (outcome.status === "done") return outcome.result;
  const error =
    outcome.status === "timeout"
      ? `Script exceeded the time limit of ${timeoutMs} ms`
      : outcome.status === "cancelled"
        ? "Script cancelled"
        : `Sandbox error: ${outcome.message}`;
  return {
    scopes: ctx.scopes,
    request: ctx.request,
    tests: [],
    logs: [],
    nextRequestSet: false,
    skipRequest: false,
    error,
  };
}

/** Run a single script on the calling thread (used inside pool workers, and where workers are off). */
export async function runScriptInline(
  code: string,
  ctx: ScriptContext,
  opts: RunScriptOptions = {},
): Promise<ScriptResult> {
  const limits = { ...DEFAULT_LIMITS, ...opts.limits };
  // Vault values never enter the guest as a scope: scripts get only the names marked for script access.
  const { vault, vaultScripts, vaultDomains, literalLocalKeys, literalTemplates, ...guestScopes } =
    ctx.scopes;
  const scriptVault: Record<string, string> = {};
  for (const name of vaultScripts ?? [])
    if (vault && Object.hasOwn(vault, name)) scriptVault[name] = vault[name];
  const withVault = (scopes: VariableScopes, changed: Record<string, string> = {}): VariableScopes => ({
    ...scopes,
    ...(vault ? { vault: { ...vault, ...changed } } : {}),
    ...(vaultScripts ? { vaultScripts } : {}),
    ...(vaultDomains ? { vaultDomains } : {}),
    ...(literalLocalKeys ? { literalLocalKeys } : {}),
    ...(literalTemplates ? { literalTemplates } : {}),
  });
  const source = opts.source ?? ctx.info.eventName;
  const logs: ConsoleEntry[] = [];
  const secrets = opts.secrets ?? [];
  const base: ScriptResult = {
    scopes: ctx.scopes,
    request: ctx.request,
    tests: [],
    logs,
    nextRequestSet: false,
    skipRequest: false,
  };
  if (!code.trim()) return base;
  if (opts.signal?.aborted) return { ...base, error: "Script cancelled" };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < (key === "maxHostRequests" || key === "maxTimers" ? 0 : 1)) {
      return { ...base, error: `Invalid script limit: ${key}` };
    }
  }
  limits.maxHostRequests = Math.min(limits.maxHostRequests, DEFAULT_LIMITS.maxHostRequests);
  limits.maxTimers = Math.min(limits.maxTimers, DEFAULT_LIMITS.maxTimers);

  const QuickJS = await loadQuickJS();
  const runtime = QuickJS.newRuntime();
  let deadline = Date.now() + 5000;
  runtime.setMemoryLimit(limits.memoryBytes);
  runtime.setMaxStackSize(1024 * 1024);
  runtime.setInterruptHandler(
    () => opts.signal?.aborted === true || opts.interrupted?.() === true || Date.now() >= deadline,
  );
  const vm = runtime.newContext();

  let disposed = false;
  let evaluation: QuickJSHandle | undefined;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const sleeps = new Map<
    number,
    { timer: ReturnType<typeof setTimeout>; resolve: (value: undefined) => void }
  >();
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  if (opts.signal?.aborted) controller.abort();
  let hostRequests = 0;
  let runRequestCalls = 0;
  let timerCalls = 0;
  const deferreds = new Set<QuickJSDeferredPromise>();
  let jobError: string | undefined;
  const pump = () => {
    if (disposed) return;
    const r = runtime.executePendingJobs();
    if (r.error) {
      jobError = describeError(vm, r.error);
      r.error.dispose();
    }
  };

  const define = (
    name: string,
    fn: (...args: QuickJSHandle[]) => QuickJSHandle | VmCallResult<QuickJSHandle> | void,
  ) => {
    const h = vm.newFunction(name, fn);
    vm.setProp(vm.global, name, h);
    h.dispose();
  };

  /** Create a guest promise settled by a host promise. */
  const bridge = (work: Promise<string | undefined>): QuickJSHandle => {
    const d = vm.newPromise();
    deferreds.add(d);
    work.then(
      (value) => {
        if (disposed) return;
        const h = value === undefined ? vm.undefined : vm.newString(value);
        d.resolve(h);
        if (value !== undefined) h.dispose();
        deferreds.delete(d);
        d.dispose();
        pump();
      },
      (err) => {
        if (disposed) return;
        const e = vm.newError({ name: "Error", message: (err as Error)?.message ?? String(err) });
        d.reject(e);
        e.dispose();
        deferreds.delete(d);
        d.dispose();
        pump();
      },
    );
    return d.handle;
  };

  try {
    define("__host_random", (lengthH) => {
      const length = vm.getNumber(lengthH);
      if (!Number.isSafeInteger(length) || length < 0 || length > 65536)
        throw new Error("Invalid random byte count");
      return vm.newString(randomBytes(length).toString("hex"));
    });
    const { LIBRARY_UNITS, APPROVED_CATALOG } = await loadLibraries();
    let libraryBudgetMs = 5000;
    let libraryDepth = 0;
    define("__host_load_library", (nameH) => {
      const name = vm.getString(nameH);
      if (!Object.hasOwn(LIBRARY_UNITS, name)) throw new Error("Unavailable bundled library: " + name);
      if (libraryDepth === 0 && libraryBudgetMs <= 0)
        throw new Error("Sandbox library initialization exceeded the time limit");
      const outermost = libraryDepth++ === 0;
      const started = Date.now();
      const scriptDeadline = deadline;
      if (outermost) deadline = started + libraryBudgetMs;
      try {
        return vm.evalCode(LIBRARY_UNITS[name], "postbox-library-" + name + ".js", { strip: true });
      } finally {
        libraryDepth--;
        if (outermost) {
          const elapsed = Date.now() - started;
          libraryBudgetMs = Math.max(0, libraryBudgetMs - elapsed);
          deadline = scriptDeadline + elapsed;
        }
      }
    });
    const libraries = vm.evalCode(
      "var __approvedPackageCatalog=" + JSON.stringify(APPROVED_CATALOG) + ";\n" + LIBRARY_LOADER_SOURCE,
      "postbox-libraries.js",
    );
    if (libraries.error) {
      const message = describeError(vm, libraries.error);
      libraries.error.dispose();
      return { ...base, error: `Sandbox libraries failed: ${message}` };
    }
    libraries.value.dispose();
    define("__host_log", (levelH, msgH) => {
      const raw = vm.getString(levelH);
      const level: ConsoleEntry["level"] = (CONSOLE_LEVELS as readonly string[]).includes(raw)
        ? (raw as ConsoleEntry["level"])
        : "log";
      const message = redactSecrets(vm.getString(msgH), secrets);
      if (logs.length < 1000) logs.push({ level, message, source, timestamp: Date.now() });
    });
    define("__host_dynamic", (nameH) => {
      const v = generateDynamic(vm.getString(nameH));
      return v === undefined ? vm.undefined : vm.newString(v);
    });
    define("__host_sleep", (msH, idH) => {
      const id = vm.getNumber(idH);
      if (++timerCalls > limits.maxTimers)
        throw new Error(`Script exceeded the setTimeout quota of ${limits.maxTimers}`);
      const ms = Math.min(Math.max(0, vm.getNumber(msH)), Math.max(0, deadline - Date.now()));
      return bridge(
        new Promise((resolve) => {
          const timer = setTimeout(() => {
            timers.delete(timer);
            sleeps.delete(id);
            resolve(undefined);
          }, ms);
          timers.add(timer);
          sleeps.set(id, { timer, resolve });
        }),
      );
    });
    define("__host_clear_sleep", (idH) => {
      const id = vm.getNumber(idH);
      const sleep = sleeps.get(id);
      if (sleep) {
        clearTimeout(sleep.timer);
        timers.delete(sleep.timer);
        sleeps.delete(id);
        sleep.resolve(undefined);
      }
    });
    define("__host_send", (specH, scopesH) => {
      if (++hostRequests > limits.maxHostRequests)
        throw new Error(`Script exceeded the pm.sendRequest quota of ${limits.maxHostRequests}`);
      if (!opts.host?.sendRequest)
        return bridge(Promise.reject(new Error("pm.sendRequest is not available here")));
      let parsed: ReturnType<typeof sendRequestSpecSchema.safeParse>;
      try {
        parsed = sendRequestSpecSchema.safeParse(JSON.parse(vm.getString(specH)));
      } catch {
        return bridge(Promise.reject(new Error("pm.sendRequest received a request that is not JSON")));
      }
      if (!parsed.success)
        return bridge(
          Promise.reject(new Error(`Invalid pm.sendRequest request: ${describeIssues(parsed.error)}`)),
        );
      const spec: SendRequestSpec = parsed.data;
      let scopes: VariableScopes;
      try {
        scopes = sandboxStateSchema.shape.scopes.parse(JSON.parse(vm.getString(scopesH)));
      } catch {
        return bridge(Promise.reject(new Error("Invalid pm.sendRequest scopes")));
      }
      return bridge(opts.host.sendRequest(spec, controller.signal, scopes).then((r) => JSON.stringify(r)));
    });
    define("__host_run_request", (requestIdH, optionsH, scopesH) => {
      if (++runRequestCalls > 10)
        return bridge(Promise.reject(new Error("Script exceeded the pm.execution.runRequest quota of 10")));
      if (++hostRequests > limits.maxHostRequests)
        throw new Error(`Script exceeded the host request quota of ${limits.maxHostRequests}`);
      if (!opts.host?.runRequest)
        return bridge(Promise.reject(new Error("pm.execution.runRequest is not available here")));
      let options: { variables?: Record<string, unknown> };
      try {
        const parsed: unknown = JSON.parse(vm.getString(optionsH));
        if (
          !parsed ||
          typeof parsed !== "object" ||
          Array.isArray(parsed) ||
          ("variables" in parsed &&
            (!parsed.variables || typeof parsed.variables !== "object" || Array.isArray(parsed.variables)))
        )
          throw new Error("options must be an object with an optional variables object");
        options = parsed as typeof options;
      } catch (error) {
        return bridge(
          Promise.reject(new Error(`Invalid pm.execution.runRequest options: ${(error as Error).message}`)),
        );
      }
      let scopes: VariableScopes;
      try {
        scopes = sandboxStateSchema.shape.scopes.parse(JSON.parse(vm.getString(scopesH)));
      } catch {
        return bridge(Promise.reject(new Error("Invalid pm.execution.runRequest scopes")));
      }
      return bridge(
        opts.host
          .runRequest(vm.getString(requestIdH), options, controller.signal, scopes)
          .then((response) => JSON.stringify(response)),
      );
    });

    const ctxStr = vm.newString(
      JSON.stringify({
        visualization: ctx.visualization,
        scriptModules: ctx.scriptModules,
        scopes: guestScopes,
        vault: scriptVault,
        request: ctx.request,
        response: ctx.response,
        info: ctx.info,
        cookies: ctx.cookies ?? [],
        variableOverrides: ctx.variableOverrides ?? {},
      }),
    );
    vm.setProp(vm.global, "__ctx_json", ctxStr);
    ctxStr.dispose();

    const boot = vm.evalCode(BOOTSTRAP_SOURCE, "postbox-bootstrap.js");
    if (boot.error) {
      const msg = describeError(vm, boot.error);
      boot.error.dispose();
      return { ...base, error: `Sandbox bootstrap failed: ${msg}` };
    }
    boot.value.dispose();
    deadline = Date.now() + limits.timeoutMs;

    // Wrap user code in an async function so top-level `await` works and errors are caught.
    const wrapped =
      "(async function () {\n" +
      code +
      "\n})().then(function () { return __drain().then(function () { return null; }); }, function (e) { return __drain().then(function () { return e === __skipSignal ? null : __errMsg(e); }); }).catch(function(e) { return __state.skip ? null : __errMsg(e); })";
    const evalResult = vm.evalCode(wrapped, "script.js");
    if (evalResult.error) {
      const msg = describeError(vm, evalResult.error);
      evalResult.error.dispose();
      return { ...base, error: msg };
    }

    evaluation = evalResult.value;
    pump();
    let error: string | undefined;
    // Poll the guest promise rather than allocating host callbacks that can survive a timeout.
    while (true) {
      if (jobError) {
        error = jobError;
        break;
      }
      const outcome = vm.getPromiseState(evaluation);
      if (outcome.type === "fulfilled") {
        if (vm.typeof(outcome.value) === "string") error = vm.getString(outcome.value);
        outcome.value.dispose();
        break;
      }
      if (outcome.type === "rejected") {
        error = describeError(vm, outcome.error);
        outcome.error.dispose();
        break;
      }
      if (opts.signal?.aborted || opts.interrupted?.()) {
        error = "Script cancelled";
        break;
      }
      if (Date.now() >= deadline) {
        error = `Script exceeded the time limit of ${limits.timeoutMs} ms`;
        break;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          resolve();
        }, 1);
        timers.add(timer);
      });
      pump();
    }

    // Collect state even after an error so partial tests / variable changes are kept.
    const fin = vm.evalCode("__finalize()");
    if (fin.error) {
      const msg = describeError(vm, fin.error);
      fin.error.dispose();
      return { ...base, error: error ?? msg };
    }
    let rawState: unknown;
    try {
      rawState = JSON.parse(vm.getString(fin.value));
    } catch {
      rawState = undefined;
    }
    fin.value.dispose();
    const parsed = sandboxStateSchema.safeParse(rawState);
    if (!parsed.success)
      return { ...base, error: `Script produced an invalid result: ${describeIssues(parsed.error)}` };
    const state = parsed.data;
    // Only secrets the script was allowed to read can have been replaced.
    const vaultChanges = Object.fromEntries(
      Object.entries(state.vaultSet ?? {}).filter(([name]) => Object.hasOwn(scriptVault, name)),
    );
    return {
      visualization: state.visualization,
      visualizationSet: state.visualizationSet,
      vaultChanges: Object.keys(vaultChanges).length ? vaultChanges : undefined,
      scopes: withVault(state.scopes, vaultChanges),
      request: { ...ctx.request, ...state.request },
      tests: state.tests,
      logs,
      error: error ? redactSecrets(friendlyError(error, limits), secrets) : undefined,
      nextRequest: state.nextRequest,
      nextRequestSet: state.nextRequestSet,
      skipRequest: state.skip,
    };
  } catch (err) {
    return { ...base, error: `Sandbox error: ${(err as Error).message}` };
  } finally {
    disposed = true;
    opts.signal?.removeEventListener("abort", onAbort);
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    sleeps.clear();
    for (const d of deferreds) d.dispose();
    deferreds.clear();
    if (evaluation?.alive) evaluation.dispose();
    try {
      vm.dispose();
    } catch {
      /* a leaked handle must never crash the server */
    }
    try {
      runtime.dispose();
    } catch {
      /* always attempt runtime cleanup as well */
    }
  }
}

/** Map QuickJS internal error texts to messages users understand. */
function friendlyError(msg: string, limits: ScriptLimits): string {
  if (/InternalError: interrupted/.test(msg))
    return `Script exceeded the time limit of ${limits.timeoutMs} ms`;
  if (/out of memory/i.test(msg))
    return `Script exceeded the memory limit of ${Math.round(limits.memoryBytes / 1048576)} MB`;
  return msg;
}

function describeError(vm: QuickJSContext, handle: QuickJSHandle): string {
  try {
    const e = vm.dump(handle) as { name?: string; message?: string; stack?: string } | string;
    if (typeof e === "string") return e;
    if (e && typeof e === "object") {
      if (e.message === "interrupted") return "Script exceeded the time limit";
      if (e.name === "InternalError" && /out of memory/i.test(e.message ?? ""))
        return "Script exceeded the memory limit";
      const line = /script\.js:(\d+)/.exec(e.stack ?? "")?.[1];
      return `${e.name ?? "Error"}: ${e.message ?? ""}${line ? ` (line ${Number(line) - 1})` : ""}`;
    }
    return String(e);
  } catch {
    return "Unknown script error";
  }
}
