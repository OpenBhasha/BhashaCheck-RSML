import {
  type AuthResponse,
  passwordResetLookupRequestSchema,
  type PasswordResetLinkResponse,
  type PasswordResetLookupResponse,
  passwordResetRequestSchema,
  userIdParamsSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import type { AuthConfig } from "../../config/env";
import { authUser } from "../../http/middleware/auth";
import { setRefreshCookie } from "../auth/auth.cookies";
import { toUserDto } from "../users/users.dto";
import type { AccountAccessService } from "./accountAccess.service";

export type AccountAccessController = Record<
  "createResetLink" | "viewAs" | "resetOwner" | "resetPassword",
  RequestHandler
>;

export function createAccountAccessController(
  accounts: AccountAccessService,
  config: AuthConfig,
): AccountAccessController {
  return {
    createResetLink: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      const link = await accounts.createResetLink(authUser(req), userId);
      const body: PasswordResetLinkResponse = {
        token: link.token,
        expiresAt: link.expiresAt.toISOString(),
      };
      res.status(201).json(body);
    },

    viewAs: async (req, res) => {
      const { userId } = userIdParamsSchema.parse(req.params);
      const { user, accessToken } = await accounts.viewAs(authUser(req), userId);
      const body: AuthResponse = { accessToken, user: toUserDto(user) };
      res.json(body);
    },

    resetOwner: async (req, res) => {
      const { token } = passwordResetLookupRequestSchema.parse(req.body);
      const { name, email } = await accounts.resetOwner(token);
      const body: PasswordResetLookupResponse = { name, email };
      res.json(body);
    },

    resetPassword: async (req, res) => {
      const input = passwordResetRequestSchema.parse(req.body);
      const { user, session } = await accounts.resetPassword(input);
      setRefreshCookie(res, session, config);
      const body: AuthResponse = { accessToken: session.accessToken, user: toUserDto(user) };
      res.json(body);
    },
  };
}
