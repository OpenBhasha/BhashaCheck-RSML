import { taskDetailResponseSchema, taskResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { projectWithTeam } from "../helpers/scenario";
import { appWith, useTestApp } from "../helpers/testApp";
import { makeSquareWav, uploadToStorage } from "../helpers/uploads";

const testApp = useTestApp();

describe("waveform peaks backfill", () => {
  it("generates peaks for tasks created without them", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const storageKey = await uploadToStorage(ctx, admin.auth, project.id, {
      name: "tone.wav",
      bytes: makeSquareWav(1000),
    });
    const created = await request(
      appWith(ctx, { media: { ffmpegPath: "ffmpeg-missing", ffmpegConcurrency: 1 } }),
    )
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth)
      .send({ storageKey, originalName: "tone.wav" })
      .expect(201);
    const { task } = taskResponseSchema.parse(created.body);

    expect(await ctx.services.tasks.generateMissingPeaks()).toEqual({ generated: 1, failed: 0 });
    expect(await ctx.services.tasks.generateMissingPeaks()).toEqual({ generated: 0, failed: 0 });

    const detail = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth);
    expect(taskDetailResponseSchema.parse(detail.body).audio.peaksUrl).not.toBeNull();
  });
});
