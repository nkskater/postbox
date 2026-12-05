import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";
import type {
  AuthConfig,
  BodyConfig,
  DataTable,
  KeyValue,
  RequestSettings,
  ResponseExample,
} from "@/core/types";
import type { DocumentationSnapshot } from "@/core/documentation/model";
import type { RequestContract } from "@/core/contracts/model";
import { timestamps } from "./common";
import { users, workspaces } from "./users";

/** A folder whose parentId is null is a collection. */
export const folders = sqliteTable(
  "folders",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0),
    description: text("description").notNull().default(""),
    auth: text("auth", { mode: "json" }).$type<AuthConfig>().notNull(),
    headers: text("headers", { mode: "json" }).$type<KeyValue[]>().notNull(),
    preRequestScript: text("pre_request_script").notNull().default(""),
    testScript: text("test_script").notNull().default(""),
    ...timestamps,
  },
  (t) => [
    index("folders_workspace_idx").on(t.workspaceId),
    index("folders_parent_idx").on(t.parentId),
    index("folders_workspace_parent_sort_idx").on(t.workspaceId, t.parentId, t.sort),
  ],
);

export const requests = sqliteTable(
  "requests",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0),
    method: text("method").notNull(),
    url: text("url").notNull().default(""),
    params: text("params", { mode: "json" }).$type<KeyValue[]>().notNull(),
    headers: text("headers", { mode: "json" }).$type<KeyValue[]>().notNull(),
    body: text("body", { mode: "json" }).$type<BodyConfig>().notNull(),
    auth: text("auth", { mode: "json" }).$type<AuthConfig>().notNull(),
    preRequestScript: text("pre_request_script").notNull().default(""),
    testScript: text("test_script").notNull().default(""),
    settings: text("settings", { mode: "json" }).$type<RequestSettings>().notNull(),
    contract: text("contract", { mode: "json" }).$type<RequestContract | null>(),
    examples: text("examples", { mode: "json" }).$type<ResponseExample[]>().notNull(),
    description: text("description").notNull().default(""),
    ...timestamps,
  },
  (t) => [
    index("requests_folder_idx").on(t.folderId),
    index("requests_folder_sort_idx").on(t.folderId, t.sort),
    index("requests_workspace_sort_idx").on(t.workspaceId, t.sort, t.createdAt),
  ],
);

export const datasets = sqliteTable(
  "datasets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    latestVersion: integer("latest_version").notNull(),
    createdBy: text("created_by").references(() => users.id),
    ...timestamps,
  },
  (table) => [index("datasets_workspace_idx").on(table.workspaceId, table.updatedAt)],
);
export const datasetVersions = sqliteTable(
  "dataset_versions",
  {
    datasetId: text("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    table: text("data", { mode: "json" }).$type<DataTable>().notNull(),
    secretColumns: text("secret_columns", { mode: "json" }).$type<string[]>().notNull(),
    rowCount: integer("row_count").notNull(),
    columns: text("columns", { mode: "json" }).$type<string[]>().notNull(),
    missingSecrets: integer("missing_secrets", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.datasetId, table.version] })],
);

export type FolderRow = typeof folders.$inferSelect;
export type RequestRow = typeof requests.$inferSelect;

export const scriptPackages = sqliteTable(
  "script_packages",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    latestVersion: integer("latest_version").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("script_packages_name_idx").on(t.workspaceId, t.name)],
);
export const scriptPackageVersions = sqliteTable(
  "script_package_versions",
  {
    packageId: text("package_id")
      .notNull()
      .references(() => scriptPackages.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    source: text("source").notNull(),
    hash: text("hash").notNull(),
    approved: integer("approved", { mode: "boolean" }).notNull().default(false),
    createdBy: text("created_by").references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.packageId, t.version] })],
);

export const documentationPublications = sqliteTable(
  "documentation_publications",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    visibility: text("visibility").$type<"private" | "public">().notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    revision: integer("revision").notNull(),
    customOrigin: text("custom_origin").notNull().default(""),
    snapshot: text("snapshot", { mode: "json" }).$type<DocumentationSnapshot>().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("documentation_folder_unique").on(t.folderId),
    index("documentation_workspace_idx").on(t.workspaceId),
  ],
);

export const catalogEntries = sqliteTable(
  "catalog_entries",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
    owners: text("owners", { mode: "json" }).$type<string[]>().notNull(),
    visibility: text("visibility").$type<"private" | "team" | "public">().notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    revision: integer("revision").notNull(),
    latestVersion: integer("latest_version").notNull(),
    latestLabel: text("latest_label").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("catalog_folder_unique").on(t.folderId),
    index("catalog_visibility_updated_idx").on(t.visibility, t.updatedAt),
    index("catalog_workspace_idx").on(t.workspaceId),
  ],
);
export const catalogVersions = sqliteTable(
  "catalog_versions",
  {
    entryId: text("entry_id")
      .notNull()
      .references(() => catalogEntries.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    label: text("label").notNull(),
    snapshot: text("snapshot", { mode: "json" }).$type<DocumentationSnapshot>().notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.version] }),
    uniqueIndex("catalog_version_label_unique").on(t.entryId, t.label),
  ],
);

/**
 * Discussions on API elements (a request, a folder or collection, a specification). Replies point at
 * a top-level comment through parentId; the element is polymorphic so deleting it is cleaned up in code.
 */
export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    targetKind: text("target_kind").$type<import("@/core/comments/model").CommentTarget>().notNull(),
    targetId: text("target_id").notNull(),
    parentId: text("parent_id"),
    body: text("body").notNull(),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    /** Kept so a thread still reads correctly after the account is removed. */
    authorName: text("author_name").notNull(),
    mentions: text("mentions", { mode: "json" }).$type<string[]>().notNull(),
    /** The element's revision (or last-change time) when the comment was written. */
    revision: text("revision").notNull().default(""),
    resolvedAt: integer("resolved_at"),
    resolvedBy: text("resolved_by"),
    editedAt: integer("edited_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("comments_target_idx").on(t.targetKind, t.targetId, t.createdAt),
    index("comments_parent_idx").on(t.parentId),
    index("comments_workspace_idx").on(t.workspaceId),
  ],
);
/** One row per person told about a comment (a mention, or a reply to their comment). */
export const commentNotifications = sqliteTable(
  "comment_notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"mention" | "reply">().notNull(),
    readAt: integer("read_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("comment_notifications_user_idx").on(t.userId, t.readAt, t.createdAt)],
);

/** A collection created from another collection, remembering where it came from and what it started as. */
export const collectionForks = sqliteTable(
  "collection_forks",
  {
    id: text("id").primaryKey(),
    kind: text("kind").$type<"collection" | "specification">().notNull().default("collection"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** The fork: a collection (or, for kind "specification", a specification) in `workspaceId`. */
    folderId: text("folder_id").notNull(),
    parentWorkspaceId: text("parent_workspace_id").notNull(),
    parentFolderId: text("parent_folder_id").notNull(),
    parentName: text("parent_name").notNull(),
    /** The parent as the fork last agreed with it (at forking, after a sync, or after a merge). */
    baseSnapshot: text("base_snapshot", { mode: "json" })
      .$type<import("@/core/dependencies/model").Snapshot>()
      .notNull(),
    /** For kind "specification": the parent's entrypoint and files at the last agreement (baseSnapshot is empty). */
    baseFiles: text("base_files", { mode: "json" }).$type<import("@/core/review/files").FileState>(),
    /** Parent node id -> fork node id. */
    nodeMap: text("node_map", { mode: "json" }).$type<Record<string, string>>().notNull(),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("collection_forks_folder_idx").on(t.folderId),
    index("collection_forks_workspace_idx").on(t.workspaceId),
    index("collection_forks_parent_idx").on(t.parentFolderId),
  ],
);
/** A proposal to bring a fork's changes back into its parent collection. */
export const mergeRequests = sqliteTable(
  "merge_requests",
  {
    id: text("id").primaryKey(),
    kind: text("kind").$type<"collection" | "specification">().notNull().default("collection"),
    /** The parent's workspace: its members review and merge. */
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    forkId: text("fork_id")
      .notNull()
      .references(() => collectionForks.id, { onDelete: "cascade" }),
    forkWorkspaceId: text("fork_workspace_id").notNull(),
    forkFolderId: text("fork_folder_id").notNull(),
    parentFolderId: text("parent_folder_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").$type<import("@/core/review/model").MergeRequestStatus>().notNull(),
    createdBy: text("created_by"),
    createdByName: text("created_by_name").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    closedAt: integer("closed_at"),
    closedNote: text("closed_note"),
    mergedAt: integer("merged_at"),
    mergedByName: text("merged_by_name"),
    /** What was merged, so a merged request still says what it did. */
    mergedSummary: text("merged_summary", { mode: "json" }).$type<Record<string, number>>(),
  },
  (t) => [
    index("merge_requests_workspace_idx").on(t.workspaceId, t.status),
    index("merge_requests_fork_idx").on(t.forkId),
  ],
);
export const mergeRequestReviews = sqliteTable(
  "merge_request_reviews",
  {
    id: text("id").primaryKey(),
    mergeRequestId: text("merge_request_id")
      .notNull()
      .references(() => mergeRequests.id, { onDelete: "cascade" }),
    reviewerId: text("reviewer_id"),
    reviewerName: text("reviewer_name").notNull(),
    decision: text("decision").$type<import("@/core/review/model").ReviewDecision>().notNull(),
    note: text("note").notNull().default(""),
    /** Checksum of the fork's content when reviewed; a later change makes the review stale. */
    headChecksum: text("head_checksum").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("merge_request_reviews_idx").on(t.mergeRequestId, t.createdAt)],
);
