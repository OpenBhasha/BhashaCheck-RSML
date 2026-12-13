import { z } from "zod";
import { memberUserSchema } from "./projects";

export const taskViewerSchema = z.object({ user: memberUserSchema, addedAt: z.iso.datetime() });
export type TaskViewer = z.infer<typeof taskViewerSchema>;

export const taskViewersResponseSchema = z.object({ viewers: z.array(taskViewerSchema) });
export type TaskViewersResponse = z.infer<typeof taskViewersResponseSchema>;

export const taskViewerResponseSchema = z.object({ viewer: taskViewerSchema });
export type TaskViewerResponse = z.infer<typeof taskViewerResponseSchema>;

export const addTaskViewerRequestSchema = z.object({ userId: z.uuid() });
export type AddTaskViewerRequest = z.infer<typeof addTaskViewerRequestSchema>;

export const taskViewerCandidatesResponseSchema = z.object({ users: z.array(memberUserSchema) });
export type TaskViewerCandidatesResponse = z.infer<typeof taskViewerCandidatesResponseSchema>;

export const taskViewerParamsSchema = z.object({ taskId: z.uuid(), userId: z.uuid() });
