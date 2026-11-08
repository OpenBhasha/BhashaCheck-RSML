import { z } from "zod";

export const RENDER_MODES = ["normalized", "verbatim"] as const;
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const preferencesSchema = z.object({
  zoom: z.int().min(10).max(300),
  speed: z.literal(PLAYBACK_SPEEDS),
  fontSize: z.int().min(12).max(20),
  renderMode: z.enum(RENDER_MODES),
  hideDisfluencies: z.boolean(),
});

export type Preferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  zoom: 40,
  speed: 1,
  fontSize: 16,
  renderMode: "normalized",
  hideDisfluencies: true,
};
