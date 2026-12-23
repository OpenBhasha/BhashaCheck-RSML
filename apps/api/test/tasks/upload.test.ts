import { taskDetailResponseSchema, tasksResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createObjectStorage } from "../../src/lib/storage";
import { insertProject } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { TEST_MAX_AUDIO_BYTES, useTestApp } from "../helpers/testApp";
import { makeWav, uploadTask, uploadToStorage } from "../helpers/uploads";

const testApp = useTestApp();

describe("task upload", () => {
  it("creates an unassigned task from uploaded audio, reading its real duration", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const bytes = makeWav(1500);

    const task = await uploadTask(ctx, admin.auth, project.id, { name: "Interview 01.wav", bytes });
    expect(task).toMatchObject({
      name: "Interview 01",
      status: "unassigned",
      assignee: null,
      audio: {
        originalName: "Interview 01.wav",
        mimeType: "audio/wav",
        sizeBytes: bytes.byteLength,
        durationMs: 1500,
      },
    });

    const list = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth);
    expect(tasksResponseSchema.parse(list.body).tasks.map((item) => item.id)).toEqual([task.id]);
  });

  it("serves the audio through a signed URL that supports seeking", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id);

    const detail = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth);
    expect(detail.status).toBe(200);
    const { audio, project: summary } = taskDetailResponseSchema.parse(detail.body);
    expect(summary).toEqual({
      id: project.id,
      name: project.name,
      access: "manage",
      defaultCodeMixLanguage: null,
      defaultDialect: null,
      defaultAccent: null,
      defaultDomain: null,
      rsmlEnabled: true,
      annotatorFilters: true,
      annotatorSorting: true,
      navigationButtons: false,
      tagOverrides: {},
    });

    const range = await fetch(audio.url, { headers: { Range: "bytes=0-43" } });
    expect(range.status).toBe(206);
    expect((await range.arrayBuffer()).byteLength).toBe(44);
  });

  it("rejects a file that isn't audio and deletes the upload", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const storageKey = await uploadToStorage(ctx, admin.auth, project.id, {
      name: "notes.wav",
      bytes: new TextEncoder().encode("these are meeting notes, not audio"),
    });

    const res = await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth)
      .send({ storageKey, originalName: "notes.wav" });
    expect(res.status).toBe(415);
    expect(await createObjectStorage(ctx.storageConfig).stat(storageKey)).toBeNull();
  });

  it("refuses uploads above the size limit and non-audio content types", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const target = (body: object) =>
      request(ctx.app)
        .post(`/api/v1/projects/${project.id}/task-uploads`)
        .set("Authorization", admin.auth)
        .send(body);

    const tooBig = await target({
      fileName: "long.wav",
      contentType: "audio/wav",
      sizeBytes: TEST_MAX_AUDIO_BYTES + 1,
    });
    expect(tooBig.status).toBe(413);

    const notAudio = await target({
      fileName: "a.pdf",
      contentType: "application/pdf",
      sizeBytes: 10,
    });
    expect(notAudio.status).toBe(400);
  });

  it("refuses an upload that belongs to another project or was already used", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin } = await projectWithTeam(ctx);
    const other = await insertProject(ctx.db, superAdmin.user.id, { name: "Elsewhere" });
    const storageKey = await uploadToStorage(ctx, admin.auth, project.id, {
      name: "a.wav",
      bytes: makeWav(500),
    });

    const crossProject = await request(ctx.app)
      .post(`/api/v1/projects/${other.id}/tasks`)
      .set("Authorization", superAdmin.auth)
      .send({ storageKey, originalName: "a.wav" });
    expect(crossProject.status).toBe(422);

    const create = () =>
      request(ctx.app)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set("Authorization", admin.auth)
        .send({ storageKey, originalName: "a.wav" });
    expect((await create()).status).toBe(201);
    expect((await create()).status).toBe(409);
  });

  it("refuses to create a task when nothing was uploaded", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const res = await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", admin.auth)
      .send({ storageKey: `projects/${project.id}/audio/missing.wav`, originalName: "x.wav" });
    expect(res.status).toBe(422);
  });

  it("lets only project admins upload", async () => {
    const ctx = testApp();
    const { project, annotator } = await projectWithTeam(ctx);
    const res = await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/task-uploads`)
      .set("Authorization", annotator.auth)
      .send({ fileName: "a.wav", contentType: "audio/wav", sizeBytes: 100 });
    expect(res.status).toBe(403);
  });
});
