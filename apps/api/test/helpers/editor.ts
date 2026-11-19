import {
  type CreateSegmentRequest,
  segmentResponseSchema,
  speakerResponseSchema,
  taskDetailResponseSchema,
  type UpdateSegmentRequest,
} from "@bhashacheck/contracts";
import request from "supertest";
import { expect } from "vitest";
import type { tasks } from "../../src/db/schema";
import { insertTask } from "./factories";
import { projectWithTeam } from "./scenario";
import type { TestApp } from "./testApp";

export async function assignedTask(
  ctx: TestApp,
  overrides: Partial<typeof tasks.$inferInsert> = {},
) {
  const team = await projectWithTeam(ctx);
  const task = await insertTask(
    ctx.db,
    { projectId: team.project.id, createdBy: team.superAdmin.user.id },
    {
      status: "assigned",
      assigneeId: team.annotator.user.id,
      reviewerId: team.reviewer.user.id,
      ...overrides,
    },
  );
  return { ...team, task };
}

export function editorClient(ctx: TestApp, auth: string, taskId: string) {
  const base = `/api/v1/tasks/${taskId}`;
  const call = {
    get: (path = "") => request(ctx.app).get(`${base}${path}`).set("Authorization", auth),
    post: (path: string, body?: object) =>
      request(ctx.app).post(`${base}${path}`).set("Authorization", auth).send(body),
    patch: (path: string, body: object) =>
      request(ctx.app).patch(`${base}${path}`).set("Authorization", auth).send(body),
    delete: (path: string) => request(ctx.app).delete(`${base}${path}`).set("Authorization", auth),
  };

  return {
    ...call,

    detail: async () => {
      const res = await call.get().expect(200);
      return taskDetailResponseSchema.parse(res.body);
    },

    addSpeaker: async (language: string | null = "te") => {
      const res = await call.post("/speakers", { gender: "female", language });
      expect(res.status).toBe(201);
      return speakerResponseSchema.parse(res.body).speaker;
    },

    addSegment: async (input: CreateSegmentRequest) => {
      const res = await call.post("/segments", input);
      expect(res.status).toBe(201);
      return segmentResponseSchema.parse(res.body).segment;
    },

    editSegment: async (segmentId: string, patch: UpdateSegmentRequest) => {
      const res = await call.patch(`/segments/${segmentId}`, patch);
      expect(res.status).toBe(200);
      return segmentResponseSchema.parse(res.body).segment;
    },
  };
}
