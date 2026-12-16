import { createHash } from "node:crypto";
import {
  apiErrorSchema,
  taskResponseSchema,
  versionResponseSchema,
  versionsResponseSchema,
} from "@bhashacheck/contracts";
import type { Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createObjectStorage, type ObjectStorage } from "../../src/lib/storage";
import { signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { insertMember } from "../helpers/factories";
import { appWith, type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function act(app: Express, auth: string, taskId: string, action: string, body?: object) {
  return request(app)
    .post(`/api/v1/tasks/${taskId}/${action}`)
    .set("Authorization", auth)
    .send(body);
}

async function versionsOf(ctx: TestApp, auth: string, taskId: string) {
  const res = await request(ctx.app)
    .get(`/api/v1/tasks/${taskId}/versions`)
    .set("Authorization", auth)
    .expect(200);
  return versionsResponseSchema.parse(res.body).versions;
}

async function storedText(ctx: TestApp, projectId: string, taskId: string, number: number) {
  const storage = createObjectStorage(ctx.storageConfig);
  const key = `projects/${projectId}/transcripts/${taskId}/v${String(number).padStart(4, "0")}.rsml`;
  return new Response(await storage.openStream(key)).text();
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

describe("transcript versions", () => {
  it("commits every submit and send back with its author, credits, message and stats", async () => {
    const ctx = testApp();
    const { project, annotator, reviewer, task } = await assignedTask(ctx);
    const asAnnotator = editorClient(ctx, annotator.auth, task.id);
    await asAnnotator.addSpeaker("te");
    const first = await asAnnotator.addSegment({ startMs: 0, endMs: 1000 });
    await asAnnotator.addSegment({ startMs: 1000, endMs: 2000 });
    await asAnnotator.editSegment(first.id, { flagged: true });

    await act(ctx.app, annotator.auth, task.id, "submit", { message: "  first pass  " }).expect(
      200,
    );
    const [v1] = await versionsOf(ctx, annotator.auth, task.id);
    expect(v1).toMatchObject({
      number: 1,
      stage: "transcription",
      event: "submitted",
      author: { id: annotator.user.id, name: annotator.user.name, role: "annotator" },
      annotator: { id: annotator.user.id, name: annotator.user.name },
      reviewer: null,
      message: "first pass",
      restoredFrom: null,
      parentSha256: null,
      stats: { segments: 2, verified: 0, flagged: 1, speakers: 1 },
    });
    const v1Text = await storedText(ctx, project.id, task.id, 1);
    expect(v1?.sha256).toBe(sha256(v1Text));
    expect(v1Text).toContain(
      [
        "[version]",
        "number = 1",
        "event = submitted",
        "stage = transcription",
        `created_at = ${v1?.createdAt ?? ""}`,
        `author_id = ${annotator.user.id}`,
        `author_name = ${annotator.user.name}`,
        "author_role = annotator",
        "message = first pass",
        "parent_sha256 =",
        "",
      ].join("\n"),
    );

    const sentBack = await act(ctx.app, reviewer.auth, task.id, "send-back", {
      message: "Names wrong after 12:00",
    }).expect(200);
    expect(taskResponseSchema.parse(sentBack.body).task).toMatchObject({
      stage: "transcription",
      status: "assigned",
    });
    const [v2] = await versionsOf(ctx, reviewer.auth, task.id);
    expect(v2).toMatchObject({
      number: 2,
      stage: "verification",
      event: "sent_back",
      author: { id: reviewer.user.id, role: "reviewer" },
      reviewer: { id: reviewer.user.id, name: reviewer.user.name },
      message: "Names wrong after 12:00",
      parentSha256: v1?.sha256,
    });

    await asAnnotator.editSegment(first.id, { flagged: false, verified: true });
    await act(ctx.app, annotator.auth, task.id, "submit").expect(200);
    const asReviewer = editorClient(ctx, reviewer.auth, task.id);
    for (const { id } of (await asReviewer.detail()).segments) {
      await asReviewer.editSegment(id, { reviewed: true });
    }
    await act(ctx.app, reviewer.auth, task.id, "submit").expect(200);

    const history = await versionsOf(ctx, annotator.auth, task.id);
    expect(history.map(({ number, event, message }) => ({ number, event, message }))).toEqual([
      { number: 4, event: "approved", message: "" },
      { number: 3, event: "submitted", message: "" },
      { number: 2, event: "sent_back", message: "Names wrong after 12:00" },
      { number: 1, event: "submitted", message: "first pass" },
    ]);
    expect(history[0]?.parentSha256).toBe(history[1]?.sha256);
    expect(history[0]?.stats).toEqual({ segments: 2, verified: 1, flagged: 0, speakers: 1 });
  });

  it("credits the assigned annotator when an admin submits for them", async () => {
    const ctx = testApp();
    const { admin, annotator, task } = await assignedTask(ctx, { status: "in_progress" });

    await act(ctx.app, admin.auth, task.id, "submit").expect(200);
    const [version] = await versionsOf(ctx, admin.auth, task.id);
    expect(version).toMatchObject({
      author: { id: admin.user.id, role: "admin" },
      annotator: { id: annotator.user.id, name: annotator.user.name },
    });
  });

  it("rejects a message longer than 500 characters and commits nothing", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { status: "in_progress" });

    const res = await act(ctx.app, annotator.auth, task.id, "submit", {
      message: "x".repeat(501),
    }).expect(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe("VALIDATION");
    expect(await versionsOf(ctx, annotator.auth, task.id)).toEqual([]);
  });

  it("undoes the send back and the version when the file can't be saved", async () => {
    const ctx = testApp();
    const { reviewer, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "in_progress",
    });
    const real = createObjectStorage(ctx.storageConfig);
    const failing: ObjectStorage = {
      ...real,
      putText: () => Promise.reject(new Error("storage is down")),
    };

    const res = await act(appWith(ctx, { storage: failing }), reviewer.auth, task.id, "send-back");
    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.message).toContain("wasn't sent back");
    const after = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", reviewer.auth)
      .expect(200);
    expect(after.body).toMatchObject({ task: { stage: "verification", status: "in_progress" } });
    expect(await versionsOf(ctx, reviewer.auth, task.id)).toEqual([]);
  });

  it("downloads a version through a signed link named after the task", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { status: "in_progress" });
    await act(ctx.app, annotator.auth, task.id, "submit").expect(200);

    const res = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/versions/1`)
      .set("Authorization", annotator.auth)
      .expect(200);
    const { version, download } = versionResponseSchema.parse(res.body);
    const file = await fetch(download.url);
    expect(file.headers.get("content-disposition")).toBe(
      'attachment; filename="Test_Task-v0001.rsml"',
    );
    expect(sha256(await file.text())).toBe(version.sha256);

    await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}/versions/2`)
      .set("Authorization", annotator.auth)
      .expect(404);
  });

  it("hides the history of a task the caller can't see", async () => {
    const ctx = testApp();
    const { project, admin, annotator, task } = await assignedTask(ctx, {
      status: "in_progress",
    });
    await act(ctx.app, annotator.auth, task.id, "submit").expect(200);
    const outsider = await signedInAccount(ctx, { role: "annotator" });
    await insertMember(ctx.db, {
      projectId: project.id,
      userId: outsider.user.id,
      role: "annotator",
      addedBy: admin.user.id,
    });

    for (const path of ["versions", "versions/1"]) {
      await request(ctx.app)
        .get(`/api/v1/tasks/${task.id}/${path}`)
        .set("Authorization", `Bearer ${outsider.accessToken}`)
        .expect(404);
    }
  });

  it("deletes every version file with the task", async () => {
    const ctx = testApp();
    const { project, admin, annotator, task } = await assignedTask(ctx, {
      status: "in_progress",
    });
    await act(ctx.app, annotator.auth, task.id, "submit").expect(200);
    const storage = createObjectStorage(ctx.storageConfig);
    const key = `projects/${project.id}/transcripts/${task.id}/v0001.rsml`;
    expect(await storage.stat(key)).not.toBeNull();

    await request(ctx.app)
      .delete(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .expect(204);
    expect(await storage.stat(key)).toBeNull();
  });
});

describe("files saved before version history", () => {
  it("are registered as the first versions, once", async () => {
    const ctx = testApp();
    const { project, annotator, task } = await assignedTask(ctx);
    const legacy = [
      "1",
      "00:00:00,000 --> 00:00:01,000",
      "primary=1|verified=1|flagged=1|note=",
      "hello",
      "",
      "# BhashaCheck config",
      "[speakers]",
      "1 = female, te",
      "",
    ].join("\n");
    const storage = createObjectStorage(ctx.storageConfig);
    await storage.putText(
      `projects/${project.id}/transcripts/${task.id}/transcription.rsml`,
      legacy,
      "text/plain; charset=utf-8",
    );
    const record = await ctx.services.tasks.get(task.id);

    expect(await ctx.services.transcripts.registerLegacyFiles(record)).toBe(1);
    expect(await ctx.services.transcripts.registerLegacyFiles(record)).toBe(0);

    const [version] = await versionsOf(ctx, annotator.auth, task.id);
    expect(version).toMatchObject({
      number: 1,
      event: "submitted",
      author: { id: annotator.user.id, role: "annotator" },
      sha256: sha256(legacy),
      stats: { segments: 1, verified: 1, flagged: 1, speakers: 1 },
    });
    expect(await storedText(ctx, project.id, task.id, 1)).toBe(legacy);
  });
});
