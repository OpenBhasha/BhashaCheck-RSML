import { MEMBER_ROLES, type TagOverrides } from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";

export const memberRole = pgEnum("member_role", MEMBER_ROLES);

export const projects = pgTable(
  "projects",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    description: text().notNull().default(""),
    defaultCodeMixLanguage: text(),
    defaultDialect: text(),
    defaultAccent: text(),
    defaultDomain: text(),
    tagOverrides: jsonb().$type<TagOverrides>().notNull().default({}),
    rsmlEnabled: boolean().notNull().default(true),
    annotatorFilters: boolean().notNull().default(true),
    annotatorSorting: boolean().notNull().default(true),
    navigationButtons: boolean().notNull().default(false),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [check("projects_name_length", sql`char_length(${t.name}) between 1 and 200`)],
);

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roles: memberRole().array().notNull(),
    addedBy: uuid()
      .notNull()
      .references(() => users.id),
    addedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
    check("project_members_roles_not_empty", sql`cardinality(${t.roles}) >= 1`),
  ],
);
