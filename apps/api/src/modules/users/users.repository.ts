import type { UserRole, UserStatus } from "@bhashacheck/contracts";
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { single } from "../../db/rows";
import { users } from "../../db/schema";

export type PublicUser = Omit<typeof users.$inferSelect, "passwordHash">;
export type NewUser = typeof users.$inferInsert;
export type UserPatch = Partial<Omit<NewUser, "id" | "email" | "createdAt" | "updatedAt">>;

const publicColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  status: users.status,
  isRoot: users.isRoot,
  approvedBy: users.approvedBy,
  approvedAt: users.approvedAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

function emailMatches(email: string): SQL {
  return sql`lower(${users.email}) = ${email.toLowerCase()}`;
}

export async function insertUser(executor: Executor, values: NewUser): Promise<PublicUser> {
  return single(await executor.insert(users).values(values).returning(publicColumns));
}

export async function findUserById(
  executor: Executor,
  id: string,
): Promise<PublicUser | undefined> {
  const [user] = await executor.select(publicColumns).from(users).where(eq(users.id, id));
  return user;
}

export type Credentials = { user: PublicUser; passwordHash: string };

export async function findCredentialsByEmail(
  executor: Executor,
  email: string,
): Promise<Credentials | undefined> {
  const [row] = await executor
    .select({ user: publicColumns, passwordHash: users.passwordHash })
    .from(users)
    .where(emailMatches(email));
  return row;
}

export async function findPasswordHash(
  executor: Executor,
  id: string,
): Promise<string | undefined> {
  const [row] = await executor
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, id));
  return row?.passwordHash;
}

export async function listUsers(
  executor: Executor,
  filter: { status?: UserStatus | undefined; role?: UserRole | undefined },
): Promise<PublicUser[]> {
  const conditions: SQL[] = [];
  if (filter.status) conditions.push(eq(users.status, filter.status));
  if (filter.role) conditions.push(eq(users.role, filter.role));
  return executor
    .select(publicColumns)
    .from(users)
    .where(and(...conditions))
    .orderBy(desc(users.createdAt));
}

export async function updateUser(
  executor: Executor,
  id: string,
  patch: UserPatch,
  onlyIfStatusIn?: readonly UserStatus[],
): Promise<PublicUser | undefined> {
  const conditions: SQL[] = [eq(users.id, id)];
  if (onlyIfStatusIn) conditions.push(inArray(users.status, [...onlyIfStatusIn]));
  const [user] = await executor
    .update(users)
    .set(patch)
    .where(and(...conditions))
    .returning(publicColumns);
  return user;
}

export async function superAdminExists(executor: Executor): Promise<boolean> {
  return (await executor.$count(users, eq(users.role, "super_admin"))) > 0;
}

export async function rootExists(executor: Executor): Promise<boolean> {
  return (await executor.$count(users, eq(users.isRoot, true))) > 0;
}
