import { createHash } from "node:crypto";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import {
  apiErrorSchema,
  createTaskResponseSchema,
  taskDetailResponseSchema,
  tasksResponseSchema,
  versionResponseSchema,
  versionsResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { projectWithTeam } from "../helpers/scenario";
import { type TestApp, useTestApp } from "../helpers/testApp";
import { makeWav, uploadToStorage } from "../helpers/uploads";

const testApp = useTestApp();

const TRANSCRIPT = [
  "1",
  "00:00:00,000 --> 00:00:01,200",
  "primary=1|verified=1|flagged=0|note=",
  "నమస్కారం",
  "",
  "2",
  "00:00:01,200 --> 00:00:02,500",
  "primary=2|verified=0|flagged=1|note=check the name",
  "hello !en[world](world)",
  "",
  "# BhashaCheck config",
  "[speakers]",
  "1 = female, te",
  "2 = male, en",
  "",
].join("\n");

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

async function transcriptKeys(ctx: TestApp, projectId: string): Promise<string[]> {
  const { storageConfig } = ctx;
  const client = new S3Client({
    region: storageConfig.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: storageConfig.accessKeyId,
      secretAccessKey: storageConfig.secretAccessKey,
    },
    ...(storageConfig.endpoint ? { endpoint: storageConfig.endpoint } : {}),
  });
  const listed = await client.send(
    new ListObjectsV2Command({
      Bucket: storageConfig.bucket,
      Prefix: `projects/${projectId}/transcripts/`,
    }),
  );
  return (listed.Contents ?? []).flatMap((item) => (item.Key ? [item.Key] : []));
}

async function setUp(ctx: TestApp) {
  const team = await projectWithTeam(ctx);
  const storageKey = await uploadToStorage(ctx, team.admin.auth, team.project.id, {
    name: "lecture_01.wav",
    bytes: makeWav(3000),
  });
  const create = (body: object, auth = team.admin.auth) =>
    request(ctx.app)
      .post(`/api/v1/projects/${team.project.id}/tasks`)
      .set("Authorization", auth)
      .send({ storageKey, originalName: "lecture_01.wav", ...body });
  return { ...team, storageKey, create };
}

describe("creating a task with its transcript", () => {
  it("creates the task, its segments and an imported first version in one call", async () => {
    const ctx = testApp();
    const { admin, create } = await setUp(ctx);

    const res = await create({ transcript: { fileName: "lecture_01.rsml", text: TRANSCRIPT } });
    expect(res.status).toBe(201);
    const { task, transcript } = createTaskResponseSchema.parse(res.body);
    expect(task).toMatchObject({ name: "lecture_01", status: "unassigned" });
    expect(transcript).toEqual({ segmentsImported: 2, warnings: [] });

    const detail = taskDetailResponseSchema.parse(
      (await request(ctx.app).get(`/api/v1/tasks/${task.id}`).set("Authorization", admin.auth))
        .body,
    );
    expect(detail.speakers.map(({ id, language }) => ({ id, language }))).toEqual([
      { id: 1, language: "te" },
      { id: 2, language: "en" },
    ]);
    expect(
      detail.segments.map(({ speakerId, verified, flagged, note }) => ({
        speakerId,
        verified,
        flagged,
        note,
      })),
    ).toEqual([
      { speakerId: 1, verified: true, flagged: false, note: "" },
      { speakerId: 2, verified: false, flagged: true, note: "check the name" },
    ]);

    const versions = versionsResponseSchema.parse(
      (
        await request(ctx.app)
          .get(`/api/v1/tasks/${task.id}/versions`)
          .set("Authorization", admin.auth)
      ).body,
    ).versions;
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({
      number: 1,
      stage: "transcription",
      event: "imported",
      author: { id: admin.user.id, role: "admin" },
      annotator: null,
      message: "Imported from lecture_01.rsml",
      sha256: sha256(TRANSCRIPT),
      parentSha256: null,
      stats: { segments: 2, verified: 1, flagged: 1, speakers: 2 },
    });

    const version = versionResponseSchema.parse(
      (
        await request(ctx.app)
          .get(`/api/v1/tasks/${task.id}/versions/1`)
          .set("Authorization", admin.auth)
      ).body,
    );
    expect(await (await fetch(version.download.url)).text()).toBe(TRANSCRIPT);
  });

  it("never changes project settings and warns when the file's differ", async () => {
    const ctx = testApp();
    const { admin, create } = await setUp(ctx);
    const withSettings = `${TRANSCRIPT}\n[settings]\ndefault_code_mixing_language = hi\n`;

    const res = await create({ transcript: { fileName: "lecture_01.rsml", text: withSettings } });
    expect(res.status).toBe(201);
    const { task, transcript } = createTaskResponseSchema.parse(res.body);
    expect(transcript?.warnings).toEqual([
      expect.stringContaining("Uploads never change project settings"),
    ]);
    const detail = taskDetailResponseSchema.parse(
      (await request(ctx.app).get(`/api/v1/tasks/${task.id}`).set("Authorization", admin.auth))
        .body,
    );
    expect(detail.project.defaultCodeMixLanguage).toBeNull();
  });

  it("keeps the file's [metadata] on the task and shows it to the people on it", async () => {
    const ctx = testApp();
    const { project, admin, annotator, create } = await setUp(ctx);
    const text = `${TRANSCRIPT}\n[metadata]\nchannel = NPTEL\nspeech_style = spontaneous\nblank =\n`;

    const res = await create({ transcript: { fileName: "lecture_01.rsml", text } });
    expect(res.status).toBe(201);
    const { task, transcript } = createTaskResponseSchema.parse(res.body);
    expect(task.metadata).toEqual({ channel: "NPTEL", speech_style: "spontaneous", blank: "" });
    expect(transcript?.warnings).toEqual([]);

    await request(ctx.app)
      .post(`/api/v1/tasks/${task.id}/assign`)
      .set("Authorization", admin.auth)
      .send({ userId: annotator.user.id })
      .expect(200);
    const listed = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", annotator.auth)
      .expect(200);
    expect(tasksResponseSchema.parse(listed.body).tasks.map((item) => item.metadata)).toEqual([
      task.metadata,
    ]);
  });

  it("leaves no task and no files when the transcript can't be imported, and can be retried", async () => {
    const ctx = testApp();
    const { project, admin, create } = await setUp(ctx);
    const tooLong = TRANSCRIPT.replace("నమస్కారం", "x".repeat(20_001));

    const failed = await create({ transcript: { fileName: "lecture_01.rsml", text: tooLong } });
    expect(failed.status).toBe(422);
    const listed = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth);
    expect(tasksResponseSchema.parse(listed.body).tasks).toEqual([]);
    expect(await transcriptKeys(ctx, project.id)).toEqual([]);

    const retried = await create({ transcript: { fileName: "lecture_01.rsml", text: TRANSCRIPT } });
    expect(retried.status).toBe(201);
  });

  it("rejects a file without cues before doing any work", async () => {
    const ctx = testApp();
    const { create } = await setUp(ctx);

    const res = await create({ transcript: { fileName: "notes.rsml", text: "just some text" } });
    expect(res.status).toBe(422);
    expect(apiErrorSchema.parse(res.body).error.message).toBe("No cues found in that file");
    expect((await create({})).status).toBe(201);
  });

  it("answers a repeated create of the same upload with 409", async () => {
    const ctx = testApp();
    const { create } = await setUp(ctx);
    const body = { transcript: { fileName: "lecture_01.rsml", text: TRANSCRIPT } };

    expect((await create(body)).status).toBe(201);
    const again = await create(body);
    expect(again.status).toBe(409);
    expect(apiErrorSchema.parse(again.body).error.code).toBe("CONFLICT");
  });

  it("accepts transcripts larger than the usual 1 MB body limit", async () => {
    const ctx = testApp();
    const { create } = await setUp(ctx);
    const stamp = (ms: number) =>
      `00:00:0${Math.floor(ms / 1000)},${String(ms % 1000).padStart(3, "0")}`;
    const cues = Array.from({ length: 60 }, (_, index) =>
      [
        String(index + 1),
        `${stamp(index * 40)} --> ${stamp(index * 40 + 30)}`,
        "x".repeat(19_000),
        "",
      ].join("\n"),
    ).join("\n");

    const res = await create({ transcript: { fileName: "long.srt", text: cues } });
    expect(res.status).toBe(201);
    expect(createTaskResponseSchema.parse(res.body).transcript?.segmentsImported).toBe(60);
  });

  it("is only for project admins", async () => {
    const ctx = testApp();
    const { annotator, create } = await setUp(ctx);

    const res = await create(
      { transcript: { fileName: "lecture_01.rsml", text: TRANSCRIPT } },
      annotator.auth,
    );
    expect(res.status).toBe(403);
  });
});
