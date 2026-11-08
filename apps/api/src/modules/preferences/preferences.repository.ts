import type { Preferences } from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { single } from "../../db/rows";
import { userPreferences } from "../../db/schema";

export type PreferencesRow = typeof userPreferences.$inferSelect;

export async function findPreferences(
  executor: Executor,
  userId: string,
): Promise<PreferencesRow | undefined> {
  const [row] = await executor
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));
  return row;
}

export async function upsertPreferences(
  executor: Executor,
  userId: string,
  preferences: Preferences,
): Promise<PreferencesRow> {
  return single(
    await executor
      .insert(userPreferences)
      .values({ userId, ...preferences })
      .onConflictDoUpdate({ target: userPreferences.userId, set: preferences })
      .returning(),
  );
}
