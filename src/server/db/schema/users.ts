import { sqliteTable, text, integer, uniqueIndex, primaryKey, index } from "drizzle-orm/sqlite-core";
import { timestamps } from "./common";

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ...timestamps,
});

/** App-wide settings (key -> JSON value). Keys and validation live in src/lib/settings/registry.ts. */
export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Local accounts. Bumping session_version invalidates every session cookie of the user. */
export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull().default(""),
    passwordHash: text("password_hash").notNull(),
    isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
    disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
    /** A service identity: no password or sessions, only API keys, with workspace roles like any user. */
    isService: integer("is_service", { mode: "boolean" }).notNull().default(false),
    sessionVersion: integer("session_version").notNull().default(1),
    /** SCIM profile attributes (name, emails, ...) stored as JSON; always read and written as a unit. */
    scimProfile: text("scim_profile", { mode: "json" }).$type<Record<string, unknown>>(),
    /** Tombstone for resources removed through the SCIM API: they answer 410 after deletion. */
    deletedAt: integer("deleted_at"),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_username_unique").on(t.username)],
);

/** Personal API tokens. Only a SHA-256 hash of the token is stored. */
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    /** First characters of the token, shown so users can tell tokens apart. */
    prefix: text("prefix").notNull(),
    lastUsedAt: integer("last_used_at"),
    expiresAt: integer("expires_at"),
    revokedAt: integer("revoked_at"),
    /** read | run | write | full (src/core/scopes.ts). Keys created before scopes existed are full. */
    scope: text("scope").$type<"read" | "run" | "write" | "full">().notNull().default("full"),
    /** Requests per minute allowed for this key; null means unlimited. */
    rateLimitPerMinute: integer("rate_limit_per_minute"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("api_tokens_hash_unique").on(t.tokenHash), index("api_tokens_user_idx").on(t.userId)],
);

/** Server-generated secrets (e.g. the session signing key). Never exported with settings. */
export const serverSecrets = sqliteTable("server_secrets", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  createdAt: integer("created_at").notNull(),
});

/**
 * Browser sessions ended by sign-out before they expire. `id` is a hash of the signed cookie
 * value, never the cookie itself; rows are pruned once `expiresAt` has passed.
 */
export const revokedSessions = sqliteTable("revoked_sessions", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at").notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type ApiTokenRow = typeof apiTokens.$inferSelect;
export type WorkspaceRow = typeof workspaces.$inferSelect;

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "editor" | "viewer">().notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

/**
 * SCIM 2.0 groups. Members are stored as JSON because a group is always read and written as a
 * unit. A group named after a workspace role carries that role for its members (src/core/scim/roles.ts).
 * `deleted_at` is the tombstone that makes later requests for the group answer 410.
 */
export const scimGroups = sqliteTable(
  "scim_groups",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    displayName: text("display_name").notNull().default(""),
    externalId: text("external_id"),
    members: text("members", { mode: "json" }).$type<Record<string, unknown>[]>().notNull().default([]),
    ...timestamps,
    deletedAt: integer("deleted_at"),
  },
  (t) => [
    uniqueIndex("scim_groups_workspace_name_unique").on(t.workspaceId, t.name),
    index("scim_groups_workspace_idx").on(t.workspaceId),
  ],
);

export type ScimGroupRow = typeof scimGroups.$inferSelect;

export const userSettings = sqliteTable(
  "user_settings",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value", { mode: "json" }).$type<unknown>().notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "editor" | "viewer">(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    revokedAt: integer("revoked_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("invites_token_unique").on(t.tokenHash),
    index("invites_workspace_idx").on(t.workspaceId),
  ],
);

/** SSO configuration never contains plaintext credentials. */
export const ssoProviders = sqliteTable("sso_providers", {
  id: text("id").primaryKey(),
  config: text("config", { mode: "json" }).$type<import("@/core/sso/model").Provider>().notNull(),
  secrets: text("secrets").notNull(),
  revision: integer("revision").notNull().default(1),
  ...timestamps,
});
export const ssoIdentities = sqliteTable(
  "sso_identities",
  {
    providerId: text("provider_id")
      .notNull()
      .references(() => ssoProviders.id, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.providerId, t.subject] })],
);
export const ssoStates = sqliteTable("sso_states", {
  id: text("id").primaryKey(),
  providerId: text("provider_id")
    .notNull()
    .references(() => ssoProviders.id, { onDelete: "cascade" }),
  browserHash: text("browser_hash").notNull(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
export const ssoReplayCache = sqliteTable("sso_replay_cache", {
  id: text("id").primaryKey(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
export const ssoRoleGrants = sqliteTable(
  "sso_role_grants",
  {
    providerId: text("provider_id")
      .notNull()
      .references(() => ssoProviders.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "editor" | "viewer">().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workspaceId] })],
);
