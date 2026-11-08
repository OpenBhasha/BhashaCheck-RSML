import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Express } from "express";
import { Client } from "pg";
import { pino } from "pino";
import { afterAll, beforeAll } from "vitest";
import { type AppConfig, createApp } from "../../src/app";
import { type Db, migrateDatabase, openDatabase } from "../../src/db/client";
import { createServices, type Services } from "../../src/services";

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://bhashacheck:bhashacheck@localhost:5432/postgres";

export const testConfig: AppConfig = {
  webOrigin: "http://localhost:3000",
  trustProxyHops: 0,
  auth: {
    jwtAccessSecret: "test-access-secret-that-is-long-enough-123",
    jwtRefreshSecret: "test-refresh-secret-that-is-long-enough-456",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    bcryptRounds: 4,
    rateLimitMax: 1000,
    secureCookies: false,
  },
};

export type TestApp = {
  app: Express;
  db: Db;
  services: Services;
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

async function createTestApp(
  config: AppConfig,
): Promise<TestApp & { cleanup: () => Promise<void> }> {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await adminQuery(`create database ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;

  const logger = pino({ level: "silent" });
  const database = openDatabase(url.toString(), logger);
  await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../../drizzle"));
  const services = createServices(database.db, config.auth);
  const app = createApp({ config, db: database.db, logger, services });

  return {
    app,
    db: database.db,
    services,
    cleanup: async () => {
      await database.close();
      await adminQuery(`drop database if exists ${name} with (force)`);
    },
  };
}

export function useTestApp(config: AppConfig = testConfig): () => TestApp {
  let current: Awaited<ReturnType<typeof createTestApp>> | undefined;
  beforeAll(async () => {
    current = await createTestApp(config);
  });
  afterAll(async () => {
    await current?.cleanup();
  });
  return () => {
    if (!current) throw new Error("Test app is not ready: is Postgres running (pnpm db:up)?");
    return current;
  };
}
