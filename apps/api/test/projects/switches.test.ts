import { projectResponseSchema, taskDetailResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { assignedTask } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const ALL_ON = {
  rsmlEnabled: true,
  annotatorFilters: true,
  annotatorSorting: true,
  annotatorTaskNav: true,
};

describe("project switches", () => {
  it("are all on for a new project and reach the editor once changed", async () => {
    const ctx = testApp();
    const { project, admin, annotator, task } = await assignedTask(ctx);
    const url = `/api/v1/projects/${project.id}`;

    const before = await request(ctx.app).get(url).set("Authorization", annotator.auth);
    expect(projectResponseSchema.parse(before.body).project).toMatchObject(ALL_ON);

    const patched = await request(ctx.app)
      .patch(url)
      .set("Authorization", admin.auth)
      .send({ rsmlEnabled: false, annotatorTaskNav: false })
      .expect(200);
    const changed = { ...ALL_ON, rsmlEnabled: false, annotatorTaskNav: false };
    expect(projectResponseSchema.parse(patched.body).project).toMatchObject(changed);

    const detail = await request(ctx.app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", annotator.auth)
      .expect(200);
    expect(taskDetailResponseSchema.parse(detail.body).project).toMatchObject(changed);
  });

  it("can't be changed by an annotator", async () => {
    const ctx = testApp();
    const { project, annotator } = await assignedTask(ctx);
    await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}`)
      .set("Authorization", annotator.auth)
      .send({ rsmlEnabled: false })
      .expect(403);
  });
});
