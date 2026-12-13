import {
  authResponseSchema,
  passwordResetLinkResponseSchema,
  projectsResponseSchema,
  userResponseSchema,
} from "@bhashacheck/contracts";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { passwordResets } from "../../src/db/schema";
import { bearer, createAccount, refreshCookie, signIn } from "../helpers/auth";
import { insertMember, insertProject, insertTask } from "../helpers/factories";
import { projectWithTeam } from "../helpers/scenario";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();
const NEW_PASSWORD = "a brand new passphrase";

function post(ctx: TestApp, path: string, auth?: string) {
  const req = request(ctx.app).post(`/api/v1${path}`);
  return auth ? req.set("authorization", auth) : req;
}

async function linkFor(ctx: TestApp, userId: string, auth: string): Promise<string> {
  const res = await post(ctx, `/users/${userId}/password-reset`, auth).expect(201);
  return passwordResetLinkResponseSchema.parse(res.body).token;
}

function reset(ctx: TestApp, token: string) {
  return post(ctx, "/auth/password-reset").send({ token, newPassword: NEW_PASSWORD });
}

async function alsoInAnotherProject(ctx: TestApp, userId: string, ownerId: string) {
  const other = await insertProject(ctx.db, ownerId, { name: "Elsewhere" });
  await insertMember(ctx.db, {
    projectId: other.id,
    userId,
    role: "annotator",
    addedBy: ownerId,
  });
}

describe("password reset links", () => {
  it("shows whose link it is and sets only that account's password", async () => {
    const ctx = testApp();
    const { admin, annotator, reviewer } = await projectWithTeam(ctx);
    const token = await linkFor(ctx, annotator.user.id, admin.auth);

    const owner = await post(ctx, "/auth/password-reset/lookup").send({ token }).expect(200);
    expect(owner.body).toEqual({ name: annotator.user.name, email: annotator.user.email });

    const res = await reset(ctx, token).expect(200);
    expect(authResponseSchema.parse(res.body).user.id).toBe(annotator.user.id);
    expect(refreshCookie(res)).toBeDefined();
    await signIn(ctx, annotator.user.email, NEW_PASSWORD);
    await signIn(ctx, reviewer.user.email);
    await post(ctx, "/auth/refresh").set("cookie", annotator.cookie).expect(401);
  });

  it("works once", async () => {
    const ctx = testApp();
    const { superAdmin, annotator } = await projectWithTeam(ctx);
    const token = await linkFor(ctx, annotator.user.id, superAdmin.auth);

    await reset(ctx, token).expect(200);

    await reset(ctx, token).expect(404);
    await post(ctx, "/auth/password-reset/lookup").send({ token }).expect(404);
  });

  it("stops working after an hour or when a newer link is made", async () => {
    const ctx = testApp();
    const { superAdmin, annotator, reviewer } = await projectWithTeam(ctx);
    const older = await linkFor(ctx, annotator.user.id, superAdmin.auth);
    const newer = await linkFor(ctx, annotator.user.id, superAdmin.auth);
    const expired = await linkFor(ctx, reviewer.user.id, superAdmin.auth);
    await ctx.db
      .update(passwordResets)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(passwordResets.userId, reviewer.user.id));

    await reset(ctx, older).expect(404);
    await reset(ctx, expired).expect(404);
    await reset(ctx, newer).expect(200);
  });

  it("doesn't let shared tasks widen or create a project admin's reach", async () => {
    const ctx = testApp();
    const { superAdmin, admin, project, annotator } = await projectWithTeam(ctx);
    const stranger = await createAccount(ctx, { role: "annotator" });
    const mine = await insertTask(ctx.db, {
      projectId: project.id,
      createdBy: superAdmin.user.id,
    });
    const elsewhere = await insertProject(ctx.db, superAdmin.user.id, { name: "Elsewhere" });
    const theirs = await insertTask(ctx.db, {
      projectId: elsewhere.id,
      createdBy: superAdmin.user.id,
    });
    const share = (taskId: string, userId: string) =>
      post(ctx, `/tasks/${taskId}/people`, superAdmin.auth)
        .send({ people: [{ userId, access: "view" }] })
        .expect(201);

    await share(mine.id, stranger.id);
    await post(ctx, `/users/${stranger.id}/password-reset`, admin.auth).expect(404);

    await share(theirs.id, annotator.user.id);
    await post(ctx, `/users/${annotator.user.id}/password-reset`, admin.auth).expect(403);
  });

  it("limits a project admin to people who are only in their projects", async () => {
    const ctx = testApp();
    const { superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const stranger = await createAccount(ctx, { role: "annotator" });
    await alsoInAnotherProject(ctx, reviewer.user.id, superAdmin.user.id);
    const path = (userId: string) => `/users/${userId}/password-reset`;

    await post(ctx, path(annotator.user.id), admin.auth).expect(201);
    await post(ctx, path(reviewer.user.id), admin.auth).expect(403);
    await post(ctx, path(stranger.id), admin.auth).expect(404);
    await post(ctx, path(superAdmin.user.id), admin.auth).expect(403);
    await post(ctx, path(admin.user.id), admin.auth).expect(403);
    await post(ctx, path(reviewer.user.id), annotator.auth).expect(404);
    await post(ctx, path(reviewer.user.id), superAdmin.auth).expect(201);
  });

  it("is refused for a deactivated account", async () => {
    const ctx = testApp();
    const { superAdmin } = await projectWithTeam(ctx);
    const gone = await createAccount(ctx, { status: "deactivated" });

    await post(ctx, `/users/${gone.id}/password-reset`, superAdmin.auth).expect(409);
  });
});

describe("viewing as another user", () => {
  async function viewing(ctx: TestApp, auth: string, userId: string): Promise<string> {
    const res = await post(ctx, `/users/${userId}/view-as`, auth).expect(200);
    expect(refreshCookie(res)).toBeUndefined();
    return bearer(authResponseSchema.parse(res.body).accessToken);
  }

  it("shows the user's own view", async () => {
    const ctx = testApp();
    const { admin, annotator } = await projectWithTeam(ctx);
    const view = await viewing(ctx, admin.auth, annotator.user.id);

    const me = await request(ctx.app).get("/api/v1/auth/me").set("authorization", view);
    const projects = await request(ctx.app).get("/api/v1/projects").set("authorization", view);

    expect(userResponseSchema.parse(me.body).user.id).toBe(annotator.user.id);
    const listed = projectsResponseSchema.parse(projects.body).projects;
    expect(listed.map((project) => project.access)).toEqual(["annotate"]);
  });

  it("refuses every change", async () => {
    const ctx = testApp();
    const { superAdmin, annotator } = await projectWithTeam(ctx);
    const view = await viewing(ctx, superAdmin.auth, annotator.user.id);

    await request(ctx.app)
      .patch("/api/v1/me")
      .set("authorization", view)
      .send({ name: "Changed" })
      .expect(403);
    await request(ctx.app)
      .patch("/api/v1/me/password")
      .set("authorization", view)
      .send({ currentPassword: "x", newPassword: NEW_PASSWORD })
      .expect(403);
    await post(ctx, `/users/${annotator.user.id}/view-as`, view).expect(403);
  });

  it("follows the same limits as reset links", async () => {
    const ctx = testApp();
    const { superAdmin, admin, annotator, reviewer } = await projectWithTeam(ctx);
    const pending = await createAccount(ctx, { status: "pending" });
    await alsoInAnotherProject(ctx, reviewer.user.id, superAdmin.user.id);

    await post(ctx, `/users/${reviewer.user.id}/view-as`, admin.auth).expect(403);
    await post(ctx, `/users/${superAdmin.user.id}/view-as`, admin.auth).expect(403);
    await post(ctx, `/users/${reviewer.user.id}/view-as`, annotator.auth).expect(404);
    await post(ctx, `/users/${pending.id}/view-as`, superAdmin.auth).expect(409);
  });

  it("ends as soon as the viewer loses the right to it", async () => {
    const ctx = testApp();
    const { superAdmin, admin, annotator } = await projectWithTeam(ctx);
    const view = await viewing(ctx, admin.auth, annotator.user.id);

    await alsoInAnotherProject(ctx, annotator.user.id, superAdmin.user.id);

    await request(ctx.app).get("/api/v1/projects").set("authorization", view).expect(401);
  });
});
