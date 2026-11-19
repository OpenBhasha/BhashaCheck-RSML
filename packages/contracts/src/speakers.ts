import { z } from "zod";
import { languageCodeSchema } from "./projects";

export const SPEAKER_GENDERS = ["male", "female", "other", "unspecified"] as const;
export const speakerGenderSchema = z.enum(SPEAKER_GENDERS);
export type SpeakerGender = z.infer<typeof speakerGenderSchema>;

export const DEFAULT_SPEAKER_ID = 1;

export const speakerIdSchema = z.int().min(1);

export const speakerSchema = z.object({
  id: speakerIdSchema,
  gender: speakerGenderSchema,
  language: z.string().nullable(),
});
export type Speaker = z.infer<typeof speakerSchema>;

export const speakerParamsSchema = z.object({ speakerId: z.coerce.number().pipe(speakerIdSchema) });

export const createSpeakerRequestSchema = z.object({
  gender: speakerGenderSchema,
  language: languageCodeSchema.nullable(),
});
export type CreateSpeakerRequest = z.infer<typeof createSpeakerRequestSchema>;

export const updateSpeakerRequestSchema = createSpeakerRequestSchema
  .partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: "Change at least one field",
  });
export type UpdateSpeakerRequest = z.infer<typeof updateSpeakerRequestSchema>;

export const speakerResponseSchema = z.object({ speaker: speakerSchema });
export type SpeakerResponse = z.infer<typeof speakerResponseSchema>;

export const deleteSpeakerResponseSchema = z.object({ unassignedSegments: z.int().min(0) });
export type DeleteSpeakerResponse = z.infer<typeof deleteSpeakerResponseSchema>;

export const fillUnassignedResponseSchema = z.object({ updated: z.int().min(0) });
export type FillUnassignedResponse = z.infer<typeof fillUnassignedResponseSchema>;
