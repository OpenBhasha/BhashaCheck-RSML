import {
  type TranscriptImportResponse,
  transcriptImportRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import type { TranscriptImportService } from "./transcriptImport.service";

export type TranscriptImportController = Record<"importTranscript", RequestHandler>;

export function createTranscriptImportController(
  transcriptImport: TranscriptImportService,
): TranscriptImportController {
  return {
    importTranscript: async (req, res) => {
      const input = transcriptImportRequestSchema.parse(req.body);
      const body: TranscriptImportResponse = await transcriptImport.importTranscript(
        taskScope(req),
        authUser(req),
        input,
      );
      res.json(body);
    },
  };
}
