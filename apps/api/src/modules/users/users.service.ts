import type {
  ChangePasswordRequest,
  RegisterRequest,
  UserRole,
  UserStatus,
} from "@bhashacheck/contracts";
import type { SuperAdminSeed } from "../../config/env";
import type { Db, Executor } from "../../db/client";
import { isUniqueViolation } from "../../db/errors";
import { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } from "../../lib/errors";
import type { PasswordHasher } from "../../lib/passwords";
import type { Session, SessionService } from "../auth/auth.sessions";
import {
  type Credentials,
  findCredentialsByEmail,
  findPasswordHash,
  findUserById,
  insertUser,
  listUsers,
  type PublicUser,
  rootExists,
  superAdminExists,
  updateUser,
  type UserPatch,
} from "./users.repository";

type StatusAction = "approve" | "reject" | "deactivate" | "reactivate";

const STATUS_TRANSITIONS: Record<StatusAction, { from: readonly UserStatus[]; to: UserStatus }> = {
  approve: { from: ["pending", "rejected"], to: "approved" },
  reject: { from: ["pending"], to: "rejected" },
  deactivate: { from: ["approved"], to: "deactivated" },
  reactivate: { from: ["deactivated"], to: "approved" },
};

export type SuperAdminSeedOutcome = "created" | "promoted" | "unchanged";

export type UsersService = {
  register: (input: RegisterRequest) => Promise<PublicUser>;
  findById: (id: string) => Promise<PublicUser | undefined>;
  findCredentials: (email: string) => Promise<Credentials | undefined>;
  list: (filter: {
    status?: UserStatus | undefined;
    role?: UserRole | undefined;
  }) => Promise<PublicUser[]>;
  approve: (userId: string, role: UserRole, actor: PublicUser) => Promise<PublicUser>;
  reject: (userId: string, actor: PublicUser) => Promise<PublicUser>;
  deactivate: (userId: string, actor: PublicUser) => Promise<PublicUser>;
  reactivate: (userId: string, actor: PublicUser) => Promise<PublicUser>;
  changeRole: (userId: string, role: UserRole, actor: PublicUser) => Promise<PublicUser>;
  rename: (userId: string, name: string) => Promise<PublicUser>;
  changePassword: (userId: string, input: ChangePasswordRequest) => Promise<Session>;
  setPassword: (userId: string, passwordHash: string, executor: Executor) => Promise<void>;
  seedSuperAdmin: (seed: SuperAdminSeed) => Promise<SuperAdminSeedOutcome>;
  hasSuperAdmin: () => Promise<boolean>;
};

export function createUsersService({
  db,
  passwords,
  sessions,
}: {
  db: Db;
  passwords: PasswordHasher;
  sessions: SessionService;
}): UsersService {
  async function managedTarget(
    executor: Executor,
    userId: string,
    actor: PublicUser,
  ): Promise<PublicUser> {
    const user = await findUserById(executor, userId);
    if (!user) throw new NotFoundError("User not found");
    if (user.id === actor.id) throw new ConflictError("You can't change your own access");
    if (user.isRoot) throw new ConflictError("The root super admin can't be changed");
    if (user.role === "super_admin" && !actor.isRoot) {
      throw new ForbiddenError("Only the root super admin can change another super admin");
    }
    return user;
  }

  async function transition(
    executor: Executor,
    userId: string,
    actor: PublicUser,
    action: StatusAction,
    patch: UserPatch = {},
  ): Promise<PublicUser> {
    const target = await managedTarget(executor, userId, actor);
    const rule = STATUS_TRANSITIONS[action];
    const updated = await updateUser(executor, userId, { ...patch, status: rule.to }, rule.from);
    if (!updated) throw new ConflictError(`Cannot ${action} an account that is ${target.status}`);
    return updated;
  }

  async function ensureSuperAdmin({
    name,
    email,
    password,
  }: SuperAdminSeed): Promise<{ id: string; outcome: SuperAdminSeedOutcome }> {
    const existing = (await findCredentialsByEmail(db, email))?.user;
    if (!existing) {
      const created = await insertUser(db, {
        name,
        email,
        passwordHash: await passwords.hash(password),
        role: "super_admin",
        status: "approved",
        approvedAt: new Date(),
      });
      return { id: created.id, outcome: "created" };
    }
    if (existing.role === "super_admin" && existing.status === "approved") {
      return { id: existing.id, outcome: "unchanged" };
    }
    await updateUser(db, existing.id, {
      role: "super_admin",
      status: "approved",
      approvedAt: existing.approvedAt ?? new Date(),
    });
    return { id: existing.id, outcome: "promoted" };
  }

  return {
    register: async ({ name, email, password }) => {
      const passwordHash = await passwords.hash(password);
      try {
        return await insertUser(db, { name, email, passwordHash });
      } catch (err) {
        if (isUniqueViolation(err, "users_email_lower_unique")) {
          throw new ConflictError("An account with this email already exists");
        }
        throw err;
      }
    },

    findById: (id) => findUserById(db, id),

    findCredentials: (email) => findCredentialsByEmail(db, email),

    list: (filter) => listUsers(db, filter),

    approve: (userId, role, actor) =>
      transition(db, userId, actor, "approve", {
        role,
        approvedBy: actor.id,
        approvedAt: new Date(),
      }),

    reject: (userId, actor) => transition(db, userId, actor, "reject"),

    deactivate: (userId, actor) =>
      db.transaction(async (tx) => {
        const user = await transition(tx, userId, actor, "deactivate");
        await sessions.revokeAllForUser(userId, tx);
        return user;
      }),

    reactivate: (userId, actor) => transition(db, userId, actor, "reactivate"),

    changeRole: async (userId, role, actor) => {
      await managedTarget(db, userId, actor);
      const updated = await updateUser(db, userId, { role });
      if (!updated) throw new NotFoundError("User not found");
      return updated;
    },

    rename: async (userId, name) => {
      const updated = await updateUser(db, userId, { name });
      if (!updated) throw new NotFoundError("User not found");
      return updated;
    },

    changePassword: async (userId, { currentPassword, newPassword }) => {
      const currentHash = await findPasswordHash(db, userId);
      if (!(await passwords.verify(currentPassword, currentHash ?? null))) {
        throw new RuleViolationError("Current password is incorrect");
      }
      const passwordHash = await passwords.hash(newPassword);
      return db.transaction(async (tx) => {
        await updateUser(tx, userId, { passwordHash });
        await sessions.revokeAllForUser(userId, tx);
        return sessions.start(userId, tx);
      });
    },

    setPassword: async (userId, passwordHash, executor) => {
      await updateUser(executor, userId, { passwordHash });
    },

    seedSuperAdmin: async (seed) => {
      const { id, outcome } = await ensureSuperAdmin(seed);
      if (!(await rootExists(db))) await updateUser(db, id, { isRoot: true });
      return outcome;
    },

    hasSuperAdmin: () => superAdminExists(db),
  };
}
