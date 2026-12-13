import type { ProgressQuery, ProgressResponse } from "@bhashacheck/contracts";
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

function byPerson(rows: ProgressRow[]): ProgressResponse {
  const people = new Map<string, ProgressResponse["people"][number]>();
  for (const { id, name, start, ...metrics } of rows) {
    const person = people.get(id) ?? { id, name, total: metrics, periods: [] };
    if (start === null) person.total = metrics;
    else person.periods.push({ start, ...metrics });
    people.set(id, person);
  }
  return { people: [...people.values()] };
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
      return byPerson(await listProgress(db, reach, query));
    },

    forProject: async (scope, user, query) => {
      const reach = {
        projectId: scope.project.id,
        personId: scope.access === "manage" ? undefined : user.id,
      };
      return byPerson(await listProgress(db, reach, query));
    },
  };
}
