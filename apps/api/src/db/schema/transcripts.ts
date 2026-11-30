import {
  MAX_VERSION_MESSAGE_CHARS,
  VERSION_AUTHOR_ROLES,
  VERSION_EVENTS,
} from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";
import { tasks, taskStage } from "./tasks";

export const versionEvent = pgEnum("version_event", VERSION_EVENTS);

export const versionAuthorRole = pgEnum("version_author_role", VERSION_AUTHOR_ROLES);

export const transcriptVersions = pgTable(
  "transcript_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    stage: taskStage().notNull(),
    event: versionEvent().notNull(),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    authorName: text().notNull(),
    authorRole: versionAuthorRole().notNull(),
    annotatorId: uuid().references(() => users.id),
    annotatorName: text(),
    reviewerId: uuid().references(() => users.id),
    reviewerName: text(),
    message: text().notNull().default(""),
    restoredFrom: integer(),
    storageKey: text().notNull().unique("transcript_versions_storage_key_unique"),
    sha256: text().notNull(),
    parentSha256: text(),
    sizeBytes: integer().notNull(),
    segmentCount: integer().notNull(),
    verifiedCount: integer().notNull(),
    flaggedCount: integer().notNull(),
    speakerCount: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("transcript_versions_task_number_unique").on(t.taskId, t.number),
    check("transcript_versions_number_positive", sql`${t.number} >= 1`),
    check(
      "transcript_versions_message_length",
      sql`char_length(${t.message}) <= ${sql.raw(String(MAX_VERSION_MESSAGE_CHARS))}`,
    ),
    check("transcript_versions_sha256_hex", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check(
      "transcript_versions_parent_sha256_hex",
      sql`${t.parentSha256} is null or ${t.parentSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "transcript_versions_restored_from_matches_event",
      sql`(${t.event} = 'restored') = (${t.restoredFrom} is not null)`,
    ),
  ],
);
