import { and, asc, eq } from "drizzle-orm";
import type { Executor, Tx } from "../../db/client";
import { single } from "../../db/rows";
import { speakers } from "../../db/schema";

export type SpeakerRow = typeof speakers.$inferSelect;
export type SpeakerPatch = Partial<Pick<SpeakerRow, "gender" | "language">>;

function speakerKey(taskId: string, id: number) {
  return and(eq(speakers.taskId, taskId), eq(speakers.id, id));
}

export async function listSpeakers(executor: Executor, taskId: string): Promise<SpeakerRow[]> {
  return executor
    .select()
    .from(speakers)
    .where(eq(speakers.taskId, taskId))
    .orderBy(asc(speakers.id));
}

export async function findSpeaker(
  executor: Executor,
  taskId: string,
  id: number,
): Promise<SpeakerRow | undefined> {
  const [row] = await executor.select().from(speakers).where(speakerKey(taskId, id));
  return row;
}

export async function insertSpeaker(tx: Tx, values: SpeakerRow): Promise<SpeakerRow> {
  return single(await tx.insert(speakers).values(values).returning());
}

export async function updateSpeaker(
  tx: Tx,
  taskId: string,
  id: number,
  patch: SpeakerPatch,
): Promise<SpeakerRow | undefined> {
  const [row] = await tx.update(speakers).set(patch).where(speakerKey(taskId, id)).returning();
  return row;
}

export async function replaceSpeakers(
  tx: Tx,
  taskId: string,
  roster: readonly SpeakerRow[],
): Promise<void> {
  await tx.delete(speakers).where(eq(speakers.taskId, taskId));
  if (roster.length > 0) await tx.insert(speakers).values([...roster]);
}

export async function deleteSpeaker(tx: Tx, taskId: string, id: number): Promise<void> {
  await tx.delete(speakers).where(speakerKey(taskId, id));
}
