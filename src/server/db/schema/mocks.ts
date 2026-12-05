import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { MockRoute } from "@/core/mocks/model";
import type { MockHandler } from "@/core/mocks/handlers";
import type { Scenario } from "@/core/mocks/scenarios";
import type { KeyValue } from "@/core/types";
import { timestamps } from "./common";
import { users, workspaces } from "./users";

export const mockServers = sqliteTable(
  "mock_servers",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id").notNull(),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    public: integer("public", { mode: "boolean" }).notNull().default(false),
    matchQuery: integer("match_query", { mode: "boolean" }).notNull().default(true),
    matchBody: integer("match_body", { mode: "boolean" }).notNull().default(true),
    delayMs: integer("delay_ms").notNull().default(0),
    status: integer("status"),
    headers: text("headers", { mode: "json" }).$type<KeyValue[]>().notNull(),
    routes: text("routes", { mode: "json" }).$type<MockRoute[]>().notNull(),
    scenarios: text("scenarios", { mode: "json" }).$type<Scenario[]>().notNull().default([]),
    handlers: text("handlers", { mode: "json" }).$type<MockHandler[]>().notNull().default([]),
    revision: integer("revision").notNull().default(1),
    keyHash: text("key_hash").notNull(),
    ...timestamps,
  },
  (t) => [index("mock_workspace_idx").on(t.workspaceId)],
);
/** Shared gRPC .proto sets: requests point at one with settings.grpc.definitionId. */
export const grpcDefinitions = sqliteTable(
  "grpc_definitions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** .proto sources by file name; imports resolve only against these (plus well-known types). */
    files: text("files", { mode: "json" }).$type<Record<string, string>>().notNull(),
    /** Incremented on every change to the files. */
    revision: integer("revision").notNull().default(1),
    createdBy: text("created_by").references(() => users.id),
    ...timestamps,
  },
  (t) => [
    index("grpc_definitions_workspace_idx").on(t.workspaceId),
    uniqueIndex("grpc_definitions_name_unique").on(t.workspaceId, t.name),
  ],
);
export const mockLogs = sqliteTable(
  "mock_logs",
  {
    id: text("id").primaryKey(),
    mockId: text("mock_id")
      .notNull()
      .references(() => mockServers.id, { onDelete: "cascade" }),
    method: text("method").notNull(),
    path: text("path").notNull(),
    status: integer("status").notNull(),
    exampleId: text("example_id"),
    durationMs: integer("duration_ms").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("mock_logs_time_idx").on(t.mockId, t.createdAt)],
);

/** Workspace-scoped external MCP call templates; credentials are variable references. */
export const mcpCalls = sqliteTable(
  "mcp_calls",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    config: text("config", { mode: "json" }).$type<import("@/core/mcp-client/model").McpCall>().notNull(),
    revision: integer("revision").notNull().default(1),
    ...timestamps,
  },
  (t) => [index("mcp_calls_workspace_idx").on(t.workspaceId)],
);
