import type {
  Segment,
  Speaker,
  Task,
  TaskDetailResponse,
  UpdateSegmentRequest,
} from "@bhashacheck/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import { useSession } from "@/lib/session";

export type DetailUpdate = (detail: TaskDetailResponse) => TaskDetailResponse;

function byStart(a: Segment, b: Segment): number {
  return a.startMs - b.startMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function withSegments(detail: TaskDetailResponse, segments: Segment[]): TaskDetailResponse {
  return { ...detail, segments: segments.sort(byStart) };
}

export function putSegments(...changed: Segment[]): DetailUpdate {
  const ids = new Set(changed.map((segment) => segment.id));
  return (detail) =>
    withSegments(detail, [...detail.segments.filter((s) => !ids.has(s.id)), ...changed]);
}

export function dropSegment(segmentId: string): DetailUpdate {
  return (detail) => ({
    ...detail,
    segments: detail.segments.filter((segment) => segment.id !== segmentId),
  });
}

function definedFields(patch: UpdateSegmentRequest): Partial<Segment> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
}

export function patchSegment(segmentId: string, patch: UpdateSegmentRequest): DetailUpdate {
  const fields = definedFields(patch);
  return (detail) =>
    withSegments(
      detail,
      detail.segments.map((segment) =>
        segment.id === segmentId ? { ...segment, ...fields } : segment,
      ),
    );
}

export function patchAllSegments(
  matches: (segment: Segment) => boolean,
  fields: Partial<Segment>,
): DetailUpdate {
  return (detail) => ({
    ...detail,
    segments: detail.segments.map((segment) =>
      matches(segment) ? { ...segment, ...fields } : segment,
    ),
  });
}

export function putSpeaker(speaker: Speaker): DetailUpdate {
  return (detail) => ({
    ...detail,
    speakers: [...detail.speakers.filter((s) => s.id !== speaker.id), speaker].sort(
      (a, b) => a.id - b.id,
    ),
  });
}

export function dropSpeaker(speakerId: number): DetailUpdate {
  return (detail) => ({
    ...patchAllSegments((s) => s.speakerId === speakerId, { speakerId: null })(detail),
    speakers: detail.speakers.filter((speaker) => speaker.id !== speakerId),
  });
}

export function putTask(task: Task): DetailUpdate {
  return (detail) => ({ ...detail, task });
}

export function useTaskCache(taskId: string): (update: DetailUpdate) => void {
  const queryClient = useQueryClient();
  return useCallback(
    (update: DetailUpdate) => {
      queryClient.setQueryData<TaskDetailResponse>(queryKeys.task(taskId), (detail) =>
        detail ? update(detail) : detail,
      );
    },
    [queryClient, taskId],
  );
}

export function useNoticeAutoStart(taskId: string): () => Promise<void> {
  const api = useApi();
  const queryClient = useQueryClient();
  const updateCache = useTaskCache(taskId);
  const { session } = useSession();
  const userId = session.status === "signedIn" ? session.user.id : null;
  return useCallback(async () => {
    const task = queryClient.getQueryData<TaskDetailResponse>(queryKeys.task(taskId))?.task;
    const worker = task?.stage === "verification" ? task.reviewer : task?.assignee;
    if (task?.status !== "assigned" || worker?.id !== userId) return;
    const fresh = await tasksApi.get(api, taskId).catch(() => null);
    if (!fresh) return;
    updateCache(putTask(fresh.task));
    await queryClient.invalidateQueries({ queryKey: ["projects"] });
  }, [api, queryClient, taskId, updateCache, userId]);
}
