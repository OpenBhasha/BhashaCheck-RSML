import { progressQuerySchema, type ProgressResponse } from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { projectScope } from "../../http/middleware/scope";
import type { ProgressService } from "./progress.service";

export type ProgressController = Record<"overall" | "forProject", RequestHandler>;

export function createProgressController(progress: ProgressService): ProgressController {
  return {
    overall: async (req, res) => {
      const query = progressQuerySchema.parse(req.query);
      const body: ProgressResponse = await progress.overall(authUser(req), query);
      res.json(body);
    },
    forProject: async (req, res) => {
      const query = progressQuerySchema.parse(req.query);
      const body: ProgressResponse = await progress.forProject(
        projectScope(req),
        authUser(req),
        query,
      );
      res.json(body);
    },
  };
}
