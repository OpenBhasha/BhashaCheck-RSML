import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { downloadAudio } from "@/lib/audio";
import { createWaveformPlayer, type WaveformHandlers, type WaveformPlayer } from "./waveformPlayer";

export type WaveformStatus = "loading" | "ready" | "failed";

export type Waveform = {
  containerRef: RefObject<HTMLDivElement | null>;
  status: WaveformStatus;
};

export function useWaveform({
  taskId,
  playerRef,
  audioUrl,
  zoom,
  speed,
  handlers,
}: {
  taskId: string;
  playerRef: RefObject<WaveformPlayer | null>;
  audioUrl: string;
  zoom: number;
  speed: number;
  handlers: WaveformHandlers;
}): Waveform {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<WaveformStatus>("loading");

  const readSettings = useEffectEvent(() => ({ audioUrl, zoom, speed }));
  const onRegionUpdate = useEffectEvent(handlers.onRegionUpdate);
  const onRegionClick = useEffectEvent(handlers.onRegionClick);
  const onRegionCreate = useEffectEvent(handlers.onRegionCreate);
  const onTime = useEffectEvent(handlers.onTime);
  const onView = useEffectEvent(handlers.onView);
  const onPlayState = useEffectEvent(handlers.onPlayState);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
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
    };

    downloadAudio(settings.audioUrl)
      .then((audio) => createWaveformPlayer(container, audio, forward, settings))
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
