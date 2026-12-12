import type { Db, Tx } from "../../db/client";
import type { Logger } from "../../lib/logger";
import type { ProjectsService } from "../projects/projects.service";
import type { SegmentsService } from "../segments/segments.service";
import type { SpeakersService } from "../speakers/speakers.service";
import type { LockedTask } from "../tasks/tasks.repository";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import {
  commitAuthor,
  type PreparedCommit,
  type TranscriptsService,
} from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";
import type { UsersService } from "../users/users.service";

const IDLE_MS = 5 * 60_000;

export type EditSessionsService = {
  begin: (scope: TaskScope, user: PublicUser) => Promise<void>;
  checkpoint: (scope: TaskScope) => Promise<void>;
  closeOthers: (scope: TaskScope, user: PublicUser) => Promise<void>;
};

type Marker = Pick<LockedTask, "pendingEditorId" | "pendingEditorRole" | "pendingEditAt">;

type Closed = { prepared: PreparedCommit; marker: Marker };

const NO_MARKER: Marker = { pendingEditorId: null, pendingEditorRole: null, pendingEditAt: null };

function endsSession(marker: Marker, userId: string): boolean {
  const idleSince = marker.pendingEditAt?.getTime() ?? 0;
  return marker.pendingEditorId !== userId || Date.now() - idleSince > IDLE_MS;
}

export function createEditSessionsService({
  db,
  tasks,
  projects,
  speakers,
  segments,
  transcripts,
  users,
  logger,
}: {
  db: Db;
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  transcripts: TranscriptsService;
  users: UsersService;
  logger: Logger;
}): EditSessionsService {
  async function close(tx: Tx, scope: TaskScope, task: LockedTask): Promise<Closed | null> {
    const { pendingEditorId, pendingEditorRole, pendingEditAt } = task;
    if (!pendingEditorId || !pendingEditorRole || !pendingEditAt) return null;
    const editor = await users.findById(pendingEditorId);
    const prepared = await transcripts.prepare(tx, {
      task: scope.task,
      stage: task.stage,
      event: "edited",
      author: { id: pendingEditorId, name: editor?.name ?? "", role: pendingEditorRole },
      message: "",
      at: pendingEditAt,
      document: {
        speakers: await speakers.list(task.id, tx),
        segments: await segments.list(task.id, tx),
        settings: await projects.editorSettings(task.projectId),
      },
    });
    return { prepared, marker: { pendingEditorId, pendingEditorRole, pendingEditAt } };
  }

  async function publish(taskId: string, closed: Closed | null): Promise<void> {
    if (!closed) return;
    try {
      await transcripts.publish(closed.prepared);
    } catch (err) {
      logger.error({ err, taskId }, "failed to save an edit version; will retry");
      await transcripts.abandon(closed.prepared);
      await tasks.setPendingEdit(db, taskId, closed.marker);
    }
  }

  async function closeWhen(
    scope: TaskScope,
    due: (task: LockedTask) => boolean,
    next: (task: LockedTask) => Marker | null,
  ): Promise<void> {
    const closed = await db.transaction(async (tx) => {
      const task = await tasks.lock(tx, scope.task.id);
      const result = task.pendingEditorId && due(task) ? await close(tx, scope, task) : null;
      const marker = next(task);
      if (marker) await tasks.setPendingEdit(tx, task.id, marker);
      return result;
    });
    await publish(scope.task.id, closed);
  }

  return {
    begin: async (scope, user) => {
      if (!tasks.canEdit(scope, user)) return;
      await closeWhen(
        scope,
        (task) => endsSession(task, user.id),
        (task) => ({
          pendingEditorId: user.id,
          pendingEditorRole: commitAuthor(task, user).role,
          pendingEditAt: new Date(),
        }),
      );
    },

    checkpoint: (scope) =>
      closeWhen(
        scope,
        () => true,
        () => NO_MARKER,
      ),

    closeOthers: (scope, user) =>
      closeWhen(
        scope,
        (task) => task.pendingEditorId !== user.id,
        () => null,
      ),
  };
}
