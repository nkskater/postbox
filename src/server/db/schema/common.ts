import { integer } from "drizzle-orm/sqlite-core";

/** The created_at/updated_at column pair shared by most tables. */
export const timestamps = {
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
};
