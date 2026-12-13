import { z } from "zod";
import { eachPersonOnce, MAX_PEOPLE_PER_REQUEST, memberUserSchema } from "./projects";
import { taskSchema } from "./tasks";

export const taskViewerSchema = z.object({ user: memberUserSchema, addedAt: z.iso.datetime() });
export type TaskViewer = z.infer<typeof taskViewerSchema>;

export const taskViewersResponseSchema = z.object({ viewers: z.array(taskViewerSchema) });
export type TaskViewersResponse = z.infer<typeof taskViewersResponseSchema>;

export const TASK_ROLES = ["annotator", "reviewer"] as const;
export const taskRoleSchema = z.enum(TASK_ROLES);
export type TaskRole = z.infer<typeof taskRoleSchema>;

const taskPersonSchema = z.discriminatedUnion("access", [
  z.object({ userId: z.uuid(), access: z.literal("view") }),
  z.object({ userId: z.uuid(), access: z.literal("edit"), roles: z.array(taskRoleSchema).min(1) }),
]);
export type TaskPerson = z.infer<typeof taskPersonSchema>;

function oneEditorPerRole(people: readonly TaskPerson[]): boolean {
  return TASK_ROLES.every(
    (role) =>
      people.filter((person) => person.access === "edit" && person.roles.includes(role)).length <=
      1,
  );
}

export const addTaskPeopleRequestSchema = z.object({
  people: z
    .array(taskPersonSchema)
    .min(1)
    .max(MAX_PEOPLE_PER_REQUEST)
    .refine(eachPersonOnce, { message: "List each person once" })
    .refine(oneEditorPerRole, { message: "A task has one annotator and one reviewer" }),
});
export type AddTaskPeopleRequest = z.infer<typeof addTaskPeopleRequestSchema>;

export const taskPeopleResponseSchema = z.object({
  task: taskSchema,
  viewers: z.array(taskViewerSchema),
});
export type TaskPeopleResponse = z.infer<typeof taskPeopleResponseSchema>;

export const taskViewerCandidatesResponseSchema = z.object({ users: z.array(memberUserSchema) });
export type TaskViewerCandidatesResponse = z.infer<typeof taskViewerCandidatesResponseSchema>;

export const taskViewerParamsSchema = z.object({ taskId: z.uuid(), userId: z.uuid() });
