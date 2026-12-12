import { versionsResponseSchema } from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { tasks } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp, type TestApp } from "../helpers/testApp";

const testApp = useTestApp();

async function versions(ctx: TestApp, auth: string, taskId: string) {
  const res = await request(ctx.app)
    .get(`/api/v1/tasks/${taskId}/versions`)
    .set("Authorization", auth)
    .expect(200);
  return versionsResponseSchema.parse(res.body).versions.toReversed();
}

describe("edit session versions", () => {
  it("saves one version for a run of edits when history is opened", async () => {
    const ctx = testApp();
    const { task, annotator } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.addSegment({ startMs: 1000, endMs: 2000 });

    const list = await versions(ctx, annotator.auth, task.id);
    expect(list).toMatchObject([
      { number: 1, event: "edited", author: { id: annotator.user.id, role: "annotator" } },
    ]);
    expect(list[0]?.stats.segments).toBe(2);
    expect(await versions(ctx, annotator.auth, task.id)).toHaveLength(1);
  });

  it("closes a person's session when someone else starts editing", async () => {
    const ctx = testApp();
    const { task, admin, annotator } = await assignedTask(ctx);
    await editorClient(ctx, annotator.auth, task.id).addSegment({ startMs: 0, endMs: 1000 });
    await editorClient(ctx, admin.auth, task.id).addSegment({ startMs: 1000, endMs: 2000 });

    const list = await versions(ctx, admin.auth, task.id);
    expect(list.map((version) => [version.author.role, version.stats.segments])).toEqual([
      ["annotator", 1],
      ["admin", 2],
    ]);
  });

  it("closes a session after five idle minutes, including speaker edits", async () => {
    const ctx = testApp();
    const { task, annotator } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker("te");
    await ctx.db
      .update(tasks)
      .set({ pendingEditAt: new Date(Date.now() - 6 * 60_000) })
      .where(eq(tasks.id, task.id));
    await editor.addSegment({ startMs: 0, endMs: 1000 });

    const list = await versions(ctx, annotator.auth, task.id);
    expect(list.map((version) => version.stats.segments)).toEqual([0, 1]);
  });

  it("keeps an admin's edits as their own version before a submit", async () => {
    const ctx = testApp();
    const { task, admin, annotator } = await assignedTask(ctx);
    await editorClient(ctx, annotator.auth, task.id).addSegment({ startMs: 0, endMs: 1000 });
    await editorClient(ctx, admin.auth, task.id).addSegment({ startMs: 1000, endMs: 2000 });
    await request(ctx.app)
      .post(`/api/v1/tasks/${task.id}/submit`)
      .set("Authorization", annotator.auth)
      .expect(200);

    const list = await versions(ctx, admin.auth, task.id);
    expect(list.map((version) => version.event)).toEqual(["edited", "edited", "submitted"]);
  });
});
