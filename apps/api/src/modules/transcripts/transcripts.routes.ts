import { Router } from "express";
import { checkpointEdits } from "../../http/middleware/editSession";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import { createTranscriptsController } from "./transcripts.controller";
import type { TranscriptsService } from "./transcripts.service";

export function transcriptRoutes({
  transcripts,
  editSessions,
}: {
  transcripts: TranscriptsService;
  editSessions: EditSessionsService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createTranscriptsController(transcripts);
  router.get("/versions", checkpointEdits(editSessions), controller.list);
  router.get("/versions/:number", controller.get);
  return router;
}
