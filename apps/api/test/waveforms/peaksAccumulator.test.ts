import { WAVEFORM_SAMPLE_RATE, WAVEFORM_SAMPLES_PER_PIXEL } from "@bhashacheck/contracts";
import { describe, expect, it } from "vitest";
import { createPeaksAccumulator } from "../../src/lib/waveformPeaks";
import { peaksKeyFor } from "../../src/modules/waveforms/waveforms.service";

function pcm(samples: readonly number[]): Buffer {
  const buffer = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, index) => buffer.writeInt16LE(sample, index * 2));
  return buffer;
}

function pixel(value: number): number[] {
  return Array.from({ length: WAVEFORM_SAMPLES_PER_PIXEL }, () => value);
}

describe("waveform peaks", () => {
  it("writes one 8-bit min/max pair per pixel in the audiowaveform v2 layout", () => {
    const accumulator = createPeaksAccumulator();
    accumulator.push(pcm([...pixel(1000), 32767, -32768, ...pixel(0).slice(2)]));
    expect(accumulator.finish()).toEqual({
      version: 2,
      channels: 1,
      sample_rate: WAVEFORM_SAMPLE_RATE,
      samples_per_pixel: WAVEFORM_SAMPLES_PER_PIXEL,
      bits: 8,
      length: 2,
      data: [3, 3, -128, 127],
    });
  });

  it("joins samples split across chunk boundaries", () => {
    const whole = pcm(pixel(-12800));
    const accumulator = createPeaksAccumulator();
    accumulator.push(whole.subarray(0, 3));
    accumulator.push(whole.subarray(3, 101));
    accumulator.push(whole.subarray(101));
    expect(accumulator.finish().data).toEqual([-50, -50]);
  });

  it("closes a final partial pixel", () => {
    const accumulator = createPeaksAccumulator();
    accumulator.push(pcm([...pixel(256), 512, -512]));
    const peaks = accumulator.finish();
    expect(peaks.length).toBe(2);
    expect(peaks.data).toEqual([1, 1, -2, 2]);
  });

  it("stores peaks next to the project's audio", () => {
    expect(peaksKeyFor("projects/p1/audio/0e0e7e00.wav")).toBe("projects/p1/peaks/0e0e7e00.json");
    expect(peaksKeyFor("projects/p1/audio/abc")).toBe("projects/p1/peaks/abc.json");
  });
});
