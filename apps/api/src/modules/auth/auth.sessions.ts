import { createHash, randomUUID } from "node:crypto";
import type { Db, Executor } from "../../db/client";
import { UnauthorizedError } from "../../lib/errors";
import {
  claimRefreshToken,
  insertRefreshToken,
  revokeRefreshFamily,
  revokeRefreshTokensForUser,
} from "./auth.repository";
import type { RefreshClaims, TokenSigner } from "./auth.tokens";

export type Session = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
};

export type SessionService = {
  start: (userId: string, executor?: Executor) => Promise<Session>;
  rotate: (refreshToken: string, claims: RefreshClaims) => Promise<Session>;
  revokeFamily: (familyId: string) => Promise<void>;
  revokeAllForUser: (userId: string, executor?: Executor) => Promise<void>;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionService({
  db,
  tokens,
}: {
  db: Db;
  tokens: TokenSigner;
}): SessionService {
  async function issue(userId: string, familyId: string, executor: Executor): Promise<Session> {
    const tokenId = randomUUID();
    const refresh = tokens.signRefresh({ userId, tokenId, familyId });
    await insertRefreshToken(executor, {
      id: tokenId,
      userId,
      familyId,
      tokenHash: hashToken(refresh.token),
      expiresAt: refresh.expiresAt,
    });
    return {
      accessToken: tokens.signAccess(userId),
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
    };
  }

  return {
    start: (userId, executor = db) => issue(userId, randomUUID(), executor),

    rotate: async (refreshToken, claims) => {
      const claimed = await claimRefreshToken(db, claims.tokenId, hashToken(refreshToken));
      if (!claimed) {
        await revokeRefreshFamily(db, claims.familyId);
        throw new UnauthorizedError("Refresh token is no longer valid");
      }
      return issue(claims.userId, claims.familyId, db);
    },

    revokeFamily: (familyId) => revokeRefreshFamily(db, familyId),

    revokeAllForUser: (userId, executor = db) => revokeRefreshTokensForUser(executor, userId),
  };
}
