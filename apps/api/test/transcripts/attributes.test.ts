import { readFile } from "node:fs/promises";
import path from "node:path";
import { taskResponseSchema } from "@bhashacheck/contracts";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { segments, tasks } from "../../src/db/schema";
import { bearer, signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function cue(index: number, start: number, verified: 0 | 1, vad: string, asr: string): string {
  return [
    String(index),
    `00:00:0${start},000 --> 00:00:0${start + 1},000`,
    `primary=|verified=${verified}|flagged=0|vad_conf=${vad}|vad_source=vad|asr_conf=${asr}|note=`,
    `line ${index}`,
    "",
  ].join("\n");
}

const FOOTER = ["video_id = abc", "title = A talk", "mean_asr_conf = 0.5", "blank ="];

const TRANSCRIPT = [
  cue(1, 0, 0, "0.800", "0.900"),
  cue(2, 1, 0, "0.900", "0.600"),
  "# BhashaCheck config",
  "[metadata]",
  ...FOOTER,
  "",
].join("\n");

const footerOf = (text: string) => text.slice(text.indexOf("[metadata]")).trim().split("\n");

async function importedTask(ctx: TestApp) {
  const team = await assignedTask(ctx);
  const admin = editorClient(ctx, team.admin.auth, team.task.id);
  await admin.post("/transcript-import", { text: TRANSCRIPT }).expect(200);
  const exported = async () => (await admin.get("/export").expect(200)).text;
  const client = editorClient(ctx, team.annotator.auth, team.task.id);
  return { ...team, client, exported };
}

function putMetadata(ctx: TestApp, auth: string, taskId: string, metadata: object) {
  return request(ctx.app)
    .put(`/api/v1/tasks/${taskId}/metadata`)
    .set("Authorization", auth)
    .send({ metadata });
}

describe("segment values from the pipeline", () => {
  it("summarises them on the task as mean, min and max", async () => {
    const { client } = await importedTask(testApp());

    const { task } = await client.detail();

    expect(task.scores).toEqual({
      vad_conf: { mean: 0.85, min: 0.8, max: 0.9 },
      asr_conf: { mean: 0.75, min: 0.6, max: 0.9 },
    });
  });

  it("stays on unverified segments in the file and is left out once verified", async () => {
    const { client, exported } = await importedTask(testApp());
    const [first] = (await client.detail()).segments;

    await client.editSegment(first!.id, { rsml: "corrected", verified: true });
    const text = await exported();

    expect(text).toContain("primary=|verified=1|flagged=0|note=\ncorrected");
    expect(text).toContain(
      "primary=|verified=0|flagged=0|vad_conf=0.900|vad_source=vad|asr_conf=0.600|note=\nline 2",
    );
  });

  it("keeps the [metadata] footer as it was, in order, after edits", async () => {
    const { client, exported } = await importedTask(testApp());
    const [first] = (await client.detail()).segments;

    await client.editSegment(first!.id, { rsml: "corrected", verified: true });

    expect(footerOf(await exported())).toEqual(["[metadata]", ...FOOTER]);
  });

  it("is dropped from a segment that is split", async () => {
    const { client } = await importedTask(testApp());
    const [first] = (await client.detail()).segments;

    await client.post(`/segments/${first!.id}/split`, { atMs: 500 }).expect(200);

    expect((await client.detail()).task.scores.vad_conf).toEqual({
      mean: 0.9,
      min: 0.9,
      max: 0.9,
    });
  });

  it("is read back from the imported file for tasks that predate it", async () => {
    const ctx = testApp();
    const { client, task, exported } = await importedTask(ctx);
    const before = await exported();
    await ctx.db
      .update(segments)
      .set({ attributes: sql`null` })
      .where(eq(segments.taskId, task.id));
    await ctx.db.update(tasks).set({ metadata: {} }).where(eq(tasks.id, task.id));
    const stale = (await client.detail()).task;

    await ctx.services.transcriptImport.restoreFromImports();

    const restored = (await client.detail()).task;
    expect(stale.scores).toEqual({});
    expect(restored.scores.vad_conf).toEqual({ mean: 0.85, min: 0.8, max: 0.9 });
    expect(restored.metadata.title).toBe("A talk");
    expect(restored.updatedAt).toBe(stale.updatedAt);
    expect(await exported()).toBe(before);
    expect(await ctx.services.transcriptImport.restoreFromImports()).toEqual({
      restored: 0,
      failed: 0,
    });
  });
});

const IN_NOTE = "vad_conf=0.800; vad_source=vad; speaker_shares=1:0.87,2:0.13";

describe("values that arrive inside the note", () => {
  it("are imported as fields and exported before an empty note", async () => {
    const team = await assignedTask(testApp());
    const client = editorClient(testApp(), team.admin.auth, team.task.id);
    const text = cue(1, 0, 0, "0.1", "0.2").replace(/\|vad_conf.*note=/, `|note=${IN_NOTE}`);

    await client.post("/transcript-import", { text }).expect(200);

    const { segments: stored, task } = await client.detail();
    expect(stored[0]?.note).toBe("");
    expect(task.scores).toEqual({ vad_conf: { mean: 0.8, min: 0.8, max: 0.8 } });
    expect((await client.get("/export").expect(200)).text).toContain(
      "flagged=0|vad_conf=0.800|vad_source=vad|speaker_shares=1:0.87,2:0.13|note=\n",
    );
  });

  it("are moved out of stored segments, leaving written notes alone", async () => {
    const { client, task } = await importedTask(testApp());
    const { db } = testApp();
    const [first, second] = (await client.detail()).segments;
    await db
      .update(segments)
      .set({ note: IN_NOTE, attributes: {} })
      .where(eq(segments.id, first!.id));
    await db
      .update(segments)
      .set({ note: "check speaker=2; unsure" })
      .where(eq(segments.id, second!.id));
    const migration = path.resolve(
      import.meta.dirname,
      "../../drizzle/0007_note_fields_to_attributes.sql",
    );

    await db.execute(sql.raw(await readFile(migration, "utf8")));

    const rows = await db
      .select({ note: segments.note, attributes: segments.attributes })
      .from(segments)
      .where(eq(segments.taskId, task.id))
      .orderBy(segments.startMs);
    expect(rows[0]).toEqual({
      note: "",
      attributes: { vad_conf: "0.800", vad_source: "vad", speaker_shares: "1:0.87,2:0.13" },
    });
    expect(rows[1]?.note).toBe("check speaker=2; unsure");
  });
});

describe("editing metadata", () => {
  it("lets the person working on the task replace it, keeping the order", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { metadata: { old: "1" } });
    const metadata = { title: "New title", a: "", channel: "NPTEL" };

    const res = await putMetadata(ctx, annotator.auth, task.id, metadata).expect(200);

    expect(Object.entries(taskResponseSchema.parse(res.body).task.metadata)).toEqual(
      Object.entries(metadata),
    );
  });

  it("refuses keys and values that would break the file", async () => {
    const ctx = testApp();
    const { admin, task } = await assignedTask(ctx);

    for (const metadata of [{ "a=b": "1" }, { "[x]": "1" }, { "": "1" }, { a: "1\n[tags]" }]) {
      await putMetadata(ctx, admin.auth, task.id, metadata).expect(400);
    }
  });

  it("follows the same rules as other editor writes", async () => {
    const ctx = testApp();
    const { reviewer, task } = await assignedTask(ctx);
    const done = await assignedTask(ctx, {
      stage: "verification",
      status: "completed",
      completedAt: new Date(),
    });
    const outsider = await signedInAccount(ctx, { role: "annotator" });

    await putMetadata(ctx, reviewer.auth, task.id, {}).expect(403);
    await putMetadata(ctx, done.admin.auth, done.task.id, {}).expect(409);
    await putMetadata(ctx, bearer(outsider.accessToken), task.id, {}).expect(404);
  });
});
