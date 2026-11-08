import {
  type AccessTokenResponse,
  type AuthResponse,
  loginRequestSchema,
  registerRequestSchema,
  type UserResponse,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import type { AuthConfig } from "../../config/env";
import { authUser } from "../../http/middleware/auth";
import { UnauthorizedError } from "../../lib/errors";
import { toUserDto } from "../users/users.dto";
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from "./auth.cookies";
import type { AuthService } from "./auth.service";

export type AuthController = Record<
  "register" | "login" | "refresh" | "logout" | "me",
  RequestHandler
>;

export function createAuthController(auth: AuthService, config: AuthConfig): AuthController {
  return {
    register: async (req, res) => {
      const user = await auth.register(registerRequestSchema.parse(req.body));
      const body: UserResponse = { user: toUserDto(user) };
      res.status(201).json(body);
    },

    login: async (req, res) => {
      const { user, session } = await auth.login(loginRequestSchema.parse(req.body));
      setRefreshCookie(res, session, config);
      const body: AuthResponse = { accessToken: session.accessToken, user: toUserDto(user) };
      res.json(body);
    },

    refresh: async (req, res) => {
      const refreshToken = readRefreshCookie(req);
      if (!refreshToken) throw new UnauthorizedError("No refresh token");
      try {
        const session = await auth.refresh(refreshToken);
        setRefreshCookie(res, session, config);
        const body: AccessTokenResponse = { accessToken: session.accessToken };
        res.json(body);
      } catch (err) {
        clearRefreshCookie(res, config);
        throw err;
      }
    },

    logout: async (req, res) => {
      await auth.logout(readRefreshCookie(req));
      clearRefreshCookie(res, config);
      res.status(204).end();
    },

    me: (req, res) => {
      const body: UserResponse = { user: toUserDto(authUser(req)) };
      res.json(body);
    },
  };
}
