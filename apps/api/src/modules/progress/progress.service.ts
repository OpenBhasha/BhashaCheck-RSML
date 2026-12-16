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
import { listProgress, type ProgressRow } from "./progress.repository";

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

function summarise(rows: ProgressRow[]): ProgressResponse {
  const everyone: ProgressSummary = { total: NOTHING, periods: [] };
  const people = new Map<string, ProgressResponse["people"][number]>();
  for (const { id, name, start, ...metrics } of rows) {
    if (id === null || name === null) {
      add(everyone, start, metrics);
      continue;
    }
    const person = people.get(id) ?? { id, name, total: NOTHING, periods: [] };
    add(person, start, metrics);
    people.set(id, person);
  }
  return { people: [...people.values()], everyone };
}

export function createProgressService({
  db,
  access,
}: {
  db: Db;
  access: AccessService;
}): ProgressService {
  return {
    overall: async (user, query) => {
      const reach =
        user.role === "super_admin"
          ? {}
          : { personId: user.id, managedProjectIds: await access.managedProjects(user.id) };
      return summarise(await listProgress(db, reach, query));
    },

    forProject: async (scope, user, query) => {
      const reach = {
        projectId: scope.project.id,
        personId: scope.access === "manage" ? undefined : user.id,
      };
      return summarise(await listProgress(db, reach, query));
    },
  };
}
