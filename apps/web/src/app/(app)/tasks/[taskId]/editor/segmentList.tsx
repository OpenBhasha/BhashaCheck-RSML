import type { Segment, Speaker, TagOverrides } from "@bhashacheck/contracts";
import type { RefObject } from "react";
import type { PlayheadStore } from "./playhead";
import { type RowHandlers, SegmentRow } from "./segmentRow";
import type { RowActivation } from "./useRowActivation";

export function SegmentList({
  listRef,
  segments,
  speakers,
  tagOverrides,
  activeId,
  live,
  register,
  readOnly,
  flaggedOnly,
  playhead,
  handlers,
  onAddFirst,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  segments: readonly Segment[];
  speakers: readonly Speaker[];
  tagOverrides: TagOverrides;
  activeId: string | null;
  live: ReadonlySet<string>;
  register: RowActivation["register"];
  readOnly: boolean;
  flaggedOnly: boolean;
  playhead: PlayheadStore;
  handlers: RowHandlers;
  onAddFirst: () => void;
}) {
  const noFlagged = flaggedOnly && !segments.some((segment) => segment.flagged);

  return (
    <>
      {segments.length === 0 ? (
        <p className="editor-empty">No segments yet. Drag on the waveform below to create one.</p>
      ) : null}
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
            speakers={speakers}
            tagOverrides={tagOverrides}
            playhead={playhead}
            handlers={handlers}
            register={register}
          />
        ))}
      </div>
    </>
  );
}
