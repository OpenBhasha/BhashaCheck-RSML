import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Express } from "express";
import { Client } from "pg";
import { pino } from "pino";
import { afterAll, beforeAll } from "vitest";
import { type AppConfig, createApp } from "../../src/app";
import type { MediaConfig, StorageConfig } from "../../src/config/env";
import { type Db, migrateDatabase, openDatabase } from "../../src/db/client";
import { createObjectStorage } from "../../src/lib/storage";
import { createServices, type ServiceDeps, type Services } from "../../src/services";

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

export const testMediaConfig: MediaConfig = {
  ffmpegPath: process.env.TEST_FFMPEG_PATH ?? "ffmpeg",
  ffmpegConcurrency: 2,
};

export const TEST_MAX_AUDIO_BYTES = 2 * 1024 * 1024;

function testStorageConfig(bucket: string): StorageConfig {
  return {
    endpoint: process.env.TEST_S3_ENDPOINT ?? "http://localhost:9000",
    publicEndpoint: undefined,
    region: "us-east-1",
    bucket,
    accessKeyId: process.env.TEST_S3_ACCESS_KEY_ID ?? "bhashacheck",
    secretAccessKey: process.env.TEST_S3_SECRET_ACCESS_KEY ?? "bhashacheck-dev-secret",
    forcePathStyle: true,
    maxAudioBytes: TEST_MAX_AUDIO_BYTES,
    uploadUrlTtlSeconds: 900,
    audioUrlTtlSeconds: 900,
  };
}

export type TestApp = {
  app: Express;
  db: Db;
  services: Services;
  storageConfig: StorageConfig;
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

async function dropBucket(config: StorageConfig): Promise<void> {
  const client = new S3Client({
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
  });
  const listed = await client.send(new ListObjectsV2Command({ Bucket: config.bucket }));
  const objects = (listed.Contents ?? []).flatMap((item) => (item.Key ? [{ Key: item.Key }] : []));
  if (objects.length > 0) {
    await client.send(
      new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: objects } }),
    );
  }
  await client.send(new DeleteBucketCommand({ Bucket: config.bucket }));
}

async function createTestApp(
  config: AppConfig,
): Promise<TestApp & { cleanup: () => Promise<void> }> {
  const id = randomUUID().replaceAll("-", "");
  const name = `test_${id}`;
  await adminQuery(`create database ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;

  const storageConfig = testStorageConfig(`test-${id}`);
  const storage = createObjectStorage(storageConfig);
  await storage.ensureBucket([config.webOrigin]);

  const logger = pino({ level: "silent" });
  const database = openDatabase(url.toString(), logger);
  await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../../drizzle"));
  const services = createServices({
    db: database.db,
    storage,
    logger,
    auth: config.auth,
    storageConfig,
    media: testMediaConfig,
  });
  const app = createApp({ config, db: database.db, logger, services });

  return {
    app,
    db: database.db,
    services,
    storageConfig,
    cleanup: async () => {
      await database.close();
      await adminQuery(`drop database if exists ${name} with (force)`);
      await dropBucket(storageConfig);
    },
  };
}

export function appWith(
  ctx: TestApp,
  deps: Partial<Pick<ServiceDeps, "media" | "storage">>,
): Express {
  const logger = pino({ level: "silent" });
  const services = createServices({
    db: ctx.db,
    storage: deps.storage ?? createObjectStorage(ctx.storageConfig),
    logger,
    auth: testConfig.auth,
    storageConfig: ctx.storageConfig,
    media: deps.media ?? testMediaConfig,
  });
  return createApp({ config: testConfig, db: ctx.db, logger, services });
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
    if (!current) {
      throw new Error("Test app is not ready: are Postgres and S3 running (pnpm db:up)?");
    }
    return current;
  };
}
