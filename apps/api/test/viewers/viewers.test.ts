import {
  membersResponseSchema,
  projectResponseSchema,
  projectsResponseSchema,
  taskDetailResponseSchema,
  taskPeopleResponseSchema,
  taskViewerCandidatesResponseSchema,
  taskViewersResponseSchema,
  tasksResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, signedInAccount } from "../helpers/auth";
import { taskViewers } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { insertMember, insertTask } from "../helpers/factories";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function post(ctx: TestApp, path: string, auth: string) {
  return request(ctx.app).post(`/api/v1${path}`).set("Authorization", auth);
}

function view(userId: string) {
  return { people: [{ userId, access: "view" }] };
}

function edit(userId: string, ...roles: ("annotator" | "reviewer")[]) {
  return { userId, access: "edit", roles };
}

async function setup() {
  const ctx = testApp();
  const team = await assignedTask(ctx);
  const other = await insertTask(ctx.db, {
    projectId: team.project.id,
    createdBy: team.superAdmin.user.id,
  });
  const account = await signedInAccount(ctx, { role: "annotator" });
  const outsider = { ...account, auth: bearer(account.accessToken) };
  const account2 = await signedInAccount(ctx, { role: "annotator" });
  const colleague = { ...account2, auth: bearer(account2.accessToken) };
  await insertMember(ctx.db, {
    projectId: team.project.id,
    userId: colleague.user.id,
    role: "annotator",
    addedBy: team.superAdmin.user.id,
  });
  const sharedEarlier = () =>
    ctx.db
      .insert(taskViewers)
      .values({ taskId: team.task.id, userId: outsider.user.id, addedBy: team.admin.user.id });
  const admin = editorClient(ctx, team.admin.auth, team.task.id);
  const get = (path: string, auth: string) =>
    request(ctx.app).get(`/api/v1${path}`).set("Authorization", auth);
  return { ctx, ...team, other, outsider, colleague, sharedEarlier, asAdmin: admin, get };
}

describe("view-only access", () => {
  it("shows an outsider only the task shared with them, without anyone's activity", async () => {
    const { project, task, other, outsider, sharedEarlier, get } = await setup();
    await get(`/tasks/${task.id}`, outsider.auth).expect(404);

    await sharedEarlier();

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
    const { ctx, task, outsider, sharedEarlier } = await setup();
    await sharedEarlier();
    const viewer = editorClient(ctx, outsider.auth, task.id);

    await viewer.post("/speakers", { gender: "female", language: "te" }).expect(403);
    await viewer.post("/segments", { startMs: 0, endMs: 1000 }).expect(403);
    await viewer.patch("/defaults", { defaultDialect: "te-TG" }).expect(403);
    await viewer.post("/start").expect(403);
    await viewer.post("/submit", { message: "done" }).expect(403);
    await viewer.post("/people", view(outsider.user.id)).expect(403);
    await viewer.get("/viewers").expect(403);
    await viewer.delete("").expect(403);
  });

  it("lets a member view a task that isn't theirs", async () => {
    const { project, annotator, task, other, superAdmin, ctx, get } = await setup();

    await editorClient(ctx, superAdmin.auth, other.id)
      .post("/people", view(annotator.user.id))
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
    const { task, outsider, colleague, admin, annotator, reviewer, superAdmin, asAdmin, get } =
      await setup();
    const candidates = async () =>
      taskViewerCandidatesResponseSchema
        .parse((await asAdmin.get("/viewer-candidates").expect(200)).body)
        .users.map((user) => user.id);

    const offered = await candidates();
    for (const person of [annotator, reviewer, colleague]) {
      expect(offered).toContain(person.user.id);
    }
    for (const person of [admin, superAdmin, outsider]) {
      expect(offered).not.toContain(person.user.id);
    }
    await asAdmin.post("/people", view(admin.user.id)).expect(422);
    await asAdmin.post("/people", view(superAdmin.user.id)).expect(422);
    await asAdmin.post("/people", view(outsider.user.id)).expect(422);
    await editorClient(testApp(), annotator.auth, task.id)
      .post("/people", view(reviewer.user.id))
      .expect(403);

    await asAdmin.post("/people", view(colleague.user.id)).expect(201);
    await asAdmin.post("/people", view(colleague.user.id)).expect(201);
    const viewers = taskViewersResponseSchema.parse(
      (await asAdmin.get("/viewers").expect(200)).body,
    ).viewers;
    expect(viewers.map((viewer) => viewer.user.id)).toEqual([colleague.user.id]);
    const shared = await get(`/tasks/${task.id}`, colleague.auth).expect(200);
    expect(taskDetailResponseSchema.parse(shared.body).canEdit).toBe(false);

    await asAdmin.delete(`/viewers/${colleague.user.id}`).expect(204);
    await asAdmin.delete(`/viewers/${colleague.user.id}`).expect(404);
    await get(`/tasks/${task.id}`, colleague.auth).expect(404);
  });

  it("ends shared access when a member is removed from the project", async () => {
    const { project, annotator, admin, other, superAdmin, ctx, get } = await setup();
    await editorClient(ctx, superAdmin.auth, other.id)
      .post("/people", view(annotator.user.id))
      .expect(201);

    await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${annotator.user.id}`)
      .set("Authorization", admin.auth)
      .expect(200);

    await get(`/tasks/${other.id}`, annotator.auth).expect(404);
  });

  it("adds several people at once, with one annotator and one reviewer", async () => {
    const { project, task, outsider, colleague, reviewer, admin, asAdmin, get } = await setup();

    const added = await asAdmin
      .post("/people", {
        people: [
          edit(outsider.user.id, "annotator"),
          edit(reviewer.user.id, "reviewer"),
          { userId: colleague.user.id, access: "view" },
        ],
      })
      .expect(201);
    const body = taskPeopleResponseSchema.parse(added.body);
    expect(body.task.assignee?.id).toBe(outsider.user.id);
    expect(body.task.reviewer?.id).toBe(reviewer.user.id);
    expect(body.viewers.map((viewer) => viewer.user.id)).toEqual([colleague.user.id]);

    const members = membersResponseSchema.parse(
      (await get(`/projects/${project.id}/members`, admin.auth).expect(200)).body,
    ).members;
    expect(members.find((member) => member.user.id === outsider.user.id)?.roles).toEqual([
      "annotator",
    ]);
    const own = await get(`/tasks/${task.id}`, outsider.auth).expect(200);
    expect(taskDetailResponseSchema.parse(own.body).canEdit).toBe(true);
  });

  it("changes nothing when one person in the list can't be added", async () => {
    const { task, outsider, ctx, asAdmin, get, admin } = await setup();
    const adminAccount = await signedInAccount(ctx, { role: "admin" });

    await asAdmin
      .post("/people", {
        people: [edit(outsider.user.id, "annotator"), edit(adminAccount.user.id, "reviewer")],
      })
      .expect(422);
    await asAdmin
      .post("/people", {
        people: [edit(outsider.user.id, "annotator"), edit(adminAccount.user.id, "annotator")],
      })
      .expect(400);

    const detail = taskDetailResponseSchema.parse(
      (await get(`/tasks/${task.id}`, admin.auth).expect(200)).body,
    );
    expect(detail.task.assignee?.id).not.toBe(outsider.user.id);
    await get(`/tasks/${task.id}`, outsider.auth).expect(404);
  });

  it("shows a view-only project member every task, and lets them change none", async () => {
    const { project, task, other, outsider, admin, ctx, get } = await setup();
    const second = await signedInAccount(ctx, { role: "admin" });

    const added = await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/members`)
      .set("Authorization", admin.auth)
      .send({
        members: [
          { userId: outsider.user.id, roles: ["viewer"] },
          { userId: second.user.id, roles: ["viewer"] },
        ],
      })
      .expect(201);
    expect(membersResponseSchema.parse(added.body).members).toHaveLength(2);

    const projects = projectsResponseSchema.parse(
      (await get("/projects", outsider.auth).expect(200)).body,
    ).projects;
    expect(projects.map((item) => [item.access, item.taskCounts.total])).toEqual([["view", 2]]);
    const listed = await get(`/projects/${project.id}/tasks`, outsider.auth).expect(200);
    expect(
      tasksResponseSchema
        .parse(listed.body)
        .tasks.map((item) => item.id)
        .sort(),
    ).toEqual([task.id, other.id].sort());
    await editorClient(ctx, outsider.auth, task.id)
      .post("/speakers", { gender: "female", language: "te" })
      .expect(403);
    await post(ctx, `/users/${outsider.user.id}/password-reset`, admin.auth).expect(404);
  });
});
