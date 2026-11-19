import { Router } from "express";
import { createRevisionsController } from "./revisions.controller";
import type { RevisionsService } from "./revisions.service";

export function revisionRoutes({ revisions }: { revisions: RevisionsService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createRevisionsController(revisions);
  router.get("/revisions", controller.forTask);
  router.get("/segments/:segmentId/revisions", controller.forSegment);
  return router;
}
