import { randomUUID } from "node:crypto";
import {
  apiErrorSchema,
  authResponseSchema,
  userResponseSchema,
  usersResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, createAccount, signedInAccount } from "../helpers/auth";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const ROOT = { name: "Root", email: "root@example.com", password: "seeded super admin pw" };

async function asSuperAdmin(ctx: TestApp) {
  const { accessToken } = await signedInAccount(ctx, { role: "super_admin" });
  return bearer(accessToken);
}

describe("user administration", () => {
  it("is invisible to anyone but the super admin", async () => {
    const ctx = testApp();
    for (const role of ["admin", "annotator"] as const) {
      const { accessToken } = await signedInAccount(ctx, { role });
      const res = await request(ctx.app)
        .get("/api/v1/users")
        .set("Authorization", bearer(accessToken));
      expect(res.status).toBe(404);
    }
  });

  it("lists accounts filtered by status", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const pending = await createAccount(ctx, { status: "pending" });

    const res = await request(ctx.app)
      .get("/api/v1/users?status=pending")
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    const { users } = usersResponseSchema.parse(res.body);
    expect(users.map((user) => user.id)).toContain(pending.id);
    expect(users.every((user) => user.status === "pending")).toBe(true);
  });

  it("approves a pending account with the chosen role, unlocking the app for it", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const { user, accessToken } = await signedInAccount(ctx, { status: "pending" });

    const res = await request(ctx.app)
      .post(`/api/v1/users/${user.id}/approve`)
      .set("Authorization", auth)
      .send({ role: "admin" });
    expect(res.status).toBe(200);
    expect(userResponseSchema.parse(res.body).user).toMatchObject({
      status: "approved",
      role: "admin",
    });
    expect(userResponseSchema.parse(res.body).user.approvedAt).not.toBeNull();

    await request(ctx.app)
      .get("/api/v1/me/preferences")
      .set("Authorization", bearer(accessToken))
      .expect(200);
  });

  it("refuses transitions that do not apply to the account's current status", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const approved = await createAccount(ctx, { status: "approved" });

    for (const action of ["approve", "reject", "reactivate"]) {
      const res = await request(ctx.app)
        .post(`/api/v1/users/${approved.id}/${action}`)
        .set("Authorization", auth)
        .send({ role: "annotator" });
      expect(res.status).toBe(409);
    }
  });

  it("rejects, deactivates and reactivates accounts", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const pending = await createAccount(ctx, { status: "pending" });
    const approved = await createAccount(ctx, { status: "approved" });

    const rejected = await request(ctx.app)
      .post(`/api/v1/users/${pending.id}/reject`)
      .set("Authorization", auth);
    expect(userResponseSchema.parse(rejected.body).user.status).toBe("rejected");

    const deactivated = await request(ctx.app)
      .post(`/api/v1/users/${approved.id}/deactivate`)
      .set("Authorization", auth);
    expect(userResponseSchema.parse(deactivated.body).user.status).toBe("deactivated");

    const reactivated = await request(ctx.app)
      .post(`/api/v1/users/${approved.id}/reactivate`)
      .set("Authorization", auth);
    expect(userResponseSchema.parse(reactivated.body).user.status).toBe("approved");
  });

  it("changes an account's role", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const annotator = await createAccount(ctx, { role: "annotator" });

    const res = await request(ctx.app)
      .patch(`/api/v1/users/${annotator.id}`)
      .set("Authorization", auth)
      .send({ role: "admin" });
    expect(userResponseSchema.parse(res.body).user.role).toBe("admin");
  });

  it("lets a super admin grant super admin access, at approval or later", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);
    const pending = await createAccount(ctx, { status: "pending" });
    const annotator = await createAccount(ctx);

    const approved = await request(ctx.app)
      .post(`/api/v1/users/${pending.id}/approve`)
      .set("Authorization", auth)
      .send({ role: "super_admin" });
    const promoted = await request(ctx.app)
      .patch(`/api/v1/users/${annotator.id}`)
      .set("Authorization", auth)
      .send({ role: "super_admin" });

    for (const res of [approved, promoted]) {
      expect(userResponseSchema.parse(res.body).user).toMatchObject({
        role: "super_admin",
        isRoot: false,
      });
    }
  });

  it("lets only the root super admin demote or deactivate a super admin", async () => {
    const ctx = testApp();
    await ctx.services.users.seedSuperAdmin(ROOT);
    const root = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: ROOT.email, password: ROOT.password });
    const rootAuth = bearer(authResponseSchema.parse(root.body).accessToken);
    const auth = await asSuperAdmin(ctx);
    const other = await createAccount(ctx, { role: "super_admin" });

    const demote = (as: string) =>
      request(ctx.app)
        .patch(`/api/v1/users/${other.id}`)
        .set("Authorization", as)
        .send({ role: "admin" });
    const deactivate = (as: string) =>
      request(ctx.app).post(`/api/v1/users/${other.id}/deactivate`).set("Authorization", as);

    expect((await demote(auth)).status).toBe(403);
    expect((await deactivate(auth)).status).toBe(403);
    expect((await deactivate(rootAuth)).status).toBe(200);
    expect((await demote(rootAuth)).status).toBe(200);
  });

  it("never lets anyone change the root super admin or their own access", async () => {
    const ctx = testApp();
    await ctx.services.users.seedSuperAdmin(ROOT);
    const login = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: ROOT.email, password: ROOT.password });
    const { user: root, accessToken } = authResponseSchema.parse(login.body);
    const me = await signedInAccount(ctx, { role: "super_admin" });

    for (const [auth, userId] of [
      [bearer(accessToken), root.id],
      [bearer(me.accessToken), root.id],
      [bearer(me.accessToken), me.user.id],
    ] as const) {
      const res = await request(ctx.app)
        .post(`/api/v1/users/${userId}/deactivate`)
        .set("Authorization", auth);
      expect(res.status).toBe(409);
    }
  });

  it("returns 404 for an unknown account and 400 for a malformed id", async () => {
    const ctx = testApp();
    const auth = await asSuperAdmin(ctx);

    const unknown = await request(ctx.app)
      .post(`/api/v1/users/${randomUUID()}/reject`)
      .set("Authorization", auth);
    expect(unknown.status).toBe(404);

    const malformed = await request(ctx.app)
      .post("/api/v1/users/not-a-uuid/reject")
      .set("Authorization", auth);
    expect(malformed.status).toBe(400);
    expect(apiErrorSchema.parse(malformed.body).error.code).toBe("VALIDATION");
  });
});
