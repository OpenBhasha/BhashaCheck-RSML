import {
  accessTokenResponseSchema,
  apiErrorSchema,
  userResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, refreshCookie, signedInAccount, TEST_PASSWORD } from "../helpers/auth";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();
const NEW_PASSWORD = "a brand new passphrase";

describe("own profile", () => {
  it("renames the signed-in user", async () => {
    const ctx = testApp();
    const { accessToken } = await signedInAccount(ctx);

    const res = await request(ctx.app)
      .patch("/api/v1/me")
      .set("Authorization", bearer(accessToken))
      .send({ name: "  Kavya  " });
    expect(res.status).toBe(200);
    expect(userResponseSchema.parse(res.body).user.name).toBe("Kavya");
  });

  it("refuses a password change when the current password is wrong", async () => {
    const ctx = testApp();
    const { accessToken } = await signedInAccount(ctx);

    const res = await request(ctx.app)
      .patch("/api/v1/me/password")
      .set("Authorization", bearer(accessToken))
      .send({ currentPassword: "wrong password", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(422);
    expect(apiErrorSchema.parse(res.body).error.code).toBe("RULE_VIOLATION");
  });

  it("changes the password, signs out other logins and issues a fresh one", async () => {
    const ctx = testApp();
    const { user, accessToken, cookie: oldCookie } = await signedInAccount(ctx);

    const res = await request(ctx.app)
      .patch("/api/v1/me/password")
      .set("Authorization", bearer(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(accessTokenResponseSchema.parse(res.body).accessToken).toBeTruthy();
    const freshCookie = refreshCookie(res) ?? "";

    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", oldCookie).expect(401);
    await request(ctx.app).post("/api/v1/auth/refresh").set("Cookie", freshCookie).expect(200);

    await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(401);
    await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: NEW_PASSWORD })
      .expect(200);
  });
});
