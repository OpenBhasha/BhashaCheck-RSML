import {
  type AccessTokenResponse,
  approveUserRequestSchema,
  changePasswordRequestSchema,
  listUsersQuerySchema,
  updateMeRequestSchema,
  updateUserRequestSchema,
  userIdParamsSchema,
  type UserResponse,
  type UsersResponse,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import type { AuthConfig } from "../../config/env";
import { authUser } from "../../http/middleware/auth";
import { setRefreshCookie } from "../auth/auth.cookies";
import { toUserDto } from "./users.dto";
import type { PublicUser } from "./users.repository";
import type { UsersService } from "./users.service";

function sendUser(res: Response, user: PublicUser): void {
  const body: UserResponse = { user: toUserDto(user) };
  res.json(body);
}

export type MeController = Record<"rename" | "changePassword", RequestHandler>;

export function createMeController(users: UsersService, config: AuthConfig): MeController {
  return {
    rename: async (req, res) => {
      const { name } = updateMeRequestSchema.parse(req.body);
      sendUser(res, await users.rename(authUser(req).id, name));
    },

    changePassword: async (req, res) => {
      const input = changePasswordRequestSchema.parse(req.body);
      const session = await users.changePassword(authUser(req).id, input);
      setRefreshCookie(res, session, config);
      const body: AccessTokenResponse = { accessToken: session.accessToken };
      res.json(body);
    },
  };
}

export type UserAdminController = Record<
  "list" | "approve" | "reject" | "deactivate" | "reactivate" | "update",
  RequestHandler
>;

export function createUserAdminController(users: UsersService): UserAdminController {
  return {
    list: async (req, res) => {
      const filter = listUsersQuerySchema.parse(req.query);
      const body: UsersResponse = { users: (await users.list(filter)).map(toUserDto) };
      res.json(body);
    },

    approve: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      const { role } = approveUserRequestSchema.parse(req.body);
      sendUser(res, await users.approve(userId, role, authUser(req)));
    },

    reject: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      sendUser(res, await users.reject(userId, authUser(req)));
    },

    deactivate: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      sendUser(res, await users.deactivate(userId, authUser(req)));
    },

    reactivate: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      sendUser(res, await users.reactivate(userId, authUser(req)));
    },

    update: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      const { role } = updateUserRequestSchema.parse(req.body);
      sendUser(res, await users.changeRole(userId, role, authUser(req)));
    },
  };
}
