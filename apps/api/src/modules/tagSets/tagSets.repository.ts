import type { TagOverrides } from "@bhashacheck/contracts";
import { and, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "../../db/client";
import { projects, segments, tasks } from "../../db/schema";

export async function findOverrides(
  executor: Executor,
  projectId: string,
): Promise<TagOverrides | undefined> {
  const [row] = await executor
    .select({ tagOverrides: projects.tagOverrides })
    .from(projects)
    .where(eq(projects.id, projectId));
  return row?.tagOverrides;
}

export async function lockOverrides(tx: Tx, projectId: string): Promise<TagOverrides | undefined> {
  const [row] = await tx
    .select({ tagOverrides: projects.tagOverrides })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("update");
  return row?.tagOverrides;
}

export async function saveOverrides(
  tx: Tx,
  projectId: string,
  tagOverrides: TagOverrides,
): Promise<void> {
  await tx.update(projects).set({ tagOverrides }).where(eq(projects.id, projectId));
}

export async function segmentTextsContaining(
  executor: Executor,
  projectId: string,
  needle: string,
): Promise<{ taskId: string; rsml: string }[]> {
  return executor
    .select({ taskId: segments.taskId, rsml: segments.rsml })
    .from(segments)
    .innerJoin(tasks, eq(tasks.id, segments.taskId))
    .where(
      and(
        eq(tasks.projectId, projectId),
        sql`strpos(lower(${segments.rsml}), lower(${needle})) > 0`,
      ),
    );
}
