import { projectIdParamsSchema, taskIdParamsSchema } from "@bhashacheck/contracts";
import type { Request, RequestHandler } from "express";
import { ForbiddenError, NotFoundError } from "../../lib/errors";
import type { ProjectScope, ProjectsService } from "../../modules/projects/projects.service";
import type { TaskScope, TasksService } from "../../modules/tasks/tasks.service";
import { authUser } from "./auth";

export function projectScope(req: Request): ProjectScope {
  if (!req.projectScope) throw new NotFoundError("Project not found");
  return req.projectScope;
}

export function taskScope(req: Request): TaskScope {
  if (!req.taskScope) throw new NotFoundError("Task not found");
  return req.taskScope;
}

export function loadProject(projects: ProjectsService): RequestHandler {
  return async (req, _res, next) => {
    const { projectId } = projectIdParamsSchema.parse(req.params);
    const scope = await projects.findAccessible(projectId, authUser(req));
    if (!scope) throw new NotFoundError("Project not found");
    req.projectScope = scope;
    next();
  };
}

export function loadTask(tasks: TasksService): RequestHandler {
  return async (req, _res, next) => {
    const { taskId } = taskIdParamsSchema.parse(req.params);
    const scope = await tasks.findAccessible(taskId, authUser(req));
    if (!scope) throw new NotFoundError("Task not found");
    req.taskScope = scope;
    next();
  };
}

export const requireManage: RequestHandler = (req, _res, next) => {
  const access = req.taskScope?.access ?? req.projectScope?.access;
  if (access !== "manage") throw new ForbiddenError("Only project admins can do this");
  next();
};
