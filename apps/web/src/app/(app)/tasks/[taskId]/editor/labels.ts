import type { Segment, Speaker } from "@bhashacheck/contracts";
import { GENDER_LABELS } from "@/lib/labels";

const GENDER_INITIAL: Partial<Record<Speaker["gender"], string>> = {
  male: "M",
  female: "F",
  other: "O",
};

export function speakerLabel(speaker: Speaker): string {
  return `Speaker ${speaker.id} (${GENDER_LABELS[speaker.gender]}, ${speaker.language ?? "?"})`;
}

export type RegionLabel = { text: string; title: string };

export function regionLabel(
  segment: Segment,
  index: number,
  speakers: readonly Speaker[],
): RegionLabel {
  const n = index + 1;
  if (segment.speakerId === null) {
    return { text: `${n} · no speaker`, title: `Segment ${n}: no speaker set` };
  }
  const speaker = speakers.find((candidate) => candidate.id === segment.speakerId);
  if (!speaker) {
    return {
      text: `${n} · S${segment.speakerId}?`,
      title: `Segment ${n}: Speaker ${segment.speakerId} (removed)`,
    };
  }
  const parts = [String(n), `S${speaker.id}`, GENDER_INITIAL[speaker.gender], speaker.language];
  return {
    text: parts.filter(Boolean).join(" · "),
    title: `Segment ${n}: ${speakerLabel(speaker)}`,
  };
}
