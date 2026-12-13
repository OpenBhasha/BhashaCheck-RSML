import type { TagDefaultKey } from "@bhashacheck/contracts";
import type { Task, TaskStage, TaskStatus } from "@bhashacheck/contracts";
import { and, asc, eq, getTableColumns, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { LONGEST_ACTIVE_GAP_SECONDS } from "../../lib/activeTime";
import type { Executor, Tx } from "../../db/client";
import { single } from "../../db/rows";
import { sharedWith } from "../../db/sharedTasks";
import { projects, segmentRevisions, segments, tasks, users } from "../../db/schema";

export type NewTask = typeof tasks.$inferInsert;
export type TaskPatch = Partial<
  Pick<
    NewTask,
    | "name"
    | TagDefaultKey
    | "stage"
    | "status"
    | "assigneeId"
    | "reviewerId"
    | "completedAt"
    | "metadata"
    | "pendingEditorId"
    | "pendingEditorRole"
    | "pendingEditAt"
  >
>;
export type TaskGuard = { stage: TaskStage; statuses: readonly TaskStatus[] };
export type LockedTask = Pick<
  typeof tasks.$inferSelect,
  | "id"
  | "projectId"
  | "stage"
  | "status"
  | "assigneeId"
  | "reviewerId"
  | "audioDurationMs"
  | "pendingEditorId"
  | "pendingEditorRole"
  | "pendingEditAt"
>;
export type TaskRecord = Omit<typeof tasks.$inferSelect, "draftText"> & {
  assigneeName: string | null;
  reviewerName: string | null;
  projectName: string;
  scores: Task["scores"];
  progress: Task["progress"];
};
export type TaskFilter = {
  stage?: TaskStage | undefined;
  status?: TaskStatus | undefined;
  assigneeId?: string | undefined;
  reviewerId?: string | undefined;
  visibleTo?: { userId: string; ownWork: boolean } | undefined;
};

const assignee = alias(users, "assignee");
const reviewer = alias(users, "reviewer");

const SHORT_NUMBER = "^-?[0-9]{1,15}([.][0-9]{1,15})?$";

const segmentScores = sql<Task["scores"]>`(
  select coalesce(
    json_object_agg(stat.key, json_build_object('mean', stat.mean, 'min', stat.min, 'max', stat.max)),
    '{}'
  )
  from (
    select
      attribute.key,
      round(avg(attribute.value::numeric), 3)::float8 as mean,
      min(attribute.value::numeric)::float8 as min,
      max(attribute.value::numeric)::float8 as max
    from ${segments} cross join lateral json_each_text(${segments.attributes}) as attribute
    where ${segments.taskId} = ${tasks}.id and attribute.value ~ ${SHORT_NUMBER}
    group by attribute.key
  ) as stat
)`;

function coveredMs(spans: SQL): SQL {
  return sql`(
    select coalesce(sum(greatest(0, end_ms - greatest(start_ms, reach))), 0)::int
    from (
      select start_ms, end_ms, coalesce(max(end_ms) over (
        order by start_ms, end_ms rows between unbounded preceding and 1 preceding
      ), 0) as reach
      from (${spans}) as span
    ) as swept
  )`;
}

const verifiedPrefix = sql`
  select 0 as start_ms, coalesce(max(end_ms), 0) as end_ms from cue
  where start_ms < coalesce((select min(start_ms) from cue where not verified), 2147483647)
`;

const activeByEditor = sql`
  select editor, round(sum(gap) * 1000)::int as ms
  from (
    select ${segmentRevisions.editedBy} as editor, extract(epoch from ${segmentRevisions.editedAt}
      - lag(${segmentRevisions.editedAt}) over (
        partition by ${segmentRevisions.editedBy} order by ${segmentRevisions.editedAt}
      )) as gap
    from ${segmentRevisions}
    where ${segmentRevisions.taskId} = ${tasks}.id
  ) as pause
  where gap <= ${LONGEST_ACTIVE_GAP_SECONDS}
  group by editor
`;

const segmentProgress = sql<Task["progress"]>`(
  with cue as (
    select ${segments.startMs}, ${segments.endMs}, ${segments.verified}, ${segments.flagged},
      ${segments.speakerId}, btrim(${segments.rsml}) <> '' as transcribed,
      ${segments.words}, ${segments.draftWords}, ${segments.wordErrors},
      ${segments.verified} and ${segments.words} > 0 and ${segments.wordErrors} is not null
        as compared
    from ${segments}
    where ${segments.taskId} = ${tasks}.id
  ), active as (${activeByEditor})
  select json_build_object(
    'segments', count(*),
    'transcribed', count(*) filter (where transcribed),
    'verified', count(*) filter (where verified),
    'flagged', count(*) filter (where flagged),
    'speakers', count(distinct speaker_id),
    'segmentMs', ${coveredMs(sql`select start_ms, end_ms from cue`)},
    'verifiedMs', ${coveredMs(sql`select start_ms, end_ms from cue where verified`)},
    'verifiedRawMs', ${coveredMs(sql`select start_ms, end_ms from cue where verified union all ${verifiedPrefix}`)},
    'activeMs', (select coalesce(sum(ms), 0) from active),
    'activeByPerson', (
      select coalesce(
        json_agg(json_build_object('id', ${users.id}, 'name', ${users.name}, 'activeMs', active.ms)
          order by active.ms desc, ${users.name}),
        '[]'
      )
      from active join ${users} on ${users.id} = active.editor
      where active.ms > 0
    ),
    'words', coalesce(sum(words), 0),
    'verifiedWords', coalesce(sum(words) filter (where verified), 0),
    'comparedSegments', count(*) filter (where compared),
    'segmentWer',
      round((avg(word_errors::numeric / nullif(words, 0)) filter (where compared)), 4)::float8,
    'comparedMinutes', count(distinct start_ms / 60000) filter (where compared),
    'minuteWer', (
      select round(avg(wer), 4)::float8 from (
        select sum(word_errors)::numeric / sum(words) as wer from cue
        where compared group by start_ms / 60000
      ) as minute
    ),
    'wordsDelta', case when bool_and(verified) then sum(words - draft_words) end
  )
  from cue
)`;

const recordColumns = Object.fromEntries(
  Object.entries(getTableColumns(tasks)).filter(([name]) => name !== "draftText"),
) as Omit<ReturnType<typeof getTableColumns<typeof tasks>>, "draftText">;

function selectRecords(executor: Executor) {
  return executor
    .select({
      ...recordColumns,
      assigneeName: assignee.name,
      reviewerName: reviewer.name,
      projectName: projects.name,
      scores: segmentScores,
      progress: segmentProgress,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .leftJoin(reviewer, eq(reviewer.id, tasks.reviewerId));
}

export async function insertTask(executor: Executor, values: NewTask): Promise<string> {
  return single(await executor.insert(tasks).values(values).returning({ id: tasks.id })).id;
}

export async function findTaskRecord(
  executor: Executor,
  id: string,
): Promise<TaskRecord | undefined> {
  const [record] = await selectRecords(executor).where(eq(tasks.id, id));
  return record;
}

export async function listAllTaskRecords(executor: Executor): Promise<TaskRecord[]> {
  return selectRecords(executor).orderBy(asc(tasks.createdAt), asc(tasks.id));
}

export async function listTaskRecords(
  executor: Executor,
  projectId: string,
  filter: TaskFilter,
): Promise<TaskRecord[]> {
  const conditions: SQL[] = [eq(tasks.projectId, projectId)];
  if (filter.stage) conditions.push(eq(tasks.stage, filter.stage));
  if (filter.status) conditions.push(eq(tasks.status, filter.status));
  if (filter.assigneeId) conditions.push(eq(tasks.assigneeId, filter.assigneeId));
  if (filter.reviewerId) conditions.push(eq(tasks.reviewerId, filter.reviewerId));
  if (filter.visibleTo) {
    const { userId, ownWork } = filter.visibleTo;
    conditions.push(
      ownWork
        ? sql`(${tasks.assigneeId} = ${userId} or ${tasks.reviewerId} = ${userId} or ${sharedWith(userId)})`
        : sharedWith(userId),
    );
  }
  return selectRecords(executor)
    .where(and(...conditions))
    .orderBy(asc(tasks.createdAt), asc(tasks.id));
}

export async function lockTask(tx: Tx, id: string): Promise<LockedTask | undefined> {
  const [task] = await tx
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      stage: tasks.stage,
      status: tasks.status,
      assigneeId: tasks.assigneeId,
      reviewerId: tasks.reviewerId,
      audioDurationMs: tasks.audioDurationMs,
      pendingEditorId: tasks.pendingEditorId,
      pendingEditorRole: tasks.pendingEditorRole,
      pendingEditAt: tasks.pendingEditAt,
    })
    .from(tasks)
    .where(eq(tasks.id, id))
    .for("update");
  return task;
}

export async function takeNextSpeakerId(tx: Tx, id: string): Promise<number> {
  const rows = await tx
    .update(tasks)
    .set({ nextSpeakerId: sql`${tasks.nextSpeakerId} + 1` })
    .where(eq(tasks.id, id))
    .returning({ speakerId: sql<number>`${tasks.nextSpeakerId} - 1` });
  return single(rows).speakerId;
}

export async function raiseNextSpeakerId(tx: Tx, id: string, atLeast: number): Promise<void> {
  await tx
    .update(tasks)
    .set({ nextSpeakerId: sql`greatest(${tasks.nextSpeakerId}, ${atLeast})` })
    .where(eq(tasks.id, id));
}

export async function updateTask(
  executor: Executor,
  id: string,
  patch: TaskPatch,
  guard?: TaskGuard,
): Promise<boolean> {
  const conditions: SQL[] = [eq(tasks.id, id)];
  if (guard) {
    conditions.push(eq(tasks.stage, guard.stage), inArray(tasks.status, [...guard.statuses]));
  }
  const updated = await executor
    .update(tasks)
    .set(patch)
    .where(and(...conditions))
    .returning({ id: tasks.id });
  return updated.length === 1;
}

export async function findDraftText(executor: Executor, id: string): Promise<string | null> {
  const [task] = await executor
    .select({ draftText: tasks.draftText })
    .from(tasks)
    .where(eq(tasks.id, id));
  return task?.draftText ?? null;
}

export async function setDraftText(
  executor: Executor,
  id: string,
  draftText: string,
): Promise<void> {
  await executor
    .update(tasks)
    .set({ draftText, updatedAt: sql`${tasks.updatedAt}` })
    .where(eq(tasks.id, id));
}

export async function listTaskIdsWithoutDraft(executor: Executor): Promise<string[]> {
  const rows = await executor.select({ id: tasks.id }).from(tasks).where(isNull(tasks.draftText));
  return rows.map((row) => row.id);
}

export async function restoreTaskMetadata(
  executor: Executor,
  id: string,
  metadata: Record<string, string>,
): Promise<void> {
  await executor
    .update(tasks)
    .set({ metadata, updatedAt: sql`${tasks.updatedAt}` })
    .where(eq(tasks.id, id));
}

export type TaskFiles = { id: string; audioStorageKey: string; audioPeaksKey: string | null };

const fileColumns = {
  id: tasks.id,
  audioStorageKey: tasks.audioStorageKey,
  audioPeaksKey: tasks.audioPeaksKey,
};

export async function deleteTask(executor: Executor, id: string): Promise<TaskFiles | undefined> {
  const [deleted] = await executor.delete(tasks).where(eq(tasks.id, id)).returning(fileColumns);
  return deleted;
}

export async function listTasksWithoutPeaks(executor: Executor): Promise<TaskFiles[]> {
  return executor.select(fileColumns).from(tasks).where(isNull(tasks.audioPeaksKey));
}

export async function setPeaksKey(executor: Executor, id: string, key: string): Promise<void> {
  await executor.update(tasks).set({ audioPeaksKey: key }).where(eq(tasks.id, id));
}

const UNFINISHED: readonly TaskStatus[] = ["assigned", "in_progress"];

export async function releaseAnnotator(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<number> {
  const released = await executor
    .update(tasks)
    .set({ status: "unassigned", assigneeId: null })
    .where(
      and(
        eq(tasks.projectId, projectId),
        eq(tasks.assigneeId, userId),
        eq(tasks.stage, "transcription"),
        inArray(tasks.status, [...UNFINISHED]),
      ),
    )
    .returning({ id: tasks.id });
  return released.length;
}

export async function releaseReviewer(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<number> {
  const reviewing = await executor
    .update(tasks)
    .set({ status: "unassigned", reviewerId: null })
    .where(
      and(
        eq(tasks.projectId, projectId),
        eq(tasks.reviewerId, userId),
        eq(tasks.stage, "verification"),
        inArray(tasks.status, [...UNFINISHED]),
      ),
    )
    .returning({ id: tasks.id });
  await executor
    .update(tasks)
    .set({ reviewerId: null })
    .where(
      and(
        eq(tasks.projectId, projectId),
        eq(tasks.reviewerId, userId),
        eq(tasks.stage, "transcription"),
      ),
    );
  return reviewing.length;
}

export async function listTaskFiles(executor: Executor, projectId: string): Promise<TaskFiles[]> {
  return executor.select(fileColumns).from(tasks).where(eq(tasks.projectId, projectId));
}

export async function storageKeyInUse(executor: Executor, key: string): Promise<boolean> {
  return (await executor.$count(tasks, eq(tasks.audioStorageKey, key))) > 0;
}
