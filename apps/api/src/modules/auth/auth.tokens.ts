import jwt from "jsonwebtoken";
import { z } from "zod";
import type { AuthConfig } from "../../config/env";
import { UnauthorizedError } from "../../lib/errors";

const ISSUER = "bhashacheck";
const ACCESS_AUDIENCE = "bhashacheck:access";
const REFRESH_AUDIENCE = "bhashacheck:refresh";
const SECONDS_PER_DAY = 86_400;

const accessClaimsSchema = z.object({ sub: z.uuid(), act: z.uuid().optional() });
const refreshClaimsSchema = z.object({ sub: z.uuid(), jti: z.uuid(), fam: z.uuid() });

export type AccessClaims = {
  userId: string;
  viewerId: string | null;
};

export type RefreshClaims = {
  userId: string;
  tokenId: string;
  familyId: string;
};

export type SignedRefreshToken = {
  token: string;
  expiresAt: Date;
};

export type TokenSigner = {
  signAccess: (userId: string, viewerId?: string) => string;
  verifyAccess: (token: string) => AccessClaims;
  signRefresh: (claims: RefreshClaims) => SignedRefreshToken;
  verifyRefresh: (token: string) => RefreshClaims;
};

function verify(token: string, secret: string, audience: string): unknown {
  try {
    return jwt.verify(token, secret, { algorithms: ["HS256"], issuer: ISSUER, audience });
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }
}

export function createTokenSigner(config: AuthConfig): TokenSigner {
  const refreshTtlSeconds = config.refreshTokenTtlDays * SECONDS_PER_DAY;

  return {
    signAccess: (userId, viewerId) =>
      jwt.sign(viewerId ? { act: viewerId } : {}, config.jwtAccessSecret, {
        algorithm: "HS256",
        issuer: ISSUER,
        audience: ACCESS_AUDIENCE,
        subject: userId,
        expiresIn: config.accessTokenTtlSeconds,
      }),

    verifyAccess: (token) => {
      const claims = accessClaimsSchema.safeParse(
        verify(token, config.jwtAccessSecret, ACCESS_AUDIENCE),
      );
      if (!claims.success) throw new UnauthorizedError("Invalid or expired token");
      return { userId: claims.data.sub, viewerId: claims.data.act ?? null };
    },

    signRefresh: ({ userId, tokenId, familyId }) => ({
      token: jwt.sign({ fam: familyId }, config.jwtRefreshSecret, {
        algorithm: "HS256",
        issuer: ISSUER,
        audience: REFRESH_AUDIENCE,
        subject: userId,
        jwtid: tokenId,
        expiresIn: refreshTtlSeconds,
      }),
      expiresAt: new Date(Date.now() + refreshTtlSeconds * 1000),
    }),

    verifyRefresh: (token) => {
      const claims = refreshClaimsSchema.safeParse(
        verify(token, config.jwtRefreshSecret, REFRESH_AUDIENCE),
      );
      if (!claims.success) throw new UnauthorizedError("Invalid or expired token");
      return { userId: claims.data.sub, tokenId: claims.data.jti, familyId: claims.data.fam };
    },
  };
}
