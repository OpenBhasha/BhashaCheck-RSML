import {
  membersResponseSchema,
  apiErrorSchema,
  projectResponseSchema,
  projectsResponseSchema,
  updateMemberResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createObjectStorage } from "../../src/lib/storage";
import { bearer, signedInAccount } from "../helpers/auth";
import { insertMember, insertProject, insertTask } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { useTestApp } from "../helpers/testApp";
import { uploadTask } from "../helpers/uploads";

const testApp = useTestApp();

describe("projects", () => {
  it("lets only the super admin create projects", async () => {
    const ctx = testApp();
    const superAdmin = await signedInAccount(ctx, { role: "super_admin" });
    const created = await request(ctx.app)
      .post("/api/v1/projects")
      .set("Authorization", bearer(superAdmin.accessToken))
      .send({ name: "  Hindi podcasts ", description: "Season one" });
    expect(created.status).toBe(201);
    expect(projectResponseSchema.parse(created.body).project).toMatchObject({
      name: "Hindi podcasts",
      access: "manage",
      taskCounts: {
        total: 0,
        unassigned: 0,
        assigned: 0,
        inProgress: 0,
        inVerification: 0,
        completed: 0,
      },
    });

    for (const role of ["admin", "annotator"] as const) {
      const { accessToken } = await signedInAccount(ctx, { role });
      const res = await request(ctx.app)
        .post("/api/v1/projects")
        .set("Authorization", bearer(accessToken))
        .send({ name: "Not allowed" });
      expect(res.status).toBe(404);
    }
  });

  it("shows each person only the projects they belong to", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const other = await insertProject(ctx.db, superAdmin.user.id, { name: "Other project" });

    const list = async (auth: string) => {
      const res = await request(ctx.app).get("/api/v1/projects").set("Authorization", auth);
      return projectsResponseSchema.parse(res.body).projects.map((item) => item.id);
    };
    expect(await list(admin.auth)).toEqual([project.id]);
    expect(await list(annotator.auth)).toEqual([project.id]);
    expect(await list(superAdmin.auth)).toEqual(expect.arrayContaining([project.id, other.id]));

    const hidden = await request(ctx.app)
      .get(`/api/v1/projects/${other.id}`)
      .set("Authorization", admin.auth);
    expect(hidden.status).toBe(404);
  });

  it("counts only the tasks an annotator or reviewer works on", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    await insertTask(ctx.db, refs, { status: "assigned", assigneeId: annotator.user.id });
    await insertTask(ctx.db, refs);
    await insertTask(ctx.db, refs, {
      stage: "verification",
      status: "assigned",
      assigneeId: annotator.user.id,
      reviewerId: reviewer.user.id,
    });

    const view = async (auth: string) => {
      const res = await request(ctx.app)
        .get(`/api/v1/projects/${project.id}`)
        .set("Authorization", auth);
      return projectResponseSchema.parse(res.body).project;
    };
    expect(await view(annotator.auth)).toMatchObject({
      access: "annotate",
      taskCounts: { total: 2, assigned: 1, inVerification: 1 },
    });
    expect(await view(reviewer.auth)).toMatchObject({
      access: "review",
      taskCounts: { total: 1, inVerification: 1 },
    });
    expect((await view(admin.auth)).taskCounts).toMatchObject({
      total: 3,
      assigned: 1,
      unassigned: 1,
      inVerification: 1,
    });
  });

  it("lets project admins set the code-mixing language but not rename the project", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);

    const language = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}`)
      .set("Authorization", admin.auth)
      .send({ defaultCodeMixLanguage: "en" });
    expect(language.status).toBe(200);
    expect(projectResponseSchema.parse(language.body).project.defaultCodeMixLanguage).toBe("en");

    const rename = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}`)
      .set("Authorization", admin.auth)
      .send({ name: "Renamed" });
    expect(rename.status).toBe(403);
    expect(apiErrorSchema.parse(rename.body).error.code).toBe("FORBIDDEN");
  });

  it("keeps project administration away from annotators", async () => {
    const ctx = testApp();
    const { project, annotator } = await projectWithTeam(ctx);
    for (const path of ["members", "member-candidates?role=annotator"]) {
      const res = await request(ctx.app)
        .get(`/api/v1/projects/${project.id}/${path}`)
        .set("Authorization", annotator.auth);
      expect(res.status).toBe(403);
    }
    const update = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}`)
      .set("Authorization", annotator.auth)
      .send({ defaultCodeMixLanguage: "hi" });
    expect(update.status).toBe(403);
  });

  it("deletes a project together with its tasks and their audio", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin } = await projectWithTeam(ctx);
    const task = await uploadTask(ctx, admin.auth, project.id);
    const storage = createObjectStorage(ctx.storageConfig);
    const [key] = await ctx.services.tasks.storageKeysForProject(project.id);
    expect(key).toBeDefined();

    const removed = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}`)
      .set("Authorization", superAdmin.auth);
    expect(removed.status).toBe(204);

    await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", superAdmin.auth)
      .expect(404);
    expect(await storage.stat(key ?? "")).toBeNull();
  });

  it("lets only the super admin delete a project", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}`)
      .set("Authorization", admin.auth);
    expect(res.status).toBe(404);
  });
});

describe("project members", () => {
  it("lets the super admin add admins and annotators", async () => {
    const ctx = testApp();
    const { project, superAdmin } = await projectWithTeam(ctx);
    for (const role of ["admin", "annotator"] as const) {
      const { user } = await signedInAccount(ctx, { role });
      const res = await request(ctx.app)
        .post(`/api/v1/projects/${project.id}/members`)
        .set("Authorization", superAdmin.auth)
        .send({ members: [{ userId: user.id, roles: [role] }] });
      expect(res.status).toBe(201);
    }
  });

  it("lets project admins add annotators but not other admins", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const newcomer = await signedInAccount(ctx, { role: "annotator" });
    const otherAdmin = await signedInAccount(ctx, { role: "admin" });

    const candidates = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/member-candidates?role=annotator`)
      .set("Authorization", admin.auth);
    expect(candidates.status).toBe(200);
    expect(JSON.stringify(candidates.body)).toContain(newcomer.user.id);

    await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/members`)
      .set("Authorization", admin.auth)
      .send({ members: [{ userId: newcomer.user.id, roles: ["reviewer"] }] })
      .expect(201);

    const addAdmin = await request(ctx.app)
      .post(`/api/v1/projects/${project.id}/members`)
      .set("Authorization", admin.auth)
      .send({ members: [{ userId: otherAdmin.user.id, roles: ["admin"] }] });
    expect(addAdmin.status).toBe(403);

    const adminCandidates = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/member-candidates?role=admin`)
      .set("Authorization", admin.auth);
    expect(adminCandidates.status).toBe(403);
  });

  it("refuses pending accounts, super admins and people who are already members", async () => {
    const ctx = testApp();
    const { project, superAdmin, annotator } = await projectWithTeam(ctx);
    const pending = await signedInAccount(ctx, { role: "annotator", status: "pending" });

    const add = (userId: string) =>
      request(ctx.app)
        .post(`/api/v1/projects/${project.id}/members`)
        .set("Authorization", superAdmin.auth)
        .send({ members: [{ userId, roles: ["annotator"] }] });

    expect((await add(pending.user.id)).status).toBe(422);
    expect((await add(superAdmin.user.id)).status).toBe(422);
    expect((await add(annotator.user.id)).status).toBe(409);
  });

  it("adds annotator accounts as annotators or reviewers, and admin accounts only as admins", async () => {
    const ctx = testApp();
    const { project, superAdmin } = await projectWithTeam(ctx);
    const annotatorAccount = await signedInAccount(ctx, { role: "annotator" });
    const adminAccount = await signedInAccount(ctx, { role: "admin" });
    const add = (userId: string, role: string) =>
      request(ctx.app)
        .post(`/api/v1/projects/${project.id}/members`)
        .set("Authorization", superAdmin.auth)
        .send({ members: [{ userId, roles: [role] }] });

    expect((await add(annotatorAccount.user.id, "admin")).status).toBe(422);
    expect((await add(adminAccount.user.id, "reviewer")).status).toBe(422);
    const added = await add(annotatorAccount.user.id, "reviewer");
    expect(membersResponseSchema.parse(added.body).members[0]?.roles).toEqual(["reviewer"]);
  });

  it("unassigns an annotator's unfinished tasks when they leave, keeping completed ones", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const mine = { assigneeId: annotator.user.id };
    const assigned = await insertTask(ctx.db, refs, { ...mine, status: "assigned" });
    const started = await insertTask(ctx.db, refs, { ...mine, status: "in_progress" });
    const done = await insertTask(ctx.db, refs, {
      ...mine,
      stage: "verification",
      status: "completed",
      reviewerId: reviewer.user.id,
      completedAt: new Date(),
    });

    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${annotator.user.id}`)
      .set("Authorization", admin.auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ unassignedTasks: 2 });

    for (const task of [assigned, started]) {
      const record = await ctx.services.tasks.findAccessible(task.id, superAdmin.user);
      expect(record?.task).toMatchObject({ status: "unassigned", assigneeId: null });
    }
    const kept = await ctx.services.tasks.findAccessible(done.id, superAdmin.user);
    expect(kept?.task).toMatchObject({ status: "completed", assigneeId: annotator.user.id });

    await request(ctx.app)
      .get(`/api/v1/projects/${project.id}`)
      .set("Authorization", annotator.auth)
      .expect(404);
  });

  it("returns a reviewer's unfinished reviews to the queue when they leave", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const refs = { projectId: project.id, createdBy: superAdmin.user.id };
    const people = { assigneeId: annotator.user.id, reviewerId: reviewer.user.id };
    const reviewing = await insertTask(ctx.db, refs, {
      ...people,
      stage: "verification",
      status: "in_progress",
    });
    const upcoming = await insertTask(ctx.db, refs, { ...people, status: "assigned" });

    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${reviewer.user.id}`)
      .set("Authorization", admin.auth);
    expect(res.body).toEqual({ unassignedTasks: 1 });

    const released = await ctx.services.tasks.get(reviewing.id);
    expect(released).toMatchObject({
      stage: "verification",
      status: "unassigned",
      reviewerId: null,
    });
    const later = await ctx.services.tasks.get(upcoming.id);
    expect(later).toMatchObject({ status: "assigned", reviewerId: null });
  });

  it("lists members with their roles", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const res = await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/members`)
      .set("Authorization", admin.auth);
    expect(res.status).toBe(200);
    const ids = (res.body as { members: { user: { id: string } }[] }).members.map((m) => m.user.id);
    expect(ids).toEqual(
      expect.arrayContaining([superAdmin.user.id, admin.user.id, annotator.user.id]),
    );
  });

  it("refuses to remove a super admin", async () => {
    const ctx = testApp();
    const { project, superAdmin } = await projectWithTeam(ctx);
    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${superAdmin.user.id}`)
      .set("Authorization", superAdmin.auth);
    expect(res.status).toBe(422);
  });

  it("unassigns the tasks of a removed admin", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin } = await projectWithTeam(ctx);
    const task = await insertTask(
      ctx.db,
      { projectId: project.id, createdBy: superAdmin.user.id },
      { status: "assigned", assigneeId: admin.user.id },
    );

    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${admin.user.id}`)
      .set("Authorization", superAdmin.auth);

    expect(res.body).toEqual({ unassignedTasks: 1 });
    expect(await ctx.services.tasks.get(task.id)).toMatchObject({ assigneeId: null });
  });

  it("lets a project admin remove only annotators", async () => {
    const ctx = testApp();
    const { project, superAdmin, admin } = await projectWithTeam(ctx);
    const secondAdmin = await signedInAccount(ctx, { role: "admin" });
    await insertMember(ctx.db, {
      projectId: project.id,
      userId: secondAdmin.user.id,
      role: "admin",
      addedBy: superAdmin.user.id,
    });

    const res = await request(ctx.app)
      .delete(`/api/v1/projects/${project.id}/members/${secondAdmin.user.id}`)
      .set("Authorization", admin.auth);
    expect(res.status).toBe(403);
  });
});

describe("members with both roles", () => {
  it("lets one person annotate and review the same task", async () => {
    const ctx = testApp();
    const { project, admin, annotator } = await projectWithTeam(ctx);
    const changed = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}/members/${annotator.user.id}`)
      .set("Authorization", admin.auth)
      .send({ roles: ["reviewer", "annotator"] });
    expect(changed.status).toBe(200);
    expect(updateMemberResponseSchema.parse(changed.body)).toMatchObject({
      member: { roles: ["annotator", "reviewer"] },
      unassignedTasks: 0,
    });

    const task = await insertTask(ctx.db, { projectId: project.id, createdBy: admin.user.id });
    const act = (path: string, auth: string, body: object = {}) =>
      request(ctx.app)
        .post(`/api/v1/tasks/${task.id}/${path}`)
        .set("Authorization", auth)
        .send(body);
    await act("assign", admin.auth, { userId: annotator.user.id }).expect(200);
    await act("assign-reviewer", admin.auth, { userId: annotator.user.id }).expect(200);
    await act("start", annotator.auth).expect(200);
    await act("submit", annotator.auth).expect(200);
    await act("start", annotator.auth).expect(200);
    await act("submit", annotator.auth).expect(200);
  });

  it("releases the unfinished work of a dropped role", async () => {
    const ctx = testApp();
    const { project, admin, annotator } = await projectWithTeam(ctx);
    const task = await insertTask(ctx.db, { projectId: project.id, createdBy: admin.user.id });
    await request(ctx.app)
      .post(`/api/v1/tasks/${task.id}/assign`)
      .set("Authorization", admin.auth)
      .send({ userId: annotator.user.id })
      .expect(200);

    const changed = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}/members/${annotator.user.id}`)
      .set("Authorization", admin.auth)
      .send({ roles: ["reviewer"] });
    expect(updateMemberResponseSchema.parse(changed.body).unassignedTasks).toBe(1);
  });

  it("refuses admin roles for annotator accounts and changes by non-admins", async () => {
    const ctx = testApp();
    const { project, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const patch = (auth: string, userId: string, roles: string[]) =>
      request(ctx.app)
        .patch(`/api/v1/projects/${project.id}/members/${userId}`)
        .set("Authorization", auth)
        .send({ roles });

    expect((await patch(admin.auth, annotator.user.id, ["admin"])).status).toBe(403);
    expect((await patch(admin.auth, annotator.user.id, [])).status).toBe(400);
    expect((await patch(reviewer.auth, annotator.user.id, ["reviewer"])).status).toBe(403);
  });
});
