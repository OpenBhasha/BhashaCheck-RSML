import { TASK_STAGES, TASK_STATUSES, type VersionAuthorRole } from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  json,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";
import { projects } from "./projects";

export const taskStage = pgEnum("task_stage", TASK_STAGES);

export const taskStatus = pgEnum("task_status", TASK_STATUSES);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text().notNull(),
    stage: taskStage().notNull().default("transcription"),
    status: taskStatus().notNull().default("unassigned"),
    assigneeId: uuid().references(() => users.id),
    reviewerId: uuid().references(() => users.id),
    pendingEditorId: uuid().references(() => users.id),
    pendingEditorRole: text().$type<VersionAuthorRole>(),
    pendingEditAt: timestamp({ withTimezone: true }),
    audioStorageKey: text().notNull().unique("tasks_audio_storage_key_unique"),
    audioOriginalName: text().notNull(),
    audioMimeType: text().notNull(),
    audioSizeBytes: bigint({ mode: "number" }).notNull(),
    audioDurationMs: integer().notNull(),
    audioPeaksKey: text(),
    nextSpeakerId: integer().notNull().default(1),
    metadata: json().$type<Record<string, string>>().notNull().default({}),
    draftText: text(),
    defaultDialect: text(),
    defaultAccent: text(),
    defaultDomain: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    completedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("tasks_project_status_idx").on(t.projectId, t.status),
    index("tasks_assignee_status_idx").on(t.assigneeId, t.status),
    index("tasks_reviewer_status_idx").on(t.reviewerId, t.status),
    check("tasks_name_length", sql`char_length(${t.name}) between 1 and 200`),
    check(
      "tasks_worker_matches_status",
      sql`case when ${t.stage} = 'transcription' then (${t.status} = 'unassigned') = (${t.assigneeId} is null) else ${t.assigneeId} is not null and (${t.status} = 'unassigned') = (${t.reviewerId} is null) end`,
    ),
    check(
      "tasks_completed_after_verification",
      sql`${t.status} <> 'completed' or ${t.stage} = 'verification'`,
    ),
    check(
      "tasks_completed_at_matches_status",
      sql`(${t.status} = 'completed') = (${t.completedAt} is not null)`,
    ),
    check("tasks_audio_duration_positive", sql`${t.audioDurationMs} > 0`),
    check("tasks_audio_size_positive", sql`${t.audioSizeBytes} > 0`),
    check("tasks_next_speaker_id_positive", sql`${t.nextSpeakerId} >= 1`),
  ],
);

export const taskViewers = pgTable(
  "task_viewers",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedBy: uuid()
      .notNull()
      .references(() => users.id),
    addedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.userId] }),
    index("task_viewers_user_idx").on(t.userId),
  ],
);
