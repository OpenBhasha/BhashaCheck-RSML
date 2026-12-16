import {
  apiErrorSchema,
  mergeSegmentResponseSchema,
  splitSegmentResponseSchema,
  verifyAllResponseSchema,
} from "@bhashacheck/contracts";
import { describe, expect, it } from "vitest";
import { bearer, signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { insertMember, insertTask } from "../helpers/factories";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

describe("adding and editing segments", () => {
  it("defaults a new segment to speaker 1 once it exists", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);

    expect((await editor.addSegment({ startMs: 0, endMs: 1000 })).speakerId).toBeNull();
    await editor.addSpeaker();
    const second = await editor.addSpeaker();
    expect((await editor.addSegment({ startMs: 1000, endMs: 2000 })).speakerId).toBe(1);
    expect(
      (await editor.addSegment({ startMs: 2000, endMs: 3000, speakerId: second.id })).speakerId,
    ).toBe(second.id);
    expect(
      (await editor.addSegment({ startMs: 3000, endMs: 4000, speakerId: null })).speakerId,
    ).toBeNull();
  });

  it("clamps times to the audio and keeps every segment at least 20 ms long", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx, { audioDurationMs: 60_000 });
    const editor = editorClient(ctx, annotator.auth, task.id);

    const clamped = await editor.addSegment({ startMs: 59_000, endMs: 90_000 });
    expect(clamped).toMatchObject({ startMs: 59_000, endMs: 60_000 });
    await editor.post("/segments", { startMs: 59_990, endMs: 70_000 }).expect(422);

    await editor.patch(`/segments/${clamped.id}`, { endMs: 59_019 }).expect(422);
    expect((await editor.editSegment(clamped.id, { endMs: 59_020 })).endMs).toBe(59_020);
    expect((await editor.editSegment(clamped.id, { startMs: 0, endMs: 61_000 })).endMs).toBe(
      60_000,
    );
  });

  it("changes only the fields sent", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });

    await editor.editSegment(segment.id, { rsml: "నమస్కారం", note: "check the name" });
    const flagged = await editor.editSegment(segment.id, { flagged: true });
    expect(flagged).toMatchObject({
      startMs: 0,
      endMs: 1000,
      rsml: "నమస్కారం",
      note: "check the name",
      flagged: true,
      verified: false,
    });
  });

  it("keeps a flag and its note on the one segment they were set on", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const first = await editor.addSegment({ startMs: 0, endMs: 1000 });
    const second = await editor.addSegment({ startMs: 1000, endMs: 2000 });

    await editor.editSegment(first.id, { flagged: true, note: "unclear name" });

    const flags = (await editor.detail()).segments.map(({ id, flagged, note }) => ({
      id,
      flagged,
      note,
    }));
    expect(flags).toEqual([
      { id: first.id, flagged: true, note: "unclear name" },
      { id: second.id, flagged: false, note: "" },
    ]);
  });

  it("rejects a speaker that isn't part of the task", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });

    await editor.post("/segments", { startMs: 0, endMs: 1000, speakerId: 5 }).expect(422);
    await editor.patch(`/segments/${segment.id}`, { speakerId: 5 }).expect(422);
  });

  it("returns segments in start order with the editor aggregate", async () => {
    const ctx = testApp();
    const { project, annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const later = await editor.addSegment({ startMs: 5000, endMs: 6000 });
    const earlier = await editor.addSegment({ startMs: 1000, endMs: 2000 });

    const detail = await editor.detail();
    expect(detail.segments.map((segment) => segment.id)).toEqual([earlier.id, later.id]);
    expect(detail.project).toMatchObject({
      id: project.id,
      access: "annotate",
      defaultCodeMixLanguage: null,
      tagOverrides: {},
    });
  });

  it("deletes a segment", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });

    await editor.delete(`/segments/${segment.id}`).expect(204);
    await editor.delete(`/segments/${segment.id}`).expect(404);
    expect((await editor.detail()).segments).toEqual([]);
  });
});

describe("merge and split", () => {
  it("merges a segment with the next one using Lite's rules", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const second = await editor.addSpeaker();
    const first = await editor.addSegment({ startMs: 0, endMs: 1000, speakerId: null });
    await editor.editSegment(first.id, { rsml: " hello ", verified: true, note: "a" });
    const next = await editor.addSegment({ startMs: 1000, endMs: 2500, speakerId: second.id });
    await editor.editSegment(next.id, { rsml: "world", flagged: true, note: " b " });

    const res = await editor.post(`/segments/${first.id}/merge-next`).expect(200);
    const merged = mergeSegmentResponseSchema.parse(res.body);
    expect(merged.removedId).toBe(next.id);
    expect(merged.segment).toMatchObject({
      id: first.id,
      startMs: 0,
      endMs: 2500,
      rsml: "hello world",
      speakerId: second.id,
      verified: false,
      flagged: true,
      note: "a / b",
    });
    expect((await editor.detail()).segments.map((segment) => segment.id)).toEqual([first.id]);
  });

  it("refuses to merge the last segment", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const only = await editor.addSegment({ startMs: 0, endMs: 1000 });

    await editor.post(`/segments/${only.id}/merge-next`).expect(422);
  });

  it("splits more than 20 ms inside a segment, keeping the text on the first half", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker();
    const segment = await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.editSegment(segment.id, { rsml: "the whole line", verified: true });

    await editor.post(`/segments/${segment.id}/split`, { atMs: 1020 }).expect(422);
    await editor.post(`/segments/${segment.id}/split`, { atMs: 1980 }).expect(422);

    const res = await editor.post(`/segments/${segment.id}/split`, { atMs: 1400 }).expect(200);
    const { updated, created } = splitSegmentResponseSchema.parse(res.body);
    expect(updated).toMatchObject({
      id: segment.id,
      startMs: 1000,
      endMs: 1400,
      rsml: "the whole line",
      verified: false,
    });
    expect(created).toMatchObject({
      startMs: 1400,
      endMs: 2000,
      rsml: "",
      speakerId: 1,
      verified: false,
      flagged: false,
    });
  });
});

describe("flags across merge and split", () => {
  it("keeps a split segment's flag and note on the first half only", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const segment = await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.editSegment(segment.id, { flagged: true, note: "noisy" });

    const res = await editor.post(`/segments/${segment.id}/split`, { atMs: 1500 }).expect(200);
    const { updated, created } = splitSegmentResponseSchema.parse(res.body);
    expect(updated).toMatchObject({ flagged: true, note: "noisy" });
    expect(created).toMatchObject({ flagged: false, note: "" });
  });
});

describe("verify all", () => {
  it("sets every segment's verified flag and reports how many changed", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const first = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.addSegment({ startMs: 2000, endMs: 3000 });
    await editor.editSegment(first.id, { verified: true });

    const verify = async (verified: boolean) =>
      verifyAllResponseSchema.parse(
        (await editor.post("/segments/verify-all", { verified }).expect(200)).body,
      ).updated;

    expect(await verify(true)).toBe(2);
    expect(await verify(true)).toBe(0);
    expect((await editor.detail()).segments.every((segment) => segment.verified)).toBe(true);
    expect(await verify(false)).toBe(3);
  });
});

describe("who can edit, and when", () => {
  it("starts an assigned task on the assignee's first edit", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);

    await editor.addSegment({ startMs: 0, endMs: 1000 });
    expect((await editor.detail()).task.status).toBe("in_progress");
  });

  it("lets project admins edit without starting the task for the annotator", async () => {
    const ctx = testApp();
    const { admin, superAdmin, task } = await assignedTask(ctx);

    await editorClient(ctx, admin.auth, task.id).addSegment({ startMs: 0, endMs: 1000 });
    const asSuperAdmin = editorClient(ctx, superAdmin.auth, task.id);
    await asSuperAdmin.addSpeaker();
    expect((await asSuperAdmin.detail()).task.status).toBe("assigned");
  });

  it("hands editing from the annotator to the reviewer when transcription is submitted", async () => {
    const ctx = testApp();
    const { annotator, reviewer, task } = await assignedTask(ctx);
    const asAnnotator = editorClient(ctx, annotator.auth, task.id);
    const segment = await asAnnotator.addSegment({ startMs: 0, endMs: 1000 });
    await asAnnotator.post("/submit").expect(200);

    const blocked = await asAnnotator.patch(`/segments/${segment.id}`, { rsml: "late" });
    expect(blocked.status).toBe(403);
    expect((await asAnnotator.detail()).canEdit).toBe(false);

    const asReviewer = editorClient(ctx, reviewer.auth, task.id);
    expect((await asReviewer.detail()).canEdit).toBe(true);
    expect((await asReviewer.editSegment(segment.id, { rsml: "checked" })).rsml).toBe("checked");
    expect((await asReviewer.detail()).task.status).toBe("in_progress");
  });

  it("makes a completed task read-only until it's reopened", async () => {
    const ctx = testApp();
    const { reviewer, admin, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "in_progress",
    });
    const editor = editorClient(ctx, reviewer.auth, task.id);
    const segment = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.editSegment(segment.id, { reviewed: true });
    await editor.post("/submit").expect(200);

    const blocked = await editor.patch(`/segments/${segment.id}`, { rsml: "late" });
    expect(blocked.status).toBe(409);
    expect(apiErrorSchema.parse(blocked.body).error.code).toBe("CONFLICT");
    expect((await editor.detail()).canEdit).toBe(false);
    await editor.post("/segments", { startMs: 0, endMs: 1000 }).expect(409);
    await editor.post("/speakers", { gender: "male", language: null }).expect(409);
    await editorClient(ctx, admin.auth, task.id)
      .post("/segments/verify-all", { verified: true })
      .expect(409);

    await editorClient(ctx, admin.auth, task.id).post("/reopen").expect(200);
    expect((await editor.editSegment(segment.id, { rsml: "late" })).rsml).toBe("late");
  });

  it("returns 404 for a task assigned to someone else", async () => {
    const ctx = testApp();
    const { project, admin, annotator, task } = await assignedTask(ctx);
    const colleague = await signedInAccount(ctx, { role: "annotator" });
    await insertMember(ctx.db, {
      projectId: project.id,
      userId: colleague.user.id,
      role: "annotator",
      addedBy: admin.user.id,
    });
    const segment = await editorClient(ctx, annotator.auth, task.id).addSegment({
      startMs: 0,
      endMs: 1000,
    });
    const intruder = editorClient(ctx, bearer(colleague.accessToken), task.id);

    await intruder.get().expect(404);
    await intruder.post("/segments", { startMs: 0, endMs: 1000 }).expect(404);
    await intruder.patch(`/segments/${segment.id}`, { rsml: "x" }).expect(404);
    await intruder.post("/speakers", { gender: "male", language: null }).expect(404);
    await intruder.get("/revisions").expect(404);
  });

  it("returns 404 for a segment from another task", async () => {
    const ctx = testApp();
    const { annotator, task, project, superAdmin } = await assignedTask(ctx);
    const other = await insertTask(
      ctx.db,
      { projectId: project.id, createdBy: superAdmin.user.id },
      { status: "assigned", assigneeId: annotator.user.id },
    );
    const segment = await editorClient(ctx, annotator.auth, other.id).addSegment({
      startMs: 0,
      endMs: 1000,
    });

    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.patch(`/segments/${segment.id}`, { rsml: "x" }).expect(404);
    await editor.post(`/segments/${segment.id}/split`, { atMs: 500 }).expect(404);
  });
});
