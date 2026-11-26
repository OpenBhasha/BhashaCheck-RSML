import { spawn } from "node:child_process";
import {
  WAVEFORM_SAMPLE_RATE,
  WAVEFORM_SAMPLES_PER_PIXEL,
  type WaveformPeaks,
} from "@bhashacheck/contracts";

const FFMPEG_TIMEOUT_MS = 10 * 60 * 1000;
const STDERR_TAIL_CHARS = 2000;
const BYTES_PER_SAMPLE = 2;

export type PeaksAccumulator = {
  push: (chunk: Buffer) => void;
  finish: () => WaveformPeaks;
};

function toInt8(sample: number): number {
  return sample >> 8;
}

export function createPeaksAccumulator(): PeaksAccumulator {
  const data: number[] = [];
  let carry: Buffer = Buffer.alloc(0);
  let count = 0;
  let min = 0;
  let max = 0;

  function take(sample: number): void {
    if (count === 0) {
      min = sample;
      max = sample;
    } else if (sample < min) {
      min = sample;
    } else if (sample > max) {
      max = sample;
    }
    count += 1;
    if (count === WAVEFORM_SAMPLES_PER_PIXEL) closePixel();
  }

  function closePixel(): void {
    data.push(toInt8(min), toInt8(max));
    count = 0;
  }

  return {
    push: (chunk) => {
      const bytes = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
      const usable = bytes.length - (bytes.length % BYTES_PER_SAMPLE);
      for (let offset = 0; offset < usable; offset += BYTES_PER_SAMPLE) {
        take(bytes.readInt16LE(offset));
      }
      carry = bytes.subarray(usable);
    },
    finish: () => {
      if (count > 0) closePixel();
      return {
        version: 2,
        channels: 1,
        sample_rate: WAVEFORM_SAMPLE_RATE,
        samples_per_pixel: WAVEFORM_SAMPLES_PER_PIXEL,
        bits: 8,
        length: data.length / 2,
        data,
      };
    },
  };
}

function redactUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/g, "<url>");
}

export function computePeaks(ffmpegPath: string, inputUrl: string): Promise<WaveformPeaks> {
  return new Promise((resolve, reject) => {
    const accumulator = createPeaksAccumulator();
    const child = spawn(
      ffmpegPath,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        inputUrl,
        "-vn",
        "-ac",
        "1",
        "-ar",
        String(WAVEFORM_SAMPLE_RATE),
        "-f",
        "s16le",
        "-acodec",
        "pcm_s16le",
        "pipe:1",
      ],
      { stdio: ["ignore", "pipe", "pipe"], timeout: FFMPEG_TIMEOUT_MS, windowsHide: true },
    );
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => accumulator.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-STDERR_TAIL_CHARS);
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) {
        resolve(accumulator.finish());
        return;
      }
      const reason = code === null ? `signal ${signal ?? "unknown"}` : `code ${code}`;
      reject(new Error(`ffmpeg exited with ${reason}: ${redactUrls(stderr.trim())}`));
    });
  });
}
