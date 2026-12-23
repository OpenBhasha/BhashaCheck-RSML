import {
  audioAccessResponseSchema,
  type AddMembersRequest,
  authResponseSchema,
  accessTokenResponseSchema,
  type ChangePasswordRequest,
  type CreateProjectRequest,
  type CreateSegmentRequest,
  type CreateSpeakerRequest,
  type CreateTaskRequest,
  createTaskResponseSchema,
  type AddTagEntryRequest,
  type TagSetCategory,
  tagSetsResponseSchema,
  tagUsageResponseSchema,
  deleteSpeakerResponseSchema,
  fillUnassignedResponseSchema,
  type LoginRequest,
  passwordResetLinkResponseSchema,
  type ProgressQuery,
  progressResponseSchema,
  passwordResetLookupResponseSchema,
  type PasswordResetRequest,
  memberCandidatesResponseSchema,
  mergeSegmentResponseSchema,
  type Preferences,
  preferencesSchema,
  membersResponseSchema,
  projectResponseSchema,
  projectsResponseSchema,
  type RegisterRequest,
  removeMemberResponseSchema,
  type UpdateMemberRequest,
  updateMemberResponseSchema,
  segmentResponseSchema,
  speakerResponseSchema,
  splitSegmentResponseSchema,
  taskDetailResponseSchema,
  taskResponseSchema,
  taskViewerCandidatesResponseSchema,
  taskPeopleResponseSchema,
  type TaskPerson,
  taskViewersResponseSchema,
  tasksResponseSchema,
  type TaskStatus,
  type TaskUploadRequest,
  type TranscriptImportRequest,
  type TransitionRequest,
  type UpdateTaskMetadataRequest,
  transcriptImportResponseSchema,
  taskUploadResponseSchema,
  type UpdateProjectRequest,
  type UpdateTaskDefaultsRequest,
  taskDefaultsResponseSchema,
  type UpdateSegmentRequest,
  type UpdateSpeakerRequest,
  type UserStatus,
  userResponseSchema,
  usersResponseSchema,
  verifyAllResponseSchema,
  versionResponseSchema,
  versionsResponseSchema,
  type UserRole,
} from "@bhashacheck/contracts";
import type { ApiClient } from "./client";

export const authApi = {
  register: (api: ApiClient, input: RegisterRequest) =>
    api.request("POST", "/auth/register", { body: input, schema: userResponseSchema }),
  login: (api: ApiClient, input: LoginRequest) =>
    api.request("POST", "/auth/login", { body: input, schema: authResponseSchema }),
  logout: (api: ApiClient) => api.send("POST", "/auth/logout"),
  resetOwner: (api: ApiClient, token: string) =>
    api.request("POST", "/auth/password-reset/lookup", {
      body: { token },
      schema: passwordResetLookupResponseSchema,
    }),
  resetPassword: (api: ApiClient, input: PasswordResetRequest) =>
    api.request("POST", "/auth/password-reset", { body: input, schema: authResponseSchema }),
  me: (api: ApiClient) => api.request("GET", "/auth/me", { schema: userResponseSchema }),
};

export const meApi = {
  rename: (api: ApiClient, name: string) =>
    api.request("PATCH", "/me", { body: { name }, schema: userResponseSchema }),
  changePassword: (api: ApiClient, input: ChangePasswordRequest) =>
    api.request("PATCH", "/me/password", { body: input, schema: accessTokenResponseSchema }),
};

export const usersApi = {
  createResetLink: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/password-reset`, {
      schema: passwordResetLinkResponseSchema,
    }),
  viewAs: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/view-as`, { schema: authResponseSchema }),
  list: (api: ApiClient, status?: UserStatus) =>
    api.request("GET", status ? `/users?status=${status}` : "/users", {
      schema: usersResponseSchema,
    }),
  approve: (api: ApiClient, userId: string, role: UserRole) =>
    api.request("POST", `/users/${userId}/approve`, { body: { role }, schema: userResponseSchema }),
  reject: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/reject`, { schema: userResponseSchema }),
  deactivate: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/deactivate`, { schema: userResponseSchema }),
  reactivate: (api: ApiClient, userId: string) =>
    api.request("POST", `/users/${userId}/reactivate`, { schema: userResponseSchema }),
  changeRole: (api: ApiClient, userId: string, role: UserRole) =>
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
  candidates: (api: ApiClient, projectId: string) =>
    api.request("GET", `/projects/${projectId}/member-candidates`, {
      schema: memberCandidatesResponseSchema,
    }),
  addMembers: (api: ApiClient, projectId: string, input: AddMembersRequest) =>
    api.request("POST", `/projects/${projectId}/members`, {
      body: input,
      schema: membersResponseSchema,
    }),
  updateMember: (api: ApiClient, projectId: string, userId: string, input: UpdateMemberRequest) =>
    api.request("PATCH", `/projects/${projectId}/members/${userId}`, {
      body: input,
      schema: updateMemberResponseSchema,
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
      schema: createTaskResponseSchema,
    }),
  get: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}`, { schema: taskDetailResponseSchema }),
  audio: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}/audio`, { schema: audioAccessResponseSchema }),
  rename: (api: ApiClient, taskId: string, name: string) =>
    api.request("PATCH", `/tasks/${taskId}`, { body: { name }, schema: taskResponseSchema }),
  updateMetadata: (api: ApiClient, taskId: string, input: UpdateTaskMetadataRequest) =>
    api.request("PUT", `/tasks/${taskId}/metadata`, { body: input, schema: taskResponseSchema }),
  updateDefaults: (api: ApiClient, taskId: string, patch: UpdateTaskDefaultsRequest) =>
    api.request("PATCH", `/tasks/${taskId}/defaults`, {
      body: patch,
      schema: taskDefaultsResponseSchema,
    }),
  remove: (api: ApiClient, taskId: string) => api.send("DELETE", `/tasks/${taskId}`),
  assign: (api: ApiClient, taskId: string, userId: string | null) =>
    api.request("POST", `/tasks/${taskId}/assign`, {
      body: { userId },
      schema: taskResponseSchema,
    }),
  assignReviewer: (api: ApiClient, taskId: string, userId: string | null) =>
    api.request("POST", `/tasks/${taskId}/assign-reviewer`, {
      body: { userId },
      schema: taskResponseSchema,
    }),
  start: (api: ApiClient, taskId: string) =>
    api.request("POST", `/tasks/${taskId}/start`, { schema: taskResponseSchema }),
  submit: (api: ApiClient, taskId: string, input: TransitionRequest) =>
    api.request("POST", `/tasks/${taskId}/submit`, { body: input, schema: taskResponseSchema }),
  sendBack: (api: ApiClient, taskId: string, input: TransitionRequest) =>
    api.request("POST", `/tasks/${taskId}/send-back`, {
      body: input,
      schema: taskResponseSchema,
    }),
  reopen: (api: ApiClient, taskId: string) =>
    api.request("POST", `/tasks/${taskId}/reopen`, { schema: taskResponseSchema }),
};

export const taskViewersApi = {
  list: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}/viewers`, { schema: taskViewersResponseSchema }),
  candidates: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}/viewer-candidates`, {
      schema: taskViewerCandidatesResponseSchema,
    }),
  addPeople: (api: ApiClient, taskId: string, people: TaskPerson[]) =>
    api.request("POST", `/tasks/${taskId}/people`, {
      body: { people },
      schema: taskPeopleResponseSchema,
    }),
  remove: (api: ApiClient, taskId: string, userId: string) =>
    api.send("DELETE", `/tasks/${taskId}/viewers/${userId}`),
};

export const versionsApi = {
  list: (api: ApiClient, taskId: string) =>
    api.request("GET", `/tasks/${taskId}/versions`, { schema: versionsResponseSchema }),
  get: (api: ApiClient, taskId: string, number: number) =>
    api.request("GET", `/tasks/${taskId}/versions/${number}`, { schema: versionResponseSchema }),
  text: async (api: ApiClient, taskId: string, number: number): Promise<string> => {
    const { download } = await versionsApi.get(api, taskId, number);
    const response = await fetch(download.url);
    if (!response.ok) throw new Error("The version file couldn't be loaded");
    return response.text();
  },
};

export const speakersApi = {
  create: (api: ApiClient, taskId: string, input: CreateSpeakerRequest) =>
    api.request("POST", `/tasks/${taskId}/speakers`, {
      body: input,
      schema: speakerResponseSchema,
    }),
  update: (api: ApiClient, taskId: string, speakerId: number, patch: UpdateSpeakerRequest) =>
    api.request("PATCH", `/tasks/${taskId}/speakers/${speakerId}`, {
      body: patch,
      schema: speakerResponseSchema,
    }),
  remove: (api: ApiClient, taskId: string, speakerId: number) =>
    api.request("DELETE", `/tasks/${taskId}/speakers/${speakerId}`, {
      schema: deleteSpeakerResponseSchema,
    }),
  fillUnassigned: (api: ApiClient, taskId: string, speakerId: number) =>
    api.request("POST", `/tasks/${taskId}/speakers/${speakerId}/fill-unassigned`, {
      schema: fillUnassignedResponseSchema,
    }),
};

export const segmentsApi = {
  create: (api: ApiClient, taskId: string, input: CreateSegmentRequest) =>
    api.request("POST", `/tasks/${taskId}/segments`, {
      body: input,
      schema: segmentResponseSchema,
    }),
  update: (api: ApiClient, taskId: string, segmentId: string, patch: UpdateSegmentRequest) =>
    api.request("PATCH", `/tasks/${taskId}/segments/${segmentId}`, {
      body: patch,
      schema: segmentResponseSchema,
    }),
  remove: (api: ApiClient, taskId: string, segmentId: string) =>
    api.send("DELETE", `/tasks/${taskId}/segments/${segmentId}`),
  mergeNext: (api: ApiClient, taskId: string, segmentId: string) =>
    api.request("POST", `/tasks/${taskId}/segments/${segmentId}/merge-next`, {
      schema: mergeSegmentResponseSchema,
    }),
  split: (api: ApiClient, taskId: string, segmentId: string, atMs: number) =>
    api.request("POST", `/tasks/${taskId}/segments/${segmentId}/split`, {
      body: { atMs },
      schema: splitSegmentResponseSchema,
    }),
  verifyAll: (api: ApiClient, taskId: string, verified: boolean) =>
    api.request("POST", `/tasks/${taskId}/segments/verify-all`, {
      body: { verified },
      schema: verifyAllResponseSchema,
    }),
};

export const transcriptsApi = {
  exportRsml: (api: ApiClient, taskId: string) => api.text(`/tasks/${taskId}/export`),
  importFile: (api: ApiClient, taskId: string, input: TranscriptImportRequest) =>
    api.request("POST", `/tasks/${taskId}/transcript-import`, {
      body: input,
      schema: transcriptImportResponseSchema,
    }),
};

export const tagSetsApi = {
  list: (api: ApiClient, projectId: string) =>
    api.request("GET", `/projects/${projectId}/tag-sets`, { schema: tagSetsResponseSchema }),
  add: (api: ApiClient, projectId: string, category: TagSetCategory, input: AddTagEntryRequest) =>
    api.request("POST", `/projects/${projectId}/tag-sets/${category}/entries`, {
      body: input,
      schema: tagSetsResponseSchema,
    }),
  remove: (api: ApiClient, projectId: string, category: TagSetCategory, value: string) =>
    api.request(
      "DELETE",
      `/projects/${projectId}/tag-sets/${category}/entries/${encodeURIComponent(value)}`,
      { schema: tagSetsResponseSchema },
    ),
  usage: (api: ApiClient, projectId: string, category: TagSetCategory, value: string) =>
    api.request(
      "GET",
      `/projects/${projectId}/tag-sets/${category}/entries/${encodeURIComponent(value)}/usage`,
      { schema: tagUsageResponseSchema },
    ),
  reset: (api: ApiClient, projectId: string, category: TagSetCategory) =>
    api.request("POST", `/projects/${projectId}/tag-sets/${category}/reset`, {
      schema: tagSetsResponseSchema,
    }),
};

export const preferencesApi = {
  get: (api: ApiClient) => api.request("GET", "/me/preferences", { schema: preferencesSchema }),
  replace: (api: ApiClient, preferences: Preferences) =>
    api.request("PUT", "/me/preferences", { body: preferences, schema: preferencesSchema }),
};

export const progressApi = {
  list: (api: ApiClient, query: ProgressQuery, projectId?: string) => {
    const base = projectId ? `/projects/${projectId}/progress` : "/progress";
    const given = Object.entries(query).filter(([, value]) => value !== undefined);
    return api.request("GET", `${base}?${new URLSearchParams(given).toString()}`, {
      schema: progressResponseSchema,
    });
  },
};
