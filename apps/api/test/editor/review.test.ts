import {
  mergeSegmentResponseSchema,
  segmentResponseSchema,
  splitSegmentResponseSchema,
} from "@bhashacheck/contracts";
import { describe, expect, it } from "vitest";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

async function inReview() {
  const ctx = testApp();
  const team = await assignedTask(ctx);
  const annotator = editorClient(ctx, team.annotator.auth, team.task.id);
  const reviewer = editorClient(ctx, team.reviewer.auth, team.task.id);
  const admin = editorClient(ctx, team.admin.auth, team.task.id);
  const segment = await annotator.addSegment({ startMs: 0, endMs: 2000 });
  await annotator.editSegment(segment.id, { rsml: "hello there", verified: true });
  await annotator.post("/submit", { message: "" }).expect(200);
  await reviewer.post("/start").expect(200);
  return { annotator, reviewer, admin, segment };
}

describe("reviewer ticks", () => {
  it("can't be set during transcription", async () => {
    const ctx = testApp();
    const team = await assignedTask(ctx);
    const annotator = editorClient(ctx, team.annotator.auth, team.task.id);
    const segment = await annotator.addSegment({ startMs: 0, endMs: 2000 });

    await annotator.patch(`/segments/${segment.id}`, { reviewed: true }).expect(422);
  });

  it("lets the reviewer tick their own box but not the annotator's", async () => {
    const { reviewer, segment } = await inReview();

    const ticked = await reviewer.editSegment(segment.id, { reviewed: true });
    expect([ticked.verified, ticked.reviewed]).toEqual([true, true]);
    await reviewer.patch(`/segments/${segment.id}`, { verified: false }).expect(403);
    await reviewer.post("/segments/verify-all", { verified: false }).expect(403);
  });

  it("lets nobody else tick either box, admins included", async () => {
    const { annotator, reviewer, admin, segment } = await inReview();

    await admin.patch(`/segments/${segment.id}`, { verified: false }).expect(403);
    await admin.patch(`/segments/${segment.id}`, { reviewed: true }).expect(403);
    await admin.post("/segments/verify-all", { verified: false }).expect(403);
    await annotator.patch(`/segments/${segment.id}`, { reviewed: true }).expect(403);
    await reviewer.post("/send-back", { message: "" }).expect(200);
    await admin.patch(`/segments/${segment.id}`, { verified: false }).expect(403);
    await annotator.patch(`/segments/${segment.id}`, { verified: false }).expect(200);
  });

  it("must all be ticked before approving, but not to send back", async () => {
    const { reviewer, segment } = await inReview();

    const refused = await reviewer.post("/submit", { message: "" }).expect(422);
    expect(JSON.stringify(refused.body)).toContain("1 left");

    await reviewer.editSegment(segment.id, { reviewed: true });
    await reviewer.post("/submit", { message: "" }).expect(200);
  });

  it("stay through a send back until someone else changes the segment", async () => {
    const { annotator, reviewer, segment } = await inReview();
    await reviewer.editSegment(segment.id, { reviewed: true });
    await reviewer.post("/send-back", { message: "again" }).expect(200);

    const flagged = await annotator.editSegment(segment.id, { flagged: true });
    expect(flagged.reviewed).toBe(true);
    const changed = await annotator.editSegment(segment.id, { rsml: "hello again" });
    expect(changed.reviewed).toBe(false);
  });

  it("leaves both ticks on a segment the reviewer merges from ticked ones", async () => {
    const { reviewer, segment } = await inReview();
    await reviewer.editSegment(segment.id, { reviewed: true });
    await reviewer.post(`/segments/${segment.id}/split`, { atMs: 1000 }).expect(200);

    const merged = await reviewer.post(`/segments/${segment.id}/merge-next`);
    const { segment: joined } = mergeSegmentResponseSchema.parse(merged.body);
    expect([joined.verified, joined.reviewed]).toEqual([true, true]);
  });

  it("are kept when the reviewer corrects or splits a segment", async () => {
    const { reviewer, segment } = await inReview();
    await reviewer.editSegment(segment.id, { reviewed: true });

    const corrected = await reviewer.patch(`/segments/${segment.id}`, { rsml: "hello" });
    expect(segmentResponseSchema.parse(corrected.body).segment.reviewed).toBe(true);
    const split = await reviewer.post(`/segments/${segment.id}/split`, { atMs: 1000 });
    const { updated, created } = splitSegmentResponseSchema.parse(split.body);
    expect([updated.reviewed, created.reviewed, updated.verified, created.verified]).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });
});
