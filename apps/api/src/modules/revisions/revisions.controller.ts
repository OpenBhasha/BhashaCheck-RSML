import {
  type RevisionsResponse,
  revisionsQuerySchema,
  segmentParamsSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { taskScope } from "../../http/middleware/scope";
import { toRevisionDto } from "./revisions.dto";
import type { RevisionsService } from "./revisions.service";

export type RevisionsController = Record<"forSegment" | "forTask", RequestHandler>;

export function createRevisionsController(revisions: RevisionsService): RevisionsController {
  return {
    forSegment: async (req, res) => {
      const { segmentId } = segmentParamsSchema.parse(req.params);
      const rows = await revisions.forSegment(taskScope(req).task.id, segmentId);
      const body: RevisionsResponse = { revisions: rows.map(toRevisionDto), nextCursor: null };
      res.json(body);
    },

    forTask: async (req, res) => {
      const { cursor } = revisionsQuerySchema.parse(req.query);
      const page = await revisions.forTask(taskScope(req).task.id, cursor);
      const body: RevisionsResponse = {
        revisions: page.revisions.map(toRevisionDto),
        nextCursor: page.nextCursor,
      };
      res.json(body);
    },
  };
}
