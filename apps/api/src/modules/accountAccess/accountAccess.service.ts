import { createHash, randomBytes } from "node:crypto";
import type { PasswordResetRequest } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import type { PasswordHasher } from "../../lib/passwords";
import type { AccessService } from "../access/access.service";
import type { Session, SessionService } from "../auth/auth.sessions";
import type { TokenSigner } from "../auth/auth.tokens";
import { assertCanSignIn } from "../users/users.access";
import type { PublicUser } from "../users/users.repository";
import type { UsersService } from "../users/users.service";
import {
  claimPasswordReset,
  findUsableResetUser,
  replacePasswordReset,
} from "./accountAccess.repository";

const RESET_LINK_TTL_MS = 60 * 60_000;
const DEAD_LINK = "This reset link has expired or has already been used";

export type ResetLink = { token: string; expiresAt: Date };

export type AccountAccessService = {
  createResetLink: (actor: PublicUser, userId: string) => Promise<ResetLink>;
  resetOwner: (token: string) => Promise<PublicUser>;
  resetPassword: (input: PasswordResetRequest) => Promise<{ user: PublicUser; session: Session }>;
  viewAs: (actor: PublicUser, userId: string) => Promise<{ user: PublicUser; accessToken: string }>;
  assertMayView: (viewerId: string, user: PublicUser) => Promise<void>;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createAccountAccessService({
  db,
  users,
  access,
  sessions,
  tokens,
  passwords,
  logger,
}: {
  db: Db;
  users: UsersService;
  access: AccessService;
  sessions: SessionService;
  tokens: TokenSigner;
  passwords: PasswordHasher;
  logger: Logger;
}): AccountAccessService {
  async function reachableUser(actor: PublicUser, userId: string): Promise<PublicUser> {
    const user = await users.findById(userId);
    if (!user) throw new NotFoundError("User not found");
    if (user.id === actor.id || user.role === "super_admin") {
      throw new ForbiddenError("You can't do this for your own or a super admin's account");
    }
    if (actor.role === "super_admin") return user;
    const reach = actor.role === "admin" ? await access.adminReach(actor.id, user.id) : "none";
    if (reach === "none") throw new NotFoundError("User not found");
    if (reach === "some" || user.role !== "annotator") {
      throw new ForbiddenError(
        "This account reaches beyond your projects; ask the super admin to do this",
      );
    }
    return user;
  }

  async function userWithLink(userId: string | undefined): Promise<PublicUser> {
    const user = userId ? await users.findById(userId) : undefined;
    if (!user) throw new NotFoundError(DEAD_LINK);
    assertCanSignIn(user.status);
    return user;
  }

  return {
    createResetLink: async (actor, userId) => {
      const user = await reachableUser(actor, userId);
      if (user.status !== "approved" && user.status !== "pending") {
        throw new ConflictError(`This account is ${user.status}, so it can't sign in`);
      }
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + RESET_LINK_TTL_MS);
      await replacePasswordReset(db, {
        userId: user.id,
        tokenHash: hashToken(token),
        createdBy: actor.id,
        expiresAt,
      });
      logger.info({ userId: user.id, createdBy: actor.id }, "password reset link created");
      return { token, expiresAt };
    },

    resetOwner: async (token) => userWithLink(await findUsableResetUser(db, hashToken(token))),

    resetPassword: async ({ token, newPassword }) => {
      const passwordHash = await passwords.hash(newPassword);
      return db.transaction(async (tx) => {
        const user = await userWithLink(await claimPasswordReset(tx, hashToken(token)));
        await users.setPassword(user.id, passwordHash, tx);
        await sessions.revokeAllForUser(user.id, tx);
        return { user, session: await sessions.start(user.id, tx) };
      });
    },

    viewAs: async (actor, userId) => {
      const user = await reachableUser(actor, userId);
      if (user.status !== "approved") {
        throw new ConflictError("Only approved accounts can be viewed");
      }
      logger.info({ userId: user.id, viewerId: actor.id }, "viewing as another user");
      return { user, accessToken: tokens.signAccess(user.id, actor.id) };
    },

    assertMayView: async (viewerId, user) => {
      const viewer = await users.findById(viewerId);
      if (!viewer || viewer.status !== "approved") {
        throw new UnauthorizedError("You can no longer view this account");
      }
      await reachableUser(viewer, user.id).catch(() => {
        throw new UnauthorizedError("You can no longer view this account");
      });
    },
  };
}
