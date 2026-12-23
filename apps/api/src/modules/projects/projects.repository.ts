import type { ProjectSwitch, TagDefaultKey } from "@bhashacheck/contracts";
import type { AssignableRole, MemberRole, TaskCounts } from "@bhashacheck/contracts";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Executor } from "../../db/client";
import { single } from "../../db/rows";
import { sharedWith } from "../../db/sharedTasks";
import { projectMembers, projects, tasks, users } from "../../db/schema";

export type ProjectRow = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectPatch = Partial<
  Pick<
    NewProject,
    "name" | "description" | "defaultCodeMixLanguage" | TagDefaultKey | ProjectSwitch
  >
>;
export type ProjectWithCounts = ProjectRow & { taskCounts: TaskCounts };
export type MemberProject = ProjectWithCounts & { memberRoles: MemberRole[] | null };

export type MemberRecord = {
  user: {
    id: string;
    name: string;
    email: string;
    role: (typeof users.$inferSelect)["role"];
    status: (typeof users.$inferSelect)["status"];
  };
  roles: MemberRole[];
  addedAt: Date;
};

const memberUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  status: users.status,
};

function countWhere(condition: SQL): SQL<number> {
  return sql<number>`(count(${tasks.id}) filter (where ${condition}))::int`;
}

function transcriptionCount(status: string): SQL<number> {
  return countWhere(sql`${tasks.stage} = 'transcription' and ${tasks.status} = ${status}`);
}

const countColumns = {
  total: sql<number>`count(${tasks.id})::int`,
  unassigned: transcriptionCount("unassigned"),
  assigned: transcriptionCount("assigned"),
  inProgress: transcriptionCount("in_progress"),
  inVerification: countWhere(
    sql`${tasks.stage} = 'verification' and ${tasks.status} <> 'completed'`,
  ),
  completed: countWhere(sql`${tasks.status} = 'completed'`),
};

function onlyProject(projectId: string | undefined): SQL | undefined {
  return projectId ? eq(projects.id, projectId) : undefined;
}

export async function listAllProjects(
  executor: Executor,
  projectId?: string,
): Promise<ProjectWithCounts[]> {
  const rows = await executor
    .select({ project: getTableColumns(projects), counts: countColumns })
    .from(projects)
    .leftJoin(tasks, eq(tasks.projectId, projects.id))
    .where(onlyProject(projectId))
    .groupBy(projects.id)
    .orderBy(desc(projects.updatedAt));
  return rows.map((row) => ({ ...row.project, taskCounts: row.counts }));
}

export async function listMemberProjects(
  executor: Executor,
  userId: string,
  projectId?: string,
): Promise<MemberProject[]> {
  const visibleTasks = and(
    eq(tasks.projectId, projects.id),
    or(
      sql`${projectMembers.roles} && array['admin', 'viewer']::member_role[]`,
      and(
        isNotNull(projectMembers.userId),
        or(eq(tasks.assigneeId, userId), eq(tasks.reviewerId, userId)),
      ),
      sharedWith(userId),
    ),
  );
  const sharedProjects = executor
    .select({ id: tasks.projectId })
    .from(tasks)
    .where(sharedWith(userId));
  const rows = await executor
    .select({
      project: getTableColumns(projects),
      counts: countColumns,
      memberRoles: projectMembers.roles,
    })
    .from(projects)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId)),
    )
    .leftJoin(tasks, visibleTasks)
    .where(
      and(
        onlyProject(projectId),
        or(isNotNull(projectMembers.userId), inArray(projects.id, sharedProjects)),
      ),
    )
    .groupBy(projects.id, projectMembers.roles)
    .orderBy(desc(projects.updatedAt));
  return rows.map((row) => ({
    ...row.project,
    taskCounts: row.counts,
    memberRoles: row.memberRoles,
  }));
}

export async function findProject(executor: Executor, id: string): Promise<ProjectRow | undefined> {
  const [project] = await executor.select().from(projects).where(eq(projects.id, id));
  return project;
}

export async function insertProject(executor: Executor, values: NewProject): Promise<ProjectRow> {
  return single(await executor.insert(projects).values(values).returning());
}

export async function updateProject(
  executor: Executor,
  id: string,
  patch: ProjectPatch,
): Promise<ProjectRow | undefined> {
  const [project] = await executor
    .update(projects)
    .set(patch)
    .where(eq(projects.id, id))
    .returning();
  return project;
}

export async function deleteProject(executor: Executor, id: string): Promise<void> {
  await executor.delete(projects).where(eq(projects.id, id));
}

function selectMembers(executor: Executor, projectId: string, only?: SQL) {
  return executor
    .select({
      user: memberUserColumns,
      roles: projectMembers.roles,
      addedAt: projectMembers.addedAt,
      joinedAt: users.createdAt,
    })
    .from(users)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)),
    )
    .where(
      and(
        or(
          isNotNull(projectMembers.userId),
          and(eq(users.role, "super_admin"), eq(users.status, "approved")),
        ),
        only,
      ),
    )
    .orderBy(sql`${projectMembers.roles} asc nulls first`, asc(users.name));
}

type SelectedMember = Awaited<ReturnType<typeof selectMembers>>[number];

function toMember({ user, roles, addedAt, joinedAt }: SelectedMember): MemberRecord {
  return {
    user,
    roles: user.role === "super_admin" ? ["admin"] : (roles ?? []),
    addedAt: addedAt ?? joinedAt,
  };
}

export async function listMembers(executor: Executor, projectId: string): Promise<MemberRecord[]> {
  return (await selectMembers(executor, projectId)).map(toMember);
}

export async function findMember(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<MemberRecord | undefined> {
  const [member] = await selectMembers(executor, projectId, eq(users.id, userId));
  return member && toMember(member);
}

export async function insertMember(
  executor: Executor,
  values: typeof projectMembers.$inferInsert,
): Promise<void> {
  await executor.insert(projectMembers).values(values);
}

export async function updateMemberRoles(
  executor: Executor,
  projectId: string,
  userId: string,
  roles: MemberRole[],
): Promise<void> {
  await executor
    .update(projectMembers)
    .set({ roles })
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
}

export async function deleteMember(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<void> {
  await executor
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
}

export async function listMemberCandidates(
  executor: Executor,
  projectId: string,
  role: AssignableRole | undefined,
): Promise<MemberRecord["user"][]> {
  return executor
    .select(memberUserColumns)
    .from(users)
    .where(
      and(
        role ? eq(users.role, role) : ne(users.role, "super_admin"),
        eq(users.status, "approved"),
        notExists(
          executor
            .select({ userId: projectMembers.userId })
            .from(projectMembers)
            .where(
              and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, users.id)),
            ),
        ),
      ),
    )
    .orderBy(asc(users.name));
}

export async function findMemberUser(
  executor: Executor,
  userId: string,
): Promise<MemberRecord["user"] | undefined> {
  const [user] = await executor.select(memberUserColumns).from(users).where(eq(users.id, userId));
  return user;
}
