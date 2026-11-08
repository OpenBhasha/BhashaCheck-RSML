import { apiErrorSchema, taskResponseSchema, tasksResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createObjectStorage } from "../../src/lib/storage";
import { bearer, signedInAccount } from "../helpers/auth";
import { insertMember, insertTask } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { type TestApp, useTestApp } from "../helpers/testApp";
import { uploadTask } from "../helpers/uploads";

const testApp = useTestApp();

async function act(ctx: TestApp, auth: string, taskId: string, action: string, body?: object) {
  return request(ctx.app)
    .post(`/api/v1/tasks/${taskId}/${action}`)
    .set("Authorization", auth)
    .send(body);
}

function statusOf(res: request.Response): string {
  return taskResponseSchema.parse(res.body).task.status;
}

describe("task assignment", () => {
  it("assigns tasks only to approved annotators who are members of the project", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const task = await insertTask(ctx.db, { projectId: project.id, createdBy: superAdmin.user.id });
    const outsider = await signedInAccount(ctx, { role: "annotator" });

    expect(
      (await act(ctx, admin.auth, task.id, "assign", { userId: outsider.user.id })).status,
    ).toBe(422);
    expect((await act(ctx, admin.auth, task.id, "assign", { userId: admin.user.id })).status).toBe(
      422,
    );

    const assigned = await act(ctx, admin.auth, task.id, "assign", { userId: annotator.user.id });
    expect(assigned.status).toBe(200);
    expect(taskResponseSchema.parse(assigned.body).task).toMatchObject({
      status: "assigned",
      assignee: { id: annotator.user.id },
    });

    const unassigned = await act(ctx, admin.auth, task.id, "assign", { userId: null });
    expect(statusOf(unassigned)).toBe("unassigned");
  });

  it("lets only project admins assign", async () => {
    const ctx = testApp();
    const { project, superAdmin, annotator } = await projectWithTeam(ctx);
    const task = await insertTask(
      ctx.db,
      { projectId: project.id, createdBy: superAdmin.user.id },
      {
        status: "assigned",
        assigneeId: annotator.user.id,
      },
    );
    const res = await act(ctx, annotator.auth, task.id, "assign", { userId: null });
    expect(res.status).toBe(403);
  });
});

describe("task lifecycle", () => {
  it("lets the assignee start and submit, and a project admin reopen", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const task = await insertTask(
      ctx.db,
      { projectId: project.id, createdBy: superAdmin.user.id },
      {
        status: "assigned",
        assigneeId: annotator.user.id,
      },
    );

    expect(statusOf(await act(ctx, annotator.auth, task.id, "start"))).toBe("in_progress");
    const submitted = await act(ctx, annotator.auth, task.id, "submit");
    expect(statusOf(submitted)).toBe("completed");
    expect(taskResponseSchema.parse(submitted.body).task.completedAt).not.toBeNull();

    expect((await act(ctx, annotator.auth, task.id, "reopen")).status).toBe(403);
    const reopened = await act(ctx, admin.auth, task.id, "reopen");
    expect(taskResponseSchema.parse(reopened.body).task).toMatchObject({
      status: "assigned",
      completedAt: null,
      assignee: { id: annotator.user.id },
    });
  });

  it("rejects transitions that don't fit the task's current status", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const unassigned = await insertTask(ctx.db, refs);
    const completed = await insertTask(ctx.db, refs, {
      status: "completed",
      assigneeId: annotator.user.id,
      completedAt: new Date(),
    });

    const submitEarly = await act(ctx, admin.auth, unassigned.id, "submit");
    expect(submitEarly.status).toBe(409);
    expect(apiErrorSchema.parse(submitEarly.body).error.message).toContain("unassigned");

    expect((await act(ctx, admin.auth, unassigned.id, "start")).status).toBe(409);
    expect((await act(ctx, admin.auth, unassigned.id, "reopen")).status).toBe(409);
    expect(
      (await act(ctx, admin.auth, completed.id, "assign", { userId: annotator.user.id })).status,
    ).toBe(409);
  });
});

describe("task visibility", () => {
  it("shows annotators only the tasks assigned to them", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const colleague = await signedInAccount(ctx, { role: "annotator" });
    await insertMember(ctx.db, project.id, colleague.user.id, admin.user.id);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const mine = await insertTask(ctx.db, refs, {
      status: "assigned",
      assigneeId: annotator.user.id,
    });
    const theirs = await insertTask(ctx.db, refs, {
      status: "assigned",
      assigneeId: colleague.user.id,
    });

    const list = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set("Authorization", annotator.auth);
    expect(tasksResponseSchema.parse(list.body).tasks.map((task) => task.id)).toEqual([mine.id]);

    await request(ctx.app)
      .get(`/api/v1/tasks/${theirs.id}`)
      .set("Authorization", annotator.auth)
      .expect(404);
    await request(ctx.app)
      .get(`/api/v1/tasks/${mine.id}`)
      .set("Authorization", bearer(annotator.accessToken))
      .expect(200);
  });

  it("filters an admin's task list by status", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    await insertTask(ctx.db, refs);
    const assigned = await insertTask(ctx.db, refs, {
      status: "assigned",
      assigneeId: annotator.user.id,
    });

    const res = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tasks?status=assigned`)
      .set("Authorization", admin.auth);
    expect(tasksResponseSchema.parse(res.body).tasks.map((task) => task.id)).toEqual([assigned.id]);
  });
});

describe("task management", () => {
  it("lets project admins rename and delete tasks, removing the audio", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id);
    const [key] = await ctx.services.tasks.storageKeysForProject(project.id);

    const renamed = await request(ctx.app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .send({ name: "Episode 4, part 2" });
    expect(taskResponseSchema.parse(renamed.body).task.name).toBe("Episode 4, part 2");

    await request(ctx.app)
      .delete(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .expect(204);
    await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", admin.auth)
      .expect(404);
    expect(await createObjectStorage(ctx.storageConfig).stat(key ?? "")).toBeNull();
  });
});
