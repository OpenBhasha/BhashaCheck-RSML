import { z } from "zod";
import { speakerIdSchema } from "./speakers";

export const MIN_SEGMENT_MS = 20;
export const MAX_RSML_LENGTH = 20_000;
export const MAX_NOTE_LENGTH = 2_000;

const timeMsSchema = z.int().min(0);

export const segmentSnapshotSchema = z.object({
  startMs: timeMsSchema,
  endMs: timeMsSchema,
  rsml: z.string(),
  speakerId: speakerIdSchema.nullable(),
  verified: z.boolean(),
  reviewed: z.boolean().default(false),
  flagged: z.boolean(),
  note: z.string(),
});
export type SegmentSnapshot = z.infer<typeof segmentSnapshotSchema>;

export const segmentSchema = segmentSnapshotSchema.extend({
  id: z.uuid(),
  updatedAt: z.iso.datetime(),
});
export type Segment = z.infer<typeof segmentSchema>;

export const segmentParamsSchema = z.object({ segmentId: z.uuid() });

export const createSegmentRequestSchema = z.object({
  startMs: timeMsSchema,
  endMs: timeMsSchema,
  speakerId: speakerIdSchema.nullable().optional(),
});
export type CreateSegmentRequest = z.infer<typeof createSegmentRequestSchema>;

export const updateSegmentRequestSchema = z
  .object({
    startMs: timeMsSchema.optional(),
    endMs: timeMsSchema.optional(),
    rsml: z.string().max(MAX_RSML_LENGTH).optional(),
    speakerId: speakerIdSchema.nullable().optional(),
    verified: z.boolean().optional(),
    reviewed: z.boolean().optional(),
    flagged: z.boolean().optional(),
    note: z.string().max(MAX_NOTE_LENGTH).optional(),
  })
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: "Change at least one field",
  });
export type UpdateSegmentRequest = z.infer<typeof updateSegmentRequestSchema>;

export const segmentResponseSchema = z.object({ segment: segmentSchema });
export type SegmentResponse = z.infer<typeof segmentResponseSchema>;

export const mergeSegmentResponseSchema = z.object({ segment: segmentSchema, removedId: z.uuid() });
export type MergeSegmentResponse = z.infer<typeof mergeSegmentResponseSchema>;

export const splitSegmentRequestSchema = z.object({ atMs: timeMsSchema });
export type SplitSegmentRequest = z.infer<typeof splitSegmentRequestSchema>;

export const splitSegmentResponseSchema = z.object({
  updated: segmentSchema,
  created: segmentSchema,
});
export type SplitSegmentResponse = z.infer<typeof splitSegmentResponseSchema>;

export const verifyAllRequestSchema = z.object({ verified: z.boolean() });
export type VerifyAllRequest = z.infer<typeof verifyAllRequestSchema>;

export const verifyAllResponseSchema = z.object({ updated: z.int().min(0) });
export type VerifyAllResponse = z.infer<typeof verifyAllResponseSchema>;

export const REVISION_ACTIONS = ["create", "update", "delete", "merge", "split"] as const;
export const revisionActionSchema = z.enum(REVISION_ACTIONS);
export type RevisionAction = z.infer<typeof revisionActionSchema>;

export const revisionSchema = z.object({
  id: z.int().positive(),
  segmentId: z.uuid(),
  action: revisionActionSchema,
  previous: segmentSnapshotSchema.nullable(),
  editedBy: z.object({ id: z.uuid(), name: z.string() }),
  editedAt: z.iso.datetime(),
});
export type Revision = z.infer<typeof revisionSchema>;

export const revisionsQuerySchema = z.object({
  cursor: z.coerce.number().pipe(z.int().positive()).optional(),
});
export type RevisionsQuery = z.infer<typeof revisionsQuerySchema>;

export const revisionsResponseSchema = z.object({
  revisions: z.array(revisionSchema),
  nextCursor: z.int().positive().nullable(),
});
export type RevisionsResponse = z.infer<typeof revisionsResponseSchema>;
