import type { Segment, Speaker, UpdateSegmentRequest } from "@bhashacheck/contracts";
import {
  type CSSProperties,
  type MouseEvent,
  memo,
  useCallback,
  useSyncExternalStore,
} from "react";
import { speakerLabel } from "./labels";
import type { PlayheadStore } from "./playhead";
import { SegmentPanes } from "./segmentPanes";
import { hasOwnColor, speakerColor } from "./speakerColors";
import { formatSeconds } from "./time";
import { TimeField } from "./timeField";
import type { RowActivation } from "./useRowActivation";
import type { RsmlSettings } from "./useRsmlEditor";

export type SegmentMarks = {
  working: "verified" | "reviewed";
  showReviewed: boolean;
  verifiedLocked: boolean;
  reviewedLocked: boolean;
};

export type RowHandlers = {
  select: (segmentId: string, options?: { seek?: boolean; focus?: boolean }) => void;
  edit: (segmentId: string, patch: UpdateSegmentRequest, debounce?: boolean) => void;
  editTime: (segmentId: string, edge: "start" | "end", ms: number) => void;
  addSpeakerFor: (segmentId: string) => void;
  openFlag: (segmentId: string) => void;
  togglePlay: (segmentId: string) => void;
  remove: (segmentId: string) => void;
  addAfter: (segmentId: string) => void;
  mergeNext: (segmentId: string) => void;
};

const ADD_SPEAKER = "__add__";
const BAR_CONTROLS = "button, input, select, .time-group";

function speakerStyle(speakerId: number | null): CSSProperties | undefined {
  if (!hasOwnColor(speakerId)) return undefined;
  return {
    "--speaker-color": speakerColor(speakerId),
    "--speaker-soft": speakerColor(speakerId, 0.1),
  } as CSSProperties;
}

function SpeakerOptions({
  speakers,
  selected,
}: {
  speakers: readonly Speaker[];
  selected: number | null;
}) {
  const removed = selected !== null && !speakers.some((speaker) => speaker.id === selected);
  return (
    <>
      {selected === null ? (
        <option value="" disabled>
          Not set
        </option>
      ) : null}
      {speakers.map((speaker) => (
        <option key={speaker.id} value={speaker.id}>
          {speakerLabel(speaker)}
        </option>
      ))}
      {removed ? (
        <option value={selected} disabled>
          Speaker {selected} (removed)
        </option>
      ) : null}
      <option value={ADD_SPEAKER}>+ Add new speaker</option>
    </>
  );
}

export const SegmentRow = memo(function SegmentRow({
  segment,
  index,
  isLast,
  isActive,
  isLive,
  readOnly,
  marks,
  speakers,
  rsmlSettings,
  playhead,
  handlers,
  register,
}: {
  segment: Segment;
  index: number;
  isLast: boolean;
  isActive: boolean;
  isLive: boolean;
  readOnly: boolean;
  marks: SegmentMarks;
  speakers: readonly Speaker[];
  rsmlSettings: RsmlSettings;
  playhead: PlayheadStore;
  handlers: RowHandlers;
  register: RowActivation["register"];
}) {
  const { id } = segment;
  const playing = useSyncExternalStore(playhead.subscribe, () => {
    const state = playhead.get();
    return state.playing && state.playingSegmentId === id;
  });
  const rowRef = useCallback(
    (element: HTMLDivElement | null) => register(id, element),
    [id, register],
  );
  const onText = useCallback(
    (text: string) => handlers.edit(id, { rsml: text }, true),
    [handlers, id],
  );
  const activate = useCallback(() => handlers.select(id, { focus: true }), [handlers, id]);

  function onBarClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target instanceof Element && event.target.closest(BAR_CONTROLS)) return;
    handlers.select(id, { seek: true });
  }

  function onSpeakerChange(value: string): void {
    if (value === ADD_SPEAKER) handlers.addSpeakerFor(id);
    else handlers.edit(id, { speakerId: Number(value) });
  }

  const rowClass = [
    "seg-row",
    segment.verified ? "verified" : "",
    segment.flagged ? "flagged" : "",
    isActive ? "is-active" : "",
    isLive ? "cm-live" : "",
    hasOwnColor(segment.speakerId) ? "has-speaker-color" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <div
        ref={rowRef}
        className={rowClass}
        style={speakerStyle(segment.speakerId)}
        data-id={id}
        onPointerDown={() => handlers.select(id)}
      >
        <div className="seg-bar" onClick={onBarClick}>
          <input
            type="checkbox"
            className="seg-check"
            title={
              marks.verifiedLocked
                ? "Only the assigned annotator can change this"
                : "Mark this segment verified"
            }
            checked={segment.verified}
            disabled={readOnly || marks.verifiedLocked}
            onChange={(event) => handlers.edit(id, { verified: event.target.checked })}
          />
          {marks.showReviewed ? (
            <label
              className="seg-review"
              title={
                marks.reviewedLocked
                  ? "Only the assigned reviewer can change this"
                  : "Mark this segment reviewed"
              }
            >
              <input
                type="checkbox"
                className="seg-check"
                checked={segment.reviewed}
                disabled={readOnly || marks.reviewedLocked}
                onChange={(event) => handlers.edit(id, { reviewed: event.target.checked })}
              />
              Reviewed
            </label>
          ) : null}
          <span className="seg-idx">{index + 1}</span>
          <select
            className="seg-speaker"
            title="Speaker"
            value={segment.speakerId ?? ""}
            disabled={readOnly}
            onChange={(event) => onSpeakerChange(event.target.value)}
          >
            <SpeakerOptions speakers={speakers} selected={segment.speakerId} />
          </select>
          <TimeField
            key={`start-${segment.startMs}`}
            edge="start"
            valueMs={segment.startMs}
            disabled={readOnly}
            onCommit={(ms) => handlers.editTime(id, "start", ms)}
          />
          <span className="time-sep">&rarr;</span>
          <TimeField
            key={`end-${segment.endMs}`}
            edge="end"
            valueMs={segment.endMs}
            disabled={readOnly}
            onCommit={(ms) => handlers.editTime(id, "end", ms)}
          />
          <span className="seg-dur">{formatSeconds(segment.endMs - segment.startMs)}</span>
          <span className="flex-spacer" />
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary seg-flag"
            title="Flag this segment / add a note"
            disabled={readOnly}
            onClick={() => handlers.openFlag(id)}
          >
            <i className={segment.flagged ? "bi bi-flag-fill" : "bi bi-flag"} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-primary seg-play"
            title="Play this segment"
            onClick={() => handlers.togglePlay(id)}
          >
            <i className={playing ? "bi bi-pause-fill" : "bi bi-play-fill"} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-link text-danger seg-del"
            title="Delete segment"
            disabled={readOnly}
            onClick={() => handlers.remove(id)}
          >
            <i className="bi bi-trash" />
          </button>
        </div>
        <SegmentPanes
          rsml={segment.rsml}
          live={isLive}
          readOnly={readOnly}
          settings={rsmlSettings}
          onText={onText}
          onActivate={activate}
        />
      </div>
      {readOnly ? null : (
        <div className="seg-gap">
          <button
            type="button"
            className="seg-gap-btn"
            title="Add segment after this one"
            onClick={() => handlers.addAfter(id)}
          >
            <i className="bi bi-plus-lg" /> Add Segment
          </button>
          <button
            type="button"
            className="seg-merge-btn"
            title="Merge with next segment"
            disabled={isLast}
            onClick={() => handlers.mergeNext(id)}
          >
            <i className="bi bi-arrows-collapse" /> Merge with Next
          </button>
        </div>
      )}
    </>
  );
});
