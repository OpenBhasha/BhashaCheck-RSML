import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Express } from "express";
import { Client } from "pg";
import { pino } from "pino";
import { afterAll, beforeAll } from "vitest";
import { createApp } from "../../src/app";
import { type Db, migrateDatabase, openDatabase } from "../../src/db/client";

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://bhashacheck:bhashacheck@localhost:5432/postgres";

export type TestApp = {
  app: Express;
  db: Db;
};

async function adminQuery(sql: string): Promise<void> {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function createTestApp(): Promise<TestApp & { cleanup: () => Promise<void> }> {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await adminQuery(`create database ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;

  const logger = pino({ level: "silent" });
  const database = openDatabase(url.toString(), logger);
  await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../../drizzle"));
  const app = createApp({
    config: { webOrigin: "http://localhost:3000" },
    db: database.db,
    logger,
  });

  return {
    app,
    db: database.db,
    cleanup: async () => {
      await database.close();
      await adminQuery(`drop database if exists ${name} with (force)`);
    },
  };
}

export function useTestApp(): () => TestApp {
  let current: Awaited<ReturnType<typeof createTestApp>> | undefined;
  beforeAll(async () => {
    current = await createTestApp();
  });
  afterAll(async () => {
    await current?.cleanup();
  });
  return () => {
    if (!current) throw new Error("Test app is not ready: is Postgres running (pnpm db:up)?");
    return current;
  };
}
