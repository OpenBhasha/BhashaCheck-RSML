import { revisionsResponseSchema } from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { segmentRevisions, segments } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

describe("segment revisions", () => {
  it("records who changed a segment and what it was before, newest first", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.editSegment(segment.id, { rsml: "first" });
    await editor.delete(`/segments/${segment.id}`).expect(204);

    const res = await editor.get(`/segments/${segment.id}/revisions`).expect(200);
    const { revisions } = revisionsResponseSchema.parse(res.body);
    expect(revisions.map((revision) => revision.action)).toEqual(["delete", "update", "create"]);
    expect(revisions[0]?.previous?.rsml).toBe("first");
    expect(revisions[1]?.previous?.rsml).toBe("");
    expect(revisions[2]?.previous).toBeNull();
    expect(revisions[0]?.editedBy).toEqual({ id: annotator.user.id, name: annotator.user.name });
  });

  it("collapses one person's edits within 60 seconds into a single update", async () => {
    const ctx = testApp();
    const { annotator, admin, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });
    for (const rsml of ["a", "ab", "abc"]) await editor.editSegment(segment.id, { rsml });

    const actions = async () => {
      const res = await editor.get(`/segments/${segment.id}/revisions`).expect(200);
      return revisionsResponseSchema.parse(res.body).revisions.map((revision) => revision.action);
    };
    expect(await actions()).toEqual(["update", "create"]);

    await editorClient(ctx, admin.auth, task.id).editSegment(segment.id, { rsml: "admin fix" });
    expect(await actions()).toEqual(["update", "update", "create"]);

    await editor.editSegment(segment.id, { rsml: "back to me" });
    expect(await actions()).toEqual(["update", "update", "update", "create"]);

    await ctx.db
      .update(segmentRevisions)
      .set({ editedAt: new Date(Date.now() - 120_000) })
      .where(eq(segmentRevisions.segmentId, segment.id));
    await editor.editSegment(segment.id, { rsml: "two minutes later" });
    expect(await actions()).toHaveLength(5);
  });

  it("adds no revision when an edit changes nothing", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.editSegment(segment.id, { startMs: 0, verified: false });

    const res = await editor.get(`/segments/${segment.id}/revisions`).expect(200);
    expect(revisionsResponseSchema.parse(res.body).revisions).toHaveLength(1);
  });

  it("records merges and splits", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const first = await editor.addSegment({ startMs: 0, endMs: 1000 });
    const second = await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.post(`/segments/${first.id}/merge-next`).expect(200);
    await editor.post(`/segments/${first.id}/split`, { atMs: 500 }).expect(200);

    const res = await editor.get("/revisions").expect(200);
    const revisions = revisionsResponseSchema.parse(res.body).revisions;
    const actionsFor = (segmentId: string) =>
      revisions.filter((r) => r.segmentId === segmentId).map((r) => r.action);
    expect(actionsFor(first.id)).toEqual(["split", "merge", "create"]);
    expect(actionsFor(second.id)).toEqual(["delete", "create"]);
    expect(revisions.filter((r) => r.action === "create")).toHaveLength(3);
  });

  it("pages through a task's activity", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await ctx.db.insert(segments).values(
      Array.from({ length: 60 }, (_, i) => ({
        taskId: task.id,
        startMs: i * 1000,
        endMs: i * 1000 + 500,
        updatedBy: annotator.user.id,
      })),
    );
    await editor.post("/segments/verify-all", { verified: true }).expect(200);

    const first = revisionsResponseSchema.parse((await editor.get("/revisions").expect(200)).body);
    expect(first.revisions).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();

    const second = revisionsResponseSchema.parse(
      (await editor.get(`/revisions?cursor=${first.nextCursor}`).expect(200)).body,
    );
    expect(second.revisions).toHaveLength(10);
    expect(second.nextCursor).toBeNull();

    const seen = new Set([...first.revisions, ...second.revisions].map((r) => r.segmentId));
    expect(seen.size).toBe(60);
  });
});
