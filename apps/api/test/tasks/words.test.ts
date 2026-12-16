import { compareWithDraft, spokenWords } from "@bhashacheck/rsml-format";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { segments, tasks } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function cue(index: number, verified: 0 | 1, text: string) {
  return [
    String(index),
    `00:00:0${index},000 --> 00:00:0${index + 1},000`,
    `primary=|verified=${verified}|flagged=0|note=`,
    text,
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

const TWO_CUES = [cue(1, 0, "the cat sat down"), cue(2, 0, "on the mat")].join("\n");

describe("spoken words", () => {
  it("keeps what was said inside tags and drops events and punctuation", () => {
    expect(spokenWords("@umm, !filler[uh](x) $PER[Ravi](Ravi) came. @laughter")).toEqual([
      "uh",
      "ravi",
      "came",
    ]);
  });

  it("shares errors against the whole draft among the segments", () => {
    expect(compareWithDraft([["a", "b"], ["c"]], ["a", "x", "c", "d"])).toEqual([
      { words: 2, draftWords: 2, errors: 1 },
      { words: 1, draftWords: 2, errors: 1 },
    ]);
    expect(compareWithDraft([[]], ["a"])).toEqual([{ words: 0, draftWords: 1, errors: 1 }]);
  });

  it("stays accurate on a long transcript with scattered edits", () => {
    let seed = 1;
    const draft = Array.from({ length: 20_000 }, () => {
      seed = (seed * 48_271) % 2_147_483_647;
      return `w${seed % 500}`;
    });
    const spoken = draft.filter((_, index) => index % 97 !== 0);
    spoken.splice(500, 0, "extra", "words");
    spoken[9000] = "changed";

    const [whole] = compareWithDraft([spoken], draft);

    expect(whole).toEqual({ words: spoken.length, draftWords: 20_000, errors: 210 });
  });
});

describe("word counts and segment WER", () => {
  it("compares verified segments with the imported text", async () => {
    const { client } = await importedTask(testApp(), TWO_CUES);
    const [first, second] = (await client.detail()).segments;

    await client.editSegment(first!.id, { rsml: "the cat sat", verified: true });

    expect((await client.detail()).task.progress).toMatchObject({
      words: 6,
      verifiedWords: 3,
      comparedSegments: 1,
      segmentWer: 0.3333,
      wordsDelta: null,
    });

    await client.editSegment(second!.id, { verified: true });

    expect((await client.detail()).task.progress).toMatchObject({
      comparedSegments: 2,
      segmentWer: 0.1667,
      wordsDelta: -1,
    });
  });

  it("averages minute by minute, pooling the segments that start in the same one", async () => {
    const at = (index: number, time: string, text: string) =>
      cue(index, 0, text).replace(/^00:.*$/m, `00:${time},000 --> 00:${time},900`);
    const text = [
      at(1, "00:01", "one two three four"),
      at(2, "00:10", "five"),
      at(3, "01:05", "six seven"),
    ].join("\n");
    const team = await assignedTask(testApp(), { audioDurationMs: 120_000 });
    const client = editorClient(testApp(), team.annotator.auth, team.task.id);
    await editorClient(testApp(), team.admin.auth, team.task.id)
      .post("/transcript-import", { text })
      .expect(200);
    const [first, second, third] = (await client.detail()).segments;

    await client.editSegment(first!.id, { verified: true });
    await client.editSegment(second!.id, { rsml: "nine", verified: true });
    await client.editSegment(third!.id, { rsml: "six eight", verified: true });

    expect((await client.detail()).task.progress).toMatchObject({
      segmentWer: 0.5,
      comparedMinutes: 2,
      minuteWer: 0.35,
    });
  });

  it("compares every segment however the audio is cut up again", async () => {
    const { client } = await importedTask(testApp(), TWO_CUES);
    const [first, second] = (await client.detail()).segments;

    await client.post(`/segments/${first!.id}/split`, { atMs: 1500 }).expect(200);
    const [head, rest] = (await client.detail()).segments;
    await client.editSegment(head!.id, { rsml: "the cat" });
    await client.editSegment(rest!.id, { rsml: "sat down" });
    await client.editSegment(second!.id, { startMs: 2100, rsml: "on a mat" });
    await client.post("/segments/verify-all", { verified: true }).expect(200);

    expect((await client.detail()).task.progress).toMatchObject({
      verified: 3,
      words: 7,
      comparedSegments: 3,
      segmentWer: 0.1111,
      wordsDelta: 0,
    });
  });

  it("takes no draft from a file that already has verified segments", async () => {
    const { client } = await importedTask(testApp(), cue(1, 1, "all done"));

    expect((await client.detail()).task.progress).toMatchObject({
      verifiedWords: 2,
      comparedSegments: 0,
    });
  });

  it("is filled in at start-up for segments that predate it", async () => {
    const { client, task } = await importedTask(testApp(), TWO_CUES);
    const [first] = (await client.detail()).segments;
    await client.editSegment(first!.id, { rsml: "the cat sat", verified: true });
    const { db, services } = testApp();
    await db
      .update(segments)
      .set({ words: null, draftWords: null, wordErrors: null })
      .where(eq(segments.taskId, task.id));
    await db.update(tasks).set({ draftText: null }).where(eq(tasks.id, task.id));

    await services.transcriptImport.restoreFromImports();

    expect((await client.detail()).task.progress).toMatchObject({
      words: 6,
      segmentWer: 0.3333,
    });
  });
});
