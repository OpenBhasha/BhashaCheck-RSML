import type { Speaker } from "@bhashacheck/contracts";
import type { SpeakerRow } from "./speakers.repository";

export function toSpeakerDto(row: SpeakerRow): Speaker {
  return { id: row.id, gender: row.gender, language: row.language };
}
