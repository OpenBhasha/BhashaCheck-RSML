import {
  deleteSpeakerResponseSchema,
  fillUnassignedResponseSchema,
  speakerResponseSchema,
} from "@bhashacheck/contracts";
import { describe, expect, it } from "vitest";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

describe("speakers", () => {
  it("numbers speakers from 1 and never reuses a deleted id", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);

    const ids: number[] = [];
    for (let i = 0; i < 3; i += 1) ids.push((await editor.addSpeaker()).id);
    expect(ids).toEqual([1, 2, 3]);

    await editor.delete("/speakers/3").expect(200);
    expect((await editor.addSpeaker()).id).toBe(4);
    expect((await editor.detail()).speakers.map((speaker) => speaker.id)).toEqual([1, 2, 4]);
  });

  it("refuses to delete speaker 1", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker();

    await editor.delete("/speakers/1").expect(409);
    expect((await editor.detail()).speakers).toHaveLength(1);
  });

  it("unassigns a deleted speaker's segments in the same change", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker();
    const second = await editor.addSpeaker();
    const theirs = await editor.addSegment({ startMs: 0, endMs: 1000, speakerId: second.id });
    const others = await editor.addSegment({ startMs: 1000, endMs: 2000 });

    const res = await editor.delete(`/speakers/${second.id}`).expect(200);
    expect(deleteSpeakerResponseSchema.parse(res.body).unassignedSegments).toBe(1);

    const { segments, speakers } = await editor.detail();
    expect(speakers.map((speaker) => speaker.id)).toEqual([1]);
    expect(segments.find((segment) => segment.id === theirs.id)?.speakerId).toBeNull();
    expect(segments.find((segment) => segment.id === others.id)?.speakerId).toBe(1);
  });

  it("fills only segments that have no speaker yet", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const empty = await editor.addSegment({ startMs: 0, endMs: 1000 });
    await editor.addSpeaker();
    const second = await editor.addSpeaker();
    const assigned = await editor.addSegment({ startMs: 1000, endMs: 2000 });

    const res = await editor.post(`/speakers/${second.id}/fill-unassigned`).expect(200);
    expect(fillUnassignedResponseSchema.parse(res.body).updated).toBe(1);

    const { segments } = await editor.detail();
    expect(segments.find((segment) => segment.id === empty.id)?.speakerId).toBe(second.id);
    expect(segments.find((segment) => segment.id === assigned.id)?.speakerId).toBe(1);
  });

  it("updates a speaker's gender and language, and 404s for unknown speakers", async () => {
    const ctx = testApp();
    const { annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    await editor.addSpeaker();

    const res = await editor.patch("/speakers/1", { gender: "male", language: null }).expect(200);
    expect(speakerResponseSchema.parse(res.body).speaker).toEqual({
      id: 1,
      gender: "male",
      language: null,
    });

    await editor.patch("/speakers/7", { gender: "male" }).expect(404);
    await editor.delete("/speakers/7").expect(404);
    await editor.post("/speakers/7/fill-unassigned").expect(404);
  });
});
