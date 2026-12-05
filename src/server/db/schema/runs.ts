import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import type { LoadProfile } from "@/core/load/profile";
import type { LoadSnapshot } from "@/core/load/metrics";
import type { Threshold, ThresholdResult } from "@/core/load/thresholds";
import type { ExecutionDetails } from "@/core/runner/details";
import type { RunOptions, TestResult } from "@/core/types";
import { timestamps } from "./common";
import { datasets } from "./collections";
import { users, workspaces } from "./users";

export const runs = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id"),
    name: text("name").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "passed" | "failed" | "cancelled" | "error">()
      .notNull(),
    options: text("options", { mode: "json" }).$type<RunOptions>().notNull(),
    environmentId: text("environment_id"),
    datasetId: text("dataset_id"),
    datasetVersion: integer("dataset_version"),
    datasetName: text("dataset_name"),
    iterations: integer("iterations").notNull().default(1),
    totalRequests: integer("total_requests").notNull().default(0),
    totalTests: integer("total_tests").notNull().default(0),
    passedTests: integer("passed_tests").notNull().default(0),
    failedTests: integer("failed_tests").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    createdBy: text("created_by").references(() => users.id),
    source: text("source").notNull().default("manual"),
    failedRequests: integer("failed_requests").notNull().default(0),
    error: text("error"),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (t) => [index("runs_workspace_idx").on(t.workspaceId, t.startedAt)],
);

/** The outcome of a load test, kept as one document: metrics, the time series and threshold results. */
export interface LoadResultDoc {
  stoppedBy: "cancelled" | "maxRequests" | null;
  snapshot: LoadSnapshot;
  thresholds: ThresholdResult[];
  warnings: string[];
}

export const loadRuns = sqliteTable(
  "load_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id"),
    name: text("name").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "passed" | "failed" | "cancelled" | "error">()
      .notNull(),
    profile: text("profile", { mode: "json" }).$type<LoadProfile>().notNull(),
    thresholds: text("thresholds", { mode: "json" }).$type<Threshold[]>().notNull().default([]),
    thinkMs: integer("think_ms").notNull().default(0),
    environmentId: text("environment_id"),
    datasetId: text("dataset_id"),
    datasetVersion: integer("dataset_version"),
    result: text("result", { mode: "json" }).$type<LoadResultDoc>(),
    source: text("source").notNull().default("manual"),
    createdBy: text("created_by").references(() => users.id),
    error: text("error"),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (t) => [index("load_runs_workspace_idx").on(t.workspaceId, t.startedAt)],
);

export const runResults = sqliteTable(
  "run_results",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    iteration: integer("iteration").notNull(),
    sequence: integer("sequence").notNull(),
    requestId: text("request_id"),
    name: text("name").notNull(),
    method: text("method").notNull(),
    url: text("url").notNull(),
    status: integer("status"),
    statusText: text("status_text"),
    timeMs: integer("time_ms"),
    size: integer("size"),
    tests: text("tests", { mode: "json" }).$type<TestResult[]>().notNull(),
    error: text("error"),
    passed: integer("passed", { mode: "boolean" }).notNull(),
    path: text("path").notNull().default(""),
    skipped: integer("skipped", { mode: "boolean" }).notNull().default(false),
    scriptErrors: text("script_errors", { mode: "json" })
      .$type<{ phase: "prerequest" | "test"; source: string; message: string }[]>()
      .notNull()
      .default([]),
    executionDetails: text("execution_details", { mode: "json" }).$type<ExecutionDetails>(),
    responseBody: text("response_body"),
    responseHeaders: text("response_headers", { mode: "json" }).$type<[string, string][]>(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("run_results_run_idx").on(t.runId, t.sequence)],
);

export const schedules = sqliteTable("schedules", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => users.id),
  name: text("name").notNull(),
  folderId: text("folder_id").notNull(),
  environmentId: text("environment_id"),
  datasetId: text("dataset_id").references(() => datasets.id, { onDelete: "no action" }),
  datasetVersion: integer("dataset_version"),
  cron: text("cron").notNull(),
  options: text("options", { mode: "json" }).$type<RunOptions>().notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  lastRunAt: integer("last_run_at"),
  lastRunId: text("last_run_id"),
  ...timestamps,
});

export type RunRow = typeof runs.$inferSelect;
export type RunResultRow = typeof runResults.$inferSelect;

export type ScheduleRow = typeof schedules.$inferSelect;
