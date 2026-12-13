import {
  projectResponseSchema,
  taskDefaultsResponseSchema,
  taskDetailResponseSchema,
} from "@bhashacheck/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../helpers/testApp";
import { assignedTask, editorClient } from "../helpers/editor";

const testApp = useTestApp();

async function setup() {
  const ctx = testApp();
  const team = await assignedTask(ctx);
  const annotator = editorClient(ctx, team.annotator.auth, team.task.id);
  return { ctx, ...team, editor: annotator };
}

const NONE = { defaultDialect: null, defaultAccent: null, defaultDomain: null };

describe("tag defaults", () => {
  it("lets the person working on a task set and clear its defaults", async () => {
    const { editor } = await setup();

    const saved = await editor
      .patch("/defaults", { defaultDialect: "te-TG", defaultDomain: "health" })
      .expect(200);
    expect(taskDefaultsResponseSchema.parse(saved.body).defaults).toEqual({
      ...NONE,
      defaultDialect: "te-TG",
      defaultDomain: "health",
    });

    await editor.patch("/defaults", { defaultDomain: null }).expect(200);
    const detail = taskDetailResponseSchema.parse((await editor.get("").expect(200)).body);
    expect(detail.defaults).toEqual({ ...NONE, defaultDialect: "te-TG" });
  });

  it("refuses someone who can't edit the task, and a code with spaces", async () => {
    const { ctx, reviewer, task, editor } = await setup();

    await editorClient(ctx, reviewer.auth, task.id)
      .patch("/defaults", { defaultDialect: "te-TG" })
      .expect(403);
    await editor.patch("/defaults", { defaultDialect: "two words" }).expect(400);
  });

  it("writes the task's value, or else the project's, into the RSML file", async () => {
    const { ctx, admin, project, editor } = await setup();
    const updated = await request(ctx.app)
      .patch(`/api/v1/projects/${project.id}`)
      .set("Authorization", admin.auth)
      .send({ defaultAccent: "in-south", defaultDomain: "law" })
      .expect(200);
    expect(projectResponseSchema.parse(updated.body).project.defaultAccent).toBe("in-south");
    await editor.patch("/defaults", { defaultDomain: "health" }).expect(200);

    const file = await editor.get("/export").expect(200);

    expect(file.text).toContain("default_accent = in-south\ndefault_domain = health\n");
    expect(file.text).not.toContain("default_dialect");
  });

  it("reads the defaults of an imported file into the task", async () => {
    const { editor } = await setup();
    const text = [
      "1",
      "00:00:00,000 --> 00:00:01,000",
      "hello",
      "",
      "# BhashaCheck config",
      "[settings]",
      "default_dialect = te-TG",
      "",
    ].join("\n");

    await editor.post("/transcript-import", { text, replaceExisting: true }).expect(200);

    const detail = taskDetailResponseSchema.parse((await editor.get("").expect(200)).body);
    expect(detail.defaults).toEqual({ ...NONE, defaultDialect: "te-TG" });
  });
});
