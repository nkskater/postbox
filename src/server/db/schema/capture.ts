import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { workspaces } from "./users";

/**
 * A recording session. Requests sent to `/capture/<token>/<absolute URL>` are relayed and
 * recorded. The token is the credential and is stored hashed; HTTPS recording and cookie
 * capture are separate opt-ins.
 */
export const captureSessions = sqliteTable(
  "capture_sessions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** recording | paused | stopped */
    status: text("status").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    tokenHint: text("token_hint").notNull(),
    /** Explicit consent to record https:// targets (and who gave it, when). */
    allowHttps: integer("allow_https", { mode: "boolean" }).notNull().default(false),
    httpsConsentBy: text("https_consent_by"),
    httpsConsentAt: integer("https_consent_at"),
    /** Keep non-credential cookie values instead of masking every cookie. */
    captureCookies: integer("capture_cookies", { mode: "boolean" }).notNull().default(false),
    /** JSON array of host filters; empty records any host the outbound policy allows. */
    hosts: text("hosts").notNull().default("[]"),
    entryCount: integer("entry_count").notNull().default(0),
    lastCapturedAt: integer("last_captured_at"),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("capture_sessions_workspace_idx").on(t.workspaceId)],
);

/** One recorded exchange, stored with credentials already removed. */
export const captureEntries = sqliteTable(
  "capture_entries",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => captureSessions.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull(),
    startedAt: integer("started_at").notNull(),
    method: text("method").notNull(),
    url: text("url").notNull(),
    requestHeaders: text("request_headers").notNull(),
    /** JSON CapturedBody. */
    requestBody: text("request_body").notNull(),
    status: integer("status"),
    statusText: text("status_text").notNull().default(""),
    responseHeaders: text("response_headers").notNull().default("[]"),
    responseBody: text("response_body").notNull(),
    durationMs: integer("duration_ms"),
    error: text("error"),
    /** How many credential values were removed, so reviewers know it happened. */
    redactions: integer("redactions").notNull().default(0),
    importedAt: integer("imported_at"),
  },
  (t) => [index("capture_entries_session_idx").on(t.sessionId, t.startedAt)],
);

/** The single outbound proxy (id "default"). Credentials are write-only through the API. */
export const outboundProxy = sqliteTable("outbound_proxy", {
  id: text("id").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  url: text("url").notNull(),
  username: text("username").notNull().default(""),
  password: text("password").notNull().default(""),
  /** JSON array of bypass patterns. */
  bypass: text("bypass", { mode: "json" }).$type<string[]>().notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** A custom CA and/or client certificate used for matching hosts. The key never leaves the server. */
export const tlsProfiles = sqliteTable("tls_profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  /** JSON array of host patterns: host, *.domain or host:port. */
  hosts: text("hosts", { mode: "json" }).$type<string[]>().notNull(),
  caPem: text("ca_pem").notNull().default(""),
  certPem: text("cert_pem").notNull().default(""),
  keyPem: text("key_pem").notNull().default(""),
  passphrase: text("passphrase").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type CaptureSessionRow = typeof captureSessions.$inferSelect;
export type CaptureEntryRow = typeof captureEntries.$inferSelect;
