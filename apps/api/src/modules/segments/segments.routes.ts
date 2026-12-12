import { Router } from "express";
import { trackEdit } from "../../http/middleware/editSession";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import { createSegmentsController } from "./segments.controller";
import type { SegmentsService } from "./segments.service";

export function segmentRoutes({
  segments,
  editSessions,
}: {
  segments: SegmentsService;
  editSessions: EditSessionsService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createSegmentsController(segments);
  const track = trackEdit(editSessions);
  router.post("/segments", track, controller.create);
  router.post("/segments/verify-all", track, controller.verifyAll);
  router.patch("/segments/:segmentId", track, controller.update);
  router.delete("/segments/:segmentId", track, controller.remove);
  router.post("/segments/:segmentId/merge-next", track, controller.mergeNext);
  router.post("/segments/:segmentId/split", track, controller.split);
  return router;
}
