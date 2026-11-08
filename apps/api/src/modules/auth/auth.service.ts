import type { LoginRequest, RegisterRequest } from "@bhashacheck/contracts";
import { UnauthorizedError } from "../../lib/errors";
import type { PasswordHasher } from "../../lib/passwords";
import { assertCanSignIn } from "../users/users.access";
import type { PublicUser } from "../users/users.repository";
import type { UsersService } from "../users/users.service";
import type { Session, SessionService } from "./auth.sessions";
import type { TokenSigner } from "./auth.tokens";

export type AuthService = {
  register: (input: RegisterRequest) => Promise<PublicUser>;
  login: (input: LoginRequest) => Promise<{ user: PublicUser; session: Session }>;
  refresh: (refreshToken: string) => Promise<Session>;
  logout: (refreshToken: string | undefined) => Promise<void>;
};

export function createAuthService({
  users,
  sessions,
  passwords,
  tokens,
}: {
  users: UsersService;
  sessions: SessionService;
  passwords: PasswordHasher;
  tokens: TokenSigner;
}): AuthService {
  return {
    register: (input) => users.register(input),

    login: async ({ email, password }) => {
      const credentials = await users.findCredentials(email);
      const valid = await passwords.verify(password, credentials?.passwordHash ?? null);
      if (!credentials || !valid) throw new UnauthorizedError("Incorrect email or password");
      assertCanSignIn(credentials.user.status);
      return { user: credentials.user, session: await sessions.start(credentials.user.id) };
    },

    refresh: async (refreshToken) => {
      const claims = tokens.verifyRefresh(refreshToken);
      const user = await users.findById(claims.userId);
      if (!user) throw new UnauthorizedError("Refresh token is no longer valid");
      try {
        assertCanSignIn(user.status);
      } catch (err) {
        await sessions.revokeFamily(claims.familyId);
        throw err;
      }
      return sessions.rotate(refreshToken, claims);
    },

    logout: async (refreshToken) => {
      if (!refreshToken) return;
      try {
        await sessions.revokeFamily(tokens.verifyRefresh(refreshToken).familyId);
      } catch (err) {
        if (!(err instanceof UnauthorizedError)) throw err;
      }
    },
  };
}
