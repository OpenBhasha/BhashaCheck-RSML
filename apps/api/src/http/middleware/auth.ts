import type { UserRole } from "@bhashacheck/contracts";
import type { Request, RequestHandler } from "express";
import { NotFoundError, UnauthorizedError } from "../../lib/errors";
import type { TokenSigner } from "../../modules/auth/auth.tokens";
import { assertApproved, assertCanSignIn } from "../../modules/users/users.access";
import type { PublicUser } from "../../modules/users/users.repository";
import type { UsersService } from "../../modules/users/users.service";

const BEARER_PREFIX = "Bearer ";

export function authUser(req: Request): PublicUser {
  if (!req.auth) throw new UnauthorizedError();
  return req.auth.user;
}

export function requireAuth(users: UsersService, tokens: TokenSigner): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get("authorization");
    if (!header?.startsWith(BEARER_PREFIX)) throw new UnauthorizedError();
    const userId = tokens.verifyAccess(header.slice(BEARER_PREFIX.length));
    const user = await users.findById(userId);
    if (!user) throw new UnauthorizedError();
    assertCanSignIn(user.status);
    req.auth = { user };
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
