/**
 * Drizzle schema for the Postbox SQLite database.
 *
 * Structured parts of requests/folders (headers, body, auth, ...) are stored as
 * JSON text columns because they are always read and written as a unit.
 * See ARCHITECTURE.md §3 for the rationale.
 *
 * The tables live in per-domain modules; this barrel re-exports all of them so
 * imports of `@/server/db/schema` keep working unchanged.
 */
export * from "./audit";
export * from "./capture";
export * from "./collections";
export * from "./dependencies";
export * from "./environments";
export * from "./gateway";
export * from "./governance";
export * from "./history";
export * from "./mocks";
export * from "./monitors";
export * from "./runs";
export * from "./specifications";
export * from "./telemetry";
export * from "./usage";
export * from "./users";
export * from "./vault";
export * from "./webhooks";
export * from "./workflows";
