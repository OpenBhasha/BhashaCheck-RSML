import {
  accessTokenResponseSchema,
  authResponseSchema,
  apiErrorSchema,
  type ErrorCode,
} from "@bhashacheck/contracts";
import { closeView, viewedUserId } from "../viewing";
import type { z } from "zod";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiClient = {
  request: <T>(
    method: HttpMethod,
    path: string,
    options: { body?: unknown; schema: z.ZodType<T> },
  ) => Promise<T>;
  send: (method: HttpMethod, path: string, body?: unknown) => Promise<void>;
  text: (path: string) => Promise<string>;
  refreshAccessToken: () => Promise<boolean>;
  setAccessToken: (token: string | null) => void;
};

const REFRESH_LOCK = "bhashacheck-auth-refresh";

async function toApiError(res: Response): Promise<ApiError> {
  const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success)
    return new ApiError(res.status, "INTERNAL", res.statusText || "Request failed");
  const { code, message, details } = parsed.data.error;
  return new ApiError(res.status, code, message, details);
}

export function createApiClient(baseUrl: string): ApiClient {
  const apiRoot = `${baseUrl.replace(/\/$/, "")}/api/v1`;
  let accessToken: string | null = null;
  let inflightRefresh: Promise<boolean> | null = null;

  async function exchangeForViewToken(adminToken: string, userId: string): Promise<boolean> {
    const res = await fetch(`${apiRoot}/users/${userId}/view-as`, {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      credentials: "include",
    });
    if (!res.ok) {
      accessToken = null;
      closeView();
      return false;
    }
    accessToken = authResponseSchema.parse(await res.json()).accessToken;
    return true;
  }

  async function exchangeRefreshCookie(): Promise<boolean> {
    const res = await fetch(`${apiRoot}/auth/refresh`, { method: "POST", credentials: "include" });
    if (!res.ok) {
      accessToken = null;
      return false;
    }
    const own = accessTokenResponseSchema.parse(await res.json()).accessToken;
    const viewing = viewedUserId();
    if (viewing) return exchangeForViewToken(own, viewing);
    accessToken = own;
    return true;
  }

  function refreshAccessToken(): Promise<boolean> {
    inflightRefresh ??= navigator.locks.request(REFRESH_LOCK, exchangeRefreshCookie).finally(() => {
      inflightRefresh = null;
    });
    return inflightRefresh;
  }

  async function call(
    method: HttpMethod,
    path: string,
    body: unknown,
    allowRefresh: boolean,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;

    const res = await fetch(`${apiRoot}${path}`, {
      method,
      headers,
      credentials: "include",
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 401 && allowRefresh && !path.startsWith("/auth/")) {
      if (await refreshAccessToken()) return call(method, path, body, false);
    }
    if (!res.ok) throw await toApiError(res);
    return res;
  }

  return {
    request: async (method, path, { body, schema }) => {
      const res = await call(method, path, body, true);
      return schema.parse(await res.json());
    },
    send: async (method, path, body) => {
      await call(method, path, body, true);
    },
    text: async (path) => (await call("GET", path, undefined, true)).text(),
    refreshAccessToken,
    setAccessToken: (token) => {
      accessToken = token;
    },
  };
}
