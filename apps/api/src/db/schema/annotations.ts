import { REVISION_ACTIONS, SPEAKER_GENDERS, type SegmentSnapshot } from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  json,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";
import { tasks } from "./tasks";

export const speakerGender = pgEnum("speaker_gender", SPEAKER_GENDERS);

export const revisionAction = pgEnum("revision_action", REVISION_ACTIONS);

export const speakers = pgTable(
  "speakers",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    id: integer().notNull(),
    gender: speakerGender().notNull(),
    language: text(),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.id] }),
    check("speakers_id_positive", sql`${t.id} >= 1`),
  ],
);

export const segments = pgTable(
  "segments",
  {
    id: uuid().primaryKey().defaultRandom(),
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    startMs: integer().notNull(),
    endMs: integer().notNull(),
    rsml: text().notNull().default(""),
    speakerId: integer(),
    verified: boolean().notNull().default(false),
    reviewed: boolean().notNull().default(false),
    flagged: boolean().notNull().default(false),
    note: text().notNull().default(""),
    attributes: json().$type<Record<string, string>>().default({}),
    words: integer(),
    draftWords: integer(),
    wordErrors: integer(),
    updatedBy: uuid()
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "segments_speaker_fk",
      columns: [t.taskId, t.speakerId],
      foreignColumns: [speakers.taskId, speakers.id],
    }),
    index("segments_task_start_idx").on(t.taskId, t.startMs, t.id),
    check("segments_start_non_negative", sql`${t.startMs} >= 0`),
    check("segments_min_duration", sql`${t.endMs} - ${t.startMs} >= 20`),
    check("segments_rsml_length", sql`char_length(${t.rsml}) <= 20000`),
    check("segments_note_length", sql`char_length(${t.note}) <= 2000`),
  ],
);

export const segmentRevisions = pgTable(
  "segment_revisions",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    segmentId: uuid().notNull(),
    action: revisionAction().notNull(),
    previous: jsonb().$type<SegmentSnapshot>(),
    editedBy: uuid()
      .notNull()
      .references(() => users.id),
    editedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("segment_revisions_segment_idx").on(t.segmentId, t.editedAt),
    index("segment_revisions_task_idx").on(t.taskId, t.editedAt),
    check(
      "segment_revisions_previous_matches_action",
      sql`(${t.action} = 'create') = (${t.previous} is null)`,
    ),
  ],
);
