import {
  type AssignableRole,
  authResponseSchema,
  accessTokenResponseSchema,
  type ChangePasswordRequest,
  type LoginRequest,
  type RegisterRequest,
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
