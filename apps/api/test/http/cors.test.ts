import request from "supertest";
import { describe, expect, it } from "vitest";
import { testConfig, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function preflight(origin: string) {
  return request(testApp().app)
    .options("/api/v1/auth/login")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "content-type,authorization");
}

describe("cross-origin access", () => {
  it("allows the web app's origin to send credentials", async () => {
    const res = await preflight(testConfig.webOrigin);
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(testConfig.webOrigin);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("never names another origin as allowed", async () => {
    const res = await preflight("https://evil.example.com");
    expect(res.headers["access-control-allow-origin"]).not.toBe("https://evil.example.com");
  });
});
