import { Router } from "express";
import { createTranscriptsController } from "./transcripts.controller";
import type { TranscriptsService } from "./transcripts.service";

export function transcriptRoutes({ transcripts }: { transcripts: TranscriptsService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createTranscriptsController(transcripts);
  router.get("/versions", controller.list);
  router.get("/versions/:number", controller.get);
  return router;
}
