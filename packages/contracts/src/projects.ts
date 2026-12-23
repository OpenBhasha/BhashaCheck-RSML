import { z } from "zod";
import { assignableRoleSchema, userRoleSchema, userStatusSchema } from "./users";

export const PROJECT_ACCESS = ["manage", "annotate", "review", "view"] as const;
export const projectAccessSchema = z.enum(PROJECT_ACCESS);
export type ProjectAccess = z.infer<typeof projectAccessSchema>;

export const MEMBER_ROLES = ["admin", "annotator", "reviewer", "viewer"] as const;
export const memberRoleSchema = z.enum(MEMBER_ROLES);
export type MemberRole = z.infer<typeof memberRoleSchema>;
export const memberRolesSchema = z
  .array(memberRoleSchema)
  .min(1)
  .transform((roles) => MEMBER_ROLES.filter((role) => roles.includes(role)));

export const projectNameSchema = z.string().trim().min(1).max(200);
export const projectDescriptionSchema = z.string().trim().max(2000);
export const languageCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[\w-]+$/, "Use letters, digits, - and _ only");

export const TAG_DEFAULT_KEYS = ["defaultDialect", "defaultAccent", "defaultDomain"] as const;
export type TagDefaultKey = (typeof TAG_DEFAULT_KEYS)[number];

export const tagDefaultsSchema = z.object({
  defaultDialect: z.string().nullable(),
  defaultAccent: z.string().nullable(),
  defaultDomain: z.string().nullable(),
});
export type TagDefaults = z.infer<typeof tagDefaultsSchema>;

const tagDefaultsPatch = {
  defaultDialect: languageCodeSchema.nullable().optional(),
  defaultAccent: languageCodeSchema.nullable().optional(),
  defaultDomain: languageCodeSchema.nullable().optional(),
};

function changesSomething(patch: Record<string, unknown>): boolean {
  return Object.values(patch).some((value) => value !== undefined);
}

export const updateTaskDefaultsRequestSchema = z
  .object(tagDefaultsPatch)
  .refine(changesSomething, { message: "Change at least one field" });
export type UpdateTaskDefaultsRequest = z.infer<typeof updateTaskDefaultsRequestSchema>;

export const taskDefaultsResponseSchema = z.object({ defaults: tagDefaultsSchema });
export type TaskDefaultsResponse = z.infer<typeof taskDefaultsResponseSchema>;

export const PROJECT_SWITCHES = [
  "rsmlEnabled",
  "annotatorFilters",
  "annotatorSorting",
  "navigationButtons",
] as const;
export type ProjectSwitch = (typeof PROJECT_SWITCHES)[number];

export const projectSwitchesSchema = z.object({
  rsmlEnabled: z.boolean(),
  annotatorFilters: z.boolean(),
  annotatorSorting: z.boolean(),
  navigationButtons: z.boolean(),
});
export type ProjectSwitches = z.infer<typeof projectSwitchesSchema>;

export const tagOverridesSchema = z.record(
  z.string(),
  z.union([z.array(z.string()), z.record(z.string(), z.string())]),
);
export type TagOverrides = z.infer<typeof tagOverridesSchema>;

export const taskCountsSchema = z.object({
  total: z.int().min(0),
  unassigned: z.int().min(0),
  assigned: z.int().min(0),
  inProgress: z.int().min(0),
  inVerification: z.int().min(0),
  completed: z.int().min(0),
});
export type TaskCounts = z.infer<typeof taskCountsSchema>;

export const projectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  defaultCodeMixLanguage: z.string().nullable(),
  ...tagDefaultsSchema.shape,
  ...projectSwitchesSchema.shape,
  access: projectAccessSchema,
  taskCounts: taskCountsSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Project = z.infer<typeof projectSchema>;

export const projectResponseSchema = z.object({ project: projectSchema });
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

export const projectsResponseSchema = z.object({ projects: z.array(projectSchema) });
export type ProjectsResponse = z.infer<typeof projectsResponseSchema>;

export const projectIdParamsSchema = z.object({ projectId: z.uuid() });

export const createProjectRequestSchema = z.object({
  name: projectNameSchema,
  description: projectDescriptionSchema.default(""),
});
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;

export const updateProjectRequestSchema = z
  .object({
    name: projectNameSchema.optional(),
    description: projectDescriptionSchema.optional(),
    defaultCodeMixLanguage: languageCodeSchema.nullable().optional(),
    ...tagDefaultsPatch,
    ...projectSwitchesSchema.partial().shape,
  })
  .refine(changesSomething, { message: "Change at least one field" });
export type UpdateProjectRequest = z.infer<typeof updateProjectRequestSchema>;

export const memberUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
});
export type MemberUser = z.infer<typeof memberUserSchema>;

export const memberSchema = z.object({
  user: memberUserSchema,
  roles: z.array(memberRoleSchema),
  addedAt: z.iso.datetime(),
});
export type Member = z.infer<typeof memberSchema>;

export const membersResponseSchema = z.object({ members: z.array(memberSchema) });
export type MembersResponse = z.infer<typeof membersResponseSchema>;

export const memberResponseSchema = z.object({ member: memberSchema });
export type MemberResponse = z.infer<typeof memberResponseSchema>;

export const MAX_PEOPLE_PER_REQUEST = 100;

export function eachPersonOnce(people: readonly { userId: string }[]): boolean {
  return new Set(people.map((person) => person.userId)).size === people.length;
}

export const addMembersRequestSchema = z.object({
  members: z
    .array(z.object({ userId: z.uuid(), roles: memberRolesSchema }))
    .min(1)
    .max(MAX_PEOPLE_PER_REQUEST)
    .refine(eachPersonOnce, { message: "List each person once" }),
});
export type AddMembersRequest = z.infer<typeof addMembersRequestSchema>;

export const updateMemberRequestSchema = z.object({ roles: memberRolesSchema });
export type UpdateMemberRequest = z.infer<typeof updateMemberRequestSchema>;

export const updateMemberResponseSchema = z.object({
  member: memberSchema,
  unassignedTasks: z.int().min(0),
});
export type UpdateMemberResponse = z.infer<typeof updateMemberResponseSchema>;

export const memberParamsSchema = z.object({ projectId: z.uuid(), userId: z.uuid() });

export const memberCandidatesQuerySchema = z.object({ role: assignableRoleSchema.optional() });

export const memberCandidatesResponseSchema = z.object({ users: z.array(memberUserSchema) });
export type MemberCandidatesResponse = z.infer<typeof memberCandidatesResponseSchema>;

export const removeMemberResponseSchema = z.object({ unassignedTasks: z.int().min(0) });
export type RemoveMemberResponse = z.infer<typeof removeMemberResponseSchema>;
