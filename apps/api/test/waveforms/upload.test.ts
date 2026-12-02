import {
  audioAccessResponseSchema,
  taskDetailResponseSchema,
  taskResponseSchema,
  waveformPeaksSchema,
} from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { tasks } from "../../src/db/schema";
import { createObjectStorage } from "../../src/lib/storage";
import { insertTask } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { appWith, type TestApp, useTestApp } from "../helpers/testApp";
import { makeSquareWav, uploadTask, uploadToStorage } from "../helpers/uploads";

const testApp = useTestApp();

async function peaksKeyOf(ctx: TestApp, taskId: string): Promise<string | null> {
  const [row] = await ctx.db
    .select({ key: tasks.audioPeaksKey })
    .from(tasks)
    .where(eq(tasks.id, taskId));
  return row?.key ?? null;
}

const MISSING_FFMPEG = { ffmpegPath: "ffmpeg-that-is-not-installed", ffmpegConcurrency: 1 };

describe("waveform peaks", () => {
  it("generates peaks when a task is created and links them in the editor", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id, {
      name: "tone.wav",
      bytes: makeSquareWav(2000),
    });

    const res = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth);
    const { audio } = taskDetailResponseSchema.parse(res.body);
    expect(audio.peaksUrl).not.toBeNull();

    const download = await fetch(audio.peaksUrl ?? "");
    expect(download.ok).toBe(true);
    const peaks = waveformPeaksSchema.parse(await download.json());
    expect(peaks.length).toBe(500);
    expect(peaks.data).toHaveLength(1000);
    expect(Math.min(...peaks.data)).toBe(-128);
    expect(Math.max(...peaks.data)).toBe(127);
  });

  it("hands out fresh audio links to anyone who can see the task", async () => {
    const ctx = testApp();
    const { project, admin, annotator } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id, {
      name: "tone.wav",
      bytes: makeSquareWav(1000),
    });

    const fresh = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/audio`)
      .set("Authorization", admin.auth);
    expect(fresh.status).toBe(200);
    const { audio } = audioAccessResponseSchema.parse(fresh.body);
    expect((await fetch(audio.url, { headers: { range: "bytes=0-3" } })).status).toBe(206);
    expect(audio.peaksUrl).not.toBeNull();

    const hidden = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/audio`)
      .set("Authorization", annotator.auth);
    expect(hidden.status).toBe(404);
  });

  it("still creates the task when peaks can't be generated", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const storageKey = await uploadToStorage(ctx, admin.auth, project.id, {
      name: "tone.wav",
      bytes: makeSquareWav(1000),
    });

    const res = await request(appWith(ctx, { media: MISSING_FFMPEG }))
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth)
      .send({ storageKey, originalName: "tone.wav" });
    expect(res.status).toBe(201);
    const { task } = taskResponseSchema.parse(res.body);
    expect(await peaksKeyOf(ctx, task.id)).toBeNull();

    const detail = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth);
    expect(taskDetailResponseSchema.parse(detail.body).audio.peaksUrl).toBeNull();
  });

  it("deletes the peaks along with the task", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id, {
      name: "tone.wav",
      bytes: makeSquareWav(1000),
    });
    const peaksKey = await peaksKeyOf(ctx, task.id);
    expect(peaksKey).not.toBeNull();

    await request(ctx.app)
      .delete(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .expect(204);
    expect(await createObjectStorage(ctx.storageConfig).stat(peaksKey ?? "")).toBeNull();
  });

  it("reports a task whose audio is missing from storage as a failed backfill", async () => {
    const ctx = testApp();
    const { project, superAdmin } = await projectWithTeam(ctx);
    const task = await insertTask(ctx.db, { projectId: project.id, createdBy: superAdmin.user.id });

    const outcome = await ctx.services.tasks.generateMissingPeaks();
    expect(outcome.failed).toBeGreaterThanOrEqual(1);
    expect(await peaksKeyOf(ctx, task.id)).toBeNull();
  });
});
