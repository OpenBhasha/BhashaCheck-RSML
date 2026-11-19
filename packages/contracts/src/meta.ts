import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const metaResponseSchema = z.object({
  bhashacheckVersion: z.string(),
  rsmlVersion: z.string(),
});

export type MetaResponse = z.infer<typeof metaResponseSchema>;
