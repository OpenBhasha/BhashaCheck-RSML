import type { CookieOptions, Request, Response } from "express";
import type { AuthConfig } from "../../config/env";
import type { Session } from "./auth.sessions";

const REFRESH_COOKIE = "bhashacheck_refresh";

function cookieOptions(config: AuthConfig): CookieOptions {
  return { httpOnly: true, secure: config.secureCookies, sameSite: "lax", path: "/api/v1/auth" };
}

export function setRefreshCookie(res: Response, session: Session, config: AuthConfig): void {
  res.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...cookieOptions(config),
    expires: session.refreshExpiresAt,
  });
}

export function clearRefreshCookie(res: Response, config: AuthConfig): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions(config));
}

export function readRefreshCookie(req: Request): string | undefined {
  const cookies: unknown = req.cookies;
  if (typeof cookies !== "object" || cookies === null) return undefined;
  const value: unknown = (cookies as Record<string, unknown>)[REFRESH_COOKIE];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
