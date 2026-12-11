import type { Task } from "@bhashacheck/contracts";

export const SCORE_LABELS: Readonly<Record<string, string>> = {
  asr_conf: "ASR confidence",
  vad_conf: "VAD confidence",
  model_agreement: "Model agreement",
  asr_min_token_conf: "Lowest token confidence",
  vad_coverage: "VAD coverage",
  gender_conf: "Gender confidence",
};

export function taskTitle(task: Task): string {
  return task.metadata.title || task.name;
}
