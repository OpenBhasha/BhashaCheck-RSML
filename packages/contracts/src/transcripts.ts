import { z } from "zod";

export const MAX_TRANSCRIPT_FILE_BYTES = 5 * 1024 * 1024;

export const transcriptImportRequestSchema = z.object({
  text: z.string().min(1).max(MAX_TRANSCRIPT_FILE_BYTES),
  replaceExisting: z.boolean().default(false),
});
export type TranscriptImportRequest = z.input<typeof transcriptImportRequestSchema>;

export const transcriptImportResponseSchema = z.object({
  segmentsImported: z.int().min(0),
  configApplied: z.boolean(),
  configError: z.string().optional(),
  warnings: z.array(z.string()),
});
export type TranscriptImportResponse = z.infer<typeof transcriptImportResponseSchema>;
