import {
  versionParamsSchema,
  type VersionResponse,
  type VersionsResponse,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { taskScope } from "../../http/middleware/scope";
import type { TranscriptsService } from "./transcripts.service";

export type TranscriptsController = Record<"list" | "get", RequestHandler>;

export function createTranscriptsController(
  transcripts: TranscriptsService,
): TranscriptsController {
  return {
    list: async (req, res) => {
      const body: VersionsResponse = { versions: await transcripts.list(taskScope(req).task.id) };
      res.json(body);
    },

    get: async (req, res) => {
      const { number } = versionParamsSchema.parse(req.params);
      const { version, download } = await transcripts.download(taskScope(req).task, number);
      const body: VersionResponse = {
        version,
        download: { url: download.url, expiresAt: download.expiresAt.toISOString() },
      };
      res.json(body);
    },
  };
}
