import type { Segment } from "@bhashacheck/contracts";
import { type RefObject, useCallback, useMemo, useRef } from "react";
import type { WaveformPlayer } from "./waveformPlayer";

export type EditorSnapshot = {
  segments: readonly Segment[];
  activeId: string | null;
  flaggedOnly: boolean;
};

export type SegmentMark = "verified" | "reviewed";

export type SelectOptions = { seek?: boolean; scroll?: boolean; focus?: boolean };

export type SegmentNavigation = {
  select: (segmentId: string, options?: SelectOptions) => void;
  stepSegment: (direction: 1 | -1) => void;
  jumpToLatest: (mark: SegmentMark) => void;
  followPlayback: (timeMs: number) => void;
};

const AUTO_SCROLL_GAP_MS = 350;
const FOCUS_ATTEMPTS = 20;

function isEditing(list: HTMLElement): boolean {
  const active = document.activeElement;
  return (
    active instanceof HTMLElement &&
    list.contains(active) &&
    (active.isContentEditable || active.tagName === "TEXTAREA" || active.tagName === "INPUT")
  );
}

export function useSegmentNavigation({
  listRef,
  snapshot,
  playerRef,
  setActiveId,
  setFlaggedOnly,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  snapshot: RefObject<EditorSnapshot>;
  playerRef: RefObject<WaveformPlayer | null>;
  setActiveId: (segmentId: string) => void;
  setFlaggedOnly: (on: boolean) => void;
}): SegmentNavigation {
  const lastAutoScroll = useRef(0);

  const findRow = useCallback(
    (segmentId: string) =>
      listRef.current?.querySelector<HTMLElement>(`.seg-row[data-id="${segmentId}"]`) ?? null,
    [listRef],
  );

  const scrollToRow = useCallback(
    (segmentId: string) => {
      requestAnimationFrame(() => {
        const row = findRow(segmentId);
        const list = listRef.current;
        if (!row || !list) return;
        const rowBox = row.getBoundingClientRect();
        const listBox = list.getBoundingClientRect();
        if (rowBox.top < listBox.top || rowBox.bottom > listBox.bottom) {
          row.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
    },
    [findRow, listRef],
  );

  const focusEditor = useCallback(
    function focus(segmentId: string, attempt = 0): void {
      const row = findRow(segmentId);
      const plain = row?.querySelector<HTMLTextAreaElement>(".plain-transcript");
      if (plain) {
        plain.focus();
        return;
      }
      const editor = row?.querySelector<HTMLElement>('.rsml-host [contenteditable="true"]');
      if (editor) {
        editor.focus();
        return;
      }
      if (attempt < FOCUS_ATTEMPTS) {
        requestAnimationFrame(() => focus(segmentId, attempt + 1));
        return;
      }
      row?.querySelector<HTMLTextAreaElement>(".rsml-host textarea")?.focus();
    },
    [findRow],
  );

  const select = useCallback(
    (segmentId: string, options: SelectOptions = {}) => {
      const { segments, flaggedOnly } = snapshot.current;
      const segment = segments.find((candidate) => candidate.id === segmentId);
      if (!segment) return;
      if (flaggedOnly && !segment.flagged) setFlaggedOnly(false);
      setActiveId(segmentId);
      if (options.seek) playerRef.current?.seekTo(segment.startMs);
      if (options.scroll) scrollToRow(segmentId);
      if (options.focus) focusEditor(segmentId);
    },
    [snapshot, playerRef, setActiveId, setFlaggedOnly, scrollToRow, focusEditor],
  );

  return useMemo<SegmentNavigation>(
    () => ({
      select,

      stepSegment: (direction) => {
        const { segments, activeId, flaggedOnly } = snapshot.current;
        const ids = segments.filter((s) => !flaggedOnly || s.flagged).map((s) => s.id);
        if (ids.length === 0) return;
        const current = activeId ? ids.indexOf(activeId) : -1;
        const index = current === -1 ? 0 : current + direction;
        const next = index >= 0 ? ids[index] : undefined;
        if (next) select(next, { seek: true, scroll: true, focus: true });
      },

      jumpToLatest: (mark) => {
        const { segments } = snapshot.current;
        if (segments.length === 0) return;
        const lastDone = segments.findLastIndex((segment) => segment[mark]);
        const target = segments[Math.min(lastDone + 1, segments.length - 1)];
        if (target) select(target.id, { seek: true, scroll: true, focus: true });
      },

      followPlayback: (timeMs) => {
        const { segments, activeId } = snapshot.current;
        const inside = (segment: Segment) => timeMs >= segment.startMs && timeMs < segment.endMs;
        const active = segments.find((segment) => segment.id === activeId);
        if (active && inside(active)) return;
        const playing = segments.find(inside);
        if (!playing) return;
        setActiveId(playing.id);
        const list = listRef.current;
        const now = performance.now();
        if (list && !isEditing(list) && now - lastAutoScroll.current > AUTO_SCROLL_GAP_MS) {
          lastAutoScroll.current = now;
          scrollToRow(playing.id);
        }
      },
    }),
    [select, snapshot, setActiveId, listRef, scrollToRow],
  );
}
