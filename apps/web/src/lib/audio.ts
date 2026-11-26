import { waveformPeaksSchema } from "@bhashacheck/contracts";

export async function downloadAudio(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Audio download failed with ${response.status}`);
  return response.blob();
}

export async function downloadPeaks(url: string, signal: AbortSignal): Promise<number[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Waveform download failed with ${response.status}`);
  const peaks = waveformPeaksSchema.parse(await response.json());
  const fullScale = 2 ** (peaks.bits - 1);
  return peaks.data.map((value) => value / fullScale);
}
