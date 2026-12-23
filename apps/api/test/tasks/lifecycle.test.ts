import {
  apiErrorSchema,
  BHASHACHECK_VERSION,
  RSML_VERSION,
  taskResponseSchema,
  tasksResponseSchema,
} from "@bhashacheck/contracts";
import { pino } from "pino";
import { DEFAULT_HESITATIONS } from "@bhashacheck/rsml-format";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { createObjectStorage, type ObjectStorage } from "../../src/lib/storage";
import { createServices } from "../../src/services";
import { signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { insertMember, insertTask } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { type TestApp, testConfig, testMediaConfig, useTestApp } from "../helpers/testApp";
import { uploadTask } from "../helpers/uploads";

const testApp = useTestApp();

function act(ctx: TestApp, auth: string, taskId: string, action: string, body?: object) {
  return request(ctx.app)
    .post(`/api/v1/tasks/${taskId}/${action}`)
    .set("Authorization", auth)
    .send(body);
}

function stateOf(res: request.Response) {
  const { stage, status } = taskResponseSchema.parse(res.body).task;
  return { stage, status };
}

async function readTranscript(ctx: TestApp, projectId: string, taskId: string, version: number) {
  const storage = createObjectStorage(ctx.storageConfig);
  const file = `v${String(version).padStart(4, "0")}.rsml`;
  const key = `projects/${projectId}/transcripts/${taskId}/${file}`;
  return new Response(await storage.openStream(key)).text();
}

describe("assignment", () => {
  it("assigns transcription only to approved annotators of the project", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const task = await insertTask(ctx.db, { projectId: project.id, createdBy: superAdmin.user.id });
    const outsider = await signedInAccount(ctx, { role: "annotator" });

    for (const userId of [outsider.user.id, reviewer.user.id]) {
      expect((await act(ctx, admin.auth, task.id, "assign", { userId })).status).toBe(422);
    }
    const assigned = await act(ctx, admin.auth, task.id, "assign", { userId: annotator.user.id });
    expect(taskResponseSchema.parse(assigned.body).task).toMatchObject({
      stage: "transcription",
      status: "assigned",
      assignee: { id: annotator.user.id },
    });
    const unassigned = await act(ctx, admin.auth, task.id, "assign", { userId: null });
    expect(stateOf(unassigned).status).toBe("unassigned");
  });

  it("assigns verification only to approved reviewers of the project", async () => {
    const ctx = testApp();
    const { admin, annotator, reviewer, task } = await assignedTask(ctx, { reviewerId: null });

    const wrong = await act(ctx, admin.auth, task.id, "assign-reviewer", {
      userId: annotator.user.id,
    });
    expect(wrong.status).toBe(422);
    const res = await act(ctx, admin.auth, task.id, "assign-reviewer", {
      userId: reviewer.user.id,
    });
    expect(taskResponseSchema.parse(res.body).task).toMatchObject({
      stage: "transcription",
      status: "assigned",
      reviewer: { id: reviewer.user.id },
    });
  });

  it("lets the project's admins and super admins annotate and review", async () => {
    const ctx = testApp();
    const { admin, superAdmin, task } = await assignedTask(ctx, { reviewerId: null });

    for (const person of [admin, superAdmin]) {
      const userId = person.user.id;
      for (const action of ["assign", "assign-reviewer"]) {
        const res = await act(ctx, admin.auth, task.id, action, { userId });
        expect(res.status).toBe(200);
      }
    }
  });

  it("lets only project admins assign people", async () => {
    const ctx = testApp();
    const { annotator, reviewer, task } = await assignedTask(ctx);
    expect((await act(ctx, annotator.auth, task.id, "assign", { userId: null })).status).toBe(403);
    expect(
      (await act(ctx, annotator.auth, task.id, "assign-reviewer", { userId: reviewer.user.id }))
        .status,
    ).toBe(403);
  });
});

describe("stages", () => {
  it("moves a task from transcription through verification to completed", async () => {
    const ctx = testApp();
    const { admin, annotator, reviewer, task } = await assignedTask(ctx);

    expect(stateOf(await act(ctx, annotator.auth, task.id, "start"))).toEqual({
      stage: "transcription",
      status: "in_progress",
    });
    expect(stateOf(await act(ctx, annotator.auth, task.id, "submit"))).toEqual({
      stage: "verification",
      status: "assigned",
    });
    expect(stateOf(await act(ctx, reviewer.auth, task.id, "start")).status).toBe("in_progress");
    const approved = await act(ctx, reviewer.auth, task.id, "submit");
    expect(taskResponseSchema.parse(approved.body).task).toMatchObject({
      stage: "verification",
      status: "completed",
    });
    expect(taskResponseSchema.parse(approved.body).task.completedAt).not.toBeNull();

    expect((await act(ctx, reviewer.auth, task.id, "reopen")).status).toBe(403);
    const reopened = await act(ctx, admin.auth, task.id, "reopen");
    expect(taskResponseSchema.parse(reopened.body).task).toMatchObject({
      stage: "verification",
      status: "assigned",
      completedAt: null,
      reviewer: { id: reviewer.user.id },
    });
  });

  it("queues a submitted transcription until a reviewer is assigned", async () => {
    const ctx = testApp();
    const { admin, annotator, reviewer, task } = await assignedTask(ctx, {
      status: "in_progress",
      reviewerId: null,
    });

    expect(stateOf(await act(ctx, annotator.auth, task.id, "submit"))).toEqual({
      stage: "verification",
      status: "unassigned",
    });
    const res = await act(ctx, admin.auth, task.id, "assign-reviewer", {
      userId: reviewer.user.id,
    });
    expect(stateOf(res).status).toBe("assigned");
  });

  it("lets the reviewer send a task back to its annotator", async () => {
    const ctx = testApp();
    const { annotator, reviewer, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "in_progress",
    });

    expect(stateOf(await act(ctx, reviewer.auth, task.id, "send-back"))).toEqual({
      stage: "transcription",
      status: "assigned",
    });
    const segment = await editorClient(ctx, annotator.auth, task.id).addSegment({
      startMs: 0,
      endMs: 1000,
    });
    expect(segment.startMs).toBe(0);
  });

  it("lets only the current stage's worker or an admin move the task", async () => {
    const ctx = testApp();
    const { annotator, reviewer, task } = await assignedTask(ctx, { status: "in_progress" });

    expect((await act(ctx, reviewer.auth, task.id, "submit")).status).toBe(403);
    expect((await act(ctx, annotator.auth, task.id, "submit")).status).toBe(200);
    expect((await act(ctx, annotator.auth, task.id, "start")).status).toBe(403);
    expect((await act(ctx, annotator.auth, task.id, "send-back")).status).toBe(403);
  });

  it("rejects transitions that don't fit the task's stage and status", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const unassigned = await insertTask(ctx.db, refs);
    const completed = await insertTask(ctx.db, refs, {
      stage: "verification",
      status: "completed",
      assigneeId: annotator.user.id,
      reviewerId: reviewer.user.id,
      completedAt: new Date(),
    });

    const submitEarly = await act(ctx, admin.auth, unassigned.id, "submit");
    expect(submitEarly.status).toBe(409);
    expect(apiErrorSchema.parse(submitEarly.body).error.message).toContain("unassigned");
    expect((await act(ctx, admin.auth, unassigned.id, "start")).status).toBe(409);
    expect((await act(ctx, admin.auth, unassigned.id, "reopen")).status).toBe(409);
    expect((await act(ctx, admin.auth, unassigned.id, "send-back")).status).toBe(409);
    expect(
      (await act(ctx, admin.auth, completed.id, "assign", { userId: annotator.user.id })).status,
    ).toBe(409);
    expect(
      (await act(ctx, admin.auth, completed.id, "assign-reviewer", { userId: null })).status,
    ).toBe(409);
  });
});

describe("RSML files", () => {
  it("saves the transcript with the project's full tag sets at each stage's submit", async () => {
    const ctx = testApp();
    const { project, admin, annotator, reviewer, task } = await assignedTask(ctx);
    await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/tag-sets/hesitations/entries`)
      .set("Authorization", admin.auth)
      .send({ value: "mm-hmm" })
      .expect(200);
    const asAnnotator = editorClient(ctx, annotator.auth, task.id);
    await asAnnotator.addSpeaker("te");
    const segment = await asAnnotator.addSegment({ startMs: 1500, endMs: 2750 });
    await asAnnotator.editSegment(segment.id, { rsml: "నమస్కారం", note: "two\nlines" });
    await act(ctx, annotator.auth, task.id, "submit").expect(200);

    const transcription = await readTranscript(ctx, project.id, task.id, 1);
    const head = [
      "1",
      "00:00:01,500 --> 00:00:02,750",
      "primary=1|verified=0|flagged=0|note=two\\nlines",
      "నమస్కారం",
      "",
      "# BhashaCheck config",
      "[versions]",
      `bhashacheck = ${BHASHACHECK_VERSION}`,
      `rsml = ${RSML_VERSION}`,
      "",
      "[settings]",
      "default_code_mixing_language =",
      "",
      "[speakers]",
      "1 = female, te",
      "",
      "[tags]",
      `hesitations = ${[...DEFAULT_HESITATIONS, "@mm-hmm"].join(", ")}`,
    ].join("\n");
    expect(transcription.startsWith(head)).toBe(true);
    expect(transcription).toContain("\n[languages]\n");
    expect(transcription).toContain("\nte = Telugu\n");
    expect(transcription).toContain(
      [
        "",
        "[accents]",
        "",
        "[annotation]",
        `annotator_id = ${annotator.user.id}`,
        `annotator_name = ${annotator.user.name}`,
        "",
        "[version]",
        "number = 1",
        "event = submitted",
        "stage = transcription",
        "",
      ].join("\n"),
    );
    expect(transcription).not.toContain("reviewer_id");

    const asReviewer = editorClient(ctx, reviewer.auth, task.id);
    await asReviewer.editSegment(segment.id, { reviewed: true });
    await act(ctx, reviewer.auth, task.id, "submit").expect(200);
    const verification = await readTranscript(ctx, project.id, task.id, 2);
    expect(verification).toContain("primary=1|verified=0|flagged=0|note=two\\nlines");
    expect(verification).toContain(
      [
        "[annotation]",
        `annotator_id = ${annotator.user.id}`,
        `annotator_name = ${annotator.user.name}`,
        `reviewer_id = ${reviewer.user.id}`,
        `reviewer_name = ${reviewer.user.name}`,
        "",
        "[version]",
        "number = 2",
        "event = approved",
        "stage = verification",
        "",
      ].join("\n"),
    );
    expect(await readTranscript(ctx, project.id, task.id, 1)).toBe(transcription);
  });

  it("writes each segment's own flag and note into its cue", async () => {
    const ctx = testApp();
    const { project, annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker("te");
    const flagged = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.editSegment(flagged.id, { flagged: true, note: "check | this" });
    await act(ctx, annotator.auth, task.id, "submit").expect(200);

    const lines = (await readTranscript(ctx, project.id, task.id, 1)).split("\n");
    expect(lines.filter((line) => line.startsWith("primary="))).toEqual([
      "primary=1|verified=0|flagged=1|note=check | this",
      "primary=1|verified=0|flagged=0|note=",
    ]);
  });

  it("undoes the submit when the file can't be saved", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { status: "in_progress" });
    const real = createObjectStorage(ctx.storageConfig);
    const failing: ObjectStorage = {
      ...real,
      putText: () => Promise.reject(new Error("storage is down")),
    };
    const logger = pino({ level: "silent" });
    const services = createServices({
      db: ctx.db,
      storage: failing,
      logger,
      auth: testConfig.auth,
      storageConfig: ctx.storageConfig,
      media: testMediaConfig,
    });
    const app = createApp({ config: testConfig, db: ctx.db, logger, services });

    const res = await request(app)
      .post(`/api/v1/tasks/${task.id}/submit`)
      .set("Authorization", annotator.auth);
    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.message).toContain("wasn't submitted");
    expect(await ctx.services.tasks.get(task.id)).toMatchObject({
      stage: "transcription",
      status: "in_progress",
    });
  });

  it("deletes a task's transcripts along with its audio", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id);
    const storage = createObjectStorage(ctx.storageConfig);
    const [audioKey, transcriptKey] = await ctx.services.tasks.storageKeysForProject(project.id);
    await storage.putText(transcriptKey ?? "", "placeholder", "text/plain");

    await request(ctx.app)
      .delete(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .expect(204);
    expect(await storage.stat(audioKey ?? "")).toBeNull();
    expect(await storage.stat(transcriptKey ?? "")).toBeNull();
  });
});

describe("task visibility", () => {
  it("shows annotators the tasks they transcribe and reviewers the tasks they review", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const colleague = await signedInAccount(ctx, { role: "annotator" });
    await insertMember(ctx.db, {
      projectId: project.id,
      userId: colleague.user.id,
      role: "annotator",
      addedBy: admin.user.id,
    });
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const mine = await insertTask(ctx.db, refs, {
      status: "assigned",
      assigneeId: annotator.user.id,
      reviewerId: reviewer.user.id,
    });
    const theirs = await insertTask(ctx.db, refs, {
      status: "assigned",
      assigneeId: colleague.user.id,
    });

    const listed = async (auth: string) => {
      const res = await request(ctx.app)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set("Authorization", auth);
      return tasksResponseSchema.parse(res.body).tasks.map((task) => task.id);
    };
    expect(await listed(annotator.auth)).toEqual([mine.id]);
    expect(await listed(reviewer.auth)).toEqual([mine.id]);
    expect(await listed(admin.auth)).toEqual([mine.id, theirs.id]);

    await request(ctx.app)
      .get(`/api/v1/tasks/${theirs.id}`)
      .set("Authorization", annotator.auth)
      .expect(404);
    await request(ctx.app)
      .get(`/api/v1/tasks/${theirs.id}`)
      .set("Authorization", reviewer.auth)
      .expect(404);
  });

  it("filters an admin's task list by stage and status", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    await insertTask(ctx.db, refs);
    const verifying = await insertTask(ctx.db, refs, {
      stage: "verification",
      status: "assigned",
      assigneeId: annotator.user.id,
      reviewerId: reviewer.user.id,
    });

    const res = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks?stage=verification&status=assigned`)
      .set("Authorization", admin.auth);
    expect(tasksResponseSchema.parse(res.body).tasks.map((task) => task.id)).toEqual([
      verifying.id,
    ]);
  });
});

describe("task management", () => {
  it("lets project admins rename a task", async () => {
    const ctx = testApp();
    const { admin, task } = await assignedTask(ctx);
    const renamed = await request(ctx.app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .send({ name: "Episode 4, part 2" });
    expect(taskResponseSchema.parse(renamed.body).task.name).toBe("Episode 4, part 2");
  });
});
