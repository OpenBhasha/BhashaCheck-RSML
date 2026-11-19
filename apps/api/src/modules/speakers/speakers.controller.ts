import {
  createSpeakerRequestSchema,
  type DeleteSpeakerResponse,
  type FillUnassignedResponse,
  type SpeakerResponse,
  speakerParamsSchema,
  updateSpeakerRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { toSpeakerDto } from "./speakers.dto";
import type { SpeakerRow } from "./speakers.repository";
import type { SpeakersService } from "./speakers.service";

function sendSpeaker(res: Response, speaker: SpeakerRow, status = 200): void {
  const body: SpeakerResponse = { speaker: toSpeakerDto(speaker) };
  res.status(status).json(body);
}

export type SpeakersController = Record<
  "create" | "update" | "remove" | "fillUnassigned",
  RequestHandler
>;

export function createSpeakersController(speakers: SpeakersService): SpeakersController {
  return {
    create: async (req, res) => {
      const input = createSpeakerRequestSchema.parse(req.body);
      sendSpeaker(res, await speakers.create(taskScope(req), authUser(req), input), 201);
    },

    update: async (req, res) => {
      const { speakerId } = speakerParamsSchema.parse(req.params);
      const patch = updateSpeakerRequestSchema.parse(req.body);
      sendSpeaker(res, await speakers.update(taskScope(req), authUser(req), speakerId, patch));
    },

    remove: async (req, res) => {
      const { speakerId } = speakerParamsSchema.parse(req.params);
      const unassignedSegments = await speakers.remove(taskScope(req), authUser(req), speakerId);
      const body: DeleteSpeakerResponse = { unassignedSegments };
      res.json(body);
    },

    fillUnassigned: async (req, res) => {
      const { speakerId } = speakerParamsSchema.parse(req.params);
      const updated = await speakers.fillUnassigned(taskScope(req), authUser(req), speakerId);
      const body: FillUnassignedResponse = { updated };
      res.json(body);
    },
  };
}
