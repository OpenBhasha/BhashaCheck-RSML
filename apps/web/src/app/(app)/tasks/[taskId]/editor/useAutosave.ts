import type { UpdateSegmentRequest } from "@bhashacheck/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "@/lib/api/context";
import { segmentsApi } from "@/lib/api/endpoints";
import { patchSegment, putSegments, useNoticeAutoStart, useTaskCache } from "./taskCache";

export type SaveState = "saved" | "saving" | "failed";

export type Autosave = {
  edit: (segmentId: string, patch: UpdateSegmentRequest, options?: { debounce: boolean }) => void;
  flush: () => Promise<boolean>;
  state: SaveState;
};

type Pending = { patch: UpdateSegmentRequest; timer: ReturnType<typeof setTimeout> | undefined };

const TEXT_DEBOUNCE_MS = 500;

export function useAutosave({
  taskId,
  onError,
}: {
  taskId: string;
  onError: (error: unknown) => void;
}): Autosave {
  const api = useApi();
  const updateCache = useTaskCache(taskId);
  const noticeAutoStart = useNoticeAutoStart(taskId);
  const pending = useRef(new Map<string, Pending>());
  const queues = useRef(new Map<string, Promise<void>>());
  const versions = useRef(new Map<string, number>());
  const inFlight = useRef(0);
  const lastFailed = useRef(false);
  const [state, setState] = useState<SaveState>("saved");

  const settle = useCallback(() => {
    if (pending.current.size > 0 || inFlight.current > 0) setState("saving");
    else setState(lastFailed.current ? "failed" : "saved");
  }, []);

  const send = useCallback(
    async (segmentId: string, patch: UpdateSegmentRequest, version: number) => {
      inFlight.current += 1;
      settle();
      try {
        const { segment } = await segmentsApi.update(api, taskId, segmentId, patch);
        if (versions.current.get(segmentId) === version) updateCache(putSegments(segment));
        lastFailed.current = false;
        void noticeAutoStart();
      } catch (error) {
        lastFailed.current = true;
        onError(error);
      } finally {
        inFlight.current -= 1;
        settle();
      }
    },
    [api, taskId, updateCache, noticeAutoStart, onError, settle],
  );

  const flushSegment = useCallback(
    (segmentId: string): Promise<void> => {
      const entry = pending.current.get(segmentId);
      const queued = queues.current.get(segmentId) ?? Promise.resolve();
      if (!entry) return queued;
      clearTimeout(entry.timer);
      pending.current.delete(segmentId);
      const version = versions.current.get(segmentId) ?? 0;
      const run = queued.then(() => send(segmentId, entry.patch, version));
      queues.current.set(segmentId, run);
      void run.finally(() => {
        if (queues.current.get(segmentId) === run) queues.current.delete(segmentId);
      });
      return run;
    },
    [send],
  );

  const flush = useCallback(async () => {
    await Promise.all([...pending.current.keys()].map(flushSegment));
    await Promise.all(queues.current.values());
    return !lastFailed.current;
  }, [flushSegment]);

  const edit = useCallback(
    (segmentId: string, patch: UpdateSegmentRequest, options = { debounce: false }) => {
      versions.current.set(segmentId, (versions.current.get(segmentId) ?? 0) + 1);
      updateCache(patchSegment(segmentId, patch));
      const entry = pending.current.get(segmentId);
      clearTimeout(entry?.timer);
      const merged: Pending = { patch: { ...entry?.patch, ...patch }, timer: undefined };
      pending.current.set(segmentId, merged);
      if (options.debounce) {
        merged.timer = setTimeout(() => void flushSegment(segmentId), TEXT_DEBOUNCE_MS);
      } else {
        void flushSegment(segmentId);
      }
      settle();
    },
    [updateCache, flushSegment, settle],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size > 0 || inFlight.current > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void flush();
    };
  }, [flush]);

  return { edit, flush, state };
}
