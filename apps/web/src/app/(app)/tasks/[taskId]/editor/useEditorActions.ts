import type {
  CreateSpeakerRequest,
  Segment,
  Speaker,
  UpdateSpeakerRequest,
} from "@bhashacheck/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { segmentsApi, speakersApi, tasksApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import {
  dropSegment,
  dropSpeaker,
  patchAllSegments,
  putSegments,
  putSpeaker,
  useNoticeAutoStart,
  useTaskCache,
} from "./taskCache";
import type { Autosave } from "./useAutosave";

export type Transition = "start" | "submit" | "sendBack" | "reopen";

export type EditorActions = {
  addSegment: (
    startMs: number,
    endMs: number,
    speakerId?: number | null,
  ) => Promise<Segment | null>;
  removeSegment: (segmentId: string) => Promise<void>;
  mergeNext: (segmentId: string) => Promise<Segment | null>;
  split: (segmentId: string, atMs: number) => Promise<Segment | null>;
  verifyAll: (verified: boolean) => Promise<void>;
  createSpeaker: (input: CreateSpeakerRequest) => Promise<Speaker | null>;
  updateSpeaker: (speakerId: number, patch: UpdateSpeakerRequest) => Promise<void>;
  removeSpeaker: (speakerId: number) => Promise<void>;
  fillUnassigned: (speakerId: number) => Promise<void>;
  transition: (transition: Transition, message?: string) => Promise<boolean>;
};

const TRANSITION_MESSAGES: Record<Transition, string> = {
  start: "Task started.",
  submit: "Submitted. A new version of the RSML file was saved.",
  sendBack: "Sent back to the annotator. A new version of the RSML file was saved.",
  reopen: "Task reopened.",
};

export function useEditorActions(taskId: string, autosave: Autosave): EditorActions {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const updateCache = useTaskCache(taskId);
  const noticeAutoStart = useNoticeAutoStart(taskId);
  const { flush } = autosave;

  const attempt = useCallback(
    async <T>(work: () => Promise<T>): Promise<T | null> => {
      try {
        await flush();
        const result = await work();
        void noticeAutoStart();
        return result;
      } catch (error) {
        toast(errorMessage(error), "error");
        return null;
      }
    },
    [flush, noticeAutoStart, toast],
  );

  const refreshTask = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.task(taskId) }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
      ]),
    [queryClient, taskId],
  );

  return useMemo<EditorActions>(
    () => ({
      addSegment: (startMs, endMs, speakerId) =>
        attempt(async () => {
          const { segment } = await segmentsApi.create(api, taskId, {
            startMs,
            endMs,
            ...(speakerId === undefined ? {} : { speakerId }),
          });
          updateCache(putSegments(segment));
          return segment;
        }),

      removeSegment: async (segmentId) => {
        await attempt(async () => {
          await segmentsApi.remove(api, taskId, segmentId);
          updateCache(dropSegment(segmentId));
        });
      },

      mergeNext: (segmentId) =>
        attempt(async () => {
          const { segment, removedId } = await segmentsApi.mergeNext(api, taskId, segmentId);
          updateCache((detail) => putSegments(segment)(dropSegment(removedId)(detail)));
          return segment;
        }),

      split: (segmentId, atMs) =>
        attempt(async () => {
          const { updated, created } = await segmentsApi.split(api, taskId, segmentId, atMs);
          updateCache(putSegments(updated, created));
          return created;
        }),

      verifyAll: async (verified) => {
        await attempt(async () => {
          await segmentsApi.verifyAll(api, taskId, verified);
          updateCache(patchAllSegments(() => true, { verified }));
        });
      },

      createSpeaker: (input) =>
        attempt(async () => {
          const { speaker } = await speakersApi.create(api, taskId, input);
          updateCache(putSpeaker(speaker));
          return speaker;
        }),

      updateSpeaker: async (speakerId, patch) => {
        await attempt(async () => {
          const { speaker } = await speakersApi.update(api, taskId, speakerId, patch);
          updateCache(putSpeaker(speaker));
        });
      },

      removeSpeaker: async (speakerId) => {
        await attempt(async () => {
          await speakersApi.remove(api, taskId, speakerId);
          updateCache(dropSpeaker(speakerId));
          await refreshTask();
        });
      },

      fillUnassigned: async (speakerId) => {
        await attempt(async () => {
          const { updated } = await speakersApi.fillUnassigned(api, taskId, speakerId);
          updateCache(patchAllSegments((segment) => segment.speakerId === null, { speakerId }));
          await refreshTask();
          toast(
            updated
              ? `Assigned Speaker ${speakerId} to ${updated} unassigned segment${updated === 1 ? "" : "s"}.`
              : "No unassigned segments — nothing to fill.",
            updated ? "success" : "info",
          );
        });
      },

      transition: async (transition, message = "") => {
        const done = await attempt(async () => {
          if (transition === "submit" || transition === "sendBack") {
            await tasksApi[transition](api, taskId, { message });
          } else {
            await tasksApi[transition](api, taskId);
          }
          return true;
        });
        if (!done) return false;
        toast(TRANSITION_MESSAGES[transition], "success");
        await refreshTask();
        return true;
      },
    }),
    [api, taskId, attempt, updateCache, toast, refreshTask],
  );
}
