import type WaveSurfer from "wavesurfer.js";
import type { Region } from "wavesurfer.js/dist/plugins/regions.esm.js";
import type { RegionLabel } from "./labels";
import { hasOwnColor, speakerColor } from "./speakerColors";

export type RegionSpec = {
  id: string;
  startMs: number;
  endMs: number;
  verified: boolean;
  flagged: boolean;
  speakerId: number | null;
  label: RegionLabel;
};

export type WaveformHandlers = {
  onRegionUpdate: (id: string, startMs: number, endMs: number) => void;
  onRegionClick: (id: string) => void;
  onRegionCreate: (startMs: number, endMs: number) => void;
  onTime: (timeMs: number) => void;
  onView: (startMs: number, endMs: number) => void;
  onPlayState: (playing: boolean, segmentId: string | null) => void;
  onMediaError: () => void;
};

export type AudioSource =
  | { kind: "stream"; url: string; peaks: number[]; durationMs: number }
  | { kind: "blob"; blob: Blob };

export type WaveformPlayer = {
  syncRegions: (regions: readonly RegionSpec[]) => void;
  highlight: (id: string | null) => void;
  playPause: () => void;
  stop: () => void;
  toggleSegment: (id: string) => void;
  seekTo: (ms: number) => void;
  scrubTo: (fraction: number) => void;
  scrollByPixels: (pixels: number) => void;
  currentTimeMs: () => number;
  setSpeed: (rate: number) => void;
  setZoom: (pxPerSecond: number) => void;
  setLoop: (id: string | null) => void;
  replaceAudioUrl: (url: string) => void;
  destroy: () => void;
};

const REGION_COLORS = {
  default: "rgba(91,60,196,0.12)",
  verified: "rgba(31,157,100,0.2)",
  flagged: "rgba(178,106,0,0.2)",
};
const SEGMENT_END_SLACK_SECONDS = 0.006;

function colorOf(spec: RegionSpec): string {
  if (hasOwnColor(spec.speakerId)) return speakerColor(spec.speakerId, 0.2);
  if (spec.flagged) return REGION_COLORS.flagged;
  if (spec.verified) return REGION_COLORS.verified;
  return REGION_COLORS.default;
}

function statusShadow(spec: RegionSpec): string {
  const status = spec.flagged ? "#b26a00" : spec.verified ? "#1f9d64" : "transparent";
  return `inset 0 3px 0 ${status}`;
}

function sameSpec(a: RegionSpec, b: RegionSpec): boolean {
  return (
    a.startMs === b.startMs &&
    a.endMs === b.endMs &&
    a.verified === b.verified &&
    a.flagged === b.flagged &&
    a.speakerId === b.speakerId &&
    a.label.text === b.label.text &&
    a.label.title === b.label.title
  );
}

const seconds = (ms: number): number => ms / 1000;
const millis = (s: number): number => Math.round(s * 1000);

export async function createWaveformPlayer(
  container: HTMLElement,
  source: AudioSource,
  handlers: WaveformHandlers,
  initial: { zoom: number; speed: number },
): Promise<WaveformPlayer> {
  const [{ default: WaveSurferClass }, { default: RegionsPlugin }, { default: TimelinePlugin }] =
    await Promise.all([
      import("wavesurfer.js"),
      import("wavesurfer.js/dist/plugins/regions.esm.js"),
      import("wavesurfer.js/dist/plugins/timeline.esm.js"),
    ]);

  const regions = RegionsPlugin.create();
  const ws: WaveSurfer = WaveSurferClass.create({
    container,
    height: 100,
    waveColor: "#f2b8a2",
    progressColor: "#e2703a",
    cursorColor: "#5b3cc4",
    cursorWidth: 2,
    minPxPerSec: initial.zoom,
    fillParent: true,
    plugins: [regions, TimelinePlugin.create({ height: 18 })],
  });

  const known = new Map<string, RegionSpec>();
  let applying = false;
  let segmentPlayId: string | null = null;
  let loopId: string | null = null;

  const findRegion = (id: string): Region | undefined =>
    regions.getRegions().find((region) => region.id === id);

  function whileApplying(work: () => void): void {
    applying = true;
    try {
      work();
    } finally {
      applying = false;
    }
  }

  function scroller(): HTMLElement | null {
    return ws.getWrapper().parentElement;
  }

  function reportView(): void {
    const duration = ws.getDuration();
    const sc = scroller();
    if (!duration || !sc || sc.scrollWidth <= sc.clientWidth + 1) {
      handlers.onView(0, millis(duration));
      return;
    }
    const pxPerSecond = sc.scrollWidth / duration;
    const start = Math.min(sc.scrollLeft / pxPerSecond, duration - sc.clientWidth / pxPerSecond);
    handlers.onView(millis(Math.max(0, start)), millis(start + sc.clientWidth / pxPerSecond));
  }

  function scrollToSeconds(leftSeconds: number): void {
    const sc = scroller();
    const duration = ws.getDuration();
    if (!sc || !duration) return;
    const pxPerSecond = sc.scrollWidth / duration;
    const maxPx = Math.max(0, sc.scrollWidth - sc.clientWidth);
    ws.setScroll(Math.max(0, Math.min(leftSeconds * pxPerSecond, maxPx)));
    reportView();
  }

  function visibleSeconds(): { start: number; end: number } {
    const sc = scroller();
    const duration = ws.getDuration();
    if (!sc || !duration) return { start: 0, end: duration };
    const pxPerSecond = sc.scrollWidth / duration;
    const start = sc.scrollLeft / pxPerSecond;
    return { start, end: Math.min(duration, start + sc.clientWidth / pxPerSecond) };
  }

  function keepVisible(time: number): void {
    const view = visibleSeconds();
    const span = view.end - view.start;
    if (span <= 0 || span >= ws.getDuration() - 0.01) return;
    const margin = span * 0.1;
    if (time < view.start + margin) scrollToSeconds(time - margin);
    else if (time > view.end - margin) scrollToSeconds(time - span + margin);
  }

  function setPlayingSegment(id: string | null): void {
    segmentPlayId = id;
    handlers.onPlayState(ws.isPlaying(), id);
  }

  regions.on("region-updated", (region) => {
    if (applying) return;
    handlers.onRegionUpdate(region.id, millis(region.start), millis(region.end));
  });
  regions.on("region-clicked", (region, event) => {
    event.stopPropagation();
    segmentPlayId = null;
    ws.setTime(region.start);
    handlers.onRegionClick(region.id);
  });
  regions.on("region-created", (region) => {
    if (applying || known.has(region.id)) return;
    const { start, end } = region;
    region.remove();
    handlers.onRegionCreate(millis(start), millis(end));
  });
  regions.on("region-out", (region) => {
    if (loopId === region.id) region.play();
  });

  ws.on("timeupdate", (time) => {
    handlers.onTime(millis(time));
    if (!segmentPlayId) return;
    const region = findRegion(segmentPlayId);
    if (region && time >= region.end - SEGMENT_END_SLACK_SECONDS) {
      ws.pause();
      ws.setTime(region.start);
      setPlayingSegment(null);
    }
  });
  ws.on("play", () => handlers.onPlayState(true, segmentPlayId));
  ws.on("pause", () => handlers.onPlayState(false, segmentPlayId));
  ws.on("finish", () => setPlayingSegment(null));
  ws.on("scroll", reportView);
  ws.on("zoom", reportView);
  ws.on("redraw", reportView);

  if (source.kind === "stream") {
    ws.getMediaElement()?.addEventListener("error", handlers.onMediaError);
    await ws.load(source.url, [source.peaks], seconds(source.durationMs));
  } else {
    await ws.loadBlob(source.blob);
  }
  ws.setPlaybackRate(initial.speed, true);
  regions.enableDragSelection({ color: REGION_COLORS.default, drag: true, resize: true });
  reportView();

  return {
    syncRegions: (specs) => {
      whileApplying(() => {
        const wanted = new Map(specs.map((spec) => [spec.id, spec]));
        for (const region of regions.getRegions()) {
          if (!wanted.has(region.id)) {
            region.remove();
            known.delete(region.id);
          }
        }
        for (const spec of specs) {
          const previous = known.get(spec.id);
          if (previous && sameSpec(previous, spec)) continue;
          const options = {
            start: seconds(spec.startMs),
            end: seconds(spec.endMs),
            color: colorOf(spec),
            content: spec.label.text,
          };
          const region = previous ? findRegion(spec.id) : undefined;
          if (region) region.setOptions(options);
          else regions.addRegion({ ...options, id: spec.id, drag: true, resize: true });
          known.set(spec.id, spec);
          const element = findRegion(spec.id)?.element;
          if (element) {
            element.title = spec.label.title;
            element.style.boxShadow = statusShadow(spec);
          }
        }
      });
    },

    highlight: (id) => {
      for (const region of regions.getRegions()) {
        region.element?.classList.toggle("region-active", region.id === id);
      }
    },

    playPause: () => {
      if (ws.isPlaying()) segmentPlayId = null;
      void ws.playPause();
    },

    stop: () => {
      ws.pause();
      ws.setTime(0);
      setPlayingSegment(null);
    },

    toggleSegment: (id) => {
      const region = findRegion(id);
      if (!region) return;
      if (segmentPlayId === id && ws.isPlaying()) {
        ws.pause();
        ws.setTime(region.start);
        setPlayingSegment(null);
        return;
      }
      segmentPlayId = id;
      ws.setTime(region.start);
      void ws.play();
    },

    seekTo: (ms) => {
      segmentPlayId = null;
      ws.setTime(seconds(ms));
    },

    scrubTo: (fraction) => {
      segmentPlayId = null;
      const duration = ws.getDuration();
      const view = visibleSeconds();
      const span = view.end - view.start || duration;
      if (fraction >= 0 && fraction <= 1) {
        const time = Math.min(duration, Math.max(0, view.start + fraction * span));
        ws.setTime(time);
        keepVisible(time);
        return;
      }
      const overshoot = fraction < 0 ? -fraction : fraction - 1;
      const step = Math.max(span * 0.012, 0.03) * Math.min(5, 1 + overshoot * 8);
      if (fraction < 0) {
        scrollToSeconds(view.start - step);
        ws.setTime(Math.max(0, visibleSeconds().start));
      } else {
        scrollToSeconds(view.start + step);
        ws.setTime(Math.min(duration, visibleSeconds().end));
      }
    },

    scrollByPixels: (pixels) => {
      const sc = scroller();
      if (!sc || !pixels) return;
      const maxScroll = Math.max(0, sc.scrollWidth - sc.clientWidth);
      if (maxScroll <= 0) return;
      ws.setScroll(Math.max(0, Math.min(sc.scrollLeft + pixels, maxScroll)));
      reportView();
    },

    currentTimeMs: () => millis(ws.getCurrentTime()),

    setSpeed: (rate) => ws.setPlaybackRate(rate, true),

    setZoom: (pxPerSecond) => {
      ws.zoom(pxPerSecond);
      reportView();
    },

    setLoop: (id) => {
      loopId = id;
    },

    replaceAudioUrl: (url) => {
      const media = ws.getMediaElement();
      if (!media) return;
      const resumeAt = media.currentTime;
      media.src = url;
      media.currentTime = resumeAt;
    },

    destroy: () => ws.destroy(),
  };
}
