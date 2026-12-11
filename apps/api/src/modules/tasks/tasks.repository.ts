import type { Task, TaskStage, TaskStatus } from "@bhashacheck/contracts";
import { and, asc, eq, getTableColumns, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Executor, Tx } from "../../db/client";
import { single } from "../../db/rows";
import { projects, segments, tasks, users } from "../../db/schema";

export type NewTask = typeof tasks.$inferInsert;
export type TaskPatch = Partial<
  Pick<
    NewTask,
    "name" | "stage" | "status" | "assigneeId" | "reviewerId" | "completedAt" | "metadata"
  >
>;
export type TaskGuard = { stage: TaskStage; statuses: readonly TaskStatus[] };
export type LockedTask = Pick<
  typeof tasks.$inferSelect,
  "id" | "projectId" | "stage" | "status" | "assigneeId" | "reviewerId" | "audioDurationMs"
>;
export type TaskRecord = typeof tasks.$inferSelect & {
  assigneeName: string | null;
  reviewerName: string | null;
  projectName: string;
  scores: Task["scores"];
};
export type TaskFilter = {
  stage?: TaskStage | undefined;
  status?: TaskStatus | undefined;
  assigneeId?: string | undefined;
  reviewerId?: string | undefined;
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

function selectRecords(executor: Executor) {
  return executor
    .select({
      ...getTableColumns(tasks),
      assigneeName: assignee.name,
      reviewerName: reviewer.name,
      projectName: projects.name,
      scores: segmentScores,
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
