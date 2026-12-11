import { parseTranscript } from "@bhashacheck/rsml-format";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { bearer, signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const metadata = { language: "te", title: "Evening interview" };

function exportAs(ctx: TestApp, auth: string, taskId: string) {
  return request(ctx.app).get(`/api/v1/tasks/${taskId}/export`).set("Authorization", auth);
}

async function annotatedTask(ctx: TestApp) {
  const team = await assignedTask(ctx, { name: "Interview 1", metadata });
  const client = editorClient(ctx, team.annotator.auth, team.task.id);
  const speaker = await client.addSpeaker("te");
  const first = await client.addSegment({ startMs: 0, endMs: 1000 });
  await client.addSegment({ startMs: 1000, endMs: 2000 });
  await client.editSegment(first.id, {
    rsml: "నమస్కారం !en[hello](hello)",
    speakerId: speaker.id,
    flagged: true,
    note: "check\nagain",
  });
  return { ...team, client };
}

function comparable(detail: Awaited<ReturnType<ReturnType<typeof editorClient>["detail"]>>) {
  return {
    speakers: detail.speakers,
    metadata: detail.task.metadata,
    segments: detail.segments.map(({ startMs, endMs, rsml, speakerId, flagged, note }) => ({
      startMs,
      endMs,
      rsml,
      speakerId,
      flagged,
      note,
    })),
  };
}

describe("RSML download", () => {
  it("returns the current segments, speakers and metadata as an .rsml attachment", async () => {
    const ctx = testApp();
    const { annotator, task } = await annotatedTask(ctx);

    const res = await exportAs(ctx, annotator.auth, task.id).expect(200);

    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["content-disposition"]).toBe("attachment; filename=Interview_1.rsml");
    expect(res.text).toContain("# BhashaCheck config");
    expect(res.text).toContain("[metadata]\n");
    expect(res.text).toContain("title = Evening interview");
    expect(res.text).not.toContain("[version]\n");
    const parsed = parseTranscript(res.text);
    expect(parsed.cues.map((cue) => cue.text)).toEqual(["నమస్కారం !en[hello](hello)", ""]);
  });

  it("imports back into the same segments, speakers and metadata", async () => {
    const ctx = testApp();
    const { admin, client, task } = await annotatedTask(ctx);
    const before = comparable(await client.detail());
    const exported = await exportAs(ctx, admin.auth, task.id).expect(200);

    await client
      .post("/transcript-import", { text: exported.text, replaceExisting: true })
      .expect(200);

    expect(comparable(await client.detail())).toEqual(before);
  });

  it("is open to everyone who can open the task, including a completed one", async () => {
    const ctx = testApp();
    const { superAdmin, admin, annotator, reviewer, task } = await assignedTask(ctx, {
      stage: "verification",
      status: "completed",
      completedAt: new Date(),
    });

    for (const person of [superAdmin, admin, annotator, reviewer]) {
      await exportAs(ctx, person.auth, task.id).expect(200);
    }
  });

  it("is hidden from people outside the project and needs a signed-in caller", async () => {
    const ctx = testApp();
    const { task } = await assignedTask(ctx);
    const outsider = await signedInAccount(ctx, { role: "annotator" });

    await exportAs(ctx, bearer(outsider.accessToken), task.id).expect(404);
    await request(ctx.app).get(`/api/v1/tasks/${task.id}/export`).expect(401);
  });
});
