import type { TaskPerson } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import { RuleViolationError } from "../../lib/errors";
import type { ProjectsService } from "../projects/projects.service";
import type { TaskRecord } from "../tasks/tasks.repository";
import type { TasksService } from "../tasks/tasks.service";
import type { TaskViewersService } from "../taskViewers/taskViewers.service";
import type { PublicUser } from "../users/users.repository";
import type { WorkflowService } from "../workflow/workflow.service";

export type SharingService = {
  addPeople: (
    task: TaskRecord,
    actor: PublicUser,
    people: readonly TaskPerson[],
  ) => Promise<TaskRecord>;
};

export function createSharingService({
  db,
  tasks,
  projects,
  workflow,
  taskViewers,
}: {
  db: Db;
  tasks: TasksService;
  projects: ProjectsService;
  workflow: WorkflowService;
  taskViewers: TaskViewersService;
}): SharingService {
  async function assertMayView(projectId: string, userId: string): Promise<void> {
    const candidates = await taskViewers.candidates(projectId);
    if (!candidates.some((user) => user.id === userId)) {
      throw new RuleViolationError(
        "Only approved accounts that don't already see every task can be added",
      );
    }
  }

  return {
    addPeople: async (task, actor, people) => {
      for (const person of people) {
        if (person.access === "view") await assertMayView(task.projectId, person.userId);
      }
      await db.transaction(async (tx) => {
        const locked = await tasks.lock(tx, task.id);
        for (const person of people) {
          if (person.access === "view") {
            await taskViewers.grant(tx, task.id, person.userId, actor.id);
            continue;
          }
          await projects.grantRoles(tx, task.projectId, actor, person.userId, person.roles);
          for (const role of person.roles) {
            await workflow.assignIn(tx, locked, role, person.userId);
          }
          await taskViewers.revoke(tx, task.id, person.userId);
        }
      });
      return tasks.get(task.id);
    },
  };
}
