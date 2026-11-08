import { authResponseSchema, type UserRole, type UserStatus } from "@bhashacheck/contracts";
import request, { type Response } from "supertest";
import { expect } from "vitest";
import { insertUser } from "./factories";
import type { TestApp } from "./testApp";

export const TEST_PASSWORD = "correct horse battery";
export const REFRESH_COOKIE_NAME = "bhashacheck_refresh";

export function bearer(accessToken: string): string {
  return `Bearer ${accessToken}`;
}

export function refreshCookie(res: Response): string | undefined {
  const cookies: string[] = res.get("Set-Cookie") ?? [];
  const cookie = cookies.find((value) => value.startsWith(`${REFRESH_COOKIE_NAME}=`));
  return cookie?.split(";")[0];
}

export async function createAccount(
  ctx: TestApp,
  overrides: { role?: UserRole; status?: UserStatus; email?: string; name?: string } = {},
) {
  const passwordHash = await ctx.services.passwords.hash(TEST_PASSWORD);
  return insertUser(ctx.db, { status: "approved", ...overrides, passwordHash });
}

export async function signIn(ctx: TestApp, email: string, password = TEST_PASSWORD) {
  const res = await request(ctx.app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  const cookie = refreshCookie(res);
  if (!cookie) throw new Error("Login did not set a refresh cookie");
  return { accessToken: authResponseSchema.parse(res.body).accessToken, cookie };
}

export async function signedInAccount(
  ctx: TestApp,
  overrides: { role?: UserRole; status?: UserStatus } = {},
) {
  const user = await createAccount(ctx, overrides);
  return { user, ...(await signIn(ctx, user.email)) };
}
