import { RENDER_MODES, USER_ROLES, USER_STATUSES } from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", USER_ROLES);

export const userStatus = pgEnum("user_status", USER_STATUSES);

export const renderMode = pgEnum("render_mode", RENDER_MODES);

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    email: text().notNull(),
    passwordHash: text().notNull(),
    role: userRole().notNull().default("annotator"),
    status: userStatus().notNull().default("pending"),
    isRoot: boolean().notNull().default(false),
    approvedBy: uuid().references((): AnyPgColumn => users.id),
    approvedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("users_email_lower_unique").on(sql`lower(${t.email})`),
    index("users_status_idx").on(t.status),
    uniqueIndex("users_single_root")
      .on(t.isRoot)
      .where(sql`${t.isRoot}`),
    check(
      "users_root_is_active_super_admin",
      sql`not ${t.isRoot} or (${t.role} = 'super_admin' and ${t.status} = 'approved')`,
    ),
    check("users_name_length", sql`char_length(${t.name}) between 1 and 200`),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid().notNull(),
    tokenHash: text().notNull().unique("refresh_tokens_token_hash_unique"),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("refresh_tokens_user_idx").on(t.userId),
    index("refresh_tokens_family_idx").on(t.familyId),
  ],
);

export const userPreferences = pgTable(
  "user_preferences",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    zoom: integer().notNull().default(40),
    speed: real().notNull().default(1),
    fontSize: integer().notNull().default(16),
    renderMode: renderMode().notNull().default("normalized"),
    hideDisfluencies: boolean().notNull().default(true),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("user_preferences_zoom_range", sql`${t.zoom} between 10 and 300`),
    check("user_preferences_font_size_range", sql`${t.fontSize} between 12 and 20`),
    check("user_preferences_speed_values", sql`${t.speed} in (0.5, 0.75, 1, 1.25, 1.5, 2)`),
  ],
);

export const passwordResets = pgTable("password_resets", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text().notNull().unique("password_resets_token_hash_unique"),
  createdBy: uuid()
    .notNull()
    .references(() => users.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  usedAt: timestamp({ withTimezone: true }),
});
