import { type RequestHandler, Router } from "express";
import { requireApproved } from "../../http/middleware/auth";
import { createProgressController } from "./progress.controller";
import type { ProgressService } from "./progress.service";

export function progressRoutes({
  progress,
  authenticate,
}: {
  progress: ProgressService;
  authenticate: RequestHandler;
}): Router {
  const router = Router();
  const controller = createProgressController(progress);
  router.use(authenticate, requireApproved);
  router.get("/", controller.overall);
  return router;
}

export function projectProgressRoutes({ progress }: { progress: ProgressService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createProgressController(progress);
  router.get("/progress", controller.forProject);
  return router;
}
