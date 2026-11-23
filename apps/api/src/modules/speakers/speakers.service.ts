import {
  type CreateSpeakerRequest,
  DEFAULT_SPEAKER_ID,
  type Speaker,
  type UpdateSpeakerRequest,
} from "@bhashacheck/contracts";
import type { Db, Executor, Tx } from "../../db/client";
import { ConflictError, NotFoundError } from "../../lib/errors";
import type { SegmentsService } from "../segments/segments.service";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import type { PublicUser } from "../users/users.repository";
import {
  deleteSpeaker,
  findSpeaker,
  insertSpeaker,
  listSpeakers,
  replaceSpeakers,
  type SpeakerRow,
  updateSpeaker,
} from "./speakers.repository";

export type SpeakersService = {
  list: (taskId: string, executor?: Executor) => Promise<SpeakerRow[]>;
  create: (
    scope: TaskScope,
    editor: PublicUser,
    input: CreateSpeakerRequest,
  ) => Promise<SpeakerRow>;
  update: (
    scope: TaskScope,
    editor: PublicUser,
    speakerId: number,
    patch: UpdateSpeakerRequest,
  ) => Promise<SpeakerRow>;
  remove: (scope: TaskScope, editor: PublicUser, speakerId: number) => Promise<number>;
  fillUnassigned: (scope: TaskScope, editor: PublicUser, speakerId: number) => Promise<number>;
  replaceRoster: (tx: Tx, taskId: string, roster: readonly Speaker[]) => Promise<void>;
};

export function createSpeakersService({
  db,
  tasks,
  segments,
}: {
  db: Db;
  tasks: TasksService;
  segments: SegmentsService;
}): SpeakersService {
  async function requireSpeaker(tx: Tx, taskId: string, speakerId: number): Promise<SpeakerRow> {
    const speaker = await findSpeaker(tx, taskId, speakerId);
    if (!speaker) throw new NotFoundError("Speaker not found");
    return speaker;
  }

  return {
    list: (taskId, executor = db) => listSpeakers(executor, taskId),

    create: (scope, editor, input) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        const id = await tasks.allocateSpeakerId(tx, locked.id);
        return insertSpeaker(tx, { taskId: locked.id, id, ...input });
      }),

    update: (scope, editor, speakerId, patch) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        const updated = await updateSpeaker(tx, locked.id, speakerId, patch);
        if (!updated) throw new NotFoundError("Speaker not found");
        return updated;
      }),

    remove: async (scope, editor, speakerId) => {
      if (speakerId === DEFAULT_SPEAKER_ID) {
        throw new ConflictError("Speaker 1 is the default speaker and can't be removed");
      }
      return tasks.edit(scope, editor, async (tx, locked) => {
        await requireSpeaker(tx, locked.id, speakerId);
        const unassigned = await segments.reassignSpeaker(
          tx,
          locked.id,
          editor.id,
          speakerId,
          null,
        );
        await deleteSpeaker(tx, locked.id, speakerId);
        return unassigned;
      });
    },

    fillUnassigned: (scope, editor, speakerId) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        await requireSpeaker(tx, locked.id, speakerId);
        return segments.reassignSpeaker(tx, locked.id, editor.id, null, speakerId);
      }),

    replaceRoster: async (tx, taskId, roster) => {
      await replaceSpeakers(
        tx,
        taskId,
        roster.map((speaker) => ({ taskId, ...speaker })),
      );
      const highest = Math.max(0, ...roster.map((speaker) => speaker.id));
      await tasks.reserveSpeakerIds(tx, taskId, highest);
    },
  };
}
