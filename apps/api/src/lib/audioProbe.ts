import { parseWebStream } from "music-metadata";

export type AudioInfo = { durationMs: number };

export async function probeAudio(
  stream: ReadableStream<Uint8Array>,
  file: { mimeType: string; sizeBytes: number },
): Promise<AudioInfo | null> {
  try {
    const metadata = await parseWebStream(
      stream,
      { mimeType: file.mimeType, size: file.sizeBytes },
      { duration: true, skipCovers: true },
    );
    const seconds = metadata.format.duration;
    if (!metadata.format.hasAudio || seconds === undefined || !Number.isFinite(seconds)) {
      return null;
    }
    const durationMs = Math.round(seconds * 1000);
    return durationMs > 0 ? { durationMs } : null;
  } catch {
    return null;
  } finally {
    await stream.cancel().catch(() => undefined);
  }
}
