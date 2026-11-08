import { DEFAULT_PREFERENCES, type Preferences, preferencesSchema } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import { findPreferences, type PreferencesRow, upsertPreferences } from "./preferences.repository";

export type PreferencesService = {
  get: (userId: string) => Promise<Preferences>;
  replace: (userId: string, preferences: Preferences) => Promise<Preferences>;
};

function toPreferences(row: PreferencesRow): Preferences {
  return preferencesSchema.parse({
    zoom: row.zoom,
    speed: row.speed,
    fontSize: row.fontSize,
    renderMode: row.renderMode,
    hideDisfluencies: row.hideDisfluencies,
  });
}

export function createPreferencesService({ db }: { db: Db }): PreferencesService {
  return {
    get: async (userId) => {
      const row = await findPreferences(db, userId);
      return row ? toPreferences(row) : DEFAULT_PREFERENCES;
    },
    replace: async (userId, preferences) =>
      toPreferences(await upsertPreferences(db, userId, preferences)),
  };
}
