import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { apiErrorSchema, BHASHACHECK_VERSION, RSML_VERSION } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers/testApp";

const testApp = useTestApp();

describe("meta routes", () => {
  it("reports health when the database answers", async () => {
    const res = await request(testApp().app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("reports the BhashaCheck and RSML versions", async () => {
    const res = await request(testApp().app).get("/api/v1/meta");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      bhashacheckVersion: BHASHACHECK_VERSION,
      rsmlVersion: RSML_VERSION,
    });
  });

  it("names the rsml version the web editor has installed", () => {
    const webRequire = createRequire(path.resolve(import.meta.dirname, "../../web/package.json"));
    const installed = path.join(path.dirname(webRequire.resolve("rsml")), "package.json");
    const { version } = JSON.parse(readFileSync(installed, "utf8")) as { version: string };
    expect(version).toBe(RSML_VERSION);
  });

  it("answers unknown routes with the error envelope", async () => {
    const res = await request(testApp().app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe("NOT_FOUND");
  });

  it("rejects malformed JSON as a validation error", async () => {
    const res = await request(testApp().app)
      .post("/api/v1/meta")
      .set("content-type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe("VALIDATION");
  });

  it("tags every response with a request id", async () => {
    const res = await request(testApp().app).get("/api/v1/health");
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
