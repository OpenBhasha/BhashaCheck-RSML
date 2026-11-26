import { taskResponseSchema, taskUploadResponseSchema } from "@bhashacheck/contracts";
import request from "supertest";
import { expect } from "vitest";
import type { TestApp } from "./testApp";

export function makeWav(durationMs: number, sampleRate = 8000): Uint8Array {
  const samples = Math.round((sampleRate * durationMs) / 1000);
  const dataBytes = samples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);
  return new Uint8Array(buffer);
}

export function makeSquareWav(durationMs: number, sampleRate = 16000, halfPeriod = 8): Uint8Array {
  const wav = Buffer.from(makeWav(durationMs, sampleRate));
  const samples = (wav.length - 44) / 2;
  for (let index = 0; index < samples; index += 1) {
    const high = Math.floor(index / halfPeriod) % 2 === 0;
    wav.writeInt16LE(high ? 32767 : -32768, 44 + index * 2);
  }
  return new Uint8Array(wav);
}

export type UploadFile = { name: string; bytes: Uint8Array; contentType?: string };

export async function uploadToStorage(
  ctx: TestApp,
  auth: string,
  projectId: string,
  file: UploadFile,
): Promise<string> {
  const target = await request(ctx.app)
    .post(`/api/v1/projects/${projectId}/task-uploads`)
    .set("Authorization", auth)
    .send({
      fileName: file.name,
      contentType: file.contentType ?? "audio/wav",
      sizeBytes: file.bytes.byteLength,
    });
  expect(target.status).toBe(201);
  const { uploadUrl, storageKey, headers } = taskUploadResponseSchema.parse(target.body);
  const put = await fetch(uploadUrl, { method: "PUT", headers, body: file.bytes });
  expect(put.ok).toBe(true);
  return storageKey;
}

export async function uploadTask(
  ctx: TestApp,
  auth: string,
  projectId: string,
  file: UploadFile = { name: "interview.wav", bytes: makeWav(1500) },
) {
  const storageKey = await uploadToStorage(ctx, auth, projectId, file);
  const res = await request(ctx.app)
    .post(`/api/v1/projects/${projectId}/tasks`)
    .set("Authorization", auth)
    .send({ storageKey, originalName: file.name });
  expect(res.status).toBe(201);
  return taskResponseSchema.parse(res.body).task;
}
