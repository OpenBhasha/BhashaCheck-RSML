import { z } from "zod";

export const WAVEFORM_SAMPLE_RATE = 16000;
export const WAVEFORM_SAMPLES_PER_PIXEL = 64;

export const waveformPeaksSchema = z.object({
  version: z.literal(2),
  channels: z.literal(1),
  sample_rate: z.int().positive(),
  samples_per_pixel: z.int().positive(),
  bits: z.literal(8),
  length: z.int().min(0),
  data: z.array(z.int().min(-128).max(127)),
});
export type WaveformPeaks = z.infer<typeof waveformPeaksSchema>;

export const audioAccessSchema = z.object({
  url: z.string(),
  expiresAt: z.iso.datetime(),
  peaksUrl: z.string().nullable(),
});
export type AudioAccess = z.infer<typeof audioAccessSchema>;

export const audioAccessResponseSchema = z.object({ audio: audioAccessSchema });
export type AudioAccessResponse = z.infer<typeof audioAccessResponseSchema>;
