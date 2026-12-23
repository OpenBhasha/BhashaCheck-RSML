import request from "supertest";
import { describe, expect, it } from "vitest";
import { createAccount, TEST_PASSWORD } from "../helpers/auth";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const SEED = { name: "Root", email: "root@example.com", password: "seeded super admin pw" };

describe("super admin seeding", () => {
  it("creates an approved super admin who can sign in", async () => {
    const ctx = testApp();
    expect(await ctx.services.users.hasSuperAdmin()).toBe(false);

    expect(await ctx.services.users.seedSuperAdmin(SEED)).toBe("created");
    expect(await ctx.services.users.hasSuperAdmin()).toBe(true);

    await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: SEED.email, password: SEED.password })
      .expect(200);
  });

  it("does nothing on later boots and never overwrites the password", async () => {
    const ctx = testApp();
    const seed = { ...SEED, email: "owner@example.com" };
    await ctx.services.users.seedSuperAdmin(seed);

    expect(
      await ctx.services.users.seedSuperAdmin({ ...seed, password: "a different password" }),
    ).toBe("unchanged");
    await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: seed.email, password: seed.password })
      .expect(200);
  });

  it("makes only the first seeded super admin the root", async () => {
    const ctx = testApp();
    await ctx.services.users.seedSuperAdmin(SEED);
    await ctx.services.users.seedSuperAdmin({ ...SEED, email: "second@example.com" });

    const admins = await ctx.services.users.list({ role: "super_admin" });
    expect(admins.filter((user) => user.isRoot).map((user) => user.email)).toEqual([SEED.email]);
  });

  it("promotes an existing account that uses the seed email", async () => {
    const ctx = testApp();
    const existing = await createAccount(ctx, { email: "boss@example.com", status: "pending" });

    expect(await ctx.services.users.seedSuperAdmin({ ...SEED, email: "BOSS@example.com" })).toBe(
      "promoted",
    );
    expect(await ctx.services.users.findById(existing.id)).toMatchObject({
      role: "super_admin",
      status: "approved",
    });

    await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ email: existing.email, password: TEST_PASSWORD })
      .expect(200);
  });
});
