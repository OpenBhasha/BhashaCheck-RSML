import type { RequestHandler } from "express";
import type { EditSessionsService } from "../../modules/editSessions/editSessions.service";
import { authUser } from "./auth";
import { taskScope } from "./scope";

export function trackEdit(editSessions: EditSessionsService): RequestHandler {
  return async (req, _res, next) => {
    await editSessions.begin(taskScope(req), authUser(req));
    next();
  };
}

export function checkpointEdits(editSessions: EditSessionsService): RequestHandler {
  return async (req, _res, next) => {
    await editSessions.checkpoint(taskScope(req));
    next();
  };
}
