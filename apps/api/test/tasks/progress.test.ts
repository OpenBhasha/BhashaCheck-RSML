import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { segmentRevisions } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function cue(index: number, start: number, end: number, verified: 0 | 1, flagged: 0 | 1) {
  return [
    String(index),
    `00:00:0${start},000 --> 00:00:0${end},000`,
    `primary=|verified=${verified}|flagged=${flagged}|note=`,
    `line ${index}`,
    "",
  ].join("\n");
}

async function importedTask(ctx: TestApp, text: string) {
  const team = await assignedTask(ctx);
  const client = editorClient(ctx, team.annotator.auth, team.task.id);
  await editorClient(ctx, team.admin.auth, team.task.id)
    .post("/transcript-import", { text })
    .expect(200);
  return { ...team, client };
}

describe("task progress", () => {
  it("is empty for a task without segments", async () => {
    const team = await assignedTask(testApp());

    const { task } = await editorClient(testApp(), team.admin.auth, team.task.id).detail();

    expect(task.progress).toEqual({
      segments: 0,
      transcribed: 0,
      verified: 0,
      flagged: 0,
      speakers: 0,
      segmentMs: 0,
      verifiedMs: 0,
      verifiedRawMs: 0,
      activeMs: 0,
      activeByPerson: [],
      words: 0,
      verifiedWords: 0,
      comparedSegments: 0,
      segmentWer: null,
      comparedMinutes: 0,
      minuteWer: null,
      wordsDelta: null,
    });
  });

  it("counts segments and measures verified time, with silence in the verified opening", async () => {
    const text = [cue(1, 1, 2, 1, 0), cue(2, 3, 5, 0, 1), cue(3, 6, 7, 1, 0)].join("\n");
    const { client } = await importedTask(testApp(), text);

    const { task } = await client.detail();

    expect(task.progress).toMatchObject({
      segments: 3,
      transcribed: 3,
      verified: 2,
      flagged: 1,
      segmentMs: 4000,
      verifiedMs: 2000,
      verifiedRawMs: 3000,
    });
  });

  it("adds up the pauses between edits and leaves out long breaks", async () => {
    const text = [cue(1, 0, 1, 0, 0), cue(2, 1, 2, 0, 0), cue(3, 2, 3, 0, 0)].join("\n");
    const { client, task } = await importedTask(testApp(), text);
    const { segments } = await client.detail();
    for (const segment of segments) {
      await client.patch(`/segments/${segment.id}`, { verified: true }).expect(200);
    }
    const { db } = testApp();
    const revisions = await db
      .select({ id: segmentRevisions.id })
      .from(segmentRevisions)
      .where(and(eq(segmentRevisions.taskId, task.id), eq(segmentRevisions.action, "update")))
      .orderBy(segmentRevisions.id);
    for (const [index, minutes] of [0, 2, 60].entries()) {
      await db
        .update(segmentRevisions)
        .set({ editedAt: sql`timestamptz '2026-01-01' + ${`${minutes} minutes`}::interval` })
        .where(eq(segmentRevisions.id, revisions[index]!.id));
    }

    const after = await client.detail();

    expect(after.task.progress.activeMs).toBe(120_000);
    expect(after.task.progress.activeByPerson).toMatchObject([{ activeMs: 120_000 }]);
  });

  it("measures each person from their own edits", async () => {
    const team = await assignedTask(testApp());
    const annotator = editorClient(testApp(), team.annotator.auth, team.task.id);
    const admin = editorClient(testApp(), team.admin.auth, team.task.id);
    for (const [index, client] of [annotator, admin, annotator, admin].entries()) {
      await client.addSegment({ startMs: index * 1000, endMs: index * 1000 + 500 });
    }
    const { db } = testApp();
    const revisions = await db
      .select({ id: segmentRevisions.id })
      .from(segmentRevisions)
      .where(eq(segmentRevisions.taskId, team.task.id))
      .orderBy(segmentRevisions.id);
    for (const [index, minutes] of [0, 1, 4, 3].entries()) {
      await db
        .update(segmentRevisions)
        .set({ editedAt: sql`timestamptz '2026-01-01' + ${`${minutes} minutes`}::interval` })
        .where(eq(segmentRevisions.id, revisions[index]!.id));
    }

    const { task } = await admin.detail();

    expect(task.progress.activeByPerson).toMatchObject([
      { id: team.annotator.user.id, activeMs: 240_000 },
      { id: team.admin.user.id, activeMs: 120_000 },
    ]);
    expect(task.progress.activeMs).toBe(360_000);
  });
});
