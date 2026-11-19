import { and, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { Executor, Tx } from "../../db/client";
import { segmentRevisions, users } from "../../db/schema";

export type NewRevision = typeof segmentRevisions.$inferInsert;
export type RevisionRecord = typeof segmentRevisions.$inferSelect & { editorName: string };

const COLLAPSE_WINDOW = sql`interval '60 seconds'`;

export async function segmentsWithRecentUpdateBy(
  tx: Tx,
  segmentIds: readonly string[],
  editorId: string,
): Promise<Set<string>> {
  if (segmentIds.length === 0) return new Set();
  const latest = tx
    .selectDistinctOn([segmentRevisions.segmentId], {
      segmentId: segmentRevisions.segmentId,
      action: segmentRevisions.action,
      editedBy: segmentRevisions.editedBy,
      editedAt: segmentRevisions.editedAt,
    })
    .from(segmentRevisions)
    .where(inArray(segmentRevisions.segmentId, [...segmentIds]))
    .orderBy(segmentRevisions.segmentId, desc(segmentRevisions.editedAt), desc(segmentRevisions.id))
    .as("latest");
  const rows = await tx
    .select({ segmentId: latest.segmentId })
    .from(latest)
    .where(
      and(
        eq(latest.action, "update"),
        eq(latest.editedBy, editorId),
        sql`${latest.editedAt} > now() - ${COLLAPSE_WINDOW}`,
      ),
    );
  return new Set(rows.map((row) => row.segmentId));
}

export async function insertRevisions(tx: Tx, rows: NewRevision[]): Promise<void> {
  if (rows.length > 0) await tx.insert(segmentRevisions).values(rows);
}

function selectRecords(executor: Executor) {
  return executor
    .select({ ...getTableColumns(segmentRevisions), editorName: users.name })
    .from(segmentRevisions)
    .innerJoin(users, eq(users.id, segmentRevisions.editedBy));
}

const newestFirst = [desc(segmentRevisions.editedAt), desc(segmentRevisions.id)];

export async function listSegmentRevisions(
  executor: Executor,
  taskId: string,
  segmentId: string,
): Promise<RevisionRecord[]> {
  return selectRecords(executor)
    .where(and(eq(segmentRevisions.taskId, taskId), eq(segmentRevisions.segmentId, segmentId)))
    .orderBy(...newestFirst);
}

export async function listTaskRevisions(
  executor: Executor,
  taskId: string,
  page: { before?: number | undefined; limit: number },
): Promise<RevisionRecord[]> {
  const conditions = [eq(segmentRevisions.taskId, taskId)];
  if (page.before !== undefined) {
    conditions.push(
      sql`(${segmentRevisions.editedAt}, ${segmentRevisions.id}) < (select edited_at, id from segment_revisions where id = ${page.before})`,
    );
  }
  return selectRecords(executor)
    .where(and(...conditions))
    .orderBy(...newestFirst)
    .limit(page.limit);
}
