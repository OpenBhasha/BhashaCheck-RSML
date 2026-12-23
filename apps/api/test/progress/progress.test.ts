import { progressResponseSchema } from "@bhashacheck/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { segmentRevisions } from "../../src/db/schema";
import { assignedTask, editorClient } from "../helpers/editor";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

const RANGE = { from: "2026-03-01", to: "2026-03-31", group: "day", timeZone: "Asia/Kolkata" };

async function workedTask() {
  const ctx = testApp();
  const team = await assignedTask(ctx);
  const editor = editorClient(ctx, team.annotator.auth, team.task.id);
  const first = await editor.addSegment({ startMs: 0, endMs: 2000 });
  const second = await editor.addSegment({ startMs: 2000, endMs: 5000 });
  await editor.patch(`/segments/${first.id}`, { rsml: "one" }).expect(200);
  await editor.patch(`/segments/${second.id}`, { rsml: "two" }).expect(200);
  const rows = await ctx.db
    .select({ id: segmentRevisions.id })
    .from(segmentRevisions)
    .where(eq(segmentRevisions.taskId, team.task.id))
    .orderBy(segmentRevisions.id);
  const times = ["04:00:00", "04:01:00", "04:02:00", "04:05:00"];
  for (const [index, row] of rows.entries()) {
    await ctx.db
      .update(segmentRevisions)
      .set({ editedAt: new Date(`2026-03-10T${times[index] ?? "05:00:00"}Z`) })
      .where(eq(segmentRevisions.id, row.id));
  }
  return { ...team, editor, first, second };
}

function read(auth: string, path = "/api/v1/progress", query: object = RANGE) {
  return request(testApp().app).get(path).query(query).set("Authorization", auth);
}

async function people(auth: string, path?: string, query?: object) {
  const res = await read(auth, path, query).expect(200);
  return progressResponseSchema.parse(res.body).people;
}

describe("progress", () => {
  it("totals a person's active time, tasks and segments for the period", async () => {
    const { annotator } = await workedTask();

    const [person] = await people(annotator.auth);

    expect(person?.id).toBe(annotator.user.id);
    expect(person?.total).toMatchObject({
      activeMs: 300_000,
      tasks: 1,
      segments: 2,
      audioMs: 0,
      speechMs: 0,
      submitted: 0,
    });
    expect(person?.periods.map((period) => period.start)).toEqual(["2026-03-10"]);
  });

  it("counts verified segments only, with the silence before them at the start", async () => {
    const { annotator, editor, first, second } = await workedTask();
    await editor.patch(`/segments/${first.id}`, { startMs: 500, verified: true }).expect(200);

    const [partly] = await people(annotator.auth);
    expect(partly?.total).toMatchObject({ audioMs: 2000, speechMs: 1500 });

    await editor.patch(`/segments/${second.id}`, { verified: true }).expect(200);
    const [all] = await people(annotator.auth);
    expect(all?.total).toMatchObject({ audioMs: 5000, speechMs: 4500 });
  });

  it("starts weeks on Monday and months on the first", async () => {
    const { annotator } = await workedTask();

    const [week] = await people(annotator.auth, undefined, { ...RANGE, group: "week" });
    const [month] = await people(annotator.auth, undefined, { ...RANGE, group: "month" });

    expect(week?.periods[0]?.start).toBe("2026-03-09");
    expect(month?.periods[0]?.start).toBe("2026-03-01");
  });

  it("leaves out work outside the dates", async () => {
    const { annotator } = await workedTask();

    const [person] = await people(annotator.auth, undefined, { ...RANGE, from: "2026-03-11" });

    expect(person?.total.segments).toBe(0);
    expect(person?.periods).toEqual([]);
  });

  it("counts all work when no dates are given", async () => {
    const { annotator } = await workedTask();

    const [person] = await people(annotator.auth, undefined, {
      group: "month",
      timeZone: "Asia/Kolkata",
    });

    expect(person?.total.segments).toBe(2);
  });

  it("shows admins of the project everyone, and others only themselves", async () => {
    const { project, admin, reviewer, superAdmin, annotator } = await workedTask();
    const path = `/api/v1/projects/${project.id}/progress`;

    for (const auth of [admin.auth, superAdmin.auth]) {
      expect((await people(auth, path)).map((person) => person.id)).toEqual(
        expect.arrayContaining([admin.user.id, annotator.user.id, reviewer.user.id]),
      );
      expect((await people(auth)).map((person) => person.id)).toContain(annotator.user.id);
    }
    for (const own of [await people(reviewer.auth, path), await people(reviewer.auth)]) {
      expect(own.map((person) => person.id)).toEqual([reviewer.user.id]);
      expect(own[0]?.total.segments).toBe(0);
    }
  });

  it("splits work into annotation and review", async () => {
    const { project, admin, annotator, reviewer, task, editor, first } = await workedTask();
    await editor.post("/submit").expect(200);
    const review = editorClient(testApp(), reviewer.auth, task.id);
    await review.patch(`/segments/${first.id}`, { reviewed: true }).expect(200);
    const path = `/api/v1/projects/${project.id}/progress`;
    const segmentsBy = async (stage: string) =>
      Object.fromEntries(
        (await people(admin.auth, path, { group: "day", timeZone: "UTC", stage })).map((person) => [
          person.id,
          person.total.segments,
        ]),
      );

    expect(await segmentsBy("transcription")).toEqual({ [annotator.user.id]: 2 });
    expect(await segmentsBy("verification")).toEqual({ [reviewer.user.id]: 1 });
  });

  it("keeps another project's admin from seeing the work", async () => {
    const { project, annotator } = await workedTask();
    const other = await assignedTask(testApp());

    const seen = await people(other.admin.auth);
    expect(seen.map((person) => person.id)).not.toContain(annotator.user.id);
    await read(other.admin.auth, `/api/v1/projects/${project.id}/progress`).expect(404);
  });

  it("counts a handed-in task as submitted", async () => {
    const { annotator, editor } = await workedTask();
    await editor.post("/submit").expect(200);
    const today = new Date().toISOString().slice(0, 10);

    const [person] = await people(annotator.auth, undefined, {
      from: today,
      to: today,
      group: "day",
      timeZone: "UTC",
    });

    expect(person?.total.submitted).toBe(1);
  });

  it("totals everyone, counting shared work once and adding active time", async () => {
    const { admin, annotator, reviewer, task, editor, first, second } = await workedTask();
    for (const { id } of [first, second]) {
      await editor.patch(`/segments/${id}`, { verified: true }).expect(200);
    }
    await editor.post("/submit").expect(200);
    const asReviewer = editorClient(testApp(), reviewer.auth, task.id);
    await asReviewer.post("/start").expect(200);
    for (const { id } of [first, second]) {
      await asReviewer.editSegment(id, { reviewed: true });
    }

    const res = await read(admin.auth, undefined, { group: "month", timeZone: "UTC" }).expect(200);
    const { people: rows, everyone } = progressResponseSchema.parse(res.body);
    const own = rows.filter((row) => [annotator.user.id, reviewer.user.id].includes(row.id));

    expect(own.map((row) => row.total.segments)).toEqual([2, 2]);
    expect(everyone.total).toMatchObject({ tasks: 1, segments: 2, audioMs: 5000, submitted: 1 });
    const summed = rows.reduce((sum, row) => sum + row.total.activeMs, 0);
    expect(Math.abs(everyone.total.activeMs - summed)).toBeLessThanOrEqual(rows.length);
    expect(everyone.periods.length).toBeGreaterThan(0);
  });

  it("rejects a backwards range and an unknown time zone", async () => {
    const { annotator } = await workedTask();

    await read(annotator.auth, undefined, { ...RANGE, from: "2026-04-01" }).expect(400);
    await read(annotator.auth, undefined, { ...RANGE, timeZone: "Mars/Olympus" }).expect(400);
  });
});
