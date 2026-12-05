import { sqliteTable, text, integer, primaryKey } from "drizzle-orm/sqlite-core";
import { timestamps } from "./common";
import { folders } from "./collections";
import { workspaces } from "./users";

export const specifications = sqliteTable("specifications", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  format: text("format").$type<import("@/core/specifications/model").SpecificationFormat>().notNull(),
  revision: integer("revision").notNull().default(1),
  ...timestamps,
});
export const specificationVersions = sqliteTable(
  "specification_versions",
  {
    specificationId: text("specification_id")
      .notNull()
      .references(() => specifications.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    entrypoint: text("entrypoint").notNull(),
    files: text("files", { mode: "json" })
      .$type<import("@/core/specifications/model").SpecificationSource["files"]>()
      .notNull(),
    label: text("label").notNull().default(""),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.specificationId, t.version] })],
);

export const specificationLinks = sqliteTable("specification_links", {
  folderId: text("folder_id")
    .primaryKey()
    .references(() => folders.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  specificationId: text("specification_id")
    .notNull()
    .references(() => specifications.id, { onDelete: "cascade" }),
  specVersion: integer("spec_version").notNull(),
  revision: integer("revision").notNull().default(1),
  baseline: text("baseline", { mode: "json" })
    .$type<import("@/server/specification-sync").SyncBaseline>()
    .notNull(),
  ...timestamps,
});
