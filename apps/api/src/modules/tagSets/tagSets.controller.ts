import {
  addTagEntryRequestSchema,
  type TagSetsResponse,
  type TagUsageResponse,
  tagEntryParamsSchema,
  tagSetParamsSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { projectScope } from "../../http/middleware/scope";
import type { TagSetsService } from "./tagSets.service";

function sendTagSets(res: Response, tagSets: TagSetsResponse["tagSets"]): void {
  const body: TagSetsResponse = { tagSets };
  res.json(body);
}

export type TagSetsController = Record<
  "list" | "add" | "remove" | "reset" | "usage",
  RequestHandler
>;

export function createTagSetsController(tagSets: TagSetsService): TagSetsController {
  return {
    list: async (req, res) => {
      sendTagSets(res, await tagSets.list(projectScope(req).project.id));
    },

    add: async (req, res) => {
      const { category } = tagSetParamsSchema.parse(req.params);
      const input = addTagEntryRequestSchema.parse(req.body);
      sendTagSets(res, await tagSets.add(projectScope(req).project.id, category, input));
    },

    remove: async (req, res) => {
      const { category, value } = tagEntryParamsSchema.parse(req.params);
      sendTagSets(res, await tagSets.remove(projectScope(req).project.id, category, value));
    },

    reset: async (req, res) => {
      const { category } = tagSetParamsSchema.parse(req.params);
      sendTagSets(res, await tagSets.reset(projectScope(req).project.id, category));
    },

    usage: async (req, res) => {
      const { category, value } = tagEntryParamsSchema.parse(req.params);
      const body: TagUsageResponse = await tagSets.usage(
        projectScope(req).project.id,
        category,
        value,
      );
      res.json(body);
    },
  };
}
