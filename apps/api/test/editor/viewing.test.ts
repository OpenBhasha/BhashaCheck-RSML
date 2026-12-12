import { authResponseSchema, taskDetailResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer } from "../helpers/auth";
import { assignedTask } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

describe("the editor while viewing as its annotator", () => {
  it("is read only", async () => {
    const ctx = testApp();
    const team = await assignedTask(ctx);
    const view = await request(ctx.app)
      .post(`/api/v1/users/${team.annotator.user.id}/view-as`)
      .set("authorization", team.admin.auth)
      .expect(200);

    const res = await request(ctx.app)
      .get(`/api/v1/tasks/${team.task.id}`)
      .set("authorization", bearer(authResponseSchema.parse(view.body).accessToken))
      .expect(200);

    expect(taskDetailResponseSchema.parse(res.body).canEdit).toBe(false);
  });
});
