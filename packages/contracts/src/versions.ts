import { z } from "zod";
import { taskStageSchema } from "./tasks";

export const VERSION_EVENTS = [
  "submitted",
  "approved",
  "sent_back",
  "restored",
  "imported",
  "edited",
] as const;
export const versionEventSchema = z.enum(VERSION_EVENTS);
export type VersionEvent = z.infer<typeof versionEventSchema>;

export const VERSION_AUTHOR_ROLES = ["annotator", "reviewer", "admin"] as const;
export const versionAuthorRoleSchema = z.enum(VERSION_AUTHOR_ROLES);
export type VersionAuthorRole = z.infer<typeof versionAuthorRoleSchema>;

export const MAX_VERSION_MESSAGE_CHARS = 500;

export const transitionRequestSchema = z
  .object({ message: z.string().trim().max(MAX_VERSION_MESSAGE_CHARS).default("") })
  .default({ message: "" });
export type TransitionRequest = z.input<typeof transitionRequestSchema>;

const creditedPersonSchema = z.object({ id: z.uuid(), name: z.string() });

export const transcriptVersionSchema = z.object({
  number: z.int().min(1),
  stage: taskStageSchema,
  event: versionEventSchema,
  author: creditedPersonSchema.extend({ role: versionAuthorRoleSchema }),
  annotator: creditedPersonSchema.nullable(),
  reviewer: creditedPersonSchema.nullable(),
  message: z.string(),
  restoredFrom: z.int().min(1).nullable(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  parentSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  sizeBytes: z.int().min(0),
  stats: z.object({
    segments: z.int().min(0),
    verified: z.int().min(0),
    flagged: z.int().min(0),
    speakers: z.int().min(0),
  }),
  createdAt: z.iso.datetime(),
});
export type TranscriptVersion = z.infer<typeof transcriptVersionSchema>;

export const versionsResponseSchema = z.object({ versions: z.array(transcriptVersionSchema) });
export type VersionsResponse = z.infer<typeof versionsResponseSchema>;

export const versionResponseSchema = z.object({
  version: transcriptVersionSchema,
  download: z.object({ url: z.string(), expiresAt: z.iso.datetime() }),
});
export type VersionResponse = z.infer<typeof versionResponseSchema>;

export const versionParamsSchema = z.object({
  taskId: z.uuid(),
  number: z.coerce.number().int().min(1),
});
