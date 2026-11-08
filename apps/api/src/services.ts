import type { AuthConfig, StorageConfig } from "./config/env";
import type { Db } from "./db/client";
import type { Logger } from "./lib/logger";
import { createPasswordHasher, type PasswordHasher } from "./lib/passwords";
import type { ObjectStorage } from "./lib/storage";
import { type AccessService, createAccessService } from "./modules/access/access.service";
import { type AuthService, createAuthService } from "./modules/auth/auth.service";
import { createSessionService, type SessionService } from "./modules/auth/auth.sessions";
import { createTokenSigner, type TokenSigner } from "./modules/auth/auth.tokens";
import {
  createPreferencesService,
  type PreferencesService,
} from "./modules/preferences/preferences.service";
import { createProjectsService, type ProjectsService } from "./modules/projects/projects.service";
import { createTasksService, type TasksService } from "./modules/tasks/tasks.service";
import { createUsersService, type UsersService } from "./modules/users/users.service";

export type Services = {
  passwords: PasswordHasher;
  tokens: TokenSigner;
  sessions: SessionService;
  users: UsersService;
  auth: AuthService;
  preferences: PreferencesService;
  access: AccessService;
  tasks: TasksService;
  projects: ProjectsService;
};

export type ServiceDeps = {
  db: Db;
  storage: ObjectStorage;
  logger: Logger;
  auth: AuthConfig;
  storageConfig: StorageConfig;
};

export function createServices({
  db,
  storage,
  logger,
  auth,
  storageConfig,
}: ServiceDeps): Services {
  const passwords = createPasswordHasher(auth.bcryptRounds);
  const tokens = createTokenSigner(auth);
  const sessions = createSessionService({ db, tokens });
  const users = createUsersService({ db, passwords, sessions });
  const access = createAccessService({ db });
  const tasks = createTasksService({ db, storage, storageConfig, access, logger });
  return {
    passwords,
    tokens,
    sessions,
    users,
    auth: createAuthService({ users, sessions, passwords, tokens }),
    preferences: createPreferencesService({ db }),
    access,
    tasks,
    projects: createProjectsService({ db, access, tasks, storage, logger }),
  };
}
