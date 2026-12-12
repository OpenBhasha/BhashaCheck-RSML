import { diffCues, diffWords, type ParsedCue } from "@bhashacheck/rsml-format";
import { describe, expect, it } from "vitest";

function cue(startMs: number, text: string, verified = false): ParsedCue {
  return {
    startMs,
    endMs: startMs + 1000,
    text,
    meta: {
      speakerId: 1,
      legacySpeakers: [],
      verified,
      flagged: false,
      note: "",
      attributes: {},
    },
  };
}

describe("diffCues", () => {
  it("marks unchanged, changed, added and removed segments", () => {
    const before = [cue(0, "one"), cue(1000, "two"), cue(2000, "three")];
    const after = [cue(0, "one"), cue(1000, "too"), cue(4000, "four")];
    expect(diffCues(before, after).map((change) => change.kind)).toEqual([
      "same",
      "changed",
      "removed",
      "added",
    ]);
  });

  it("treats a changed status as a change", () => {
    expect(diffCues([cue(0, "one")], [cue(0, "one", true)])).toMatchObject([{ kind: "changed" }]);
  });
});

describe("diffWords", () => {
  it("keeps common words and marks the rest", () => {
    expect(diffWords("I am here now", "I am there now")).toEqual([
      { kind: "same", text: "I am " },
      { kind: "removed", text: "here" },
      { kind: "added", text: "there" },
      { kind: "same", text: " now" },
    ]);
  });
});
