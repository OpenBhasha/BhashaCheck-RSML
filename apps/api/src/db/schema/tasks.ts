import { TASK_STATUSES } from "@bhashacheck/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";
import { projects } from "./projects";

export const taskStatus = pgEnum("task_status", TASK_STATUSES);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text().notNull(),
    status: taskStatus().notNull().default("unassigned"),
    assigneeId: uuid().references(() => users.id),
    audioStorageKey: text().notNull().unique("tasks_audio_storage_key_unique"),
    audioOriginalName: text().notNull(),
    audioMimeType: text().notNull(),
    audioSizeBytes: bigint({ mode: "number" }).notNull(),
    audioDurationMs: integer().notNull(),
    nextSpeakerId: integer().notNull().default(1),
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
    check("tasks_name_length", sql`char_length(${t.name}) between 1 and 200`),
    check(
      "tasks_assignee_matches_status",
      sql`(${t.status} = 'unassigned') = (${t.assigneeId} is null)`,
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
