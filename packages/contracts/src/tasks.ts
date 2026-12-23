import { z } from "zod";
import {
  projectAccessSchema,
  projectSwitchesSchema,
  tagDefaultsSchema,
  tagOverridesSchema,
} from "./projects";
import { segmentSchema } from "./segments";
import { speakerSchema } from "./speakers";
import { importSummarySchema, transcriptFileSchema } from "./transcripts";
import { audioAccessSchema } from "./waveforms";

export const TASK_STATUSES = ["unassigned", "assigned", "in_progress", "completed"] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const TASK_STAGES = ["transcription", "verification"] as const;
export const taskStageSchema = z.enum(TASK_STAGES);
export type TaskStage = z.infer<typeof taskStageSchema>;

export const AUDIO_CONTENT_TYPE = /^(audio\/[\w.+-]+|video\/webm|application\/ogg)$/;

export const taskNameSchema = z.string().trim().min(1).max(200);

export const MAX_METADATA_KEYS = 100;
export const MAX_METADATA_KEY_CHARS = 64;
export const MAX_METADATA_VALUE_CHARS = 1000;

export const metadataKeySchema = z
  .string()
  .max(MAX_METADATA_KEY_CHARS)
  .regex(/^[^\s=#;[]([^=\r\n]*[^\s=])?$/, "A key can't be empty, contain = or start with # ; [");

const metadataValueSchema = z
  .string()
  .max(MAX_METADATA_VALUE_CHARS)
  .regex(/^[^\r\n]*$/, "A value must be one line");

export const updateTaskMetadataRequestSchema = z.object({
  metadata: z
    .record(metadataKeySchema, metadataValueSchema)
    .refine((metadata) => Object.keys(metadata).length <= MAX_METADATA_KEYS, "Too many entries"),
});
export type UpdateTaskMetadataRequest = z.infer<typeof updateTaskMetadataRequestSchema>;

const scoreSchema = z.object({ mean: z.number(), min: z.number(), max: z.number() });

const countSchema = z.int().min(0);

const taskProgressSchema = z.object({
  segments: countSchema,
  transcribed: countSchema,
  verified: countSchema,
  flagged: countSchema,
  speakers: countSchema,
  segmentMs: countSchema,
  verifiedMs: countSchema,
  verifiedRawMs: countSchema,
  activeMs: countSchema,
  activeByPerson: z.array(z.object({ id: z.uuid(), name: z.string(), activeMs: countSchema })),
  words: countSchema,
  verifiedWords: countSchema,
  comparedSegments: countSchema,
  segmentWer: z.number().min(0).nullable(),
  comparedMinutes: countSchema,
  minuteWer: z.number().min(0).nullable(),
  wordsDelta: z.int().nullable(),
});

const taskPersonSchema = z.object({ id: z.uuid(), name: z.string() });

export const taskSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  stage: taskStageSchema,
  status: taskStatusSchema,
  assignee: taskPersonSchema.nullable(),
  reviewer: taskPersonSchema.nullable(),
  metadata: z.record(z.string(), z.string()),
  scores: z.record(z.string(), scoreSchema),
  progress: taskProgressSchema,
  audio: z.object({
    originalName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.int().min(0),
    durationMs: z.int().min(0),
  }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});
export type Task = z.infer<typeof taskSchema>;

export const taskResponseSchema = z.object({ task: taskSchema });
export type TaskResponse = z.infer<typeof taskResponseSchema>;

export const tasksResponseSchema = z.object({ tasks: z.array(taskSchema) });
export type TasksResponse = z.infer<typeof tasksResponseSchema>;

export const taskDetailResponseSchema = z.object({
  task: taskSchema,
  project: z.object({
    id: z.uuid(),
    name: z.string(),
    access: projectAccessSchema,
    defaultCodeMixLanguage: z.string().nullable(),
    tagOverrides: tagOverridesSchema,
    ...tagDefaultsSchema.shape,
    ...projectSwitchesSchema.shape,
  }),
  defaults: tagDefaultsSchema,
  audio: audioAccessSchema,
  speakers: z.array(speakerSchema),
  segments: z.array(segmentSchema),
  canEdit: z.boolean(),
});
export type TaskDetailResponse = z.infer<typeof taskDetailResponseSchema>;

export const taskIdParamsSchema = z.object({ taskId: z.uuid() });

export const listTasksQuerySchema = z.object({
  stage: taskStageSchema.optional(),
  status: taskStatusSchema.optional(),
  assigneeId: z.uuid().optional(),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const taskUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().regex(AUDIO_CONTENT_TYPE, "Only audio files can be uploaded"),
  sizeBytes: z.int().positive(),
});
export type TaskUploadRequest = z.infer<typeof taskUploadRequestSchema>;

export const taskUploadResponseSchema = z.object({
  uploadUrl: z.string(),
  storageKey: z.string(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});
export type TaskUploadResponse = z.infer<typeof taskUploadResponseSchema>;

export const createTaskRequestSchema = z.object({
  storageKey: z.string().min(1).max(500),
  originalName: z.string().trim().min(1).max(255),
  name: taskNameSchema.optional(),
  transcript: transcriptFileSchema.optional(),
});
export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>;

export const createTaskResponseSchema = taskResponseSchema.extend({
  transcript: importSummarySchema.optional(),
});
export type CreateTaskResponse = z.infer<typeof createTaskResponseSchema>;

export const updateTaskRequestSchema = z.object({ name: taskNameSchema });
export type UpdateTaskRequest = z.infer<typeof updateTaskRequestSchema>;

export const assignTaskRequestSchema = z.object({ userId: z.uuid().nullable() });
export type AssignTaskRequest = z.infer<typeof assignTaskRequestSchema>;
