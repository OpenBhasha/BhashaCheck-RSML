import {
  accessTokenResponseSchema,
  apiErrorSchema,
  userResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  bearer,
  createAccount,
  refreshCookie,
  signedInAccount,
  signIn,
  TEST_PASSWORD,
} from "../helpers/auth";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function errorCode(body: unknown): string {
  return apiErrorSchema.parse(body).error.code;
}

describe("registration", () => {
  it("creates a pending annotator and never returns the password hash", async () => {
    const res = await request(testApp().app)
      .post("/api/v1/auth/register")
      .send({ name: "Asha", email: "  Asha@Example.COM ", password: TEST_PASSWORD });

    expect(res.status).toBe(201);
    const { user } = userResponseSchema.parse(res.body);
    expect(user).toMatchObject({ email: "asha@example.com", role: "annotator", status: "pending" });
    expect(JSON.stringify(res.body)).not.toContain("password");
  });

  it("rejects a second account with the same email in any letter case", async () => {
    const { app } = testApp();
    const body = { name: "Ravi", email: "ravi@example.com", password: TEST_PASSWORD };
    await request(app).post("/api/v1/auth/register").send(body).expect(201);
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...body, email: "RAVI@example.com" });
    expect(res.status).toBe(409);
    expect(errorCode(res.body)).toBe("CONFLICT");
  });

  it("rejects passwords that are too short or longer than bcrypt's 72-byte limit", async () => {
    const { app } = testApp();
    for (const password of ["short", "é".repeat(37)]) {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({ name: "Mira", email: "mira@example.com", password });
      expect(res.status).toBe(400);
      expect(errorCode(res.body)).toBe("VALIDATION");
    }
  });
});

describe("login", () => {
  it("returns the same 401 for a wrong password and an unknown email", async () => {
    const ctx = testApp();
    const user = await createAccount(ctx);
    const wrongPassword = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: "not the password" });
    const unknownEmail = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: "nobody@example.com", password: TEST_PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it("sets the refresh token as an httpOnly cookie scoped to the auth routes", async () => {
    const ctx = testApp();
    const user = await createAccount(ctx);
    const res = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: TEST_PASSWORD });

    const raw = (res.get("Set-Cookie") ?? []).join("; ");
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("Path=/api/v1/auth");
    expect(raw).toContain("SameSite=Lax");
  });

  it("lets a pending account sign in but reach nothing beyond its own status", async () => {
    const ctx = testApp();
    const { accessToken } = await signedInAccount(ctx, { status: "pending" });

    const me = await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", bearer(accessToken));
    expect(me.status).toBe(200);
    expect(userResponseSchema.parse(me.body).user.status).toBe("pending");

    const preferences = await request(ctx.app)
      .get("/api/v1/me/preferences")
      .set("Authorization", bearer(accessToken));
    expect(preferences.status).toBe(403);
    expect(errorCode(preferences.body)).toBe("FORBIDDEN");
  });

  it("refuses to sign in rejected and deactivated accounts", async () => {
    const ctx = testApp();
    for (const status of ["rejected", "deactivated"] as const) {
      const user = await createAccount(ctx, { status });
      const res = await request(ctx.app)
        .post("/api/v1/auth/login")
        .send({ email: user.email, password: TEST_PASSWORD });
      expect(res.status).toBe(403);
      expect(errorCode(res.body)).toBe("FORBIDDEN");
    }
  });
});

describe("access tokens", () => {
  it("rejects requests without a token, with a malformed token, or with a refresh token", async () => {
    const ctx = testApp();
    const { cookie } = await signedInAccount(ctx);
    const refreshToken = cookie.split("=")[1] ?? "";

    for (const header of [undefined, "Bearer nonsense", bearer(refreshToken)]) {
      const req = request(ctx.app).get("/api/v1/auth/me");
      const res = header ? await req.set("Authorization", header) : await req;
      expect(res.status).toBe(401);
      expect(errorCode(res.body)).toBe("UNAUTHORIZED");
    }
  });

  it("stops working as soon as the account is deactivated", async () => {
    const ctx = testApp();
    const { user, accessToken } = await signedInAccount(ctx);
    const actor = await createAccount(ctx, { role: "super_admin" });
    await ctx.services.users.deactivate(user.id, actor);

    const res = await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", bearer(accessToken));
    expect(res.status).toBe(403);
  });
});

describe("refresh", () => {
  it("rotates the refresh token and issues a working access token", async () => {
    const ctx = testApp();
    const { cookie } = await signedInAccount(ctx);

    const res = await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", cookie);
    expect(res.status).toBe(200);
    const nextCookie = refreshCookie(res);
    expect(nextCookie).toBeDefined();
    expect(nextCookie).not.toBe(cookie);

    const { accessToken } = accessTokenResponseSchema.parse(res.body);
    await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", bearer(accessToken))
      .expect(200);
  });

  it("revokes the whole login when a used refresh token is presented again", async () => {
    const ctx = testApp();
    const { cookie: first } = await signedInAccount(ctx);
    const rotated = await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", first);
    const second = refreshCookie(rotated) ?? "";

    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", first).expect(401);
    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", second).expect(401);
  });

  it("keeps other logins of the same user working after a reuse is detected", async () => {
    const ctx = testApp();
    const { user, cookie: laptop } = await signedInAccount(ctx);
    const { cookie: phone } = await signIn(ctx, user.email);

    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", laptop).expect(200);
    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", laptop).expect(401);
    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", phone).expect(200);
  });

  it("returns 401 without a refresh cookie", async () => {
    const res = await request(testApp().app).post("/api/v1/auth/refresh");
    expect(res.status).toBe(401);
  });

  it("refuses to refresh for a deactivated account", async () => {
    const ctx = testApp();
    const { user, cookie } = await signedInAccount(ctx);
    const actor = await createAccount(ctx, { role: "super_admin" });
    await ctx.services.users.deactivate(user.id, actor);

    const res = await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", cookie);
    expect([401, 403]).toContain(res.status);
  });
});

describe("logout", () => {
  it("revokes the refresh token and clears the cookie", async () => {
    const ctx = testApp();
    const { cookie } = await signedInAccount(ctx);

    const res = await request(ctx.app).post("/api/v1/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(204);
    expect((res.get("Set-Cookie") ?? []).join(";")).toContain("Expires=Thu, 01 Jan 1970");

    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", cookie).expect(401);
  });

  it("succeeds even without a refresh cookie", async () => {
    await request(testApp().app).post("/api/v1/auth/logout").expect(204);
  });
});
