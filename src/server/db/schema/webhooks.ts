import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { workspaces } from "./users";

/** An outbound webhook endpoint a workspace owner configured. Nothing is sent without one. */
export const webhooks = sqliteTable(
  "webhooks",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    /** Signing key. Returned once on creation or rotation, never listed afterwards. */
    secret: text("secret").notNull(),
    /** JSON array of event types. */
    events: text("events").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    /** postbox | slack | discord | teams | pagerduty (src/core/webhook-adapters.ts). */
    format: text("format").notNull().default("postbox"),
    /** Name of the vault secret holding the signing key; when set, `secret` is empty. */
    secretRef: text("secret_ref").notNull().default(""),
    /** Vault secret holding the PagerDuty routing key. */
    routingKeyRef: text("routing_key_ref").notNull().default(""),
    /** JSON [{name, value}]; values may be {{vault:name}} references and are never returned by the API. */
    headers: text("headers").notNull().default("[]"),
    /** Consecutive failed deliveries after which the webhook is paused; 0 never pauses. */
    pauseAfterFailures: integer("pause_after_failures").notNull().default(0),
    failureStreak: integer("failure_streak").notNull().default(0),
    pausedAt: integer("paused_at"),
    pauseReason: text("pause_reason").notNull().default(""),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("webhooks_workspace_idx").on(t.workspaceId)],
);

/** One event queued for one webhook. The id is the same on every retry. */
export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    webhookId: text("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: text("payload").notNull(),
    /** pending | delivered | failed */
    status: text("status").notNull(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at"),
    /** A worker holds the delivery until then; a crashed worker's claim simply expires. */
    lockedUntil: integer("locked_until"),
    lastStatus: integer("last_status"),
    lastError: text("last_error"),
    replayOf: text("replay_of"),
    createdAt: integer("created_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (t) => [
    index("webhook_delivery_hook_idx").on(t.webhookId, t.createdAt),
    index("webhook_delivery_due_idx").on(t.status, t.nextAttemptAt),
  ],
);

export const webhookAttempts = sqliteTable(
  "webhook_attempts",
  {
    id: text("id").primaryKey(),
    deliveryId: text("delivery_id")
      .notNull()
      .references(() => webhookDeliveries.id, { onDelete: "cascade" }),
    at: integer("at").notNull(),
    status: integer("status"),
    error: text("error"),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("webhook_attempt_delivery_idx").on(t.deliveryId, t.at)],
);
export type WebhookRow = typeof webhooks.$inferSelect;
export type WebhookDeliveryRow = typeof webhookDeliveries.$inferSelect;

/** An inbound webhook endpoint (`/hook/<token>`). The token is the credential and is stored hashed. */
export const hookListeners = sqliteTable(
  "hook_listeners",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** active | paused | revoked */
    status: text("status").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** Last characters of the token, so owners can tell listeners apart without storing it. */
    tokenHint: text("token_hint").notNull(),
    /** JSON VerificationConfig. */
    verification: text("verification").notNull(),
    /** Shared secret for verification. Never listed or returned after it is set. */
    secret: text("secret").notNull().default(""),
    responseStatus: integer("response_status").notNull().default(200),
    responseContentType: text("response_content_type").notNull().default("application/json"),
    responseBody: text("response_body").notNull().default('{"ok":true}'),
    forwardUrl: text("forward_url"),
    ratePerMinute: integer("rate_per_minute").notNull().default(120),
    receivedCount: integer("received_count").notNull().default(0),
    lastReceivedAt: integer("last_received_at"),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("hook_listeners_workspace_idx").on(t.workspaceId)],
);

/** One request received by a listener, bounded in count, size and age. */
export const hookEvents = sqliteTable(
  "hook_events",
  {
    id: text("id").primaryKey(),
    listenerId: text("listener_id")
      .notNull()
      .references(() => hookListeners.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull(),
    receivedAt: integer("received_at").notNull(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    query: text("query").notNull(),
    /** JSON array of [name, value] with credentials redacted. */
    headers: text("headers").notNull(),
    body: text("body").notNull(),
    /** utf8 | base64 */
    bodyEncoding: text("body_encoding").notNull(),
    bodyBytes: integer("body_bytes").notNull(),
    /** none | valid | invalid | missing */
    signature: text("signature").notNull(),
    responseStatus: integer("response_status").notNull(),
    /** Set once a forward or a user-requested replay has been attempted. */
    forwardStatus: integer("forward_status"),
    forwardError: text("forward_error"),
    forwardedAt: integer("forwarded_at"),
    replays: integer("replays").notNull().default(0),
  },
  (t) => [index("hook_events_listener_idx").on(t.listenerId, t.receivedAt)],
);

export type HookListenerRow = typeof hookListeners.$inferSelect;
export type HookEventRow = typeof hookEvents.$inferSelect;
