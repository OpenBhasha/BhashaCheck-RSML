import { type RequestHandler, Router } from "express";
import { requireApproved } from "../../http/middleware/auth";
import { createPreferencesController } from "./preferences.controller";
import type { PreferencesService } from "./preferences.service";

export function preferencesRoutes({
  preferences,
  authenticate,
}: {
  preferences: PreferencesService;
  authenticate: RequestHandler;
}): Router {
  const router = Router();
  const controller = createPreferencesController(preferences);
  router.use(authenticate, requireApproved);
  router.get("/", controller.get);
  router.put("/", controller.replace);
  return router;
}
