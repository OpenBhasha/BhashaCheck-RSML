import { DEFAULT_PREFERENCES, type Preferences, preferencesSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, signedInAccount } from "./helpers/auth";
import { useTestApp } from "./helpers/testApp";

const testApp = useTestApp();

const CUSTOM: Preferences = {
  zoom: 120,
  speed: 1.25,
  fontSize: 18,
  renderMode: "verbatim",
  hideDisfluencies: false,
};

describe("preferences", () => {
  it("returns the defaults before anything is saved", async () => {
    const ctx = testApp();
    const { accessToken } = await signedInAccount(ctx);
    const res = await request(ctx.app)
      .get("/api/v1/me/preferences")
      .set("Authorization", bearer(accessToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT_PREFERENCES);
  });

  it("saves and returns a user's preferences without touching anyone else's", async () => {
    const ctx = testApp();
    const { accessToken: mine } = await signedInAccount(ctx);
    const { accessToken: theirs } = await signedInAccount(ctx);

    const saved = await request(ctx.app)
      .put("/api/v1/me/preferences")
      .set("Authorization", bearer(mine))
      .send(CUSTOM);
    expect(saved.status).toBe(200);
    expect(preferencesSchema.parse(saved.body)).toEqual(CUSTOM);

    const reread = await request(ctx.app)
      .get("/api/v1/me/preferences")
      .set("Authorization", bearer(mine));
    expect(reread.body).toEqual(CUSTOM);

    const other = await request(ctx.app)
      .get("/api/v1/me/preferences")
      .set("Authorization", bearer(theirs));
    expect(other.body).toEqual(DEFAULT_PREFERENCES);
  });

  it("rejects values outside the editor's ranges", async () => {
    const ctx = testApp();
    const { accessToken } = await signedInAccount(ctx);
    for (const invalid of [{ speed: 0.6 }, { zoom: 5 }, { fontSize: 30 }]) {
      const res = await request(ctx.app)
        .put("/api/v1/me/preferences")
        .set("Authorization", bearer(accessToken))
        .send({ ...CUSTOM, ...invalid });
      expect(res.status).toBe(400);
    }
  });
});
