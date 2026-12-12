import type { AccountAccessService } from "../../modules/accountAccess/accountAccess.service";
import type { UserRole } from "@bhashacheck/contracts";
import type { Request, RequestHandler } from "express";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../../lib/errors";
import type { TokenSigner } from "../../modules/auth/auth.tokens";
import { assertApproved, assertCanSignIn } from "../../modules/users/users.access";
import type { PublicUser } from "../../modules/users/users.repository";
import type { UsersService } from "../../modules/users/users.service";

const BEARER_PREFIX = "Bearer ";

export function authUser(req: Request): PublicUser {
  if (!req.auth) throw new UnauthorizedError();
  return req.auth.user;
}

const READ_METHODS = new Set(["GET", "HEAD"]);

export function isViewing(req: Request): boolean {
  return Boolean(req.auth?.viewerId);
}

export function requireAuth(
  users: UsersService,
  tokens: TokenSigner,
  accounts: AccountAccessService,
): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get("authorization");
    if (!header?.startsWith(BEARER_PREFIX)) throw new UnauthorizedError();
    const { userId, viewerId } = tokens.verifyAccess(header.slice(BEARER_PREFIX.length));
    const user = await users.findById(userId);
    if (!user) throw new UnauthorizedError();
    assertCanSignIn(user.status);
    if (viewerId) {
      await accounts.assertMayView(viewerId, user);
      if (!READ_METHODS.has(req.method)) {
        throw new ForbiddenError("You're viewing as another user, so changes are turned off");
      }
    }
    req.auth = { user, viewerId };
    next();
  };
}

export const requireApproved: RequestHandler = (req, _res, next) => {
  assertApproved(authUser(req).status);
  next();
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(authUser(req).role)) throw new NotFoundError();
    next();
  };
}
