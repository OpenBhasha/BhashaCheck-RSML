import {
  assignTaskRequestSchema,
  type TaskResponse,
  transitionRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { toTaskDto } from "../tasks/tasks.dto";
import type { TaskRecord } from "../tasks/tasks.repository";
import type { WorkflowService } from "./workflow.service";

function sendTask(res: Response, task: TaskRecord): void {
  const body: TaskResponse = { task: toTaskDto(task) };
  res.json(body);
}

export type WorkflowController = Record<
  "assign" | "assignReviewer" | "start" | "submit" | "sendBack" | "reopen",
  RequestHandler
>;

export function createWorkflowController(workflow: WorkflowService): WorkflowController {
  return {
    assign: async (req, res) => {
      const { userId } = assignTaskRequestSchema.parse(req.body);
      sendTask(res, await workflow.assign(taskScope(req), userId));
    },

    assignReviewer: async (req, res) => {
      const { userId } = assignTaskRequestSchema.parse(req.body);
      sendTask(res, await workflow.assignReviewer(taskScope(req), userId));
    },

    start: async (req, res) => {
      sendTask(res, await workflow.start(taskScope(req), authUser(req)));
    },

    submit: async (req, res) => {
      const { message } = transitionRequestSchema.parse(req.body);
      sendTask(res, await workflow.submit(taskScope(req), authUser(req), message));
    },

    sendBack: async (req, res) => {
      const { message } = transitionRequestSchema.parse(req.body);
      sendTask(res, await workflow.sendBack(taskScope(req), authUser(req), message));
    },

    reopen: async (req, res) => {
      sendTask(res, await workflow.reopen(taskScope(req)));
    },
  };
}
