import type { AuthConfig } from "./config/env";
import type { Db } from "./db/client";
import { createPasswordHasher, type PasswordHasher } from "./lib/passwords";
import { type AuthService, createAuthService } from "./modules/auth/auth.service";
import { createSessionService, type SessionService } from "./modules/auth/auth.sessions";
import { createTokenSigner, type TokenSigner } from "./modules/auth/auth.tokens";
import {
  createPreferencesService,
  type PreferencesService,
} from "./modules/preferences/preferences.service";
import { createUsersService, type UsersService } from "./modules/users/users.service";

export type Services = {
  passwords: PasswordHasher;
  tokens: TokenSigner;
  sessions: SessionService;
  users: UsersService;
  auth: AuthService;
  preferences: PreferencesService;
};

export function createServices(db: Db, config: AuthConfig): Services {
  const passwords = createPasswordHasher(config.bcryptRounds);
  const tokens = createTokenSigner(config);
  const sessions = createSessionService({ db, tokens });
  const users = createUsersService({ db, passwords, sessions });
  return {
    passwords,
    tokens,
    sessions,
    users,
    auth: createAuthService({ users, sessions, passwords, tokens }),
    preferences: createPreferencesService({ db }),
  };
}
