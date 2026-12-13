import {
  projectResponseSchema,
  projectsResponseSchema,
  taskDetailResponseSchema,
  taskViewerCandidatesResponseSchema,
  taskViewersResponseSchema,
  tasksResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { insertTask } from "../helpers/factories";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

async function setup() {
  const ctx = testApp();
  const team = await assignedTask(ctx);
  const other = await insertTask(ctx.db, {
    projectId: team.project.id,
    createdBy: team.superAdmin.user.id,
  });
  const account = await signedInAccount(ctx, { role: "annotator" });
  const outsider = { ...account, auth: bearer(account.accessToken) };
  const admin = editorClient(ctx, team.admin.auth, team.task.id);
  const get = (path: string, auth: string) =>
    request(ctx.app).get(`/api/v1${path}`).set("Authorization", auth);
  return { ctx, ...team, other, outsider, asAdmin: admin, get };
}

describe("view-only access", () => {
  it("shows an outsider only the task shared with them, without anyone's activity", async () => {
    const { project, task, other, outsider, asAdmin, get } = await setup();
    await get(`/tasks/${task.id}`, outsider.auth).expect(404);

    await asAdmin.post("/viewers", { userId: outsider.user.id }).expect(201);

    const projects = projectsResponseSchema.parse(
      (await get("/projects", outsider.auth).expect(200)).body,
    ).projects;
    expect(projects.map((item) => [item.id, item.access, item.taskCounts.total])).toEqual([
      [project.id, "view", 1],
    ]);
    const single = await get(`/projects/${project.id}`, outsider.auth).expect(200);
    expect(projectResponseSchema.parse(single.body).project.access).toBe("view");

    const listed = await get(`/projects/${project.id}/tasks`, outsider.auth).expect(200);
    expect(tasksResponseSchema.parse(listed.body).tasks.map((item) => item.id)).toEqual([task.id]);

    const detail = taskDetailResponseSchema.parse(
      (await get(`/tasks/${task.id}`, outsider.auth).expect(200)).body,
    );
    expect(detail.project.access).toBe("view");
    expect(detail.canEdit).toBe(false);
    expect(detail.task.progress.activeByPerson).toEqual([]);

    await get(`/tasks/${task.id}/export`, outsider.auth).expect(200);
    await get(`/tasks/${task.id}/versions`, outsider.auth).expect(200);
    await get(`/tasks/${other.id}`, outsider.auth).expect(404);
    await get(`/projects/${project.id}/members`, outsider.auth).expect(403);
  });

  it("refuses every change from a viewer", async () => {
    const { ctx, task, outsider, asAdmin } = await setup();
    await asAdmin.post("/viewers", { userId: outsider.user.id }).expect(201);
    const viewer = editorClient(ctx, outsider.auth, task.id);

    await viewer.post("/speakers", { gender: "female", language: "te" }).expect(403);
    await viewer.post("/segments", { startMs: 0, endMs: 1000 }).expect(403);
    await viewer.patch("/defaults", { defaultDialect: "te-TG" }).expect(403);
    await viewer.post("/start").expect(403);
    await viewer.post("/submit", { message: "done" }).expect(403);
    await viewer.post("/viewers", { userId: outsider.user.id }).expect(403);
    await viewer.get("/viewers").expect(403);
    await viewer.delete("").expect(403);
  });

  it("lets a member view a task that isn't theirs", async () => {
    const { project, annotator, task, other, superAdmin, ctx, get } = await setup();

    await editorClient(ctx, superAdmin.auth, other.id)
      .post("/viewers", { userId: annotator.user.id })
      .expect(201);

    const listed = await get(`/projects/${project.id}/tasks`, annotator.auth).expect(200);
    expect(
      tasksResponseSchema
        .parse(listed.body)
        .tasks.map((item) => item.id)
        .sort(),
    ).toEqual([task.id, other.id].sort());
    const detail = taskDetailResponseSchema.parse(
      (await get(`/tasks/${other.id}`, annotator.auth).expect(200)).body,
    );
    expect(detail.project.access).toBe("view");
    const own = taskDetailResponseSchema.parse(
      (await get(`/tasks/${task.id}`, annotator.auth).expect(200)).body,
    );
    expect(own.project.access).toBe("annotate");
  });

  it("lists who can be added, adds once, and takes access away", async () => {
    const { task, outsider, admin, annotator, reviewer, superAdmin, asAdmin, get } = await setup();
    const candidates = async () =>
      taskViewerCandidatesResponseSchema
        .parse((await asAdmin.get("/viewer-candidates").expect(200)).body)
        .users.map((user) => user.id);

    const offered = await candidates();
    expect(offered).toContain(outsider.user.id);
    for (const person of [admin, annotator, reviewer, superAdmin]) {
      expect(offered).not.toContain(person.user.id);
    }
    await asAdmin.post("/viewers", { userId: admin.user.id }).expect(422);
    await asAdmin.post("/viewers", { userId: superAdmin.user.id }).expect(422);
    await editorClient(testApp(), annotator.auth, task.id)
      .post("/viewers", { userId: reviewer.user.id })
      .expect(403);

    await asAdmin.post("/viewers", { userId: outsider.user.id }).expect(201);
    await asAdmin.post("/viewers", { userId: outsider.user.id }).expect(409);
    expect(await candidates()).not.toContain(outsider.user.id);
    const viewers = taskViewersResponseSchema.parse(
      (await asAdmin.get("/viewers").expect(200)).body,
    ).viewers;
    expect(viewers.map((viewer) => viewer.user.id)).toEqual([outsider.user.id]);

    await asAdmin.delete(`/viewers/${outsider.user.id}`).expect(204);
    await asAdmin.delete(`/viewers/${outsider.user.id}`).expect(404);
    await get(`/tasks/${task.id}`, outsider.auth).expect(404);
  });

  it("ends shared access when a member is removed from the project", async () => {
    const { project, annotator, admin, other, superAdmin, ctx, get } = await setup();
    await editorClient(ctx, superAdmin.auth, other.id)
      .post("/viewers", { userId: annotator.user.id })
      .expect(201);

    await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${annotator.user.id}`)
      .set("Authorization", admin.auth)
      .expect(200);

    await get(`/tasks/${other.id}`, annotator.auth).expect(404);
  });
});
