import {
  createSegmentRequestSchema,
  type MergeSegmentResponse,
  type SegmentResponse,
  segmentParamsSchema,
  type SplitSegmentResponse,
  splitSegmentRequestSchema,
  updateSegmentRequestSchema,
  type VerifyAllResponse,
  verifyAllRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { toSegmentDto } from "./segments.dto";
import type { SegmentRow } from "./segments.repository";
import type { SegmentsService } from "./segments.service";

function sendSegment(res: Response, segment: SegmentRow, status = 200): void {
  const body: SegmentResponse = { segment: toSegmentDto(segment) };
  res.status(status).json(body);
}

export type SegmentsController = Record<
  "create" | "update" | "remove" | "mergeNext" | "split" | "verifyAll",
  RequestHandler
>;

export function createSegmentsController(segments: SegmentsService): SegmentsController {
  return {
    create: async (req, res) => {
      const input = createSegmentRequestSchema.parse(req.body);
      sendSegment(res, await segments.create(taskScope(req), authUser(req), input), 201);
    },

    update: async (req, res) => {
      const { segmentId } = segmentParamsSchema.parse(req.params);
      const patch = updateSegmentRequestSchema.parse(req.body);
      sendSegment(res, await segments.update(taskScope(req), authUser(req), segmentId, patch));
    },

    remove: async (req, res) => {
      const { segmentId } = segmentParamsSchema.parse(req.params);
      await segments.remove(taskScope(req), authUser(req), segmentId);
      res.status(204).end();
    },

    mergeNext: async (req, res) => {
      const { segmentId } = segmentParamsSchema.parse(req.params);
      const merged = await segments.mergeNext(taskScope(req), authUser(req), segmentId);
      const body: MergeSegmentResponse = {
        segment: toSegmentDto(merged.segment),
        removedId: merged.removedId,
      };
      res.json(body);
    },

    split: async (req, res) => {
      const { segmentId } = segmentParamsSchema.parse(req.params);
      const { atMs } = splitSegmentRequestSchema.parse(req.body);
      const halves = await segments.split(taskScope(req), authUser(req), segmentId, atMs);
      const body: SplitSegmentResponse = {
        updated: toSegmentDto(halves.updated),
        created: toSegmentDto(halves.created),
      };
      res.json(body);
    },

    verifyAll: async (req, res) => {
      const { verified } = verifyAllRequestSchema.parse(req.body);
      const updated = await segments.verifyAll(taskScope(req), authUser(req), verified);
      const body: VerifyAllResponse = { updated };
      res.json(body);
    },
  };
}
