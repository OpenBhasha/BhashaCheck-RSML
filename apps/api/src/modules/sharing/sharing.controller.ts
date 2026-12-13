import { addTaskPeopleRequestSchema, type TaskPeopleResponse } from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { toTaskDto } from "../tasks/tasks.dto";
import { toViewerDto } from "../taskViewers/taskViewers.controller";
import type { TaskViewersService } from "../taskViewers/taskViewers.service";
import type { SharingService } from "./sharing.service";

export type SharingController = Record<"addPeople", RequestHandler>;

export function createSharingController(
  sharing: SharingService,
  taskViewers: TaskViewersService,
): SharingController {
  return {
    addPeople: async (req, res) => {
      const { people } = addTaskPeopleRequestSchema.parse(req.body);
      const task = await sharing.addPeople(taskScope(req).task, authUser(req), people);
      const body: TaskPeopleResponse = {
        task: toTaskDto(task),
        viewers: (await taskViewers.list(task.id)).map(toViewerDto),
      };
      res.status(201).json(body);
    },
  };
}
