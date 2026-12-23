import type {
  ProgressMetrics,
  ProgressQuery,
  ProgressResponse,
  ProgressSummary,
} from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { AccessService } from "../access/access.service";
import type { ProjectScope } from "../projects/projects.service";
import type { PublicUser } from "../users/users.repository";
import {
  listPeople,
  listProgress,
  type ProgressPerson,
  type ProgressReach,
  type ProgressRow,
} from "./progress.repository";

export type ProgressService = {
  overall: (user: PublicUser, query: ProgressQuery) => Promise<ProgressResponse>;
  forProject: (
    scope: ProjectScope,
    user: PublicUser,
    query: ProgressQuery,
  ) => Promise<ProgressResponse>;
};

const NOTHING: ProgressMetrics = {
  activeMs: 0,
  tasks: 0,
  audioMs: 0,
  segments: 0,
  speechMs: 0,
  submitted: 0,
};

function add(summary: ProgressSummary, start: string | null, metrics: ProgressMetrics): void {
  if (start === null) summary.total = metrics;
  else summary.periods.push({ start, ...metrics });
}

function summarise(rows: ProgressRow[], members: ProgressPerson[]): ProgressResponse {
  const everyone: ProgressSummary = { total: NOTHING, periods: [] };
  const people = new Map<string, ProgressResponse["people"][number]>(
    members.map((member) => [member.id, { ...member, total: NOTHING, periods: [] }]),
  );
  for (const { id, name, start, ...metrics } of rows) {
    if (id === null || name === null) {
      add(everyone, start, metrics);
      continue;
    }
    const person = people.get(id) ?? { id, name, total: NOTHING, periods: [] };
    add(person, start, metrics);
    people.set(id, person);
  }
  const byName = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { people: byName, everyone };
}

export function createProgressService({
  db,
  access,
}: {
  db: Db;
  access: AccessService;
}): ProgressService {
  async function report(reach: ProgressReach, query: ProgressQuery): Promise<ProgressResponse> {
    const [rows, members] = await Promise.all([
      listProgress(db, reach, query),
      listPeople(db, reach, query),
    ]);
    return summarise(rows, members);
  }

  return {
    overall: async (user, query) => {
      const reach =
        user.role === "super_admin"
          ? {}
          : { personId: user.id, managedProjectIds: await access.managedProjects(user.id) };
      return report(reach, query);
    },

    forProject: async (scope, user, query) => {
      const reach = {
        projectId: scope.project.id,
        personId: scope.access === "manage" ? undefined : user.id,
      };
      return report(reach, query);
    },
  };
}
