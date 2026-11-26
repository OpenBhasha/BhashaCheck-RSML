import type { AudioAccess } from "@bhashacheck/contracts";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { downloadAudio, downloadPeaks } from "@/lib/audio";
import {
  type AudioSource,
  createWaveformPlayer,
  type WaveformHandlers,
  type WaveformPlayer,
} from "./waveformPlayer";

export type WaveformStatus = "loading" | "ready" | "failed";

export type Waveform = {
  containerRef: RefObject<HTMLDivElement | null>;
  status: WaveformStatus;
};

const AUDIO_REFRESH_INTERVAL_MS = 30_000;

async function loadSource(
  audio: AudioAccess,
  durationMs: number,
  signal: AbortSignal,
): Promise<AudioSource> {
  if (!audio.peaksUrl) return { kind: "blob", blob: await downloadAudio(audio.url, signal) };
  const peaks = await downloadPeaks(audio.peaksUrl, signal);
  return { kind: "stream", url: audio.url, peaks, durationMs };
}

export function useWaveform({
  taskId,
  playerRef,
  audio,
  durationMs,
  refreshAudioUrl,
  zoom,
  speed,
  handlers,
}: {
  taskId: string;
  playerRef: RefObject<WaveformPlayer | null>;
  audio: AudioAccess;
  durationMs: number;
  refreshAudioUrl: () => Promise<string | null>;
  zoom: number;
  speed: number;
  handlers: Omit<WaveformHandlers, "onMediaError">;
}): Waveform {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastRefreshAt = useRef(0);
  const [status, setStatus] = useState<WaveformStatus>("loading");

  const readSettings = useEffectEvent(() => ({ audio, durationMs, zoom, speed }));
  const onRegionUpdate = useEffectEvent(handlers.onRegionUpdate);
  const onRegionClick = useEffectEvent(handlers.onRegionClick);
  const onRegionCreate = useEffectEvent(handlers.onRegionCreate);
  const onTime = useEffectEvent(handlers.onTime);
  const onView = useEffectEvent(handlers.onView);
  const onPlayState = useEffectEvent(handlers.onPlayState);
  const onMediaError = useEffectEvent(() => {
    const now = Date.now();
    if (now - lastRefreshAt.current < AUDIO_REFRESH_INTERVAL_MS) return;
    lastRefreshAt.current = now;
    void refreshAudioUrl().then((url) => {
      if (url) playerRef.current?.replaceAudioUrl(url);
    });
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const download = new AbortController();
    let cancelled = false;
    let player: WaveformPlayer | null = null;
    const settings = readSettings();
    const forward: WaveformHandlers = {
      onRegionUpdate: (id, startMs, endMs) => onRegionUpdate(id, startMs, endMs),
      onRegionClick: (id) => onRegionClick(id),
      onRegionCreate: (startMs, endMs) => onRegionCreate(startMs, endMs),
      onTime: (timeMs) => onTime(timeMs),
      onView: (startMs, endMs) => onView(startMs, endMs),
      onPlayState: (playing, segmentId) => onPlayState(playing, segmentId),
      onMediaError: () => onMediaError(),
    };

    loadSource(settings.audio, settings.durationMs, download.signal)
      .then((source) => createWaveformPlayer(container, source, forward, settings))
      .then((created) => {
        if (cancelled) {
          created.destroy();
          return;
        }
        player = created;
        playerRef.current = created;
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });

    return () => {
      cancelled = true;
      download.abort();
      player?.destroy();
      playerRef.current = null;
    };
  }, [taskId, playerRef]);

  useEffect(() => {
    if (status === "ready") playerRef.current?.setZoom(zoom);
  }, [zoom, status, playerRef]);

  useEffect(() => {
    if (status === "ready") playerRef.current?.setSpeed(speed);
  }, [speed, status, playerRef]);

  return { containerRef, status };
}
