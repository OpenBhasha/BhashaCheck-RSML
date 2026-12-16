import type { Segment, Speaker } from "@bhashacheck/contracts";
import type { ReactNode, RefObject } from "react";
import type { PlayheadStore } from "./playhead";
import { type RowHandlers, type SegmentMarks, SegmentRow } from "./segmentRow";
import type { RowActivation } from "./useRowActivation";
import type { RsmlSettings } from "./useRsmlEditor";

export function SegmentList({
  listRef,
  segments,
  speakers,
  rsmlSettings,
  activeId,
  live,
  register,
  readOnly,
  marks,
  flaggedOnly,
  playhead,
  handlers,
  onAddFirst,
  setup,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  segments: readonly Segment[];
  speakers: readonly Speaker[];
  rsmlSettings: RsmlSettings;
  activeId: string | null;
  live: ReadonlySet<string>;
  register: RowActivation["register"];
  readOnly: boolean;
  marks: SegmentMarks;
  flaggedOnly: boolean;
  playhead: PlayheadStore;
  handlers: RowHandlers;
  onAddFirst: () => void;
  setup: ReactNode;
}) {
  const noFlagged = flaggedOnly && !segments.some((segment) => segment.flagged);

  return (
    <>
      {segments.length === 0
        ? (setup ?? (
            <p className="editor-empty">
              No segments yet. Drag on the waveform below to create one.
            </p>
          ))
        : null}
      {noFlagged ? (
        <p className="editor-empty">
          No flagged segments. Click the flagged count in the toolbar to show every segment again.
        </p>
      ) : null}
      <div ref={listRef} className={`seg-list${flaggedOnly ? " flagged-only" : ""}`}>
        {readOnly ? null : (
          <div className="seg-gap">
            <button
              type="button"
              className="seg-gap-btn"
              title="Add segment before the first one"
              onClick={onAddFirst}
            >
              <i className="bi bi-plus-lg" /> Add Segment
            </button>
          </div>
        )}
        {segments.map((segment, index) => (
          <SegmentRow
            key={segment.id}
            segment={segment}
            index={index}
            isLast={index === segments.length - 1}
            isActive={segment.id === activeId}
            isLive={live.has(segment.id) || segment.id === activeId}
            readOnly={readOnly}
            marks={marks}
            speakers={speakers}
            rsmlSettings={rsmlSettings}
            playhead={playhead}
            handlers={handlers}
            register={register}
          />
        ))}
      </div>
    </>
  );
}
