import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildRsml, parseTimestamp, parseTranscript } from "@bhashacheck/rsml-format";
import { describe, expect, it } from "vitest";

const fixture = path.resolve(import.meta.dirname, "../fixtures/lite-export.rsml");

describe("parseTranscript", () => {
  it("reads a Lite file back into the exact file Lite wrote", async () => {
    const text = await readFile(fixture, "utf8");
    const { cues, config } = parseTranscript(text);
    if (!config?.versions || !config.speakers) throw new Error("fixture has a full config block");

    const rebuilt = buildRsml(
      cues.map((cue) => ({
        startMs: cue.startMs,
        endMs: cue.endMs,
        rsml: cue.text,
        speakerId: cue.meta?.speakerId ?? null,
        verified: cue.meta?.verified ?? false,
        flagged: cue.meta?.flagged ?? false,
        note: cue.meta?.note ?? "",
      })),
      {
        versions: config.versions,
        defaultCodeMixLanguage: config.defaultCodeMixLanguage ?? null,
        defaultDialect: config.defaultDialect ?? null,
        defaultAccent: config.defaultAccent ?? null,
        defaultDomain: config.defaultDomain ?? null,
        speakers: config.speakers,
        tagSets: config.tagSets,
      },
    );

    expect(rebuilt).toBe(text);
    expect(cues[1]?.meta?.note).toBe("check\nthis \\ one");
    expect(cues[2]?.startMs).toBe(3_725_007);
  });

  it("keeps pipeline keys on a cue's metadata line out of the text, and reads [metadata]", () => {
    const text = [
      "1",
      "00:00:00,280 --> 00:00:06,980",
      "primary=2|verified=0|flagged=1|vad_conf=0.898|speaker_shares=1:0.87,2:0.1|note=a=b|c",
      "Hi, welcome.",
      "",
      "# BhashaCheck config",
      "[metadata]",
      "title = Fashion | Full Interview",
      "url = https://example.test/watch?v=-1r2",
      "empty =",
    ].join("\n");

    const { cues, config } = parseTranscript(text);

    expect(cues[0]?.text).toBe("Hi, welcome.");
    expect(cues[0]?.meta).toMatchObject({ speakerId: 2, flagged: true, note: "a=b|c" });
    expect(config?.metadata).toEqual({
      title: "Fashion | Full Interview",
      url: "https://example.test/watch?v=-1r2",
      empty: "",
    });
    expect(config?.tagSets).toEqual({});
  });

  it("reads a plain SRT with CRLF line ends, dot milliseconds and no index lines", () => {
    const text =
      "00:00:01.5 --> 00:00:02.250\r\nhello there\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nline one\r\nline two\r\n";

    const { cues, config } = parseTranscript(text);

    expect(config).toBeNull();
    expect(cues).toEqual([
      { startMs: 1500, endMs: 2250, text: "hello there", meta: null },
      { startMs: 3000, endMs: 4000, text: "line one\nline two", meta: null },
    ]);
  });

  it("reads files from older Lite builds: per-cue speakers and the config written as a cue", () => {
    const text = [
      "1",
      "00:00:00,000 --> 00:00:01,000",
      "primary=3|speakers=3:female:te,4::|verified=1|flagged=0|note=a | b",
      "hi",
      "",
      "2",
      "00:00:01,000 --> 00:00:02,000",
      "[bhashacheck-config v1]",
      "{}",
      "",
    ].join("\n");

    const { cues } = parseTranscript(text);

    expect(cues).toHaveLength(1);
    expect(cues[0]?.meta).toEqual({
      speakerId: 3,
      legacySpeakers: [
        { id: 3, gender: "female", language: "te" },
        { id: 4, gender: "unspecified", language: null },
      ],
      verified: true,
      flagged: false,
      note: "a | b",
      attributes: {},
    });
  });

  it("drops word-level alignment lines under a cue", () => {
    const text = [
      "1",
      "00:00:14,456 --> 00:00:15,000",
      "primary=1|verified=0|flagged=0|note=",
      "In this",
      "\t00:00:14,820 --> 00:00:14,937",
      "\tconfidence=1.000|kind=word|flagged=0",
      "\tIn",
      "",
    ].join("\n");

    expect(parseTranscript(text).cues[0]?.text).toBe("In this");
  });

  it("cuts the config block at the last marker, so nothing in it becomes a cue", () => {
    const text = [
      "1",
      "00:00:00,000 --> 00:00:01,000",
      "first",
      "",
      "# BhashaCheck config",
      "[settings]",
      "default_language = hi",
      "",
      "[speakers]",
      "1 = Female , te",
      "1 = male, en",
      "0 = male",
      "",
      "[tags]",
      "hesitations = @umm,  @uhh ,",
      "",
      "[entities]",
      "GPE = Geo --> Political",
      "BLANK =",
    ].join("\n");

    const { cues, config } = parseTranscript(text);

    expect(cues).toHaveLength(1);
    expect(config).toEqual({
      defaultCodeMixLanguage: "hi",
      speakers: [{ id: 1, gender: "Female", language: "te" }],
      tagSets: {
        hesitations: { tags: ["@umm", "@uhh"] },
        entities: { legend: { GPE: "Geo --> Political", BLANK: "BLANK" } },
      },
    });
  });
});

describe("RichSpeech editor files", () => {
  it("reads the config block under the Rich Speech Editor marker", () => {
    const { cues, config } = parseTranscript(
      [
        "1",
        "00:00:00,000 --> 00:00:01,000",
        "primary=1|verified=0|flagged=0|note=",
        "hello",
        "",
        "# Rich Speech Editor config",
        "[speakers]",
        "1 = female, te",
      ].join("\n"),
    );

    expect(cues.map((cue) => cue.text)).toEqual(["hello"]);
    expect(config?.speakers).toEqual([{ id: 1, gender: "female", language: "te" }]);
  });
});

describe("parseTimestamp", () => {
  it("reads integer milliseconds and treats a short fraction as tenths or hundredths", () => {
    expect(parseTimestamp("01:02:05,007")).toBe(3_725_007);
    expect(parseTimestamp(" 00:00:01.5 ")).toBe(1500);
    expect(parseTimestamp("00:00:01,12345")).toBe(1123);
    expect(parseTimestamp("garbage")).toBe(0);
  });
});
