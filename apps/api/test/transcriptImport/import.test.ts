import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  apiErrorSchema,
  type TranscriptImportRequest,
  tagSetsResponseSchema,
  transcriptImportResponseSchema,
  versionsResponseSchema,
} from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { projects, segmentRevisions, tasks } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const fixture = path.resolve(import.meta.dirname, "../fixtures/lite-export.rsml");

function cue(index: number, times: string, lines: string[]): string {
  return [String(index), times, ...lines, ""].join("\n");
}

function rsmlFile(cues: string[], config: string[] = []): string {
  return [...cues, ...config].join("\n");
}

const TWO_SPEAKER_CONFIG = [
  "# BhashaCheck config",
  "[settings]",
  "default_code_mixing_language = en",
  "",
  "[speakers]",
  "1 = female, te",
  "4 = male, hi",
];

function importer(ctx: ReturnType<typeof testApp>, auth: string, taskId: string) {
  return (body: TranscriptImportRequest) =>
    request(ctx.app)
      .post(`/api/v1/tasks/${taskId}/transcript-import`)
      .set("Authorization", auth)
      .send(body);
}

describe("transcript import", () => {
  it("loads a Lite .rsml file: segments, speakers and their flags", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 4_000_000 });
    const text = await readFile(fixture, "utf8");

    const res = await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    expect(transcriptImportResponseSchema.parse(res.body)).toEqual({
      segmentsImported: 3,
      configApplied: false,
      warnings: [expect.stringContaining("Only project admins")],
    });
    const detail = await editorClient(ctx, annotator.auth, task.id).detail();
    expect(detail.speakers).toEqual([
      { id: 1, gender: "female", language: "te" },
      { id: 2, gender: "male", language: null },
    ]);
    expect(
      detail.segments.map(({ startMs, endMs, rsml, speakerId, verified, flagged, note }) => ({
        startMs,
        endMs,
        rsml,
        speakerId,
        verified,
        flagged,
        note,
      })),
    ).toEqual([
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
        startMs: 4500,
        endMs: 6250,
        rsml: "second line @umm",
        speakerId: 2,
        verified: false,
        flagged: true,
        note: "check\nthis \\ one",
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
    ]);
    expect(detail.task.status).toBe("in_progress");
  });

  it("raises next_speaker_id past the imported ids so they are never reused", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["primary=4|verified=0|flagged=0|note=", "hi"])],
      TWO_SPEAKER_CONFIG,
    );

    await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    expect((await editorClient(ctx, annotator.auth, task.id).addSpeaker()).id).toBe(5);
  });

  it("refuses to replace existing segments without replaceExisting, then replaces them", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const old = await editor.addSegment({ startMs: 0, endMs: 1000 });
    const text = rsmlFile([cue(1, "00:00:05,000 --> 00:00:06,000", ["new text"])]);
    const send = importer(ctx, annotator.auth, task.id);

    const refused = await send({ text }).expect(409);
    expect(apiErrorSchema.parse(refused.body).error.code).toBe("CONFLICT");
    expect((await editor.detail()).segments.map((segment) => segment.id)).toEqual([old.id]);

    await send({ text, replaceExisting: true }).expect(200);
    const { segments } = await editor.detail();
    expect(segments.map((segment) => segment.rsml)).toEqual(["new text"]);

    const revisions = await ctx.db
      .select({ segmentId: segmentRevisions.segmentId, action: segmentRevisions.action })
      .from(segmentRevisions)
      .where(eq(segmentRevisions.taskId, task.id));
    expect(revisions).toEqual(
      expect.arrayContaining([
        { segmentId: old.id, action: "delete" },
        { segmentId: segments[0]?.id, action: "create" },
      ]),
    );
  });

  it("clamps times to the audio and skips segments shorter than 20 ms", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 10_000 });
    const text = rsmlFile([
      cue(1, "00:00:09,000 --> 00:00:12,000", ["runs past the end"]),
      cue(2, "00:00:11,000 --> 00:00:13,000", ["after the end"]),
      cue(3, "00:00:01,000 --> 00:00:01,010", ["too short"]),
    ]);

    const res = await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    const body = transcriptImportResponseSchema.parse(res.body);
    expect(body.segmentsImported).toBe(1);
    expect(body.warnings).toEqual([expect.stringContaining("Skipped 2 segments")]);
    const { segments } = await editorClient(ctx, annotator.auth, task.id).detail();
    expect(segments.map(({ startMs, endMs }) => [startMs, endMs])).toEqual([[9000, 10_000]]);
  });

  it("leaves a segment unassigned when it names a speaker the file doesn't list", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["primary=9|verified=0|flagged=0|note=", "x"])],
      TWO_SPEAKER_CONFIG,
    );

    const res = await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    expect(transcriptImportResponseSchema.parse(res.body).warnings).toContainEqual(
      expect.stringContaining("1 segment names a speaker"),
    );
    const { segments } = await editorClient(ctx, annotator.auth, task.id).detail();
    expect(segments[0]?.speakerId).toBeNull();
  });

  it("gives a plain SRT's segments speaker 1 when the task has one", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker();
    const text = "1\n00:00:00,000 --> 00:00:01,000\nplain\n";

    await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    const { segments, speakers } = await editor.detail();
    expect(speakers.map((speaker) => speaker.id)).toEqual([1]);
    expect(segments[0]?.speakerId).toBe(1);
  });

  it("adds speakers named only by an older file's per-cue speakers field", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const text = rsmlFile([
      cue(1, "00:00:00,000 --> 00:00:01,000", [
        "primary=3|speakers=3:female:te|verified=0|flagged=0|note=",
        "legacy",
      ]),
    ]);

    await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    const { segments, speakers } = await editorClient(ctx, annotator.auth, task.id).detail();
    expect(speakers).toEqual([{ id: 3, gender: "female", language: "te" }]);
    expect(segments[0]?.speakerId).toBe(3);
  });

  it("rejects a file with no cues", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);

    const res = await importer(ctx, annotator.auth, task.id)({ text: "not a transcript" });

    expect(res.status).toBe(422);
  });

  it("applies the file's tag sets and code-mixing language for a project admin", async () => {
    const ctx = testApp();
    const { admin, project, task } = await assignedTask(ctx);
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["hi @hmm"])],
      [
        ...TWO_SPEAKER_CONFIG,
        "",
        "[tags]",
        "hesitations = @hmm, bad tag!",
        "",
        "[languages]",
        "te = Telugu",
      ],
    );

    const res = await importer(ctx, admin.auth, task.id)({ text }).expect(200);

    const body = transcriptImportResponseSchema.parse(res.body);
    expect(body.configApplied).toBe(true);
    expect(body.warnings).toEqual([expect.stringContaining('hesitations: "bad tag!"')]);
    const tagsRes = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tag-sets`)
      .set("Authorization", admin.auth)
      .expect(200);
    const sets = tagSetsResponseSchema.parse(tagsRes.body).tagSets;
    expect(sets.find((set) => set.category === "hesitations")).toMatchObject({
      customized: true,
      tags: ["@hmm"],
    });
    expect(sets.find((set) => set.category === "languages")).toMatchObject({
      legend: { te: "Telugu" },
    });
    expect(sets.find((set) => set.category === "entities")?.customized).toBe(false);
    const [stored] = await ctx.db
      .select({ language: projects.defaultCodeMixLanguage })
      .from(projects)
      .where(eq(projects.id, project.id));
    expect(stored?.language).toBe("en");
  });

  it("keeps a tag set equal to the defaults un-customized", async () => {
    const ctx = testApp();
    const { admin, project, task } = await assignedTask(ctx);
    const defaults = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tag-sets`)
      .set("Authorization", admin.auth)
      .expect(200);
    const hesitations = tagSetsResponseSchema
      .parse(defaults.body)
      .tagSets.find((set) => set.category === "hesitations");
    if (hesitations?.kind !== "list") throw new Error("hesitations is a list");
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])],
      ["# BhashaCheck config", "[tags]", `hesitations = ${hesitations.tags.join(", ")}`],
    );

    await importer(ctx, admin.auth, task.id)({ text }).expect(200);

    const [stored] = await ctx.db
      .select({ tagOverrides: projects.tagOverrides })
      .from(projects)
      .where(eq(projects.id, project.id));
    expect(stored?.tagOverrides).toEqual({});
  });

  it("still imports the segments when the file's tag set is invalid, and changes no settings", async () => {
    const ctx = testApp();
    const { admin, project, task } = await assignedTask(ctx);
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])],
      [...TWO_SPEAKER_CONFIG, "", "[tags]", "hesitations = @clash", "isolatedOther = @clash"],
    );

    const res = await importer(ctx, admin.auth, task.id)({ text }).expect(200);

    const body = transcriptImportResponseSchema.parse(res.body);
    expect(body).toMatchObject({ segmentsImported: 1, configApplied: false });
    expect(body.configError).toContain("@clash");
    const [stored] = await ctx.db
      .select({ tagOverrides: projects.tagOverrides, language: projects.defaultCodeMixLanguage })
      .from(projects)
      .where(eq(projects.id, project.id));
    expect(stored).toEqual({ tagOverrides: {}, language: null });
  });

  it("lets an admin import during verification but not the reviewer", async () => {
    const ctx = testApp();
    const { admin, reviewer, annotator, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "assigned",
    });
    const text = rsmlFile([cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])]);

    await importer(ctx, reviewer.auth, task.id)({ text }).expect(403);
    await importer(ctx, annotator.auth, task.id)({ text }).expect(403);
    await importer(ctx, admin.auth, task.id)({ text }).expect(200);
  });

  it("refuses to import into a completed task", async () => {
    const ctx = testApp();
    const { admin, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "completed",
      completedAt: new Date(),
    });
    const text = rsmlFile([cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])]);

    await importer(ctx, admin.auth, task.id)({ text }).expect(409);
  });

  it("returns 404 to an annotator who isn't assigned the task", async () => {
    const ctx = testApp();
    const { task } = await assignedTask(ctx);
    const other = await assignedTask(ctx);
    const text = rsmlFile([cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])]);

    await importer(ctx, other.annotator.auth, task.id)({ text }).expect(404);
    const [row] = await ctx.db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, task.id));
    expect(row?.status).toBe("assigned");
  });

  it("reads a file that moves a tag from one category to another", async () => {
    const ctx = testApp();
    const { admin, task } = await assignedTask(ctx);
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["x"])],
      [
        "# BhashaCheck config",
        "[tags]",
        "hesitations = @cough",
        "isolatedParalinguistics = @sneeze",
      ],
    );

    const res = await importer(ctx, admin.auth, task.id)({ text }).expect(200);

    expect(transcriptImportResponseSchema.parse(res.body)).toMatchObject({ configApplied: true });
  });

  it("accepts a file larger than the general 1 MB body limit", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 3_600_000 });
    const long = "word ".repeat(3000);
    const text = rsmlFile(
      Array.from({ length: 100 }, (_, i) =>
        cue(
          i + 1,
          `00:00:${String(i % 60).padStart(2, "0")},000 --> 00:00:${String(i % 60).padStart(2, "0")},500`,
          [long],
        ),
      ),
    );
    expect(text.length).toBeGreaterThan(1024 * 1024);

    const res = await importer(ctx, annotator.auth, task.id)({ text }).expect(200);

    expect(transcriptImportResponseSchema.parse(res.body).segmentsImported).toBe(100);
  });

  it("keeps each imported file as a new version in the task's history", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 4_000_000 });
    const text = await readFile(fixture, "utf8");
    const importFile = importer(ctx, annotator.auth, task.id);

    await importFile({ text, fileName: "lecture_01.rsml" }).expect(200);
    await importFile({ text, replaceExisting: true }).expect(200);

    const res = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/versions`)
      .set("Authorization", annotator.auth)
      .expect(200);
    const [second, first] = versionsResponseSchema.parse(res.body).versions;
    expect(first).toMatchObject({
      number: 1,
      event: "imported",
      author: { id: annotator.user.id, role: "annotator" },
      annotator: { id: annotator.user.id },
      message: "Imported from lecture_01.rsml",
      parentSha256: null,
    });
    expect(second).toMatchObject({
      number: 2,
      event: "imported",
      message: "Imported from a file",
      parentSha256: first?.sha256,
    });
  });

  it("doesn't record a version when the import is refused", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 4_000_000 });
    const text = await readFile(fixture, "utf8");
    const importFile = importer(ctx, annotator.auth, task.id);
    await importFile({ text }).expect(200);

    await importFile({ text }).expect(409);

    const res = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/versions`)
      .set("Authorization", annotator.auth)
      .expect(200);
    expect(versionsResponseSchema.parse(res.body).versions).toHaveLength(1);
  });

  it("replaces the task's metadata when an admin imports, but not when its annotator does", async () => {
    const ctx = testApp();
    const { admin, annotator, task } = await assignedTask(ctx, { metadata: { channel: "Old" } });
    const text = rsmlFile(
      [cue(1, "00:00:00,000 --> 00:00:01,000", ["hello"])],
      ["# BhashaCheck config", "[metadata]", "channel = New"],
    );
    const stored = async () => {
      const [row] = await ctx.db.select().from(tasks).where(eq(tasks.id, task.id));
      return row?.metadata;
    };

    await importer(ctx, annotator.auth, task.id)({ text }).expect(200);
    expect(await stored()).toEqual({ channel: "Old" });

    await importer(ctx, admin.auth, task.id)({ text, replaceExisting: true }).expect(200);
    expect(await stored()).toEqual({ channel: "New" });
  });
});
