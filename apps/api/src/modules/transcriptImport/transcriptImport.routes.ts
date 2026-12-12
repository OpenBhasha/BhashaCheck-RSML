import { MAX_TRANSCRIPT_FILE_BYTES } from "@bhashacheck/contracts";
import express, { Router } from "express";
import { checkpointEdits } from "../../http/middleware/editSession";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import { createTranscriptImportController } from "./transcriptImport.controller";
import type { TranscriptImportService } from "./transcriptImport.service";

export const TRANSCRIPT_IMPORT_PATH = "/transcript-import";

export const transcriptImportBody = express.json({ limit: MAX_TRANSCRIPT_FILE_BYTES * 2 });

export function transcriptImportRoutes({
  transcriptImport,
  editSessions,
}: {
  transcriptImport: TranscriptImportService;
  editSessions: EditSessionsService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createTranscriptImportController(transcriptImport);
  router.post(TRANSCRIPT_IMPORT_PATH, checkpointEdits(editSessions), controller.importTranscript);
  return router;
}
