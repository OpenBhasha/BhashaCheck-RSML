import { and, desc, eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { single } from "../../db/rows";
import { transcriptVersions } from "../../db/schema";

export type VersionRow = typeof transcriptVersions.$inferSelect;
export type NewVersion = typeof transcriptVersions.$inferInsert;
export type VersionTip = Pick<VersionRow, "number" | "sha256">;

export async function findLatestVersion(
  executor: Executor,
  taskId: string,
): Promise<VersionTip | undefined> {
  const [latest] = await executor
    .select({ number: transcriptVersions.number, sha256: transcriptVersions.sha256 })
    .from(transcriptVersions)
    .where(eq(transcriptVersions.taskId, taskId))
    .orderBy(desc(transcriptVersions.number))
    .limit(1);
  return latest;
}

export async function findLatestImportKey(
  executor: Executor,
  taskId: string,
): Promise<string | undefined> {
  const [latest] = await executor
    .select({ storageKey: transcriptVersions.storageKey })
    .from(transcriptVersions)
    .where(and(eq(transcriptVersions.taskId, taskId), eq(transcriptVersions.event, "imported")))
    .orderBy(desc(transcriptVersions.number))
    .limit(1);
  return latest?.storageKey;
}

export async function insertVersion(executor: Executor, values: NewVersion): Promise<VersionRow> {
  return single(await executor.insert(transcriptVersions).values(values).returning());
}

export async function deleteVersion(executor: Executor, id: string): Promise<void> {
  await executor.delete(transcriptVersions).where(eq(transcriptVersions.id, id));
}

export async function listVersions(executor: Executor, taskId: string): Promise<VersionRow[]> {
  return executor
    .select()
    .from(transcriptVersions)
    .where(eq(transcriptVersions.taskId, taskId))
    .orderBy(desc(transcriptVersions.number));
}

export async function findVersion(
  executor: Executor,
  taskId: string,
  number: number,
): Promise<VersionRow | undefined> {
  const [row] = await executor
    .select()
    .from(transcriptVersions)
    .where(and(eq(transcriptVersions.taskId, taskId), eq(transcriptVersions.number, number)));
  return row;
}
