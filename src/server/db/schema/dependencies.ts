import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";
import { workspaces } from "./users";

/**
 * The dependency graph. A source is one thing whose facts were indexed (a collection, a specification, a monitor, ...);
 * its nodes and edges are replaced together and deleted with it.
 */
export const graphSources = sqliteTable(
  "graph_sources",
  {
    /** `<kind>:<ref>` */
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    ref: text("ref").notNull(),
    label: text("label").notNull(),
    fingerprint: text("fingerprint").notNull(),
    state: text("state").$type<import("@/core/graph/model").SourceState>().notNull(),
    error: text("error"),
    /** Telemetry sources are indexed only while connected. */
    connected: integer("connected", { mode: "boolean" }).notNull().default(true),
    indexedAt: integer("indexed_at").notNull(),
    checkedAt: integer("checked_at").notNull(),
  },
  (t) => [index("graph_sources_workspace_idx").on(t.workspaceId, t.kind)],
);
export const graphNodes = sqliteTable(
  "graph_nodes",
  {
    sourceId: text("source_id")
      .notNull()
      .references(() => graphSources.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    kind: text("kind").notNull(),
    workspaceId: text("workspace_id"),
    label: text("label").notNull(),
    props: text("props", { mode: "json" })
      .$type<Record<string, string | number | boolean | null>>()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sourceId, t.id] }),
    index("graph_nodes_id_idx").on(t.id),
    index("graph_nodes_workspace_idx").on(t.workspaceId, t.kind),
  ],
);
export const graphEdges = sqliteTable(
  "graph_edges",
  {
    sourceId: text("source_id")
      .notNull()
      .references(() => graphSources.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull(),
    from: text("from_id").notNull(),
    to: text("to_id").notNull(),
    type: text("type").notNull(),
    origin: text("origin").notNull(),
    props: text("props", { mode: "json" })
      .$type<Record<string, string | number | boolean | null>>()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sourceId, t.from, t.type, t.to] }),
    index("graph_edges_workspace_idx").on(t.workspaceId),
    index("graph_edges_from_idx").on(t.from),
    index("graph_edges_to_idx").on(t.to),
  ],
);
export type GraphSourceRow = typeof graphSources.$inferSelect;

/** A published, immutable, secret-free version of a collection that other workspaces can install. */
export const dependencyReleases = sqliteTable(
  "dependency_releases",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<import("@/core/dependencies/model").DependencyKind>()
      .notNull()
      .default("collection"),
    /** The source collection or environment. Not a foreign key: a release outlives edits and deletion of it. */
    folderId: text("folder_id").notNull(),
    name: text("name").notNull(),
    version: text("version").notNull(),
    /** Publication order within the collection; "newer" means a higher seq, not a higher version string. */
    seq: integer("seq").notNull(),
    notes: text("notes").notNull().default(""),
    visibility: text("visibility").$type<import("@/core/dependencies/model").ReleaseVisibility>().notNull(),
    checksum: text("checksum").notNull(),
    snapshot: text("snapshot", { mode: "json" })
      .$type<import("@/core/dependencies/model").Snapshot>()
      .notNull(),
    folderCount: integer("folder_count").notNull().default(0),
    requestCount: integer("request_count").notNull().default(0),
    revokedAt: integer("revoked_at"),
    revokedReason: text("revoked_reason"),
    revokedBy: text("revoked_by"),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("dependency_releases_version_idx").on(t.folderId, t.version),
    index("dependency_releases_workspace_idx").on(t.workspaceId),
  ],
);
/** A collection in this workspace that was installed from a release, and what is needed to update it. */
export const dependencyInstalls = sqliteTable(
  "dependency_installs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<import("@/core/dependencies/model").DependencyKind>()
      .notNull()
      .default("collection"),
    /** The local collection or environment. */
    folderId: text("folder_id").notNull(),
    releaseId: text("release_id").notNull(),
    sourceWorkspaceId: text("source_workspace_id").notNull(),
    sourceFolderId: text("source_folder_id").notNull(),
    sourceName: text("source_name").notNull(),
    version: text("version").notNull(),
    checksum: text("checksum").notNull(),
    /** What was installed, kept here so updates and diffs still work if the source goes away. */
    baseSnapshot: text("base_snapshot", { mode: "json" })
      .$type<import("@/core/dependencies/model").Snapshot>()
      .notNull(),
    /** Source node id -> local node id. */
    nodeMap: text("node_map", { mode: "json" }).$type<Record<string, string>>().notNull(),
    installedBy: text("installed_by"),
    installedAt: integer("installed_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("dependency_installs_folder_idx").on(t.folderId),
    index("dependency_installs_workspace_idx").on(t.workspaceId),
  ],
);
