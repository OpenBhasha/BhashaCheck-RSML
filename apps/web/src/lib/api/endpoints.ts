import {
  type AssignableRole,
  authResponseSchema,
  accessTokenResponseSchema,
  type ChangePasswordRequest,
  type CreateProjectRequest,
  type CreateTaskRequest,
  type LoginRequest,
  memberCandidatesResponseSchema,
  memberResponseSchema,
  membersResponseSchema,
  projectResponseSchema,
  projectsResponseSchema,
  type RegisterRequest,
  removeMemberResponseSchema,
  taskDetailResponseSchema,
  taskResponseSchema,
  tasksResponseSchema,
  type TaskStatus,
  type TaskUploadRequest,
  taskUploadResponseSchema,
  type UpdateProjectRequest,
  type UserStatus,
  userResponseSchema,
  usersResponseSchema,
} from "@bhashacheck/contracts";
import type { ApiClient } from "./client";

export const authApi = {
  register: (api: ApiClient, input: RegisterRequest) =>
    api.request("POST", "/auth/register", { body: input, schema: userResponseSchema }),
  login: (api: ApiClient, input: LoginRequest) =>
    api.request("POST", "/auth/login", { body: input, schema: authResponseSchema }),
  logout: (api: ApiClient) => api.send("POST", "/auth/logout"),
  me: (api: ApiClient) => api.request("GET", "/auth/me", { schema: userResponseSchema }),
};

export const meApi = {
  rename: (api: ApiClient, name: string) =>
    api.request("PATCH", "/me", { body: { name }, schema: userResponseSchema }),
  changePassword: (api: ApiClient, input: ChangePasswordRequest) =>
    api.request("PATCH", "/me/password", { body: input, schema: accessTokenResponseSchema }),
};

export const usersApi = {
  list: (api: ApiClient, status?: UserStatus) =>
    api.request("GET", status ? `/users?status=${status}` : "/users", {
      schema: usersResponseSchema,
    }),
  approve: (api: ApiClient, userId: string, role: AssignableRole) =>
    api.request("POST", `/users/${userId}/approve`, { body: { role }, schema: userResponseSchema }),
  reject: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/reject`, { schema: userResponseSchema }),
  deactivate: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/deactivate`, { schema: userResponseSchema }),
  reactivate: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/reactivate`, { schema: userResponseSchema }),
  changeRole: (api: ApiClient, userId: string, role: AssignableRole) =>
    api.request("PATCH", `/users/${userId}`, { body: { role }, schema: userResponseSchema }),
};

export const projectsApi = {
  list: (api: ApiClient) => api.request("GET", "/projects", { schema: projectsResponseSchema }),
  get: (api: ApiClient, projectId: string) =>
    api.request("GET", `/projects/${projectId}`, { schema: projectResponseSchema }),
  create: (api: ApiClient, input: CreateProjectRequest) =>
    api.request("POST", "/projects", { body: input, schema: projectResponseSchema }),
  update: (api: ApiClient, projectId: string, patch: UpdateProjectRequest) =>
    api.request("PATCH", `/projects/${projectId}`, { body: patch, schema: projectResponseSchema }),
  remove: (api: ApiClient, projectId: string) => api.send("DELETE", `/projects/${projectId}`),
  members: (api: ApiClient, projectId: string) =>
    api.request("GET", `/projects/${projectId}/members`, { schema: membersResponseSchema }),
  candidates: (api: ApiClient, projectId: string, role: AssignableRole) =>
    api.request("GET", `/projects/${projectId}/member-candidates?role=${role}`, {
      schema: memberCandidatesResponseSchema,
    }),
  addMember: (api: ApiClient, projectId: string, userId: string) =>
    api.request("POST", `/projects/${projectId}/members`, {
      body: { userId },
      schema: memberResponseSchema,
    }),
  removeMember: (api: ApiClient, projectId: string, userId: string) =>
    api.request("DELETE", `/projects/${projectId}/members/${userId}`, {
      schema: removeMemberResponseSchema,
    }),
};

export const tasksApi = {
  list: (api: ApiClient, projectId: string, status?: TaskStatus) =>
    api.request(
      "GET",
      status ? `/projects/${projectId}/tasks?status=${status}` : `/projects/${projectId}/tasks`,
      { schema: tasksResponseSchema },
    ),
  uploadTarget: (api: ApiClient, projectId: string, input: TaskUploadRequest) =>
    api.request("POST", `/projects/${projectId}/task-uploads`, {
      body: input,
      schema: taskUploadResponseSchema,
    }),
  create: (api: ApiClient, projectId: string, input: CreateTaskRequest) =>
    api.request("POST", `/projects/${projectId}/tasks`, {
      body: input,
      schema: taskResponseSchema,
    }),
  get: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}`, { schema: taskDetailResponseSchema }),
  rename: (api: ApiClient, taskId: string, name: string) =>
    api.request("PATCH", `/tasks/${taskId}`, { body: { name }, schema: taskResponseSchema }),
  remove: (api: ApiClient, taskId: string) => api.send("DELETE", `/tasks/${taskId}`),
  assign: (api: ApiClient, taskId: string, userId: string | null) =>
    api.request("POST", `/tasks/${taskId}/assign`, {
      body: { userId },
      schema: taskResponseSchema,
    }),
  start: (api: ApiClient, taskId: string) =>
    api.request("POST", `/tasks/${taskId}/start`, { schema: taskResponseSchema }),
  submit: (api: ApiClient, taskId: string) =>
    api.request("POST", `/tasks/${taskId}/submit`, { schema: taskResponseSchema }),
  reopen: (api: ApiClient, taskId: string) =>
    api.request("POST", `/tasks/${taskId}/reopen`, { schema: taskResponseSchema }),
};
