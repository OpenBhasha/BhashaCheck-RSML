import { PLAYBACK_SPEEDS, type Segment } from "@bhashacheck/contracts";
import { type PointerEvent, type RefObject, useEffect, useRef, useSyncExternalStore } from "react";
import type { PlayheadStore } from "./playhead";
import { speakerColor } from "./speakerColors";
import { formatClock } from "./time";
import type { WaveformStatus } from "./useWaveform";
import type { WaveformPlayer } from "./waveformPlayer";

const EDGE_ZONE = 0.06;
const EDGE_STEP_MS = 110;
const WHEEL_DAMPING = 0.5;

function usePlayhead<T>(
  store: PlayheadStore,
  select: (state: ReturnType<PlayheadStore["get"]>) => T,
): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

function Clock({ playhead }: { playhead: PlayheadStore }) {
  const timeMs = usePlayhead(playhead, (state) => state.timeMs);
  const durationMs = usePlayhead(playhead, (state) => state.durationMs);
  const hours = durationMs >= 3_600_000;
  return (
    <span className="wf-clock" title="Current time / total audio duration">
      {formatClock(timeMs, hours)} / {formatClock(durationMs, hours)}
    </span>
  );
}

function fractionOf(value: number, start: number, end: number): number {
  return Math.max(0, Math.min(1, (value - start) / (end - start)));
}

function ScrubMarks({
  playhead,
  segments,
}: {
  playhead: PlayheadStore;
  segments: readonly Segment[];
}) {
  const viewStart = usePlayhead(playhead, (state) => state.viewStartMs);
  const viewEnd = usePlayhead(playhead, (state) => state.viewEndMs);
  if (viewEnd <= viewStart) return null;
  return (
    <div className="wf-scrub-marks">
      {segments.map((segment) => {
        const left = fractionOf(segment.startMs, viewStart, viewEnd);
        const right = fractionOf(segment.endMs, viewStart, viewEnd);
        if (right <= left) return null;
        const status = segment.flagged ? "var(--warn)" : segment.verified ? "var(--ok)" : null;
        return (
          <div
            key={segment.id}
            className="wf-scrub-mark"
            style={{
              left: `${left * 100}%`,
              width: `${(right - left) * 100}%`,
              background: speakerColor(segment.speakerId, 0.35),
              borderTop: status ? `2px solid ${status}` : undefined,
            }}
          />
        );
      })}
    </div>
  );
}

function ScrubHead({ playhead }: { playhead: PlayheadStore }) {
  const position = usePlayhead(playhead, (state) => {
    const span = state.viewEndMs - state.viewStartMs;
    if (span <= 0) return null;
    const fraction = (state.timeMs - state.viewStartMs) / span;
    return fraction < -0.001 || fraction > 1.001 ? null : Math.max(0, Math.min(1, fraction));
  });
  if (position === null) return null;
  return <div className="wf-scrub-head" style={{ left: `${position * 100}%` }} />;
}

function ScrubStrip({
  playhead,
  segments,
  playerRef,
}: {
  playhead: PlayheadStore;
  segments: readonly Segment[];
  playerRef: RefObject<WaveformPlayer | null>;
}) {
  const pointerX = useRef(0);
  const edgeTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(edgeTimer.current), []);

  function fractionAt(strip: HTMLElement, clientX: number): number {
    const box = strip.getBoundingClientRect();
    return (clientX - box.left - strip.clientLeft) / (strip.clientWidth || 1);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    const strip = event.currentTarget;
    strip.setPointerCapture(event.pointerId);
    pointerX.current = event.clientX;
    playerRef.current?.scrubTo(fractionAt(strip, event.clientX));
    clearInterval(edgeTimer.current);
    edgeTimer.current = setInterval(() => {
      const fraction = fractionAt(strip, pointerX.current);
      if (fraction <= EDGE_ZONE) playerRef.current?.scrubTo(Math.min(fraction - EDGE_ZONE, -0.01));
      else if (fraction >= 1 - EDGE_ZONE) {
        playerRef.current?.scrubTo(Math.max(fraction + EDGE_ZONE, 1.01));
      }
    }, EDGE_STEP_MS);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    pointerX.current = event.clientX;
    playerRef.current?.scrubTo(fractionAt(event.currentTarget, event.clientX));
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>): void {
    clearInterval(edgeTimer.current);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div
      className="wf-scrub"
      title="Drag anywhere here to move the playhead"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
    >
      <ScrubMarks playhead={playhead} segments={segments} />
      <ScrubHead playhead={playhead} />
    </div>
  );
}

export function WaveformPanel({
  status,
  containerRef,
  playerRef,
  playhead,
  segments,
  readOnly,
  looping,
  speed,
  zoom,
  onToggleLoop,
  onSplit,
  onSpeed,
  onZoom,
}: {
  status: WaveformStatus;
  containerRef: RefObject<HTMLDivElement | null>;
  playerRef: RefObject<WaveformPlayer | null>;
  playhead: PlayheadStore;
  segments: readonly Segment[];
  readOnly: boolean;
  looping: boolean;
  speed: number;
  zoom: number;
  onToggleLoop: () => void;
  onSplit: () => void;
  onSpeed: (speed: number) => void;
  onZoom: (zoom: number) => void;
}) {
  const playing = usePlayhead(playhead, (state) => state.playing);
  const panRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = panRef.current;
    if (!area) return;
    const pan = (event: WheelEvent) => {
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!raw) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.clientWidth : 1;
      playerRef.current?.scrollByPixels(raw * unit * WHEEL_DAMPING);
    };
    area.addEventListener("wheel", pan, { passive: false });
    return () => area.removeEventListener("wheel", pan);
  }, [playerRef]);

  return (
    <>
      {status === "failed" ? (
        <div className="waveform-note">
          The waveform couldn&apos;t be loaded. Editing still works; reload the page to retry.
        </div>
      ) : null}
      <div className="waveform-panel" hidden={status === "failed"}>
        <div className="wf-controls">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            aria-label={playing ? "Pause" : "Play"}
            disabled={status !== "ready"}
            onClick={() => playerRef.current?.playPause()}
          >
            <i className={playing ? "bi bi-pause-fill" : "bi bi-play-fill"} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            aria-label="Stop"
            disabled={status !== "ready"}
            onClick={() => playerRef.current?.stop()}
          >
            <i className="bi bi-stop-fill" />
          </button>
          <Clock playhead={playhead} />
          <button
            type="button"
            className={`btn btn-sm btn-outline-secondary wf-loop${looping ? " active" : ""}`}
            title="Loop selected segment"
            aria-pressed={looping}
            onClick={onToggleLoop}
          >
            <i className="bi bi-repeat" />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            title="Split the segment under the playhead into two, right at the playhead"
            disabled={readOnly || status !== "ready"}
            onClick={onSplit}
          >
            <i className="bi bi-scissors" /> Split at Playhead
          </button>
          <label className="wf-inline">
            Speed
            <select
              className="form-select form-select-sm"
              value={speed}
              onChange={(event) => onSpeed(Number(event.target.value))}
            >
              {PLAYBACK_SPEEDS.map((value) => (
                <option key={value} value={value}>
                  {value}x
                </option>
              ))}
            </select>
          </label>
          <label className="wf-inline">
            Scale
            <input
              type="range"
              min={10}
              max={300}
              value={zoom}
              className="form-range"
              onChange={(event) => onZoom(Number(event.target.value))}
            />
          </label>
          {status === "loading" ? <span className="small muted">Loading audio…</span> : null}
        </div>
        <div ref={panRef}>
          <ScrubStrip playhead={playhead} segments={segments} playerRef={playerRef} />
          <div ref={containerRef} className="waveform" />
        </div>
      </div>
    </>
  );
}
