import { randomUUID } from "node:crypto";
import type { MemberRole } from "@bhashacheck/contracts";
import type { Db } from "../../src/db/client";
import { single } from "../../src/db/rows";
import { projectMembers, projects, tasks, users } from "../../src/db/schema";

type NewUser = typeof users.$inferInsert;
type NewProject = typeof projects.$inferInsert;
type NewTask = typeof tasks.$inferInsert;

export async function insertUser(db: Db, overrides: Partial<NewUser> = {}) {
  const values: NewUser = {
    name: "Test User",
    email: `${randomUUID()}@example.com`,
    passwordHash: "not-a-real-hash",
    ...overrides,
  };
  return single(await db.insert(users).values(values).returning());
}

export async function insertProject(
  db: Db,
  createdBy: string,
  overrides: Partial<NewProject> = {},
) {
  const values: NewProject = { name: "Test Project", createdBy, ...overrides };
  return single(await db.insert(projects).values(values).returning());
}

export async function insertMember(
  db: Db,
  member: { projectId: string; userId: string; role: MemberRole; addedBy: string },
) {
  const { role, ...rest } = member;
  await db.insert(projectMembers).values({ ...rest, roles: [role] });
}

export async function insertTask(
  db: Db,
  refs: { projectId: string; createdBy: string },
  overrides: Partial<NewTask> = {},
) {
  const values: NewTask = {
    ...refs,
    name: "Test Task",
    audioStorageKey: `projects/${refs.projectId}/audio/${randomUUID()}.wav`,
    audioOriginalName: "clip.wav",
    audioMimeType: "audio/wav",
    audioSizeBytes: 1024,
    audioDurationMs: 60_000,
    ...overrides,
  };
  return single(await db.insert(tasks).values(values).returning());
}
