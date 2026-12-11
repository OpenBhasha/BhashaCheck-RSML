import { DEFAULT_SPEAKER_ID, type SegmentSnapshot } from "@bhashacheck/contracts";
import { and, asc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Executor, Tx } from "../../db/client";
import { single } from "../../db/rows";
import { segments, speakers } from "../../db/schema";

export type SegmentRow = typeof segments.$inferSelect;
export type SegmentWrite = Partial<SegmentSnapshot> &
  Partial<Pick<SegmentRow, "attributes">> &
  Partial<WordStats> & { updatedBy: string };
export type WordStats = Pick<SegmentRow, "words" | "draftRsml" | "draftWords" | "wordErrors">;
export type NewSegment = Pick<SegmentRow, "taskId" | "startMs" | "endMs" | "updatedBy"> & {
  speakerId: number | null | "default";
} & Partial<WordStats>;

const inOrder = [asc(segments.startMs), asc(segments.id)];

function inTask(taskId: string, ...conditions: SQL[]): SQL | undefined {
  return and(eq(segments.taskId, taskId), ...conditions);
}

function defaultSpeakerOf(taskId: string): SQL {
  return sql`(select ${speakers.id} from ${speakers} where ${speakers.taskId} = ${taskId} and ${speakers.id} = ${DEFAULT_SPEAKER_ID})`;
}

export function snapshotOf(row: SegmentRow): SegmentSnapshot {
  return {
    startMs: row.startMs,
    endMs: row.endMs,
    rsml: row.rsml,
    speakerId: row.speakerId,
    verified: row.verified,
    flagged: row.flagged,
    note: row.note,
  };
}

export async function listSegments(executor: Executor, taskId: string): Promise<SegmentRow[]> {
  return executor
    .select()
    .from(segments)
    .where(inTask(taskId))
    .orderBy(...inOrder);
}

export async function findSegment(
  executor: Executor,
  taskId: string,
  id: string,
): Promise<SegmentRow | undefined> {
  const [row] = await executor
    .select()
    .from(segments)
    .where(inTask(taskId, eq(segments.id, id)));
  return row;
}

export async function findNextSegment(
  executor: Executor,
  segment: SegmentRow,
): Promise<SegmentRow | undefined> {
  const [row] = await executor
    .select()
    .from(segments)
    .where(
      inTask(
        segment.taskId,
        sql`(${segments.startMs}, ${segments.id}) > (${segment.startMs}, ${segment.id})`,
      ),
    )
    .orderBy(...inOrder)
    .limit(1);
  return row;
}

export async function findSegmentsWithSpeaker(
  executor: Executor,
  taskId: string,
  speakerId: number | null,
): Promise<SegmentRow[]> {
  const condition =
    speakerId === null ? isNull(segments.speakerId) : eq(segments.speakerId, speakerId);
  return executor.select().from(segments).where(inTask(taskId, condition));
}

export async function findSegmentsWithVerified(
  executor: Executor,
  taskId: string,
  verified: boolean,
): Promise<SegmentRow[]> {
  return executor
    .select()
    .from(segments)
    .where(inTask(taskId, eq(segments.verified, verified)));
}

export async function insertSegment(tx: Tx, values: NewSegment): Promise<SegmentRow> {
  const speakerId =
    values.speakerId === "default" ? defaultSpeakerOf(values.taskId) : values.speakerId;
  return single(
    await tx
      .insert(segments)
      .values({ ...values, speakerId })
      .returning(),
  );
}

export type FullSegment = NewSegment &
  Pick<SegmentRow, "rsml" | "verified" | "flagged" | "note" | "attributes">;

const INSERT_BATCH = 500;

export async function insertSegmentRows(tx: Tx, rows: readonly FullSegment[]): Promise<string[]> {
  const ids: string[] = [];
  for (let at = 0; at < rows.length; at += INSERT_BATCH) {
    const values = rows.slice(at, at + INSERT_BATCH).map((row) => ({
      ...row,
      speakerId: row.speakerId === "default" ? defaultSpeakerOf(row.taskId) : row.speakerId,
    }));
    const inserted = await tx.insert(segments).values(values).returning({ id: segments.id });
    ids.push(...inserted.map((row) => row.id));
  }
  return ids;
}

export async function listTaskIdsToRestore(executor: Executor): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ taskId: segments.taskId })
    .from(segments)
    .where(or(isNull(segments.attributes), isNull(segments.words)));
  return rows.map((row) => row.taskId);
}

export async function fillAttributes(
  tx: Tx,
  taskId: string,
  attributes: Record<string, string>,
  ...conditions: SQL[]
): Promise<void> {
  await tx
    .update(segments)
    .set({ attributes, updatedAt: sql`${segments.updatedAt}` })
    .where(inTask(taskId, isNull(segments.attributes), ...conditions));
}

export async function listUncounted(executor: Executor, taskId: string): Promise<SegmentRow[]> {
  return executor
    .select()
    .from(segments)
    .where(inTask(taskId, isNull(segments.words)));
}

export async function fillWordStats(tx: Tx, id: string, stats: WordStats): Promise<void> {
  await tx
    .update(segments)
    .set({ ...stats, updatedAt: sql`${segments.updatedAt}` })
    .where(eq(segments.id, id));
}

export function spanning(startMs: number, endMs: number): SQL[] {
  return [eq(segments.startMs, startMs), eq(segments.endMs, endMs)];
}

export async function deleteTaskSegments(tx: Tx, taskId: string): Promise<SegmentRow[]> {
  return tx.delete(segments).where(inTask(taskId)).returning();
}

export async function countSegments(executor: Executor, taskId: string): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(segments)
    .where(inTask(taskId));
  return row?.count ?? 0;
}

export async function updateSegment(
  tx: Tx,
  taskId: string,
  id: string,
  values: SegmentWrite,
): Promise<SegmentRow> {
  return single(
    await tx
      .update(segments)
      .set(values)
      .where(inTask(taskId, eq(segments.id, id)))
      .returning(),
  );
}

export async function updateSegments(
  tx: Tx,
  taskId: string,
  ids: readonly string[],
  values: SegmentWrite,
): Promise<void> {
  if (ids.length === 0) return;
  await tx
    .update(segments)
    .set(values)
    .where(inTask(taskId, inArray(segments.id, [...ids])));
}

export async function deleteSegment(tx: Tx, taskId: string, id: string): Promise<void> {
  await tx.delete(segments).where(inTask(taskId, eq(segments.id, id)));
}
