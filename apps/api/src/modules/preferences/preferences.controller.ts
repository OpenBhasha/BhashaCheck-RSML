import { type Preferences, preferencesSchema } from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import type { PreferencesService } from "./preferences.service";

export type PreferencesController = Record<"get" | "replace", RequestHandler>;

export function createPreferencesController(
  preferences: PreferencesService,
): PreferencesController {
  return {
    get: async (req, res) => {
      const body: Preferences = await preferences.get(authUser(req).id);
      res.json(body);
    },
    replace: async (req, res) => {
      const input = preferencesSchema.parse(req.body);
      const body: Preferences = await preferences.replace(authUser(req).id, input);
      res.json(body);
    },
  };
}
