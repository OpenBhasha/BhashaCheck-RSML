import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { refreshTokens } from "../../db/schema";

export type NewRefreshToken = typeof refreshTokens.$inferInsert;

export async function insertRefreshToken(
  executor: Executor,
  values: NewRefreshToken,
): Promise<void> {
  await executor.insert(refreshTokens).values(values);
}

export async function claimRefreshToken(
  executor: Executor,
  id: string,
  tokenHash: string,
): Promise<boolean> {
  const claimed = await executor
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(refreshTokens.id, id),
        eq(refreshTokens.tokenHash, tokenHash),
        isNull(refreshTokens.revokedAt),
        gt(refreshTokens.expiresAt, sql`now()`),
      ),
    )
    .returning({ id: refreshTokens.id });
  return claimed.length === 1;
}

export async function revokeRefreshFamily(executor: Executor, familyId: string): Promise<void> {
  await executor
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

export async function revokeRefreshTokensForUser(
  executor: Executor,
  userId: string,
): Promise<void> {
  await executor
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
}
