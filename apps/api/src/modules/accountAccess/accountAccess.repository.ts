import { and, eq, gt, isNull, type SQL, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { passwordResets } from "../../db/schema";

export type NewPasswordReset = Pick<
  typeof passwordResets.$inferInsert,
  "userId" | "tokenHash" | "createdBy" | "expiresAt"
>;

function usable(tokenHash: string): SQL | undefined {
  return and(
    eq(passwordResets.tokenHash, tokenHash),
    isNull(passwordResets.usedAt),
    gt(passwordResets.expiresAt, sql`now()`),
  );
}

export async function replacePasswordReset(
  executor: Executor,
  reset: NewPasswordReset,
): Promise<void> {
  await executor
    .insert(passwordResets)
    .values(reset)
    .onConflictDoUpdate({
      target: passwordResets.userId,
      set: { ...reset, createdAt: sql`now()`, usedAt: null },
    });
}

export async function findUsableResetUser(
  executor: Executor,
  tokenHash: string,
): Promise<string | undefined> {
  const [row] = await executor
    .select({ userId: passwordResets.userId })
    .from(passwordResets)
    .where(usable(tokenHash));
  return row?.userId;
}

export async function claimPasswordReset(
  executor: Executor,
  tokenHash: string,
): Promise<string | undefined> {
  const [row] = await executor
    .update(passwordResets)
    .set({ usedAt: sql`now()` })
    .where(usable(tokenHash))
    .returning({ userId: passwordResets.userId });
  return row?.userId;
}
