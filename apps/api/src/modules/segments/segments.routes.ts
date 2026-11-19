import { Router } from "express";
import { createSegmentsController } from "./segments.controller";
import type { SegmentsService } from "./segments.service";

export function segmentRoutes({ segments }: { segments: SegmentsService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createSegmentsController(segments);
  router.post("/segments", controller.create);
  router.post("/segments/verify-all", controller.verifyAll);
  router.patch("/segments/:segmentId", controller.update);
  router.delete("/segments/:segmentId", controller.remove);
  router.post("/segments/:segmentId/merge-next", controller.mergeNext);
  router.post("/segments/:segmentId/split", controller.split);
  return router;
}
