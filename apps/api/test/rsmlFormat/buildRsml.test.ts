import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildRsml,
  formatTimestamp,
  parseConfig,
  splitOffConfig,
  tagSetOf,
} from "@bhashacheck/rsml-format";
import { describe, expect, it } from "vitest";

const fixture = path.resolve(import.meta.dirname, "../fixtures/lite-export.rsml");

describe("buildRsml", () => {
  it("writes the same file as BhashaCheck Lite's exporter", async () => {
    const built = buildRsml(
      [
        {
          startMs: 4500,
          endMs: 6250,
          rsml: "  second line @umm  ",
          speakerId: 2,
          verified: false,
          flagged: true,
          note: "check\nthis \\ one",
        },
        {
          startMs: 0,
          endMs: 1234,
          rsml: "నమస్కారం !en[hello](hello)",
          speakerId: 1,
          verified: true,
          flagged: false,
          note: "",
        },
        {
          startMs: 3_725_007,
          endMs: 3_726_000,
          rsml: "",
          speakerId: null,
          verified: false,
          flagged: false,
          note: "",
        },
      ],
      {
        versions: { bhashacheck: "0.1.0", rsml: "3.4.0" },
        defaultCodeMixLanguage: "en",
        defaultDialect: null,
        defaultAccent: null,
        defaultDomain: null,
        speakers: [
          { id: 1, gender: "female", language: "te" },
          { id: 2, gender: "male", language: null },
        ],
        tagSets: {
          hesitations: tagSetOf(["@umm", "@uhh"]),
          languages: tagSetOf({ te: "Telugu", en: "English" }),
          entities: tagSetOf({ GPE: "Geo  Political\nEntity" }),
        },
      },
    );

    expect(built).toBe(await readFile(fixture, "utf8"));
  });
});

describe("annotation credits", () => {
  const config = {
    versions: { bhashacheck: "0.1.0", rsml: "3.5.0" },
    defaultCodeMixLanguage: null,
    defaultDialect: null,
    defaultAccent: null,
    defaultDomain: null,
    speakers: [],
    tagSets: {},
  };

  it("ends the config block with the annotator, and the reviewer when given", () => {
    const built = buildRsml([], {
      ...config,
      annotation: {
        annotator: { id: "a-1", name: "Ravi\n Kumar" },
        reviewer: null,
      },
    });
    expect(
      built.endsWith(
        [
          "[annotation]",
          "annotator_id = a-1",
          "annotator_name = Ravi Kumar",
          "reviewer_id =",
          "reviewer_name =",
          "",
        ].join("\n"),
      ),
    ).toBe(true);
  });

  it("leaves the reviewer out when it isn't part of the credits", () => {
    const built = buildRsml([], { ...config, annotation: { annotator: null } });
    expect(built.endsWith("[annotation]\nannotator_id =\nannotator_name =\n")).toBe(true);
  });

  it("is read back as credits, not as a tag set", () => {
    const built = buildRsml([], {
      ...config,
      annotation: { annotator: { id: "a-1", name: "Ravi" }, reviewer: { id: "r-1", name: "Sita" } },
    });
    const { configText } = splitOffConfig(built);
    expect(parseConfig(configText ?? "").tagSets).toEqual({});
  });
});

describe("formatTimestamp", () => {
  it("never writes a 1000 ms field, unlike Lite's seconds-based formatter", () => {
    expect(formatTimestamp(999_999)).toBe("00:16:39,999");
    expect(formatTimestamp(1_000_000)).toBe("00:16:40,000");
    expect(formatTimestamp(36_000_000)).toBe("10:00:00,000");
  });
});

describe("tagSetOf", () => {
  it("sorts legend codes and falls back to the code for a blank label", () => {
    expect(tagSetOf({ te: "", en: "English" })).toEqual({ legend: { en: "English", te: "te" } });
  });
});
