import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  segmentationJobs,
  segmentRevisions,
  segments,
  speakers,
  tasks,
  users,
} from "../../src/db/schema";
import { expectViolation } from "../helpers/assertions";
import { insertProject, insertTask, insertUser } from "../helpers/factories";
import { useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

async function seedTask() {
  const { db } = testApp();
  const admin = await insertUser(db, { role: "admin", status: "approved" });
  const project = await insertProject(db, admin.id);
  const task = await insertTask(db, { projectId: project.id, createdBy: admin.id });
  return { db, admin, project, task };
}

describe("database schema", () => {
  it("treats email addresses as unique regardless of case", async () => {
    const { db } = testApp();
    await insertUser(db, { email: "Annotator@Example.com" });
    await expectViolation(
      insertUser(db, { email: "annotator@example.com" }),
      "users_email_lower_unique",
    );
  });

  it("defaults new accounts to pending annotators", async () => {
    const { db } = testApp();
    const user = await insertUser(db);
    expect(user).toMatchObject({ role: "annotator", status: "pending" });
  });

  it("requires the current stage's worker exactly when a task is not unassigned", async () => {
    const { db, admin, project } = await seedTask();
    const refs = { projectId: project.id, createdBy: admin.id };
    await expectViolation(
      insertTask(db, refs, { status: "assigned" }),
      "tasks_worker_matches_status",
    );
    await expectViolation(
      insertTask(db, refs, { status: "unassigned", assigneeId: admin.id }),
      "tasks_worker_matches_status",
    );
    await expectViolation(
      insertTask(db, refs, { stage: "verification", status: "assigned", assigneeId: admin.id }),
      "tasks_worker_matches_status",
    );
    await expectViolation(
      insertTask(db, refs, { stage: "verification", status: "unassigned" }),
      "tasks_worker_matches_status",
    );
  });

  it("completes a task only after verification", async () => {
    const { db, admin, project } = await seedTask();
    await expectViolation(
      insertTask(
        db,
        { projectId: project.id, createdBy: admin.id },
        { status: "completed", assigneeId: admin.id, completedAt: new Date() },
      ),
      "tasks_completed_after_verification",
    );
  });

  it("requires a completion time exactly when a task is completed", async () => {
    const { db, admin, project } = await seedTask();
    await expectViolation(
      insertTask(
        db,
        { projectId: project.id, createdBy: admin.id },
        { stage: "verification", status: "completed", assigneeId: admin.id, reviewerId: admin.id },
      ),
      "tasks_completed_at_matches_status",
    );
  });

  it("rejects segments shorter than 20 ms", async () => {
    const { db, admin, task } = await seedTask();
    await expectViolation(
      db
        .insert(segments)
        .values({ taskId: task.id, startMs: 1000, endMs: 1019, updatedBy: admin.id }),
      "segments_min_duration",
    );
  });

  it("rejects a segment pointing at a speaker that does not exist in its task", async () => {
    const { db, admin, task } = await seedTask();
    await expectViolation(
      db
        .insert(segments)
        .values({ taskId: task.id, startMs: 0, endMs: 500, speakerId: 7, updatedBy: admin.id }),
      "segments_speaker_fk",
    );
  });

  it("refuses to delete a speaker that segments still reference", async () => {
    const { db, admin, task } = await seedTask();
    await db.insert(speakers).values({ taskId: task.id, id: 1, gender: "female" });
    await db
      .insert(segments)
      .values({ taskId: task.id, startMs: 0, endMs: 500, speakerId: 1, updatedBy: admin.id });
    await expectViolation(
      db.delete(speakers).where(eq(speakers.taskId, task.id)),
      "segments_speaker_fk",
    );
  });

  it("requires previous values on every revision except a create", async () => {
    const { db, admin, task } = await seedTask();
    const segmentId = crypto.randomUUID();
    await expectViolation(
      db
        .insert(segmentRevisions)
        .values({ taskId: task.id, segmentId, action: "update", editedBy: admin.id }),
      "segment_revisions_previous_matches_action",
    );
  });

  it("allows only one queued or running segmentation job per task", async () => {
    const { db, admin, task } = await seedTask();
    const job = { taskId: task.id, createdBy: admin.id };
    await db.insert(segmentationJobs).values(job);
    await expectViolation(
      db.insert(segmentationJobs).values(job),
      "segmentation_jobs_one_active_per_task",
    );

    await db
      .update(segmentationJobs)
      .set({ status: "succeeded", finishedAt: new Date() })
      .where(eq(segmentationJobs.taskId, task.id));
    await expect(db.insert(segmentationJobs).values(job)).resolves.toBeDefined();
  });

  it("deletes a task's speakers, segments, revisions and jobs with it", async () => {
    const { db, admin, task } = await seedTask();
    await db.insert(speakers).values({ taskId: task.id, id: 1, gender: "male" });
    await db
      .insert(segments)
      .values({ taskId: task.id, startMs: 0, endMs: 500, speakerId: 1, updatedBy: admin.id });
    await db.insert(segmentRevisions).values({
      taskId: task.id,
      segmentId: crypto.randomUUID(),
      action: "create",
      editedBy: admin.id,
    });
    await db.insert(segmentationJobs).values({ taskId: task.id, createdBy: admin.id });

    await db.delete(tasks).where(eq(tasks.id, task.id));

    for (const table of [speakers, segments, segmentRevisions, segmentationJobs]) {
      expect(await db.$count(table, eq(table.taskId, task.id))).toBe(0);
    }
    expect(await db.$count(users, eq(users.id, admin.id))).toBe(1);
  });
});
