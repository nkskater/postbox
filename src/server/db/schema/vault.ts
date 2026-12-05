import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { workspaces } from "./users";

/**
 * A secret in the vault. `ciphertext` is AES-256-GCM output (src/core/vault/crypto.ts); the key lives outside
 * the database and backups. Empty ciphertext means the value was withheld (a backup without secrets).
 */
export const vaultSecrets = sqliteTable(
  "vault_secrets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    ciphertext: text("ciphertext").notNull().default(""),
    keyId: text("key_id").notNull().default(""),
    /** Off: references stay unresolved without deleting the secret. */
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    /** Hosts it may be sent to (`host`, `*.domain`); empty means any host. */
    domains: text("domains", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** A user id for a personal secret that only that user's executions can use; empty for workspace secrets. */
    ownerId: text("owner_id").notNull().default(""),
    /** May scripts read it with pm.vault.get()? References in requests do not need this. */
    scriptAccess: integer("script_access", { mode: "boolean" }).notNull().default(false),
    /** Collections (folder ids) that may reference it; empty means the whole workspace. */
    collectionIds: text("collection_ids", { mode: "json" }).$type<string[]>().notNull().default([]),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** When the value was last replaced (or re-encrypted under a new key). */
    rotatedAt: integer("rotated_at"),
  },
  (t) => [uniqueIndex("vault_secrets_name_unique").on(t.workspaceId, t.name, t.ownerId)],
);

/**
 * An API whose credential the broker injects. The credential itself stays in the vault (`secretName`); a consumer
 * only ever holds a grant, never the value.
 */
export const brokerApis = sqliteTable(
  "broker_apis",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** Calls go to this URL plus a path the consumer supplies. */
    baseUrl: text("base_url").notNull(),
    /** Name of the workspace vault secret that holds the credential. */
    secretName: text("secret_name").notNull(),
    /** How the credential is attached: bearer, header, basic or query. */
    injection: text("injection", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** Methods any consumer may use; empty means all. */
    methods: text("methods", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** Path prefixes any consumer may reach; empty means everything under the base URL. */
    pathPrefixes: text("path_prefixes", { mode: "json" }).$type<string[]>().notNull().default([]),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("broker_apis_name_unique").on(t.workspaceId, t.name)],
);

/**
 * One consumer's access to one brokered API. Its id is the reference the consumer presents; it is useless to anyone
 * else because the call must also come from the consumer it was approved for.
 */
export const brokerGrants = sqliteTable(
  "broker_grants",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    apiId: text("api_id")
      .notNull()
      .references(() => brokerApis.id, { onDelete: "cascade" }),
    /** A user id (service accounts included), or "open" / "env" for the single-user and environment modes. */
    consumerId: text("consumer_id").notNull(),
    consumerName: text("consumer_name").notNull().default(""),
    /** When set, only that API key (of the consumer) may use the grant. */
    tokenId: text("token_id"),
    status: text("status").notNull().default("pending"),
    reason: text("reason").notNull().default(""),
    /** Narrower than the API's own limits; empty means the API's. */
    methods: text("methods", { mode: "json" }).$type<string[]>().notNull().default([]),
    pathPrefixes: text("path_prefixes", { mode: "json" }).$type<string[]>().notNull().default([]),
    requestedBy: text("requested_by"),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    expiresAt: integer("expires_at"),
    lastUsedAt: integer("last_used_at"),
    useCount: integer("use_count").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("broker_grants_api_idx").on(t.apiId),
    index("broker_grants_consumer_idx").on(t.workspaceId, t.consumerId),
  ],
);
