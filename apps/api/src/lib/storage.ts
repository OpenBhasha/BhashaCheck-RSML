import {
  BucketLocationConstraint,
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { StorageConfig } from "../config/env";

export type SignedUrl = { url: string; expiresAt: Date };

export type StoredObject = {
  sizeBytes: number;
  contentType: string | undefined;
  lastModified: Date | undefined;
};

export type ObjectHeaders = { contentType: string; contentEncoding?: string };

export type ObjectStorage = {
  presignUpload: (key: string, contentType: string, sizeBytes: number) => Promise<SignedUrl>;
  presignDownload: (key: string, downloadName?: string) => Promise<SignedUrl>;
  presignInternalRead: (key: string) => Promise<string>;
  stat: (key: string) => Promise<StoredObject | null>;
  openStream: (key: string) => Promise<ReadableStream<Uint8Array>>;
  putText: (key: string, text: string, contentType: string) => Promise<void>;
  putBytes: (key: string, bytes: Uint8Array, headers: ObjectHeaders) => Promise<void>;
  remove: (keys: readonly string[]) => Promise<void>;
  removePrefix: (prefix: string) => Promise<void>;
  ensureBucket: (allowedOrigins: readonly string[]) => Promise<void>;
};

const DELETE_BATCH_SIZE = 1000;
const INTERNAL_READ_TTL_SECONDS = 900;

function isNotFound(err: unknown): boolean {
  return err instanceof S3ServiceException && err.$metadata.httpStatusCode === 404;
}

function createClient(config: StorageConfig, endpoint: string | undefined): S3Client {
  return new S3Client({
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    ...(endpoint ? { endpoint } : {}),
  });
}

function locationConstraint(region: string): BucketLocationConstraint | undefined {
  if (region === "us-east-1") return undefined;
  return Object.values(BucketLocationConstraint).find((value) => value === region);
}

function expiresIn(seconds: number): Date {
  return new Date(Date.now() + seconds * 1000);
}

export function createObjectStorage(config: StorageConfig): ObjectStorage {
  const client = createClient(config, config.endpoint);
  const signer = createClient(config, config.publicEndpoint ?? config.endpoint);
  const Bucket = config.bucket;

  return {
    presignUpload: async (key, contentType, sizeBytes) => ({
      url: await getSignedUrl(
        signer,
        new PutObjectCommand({
          Bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: sizeBytes,
        }),
        { expiresIn: config.uploadUrlTtlSeconds },
      ),
      expiresAt: expiresIn(config.uploadUrlTtlSeconds),
    }),

    presignDownload: async (key, downloadName) => ({
      url: await getSignedUrl(
        signer,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ...(downloadName
            ? { ResponseContentDisposition: `attachment; filename="${downloadName}"` }
            : {}),
        }),
        { expiresIn: config.audioUrlTtlSeconds },
      ),
      expiresAt: expiresIn(config.audioUrlTtlSeconds),
    }),

    presignInternalRead: (key) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
        expiresIn: INTERNAL_READ_TTL_SECONDS,
      }),

    stat: async (key) => {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return {
          sizeBytes: head.ContentLength ?? 0,
          contentType: head.ContentType,
          lastModified: head.LastModified,
        };
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    openStream: async (key) => {
      const object = await client.send(new GetObjectCommand({ Bucket, Key: key }));
      if (!object.Body) throw new Error(`Object ${key} has no body`);
      return object.Body.transformToWebStream();
    },

    putText: async (key, text, contentType) => {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: text, ContentType: contentType }),
      );
    },

    putBytes: async (key, bytes, { contentType, contentEncoding }) => {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: bytes,
          ContentType: contentType,
          ...(contentEncoding ? { ContentEncoding: contentEncoding } : {}),
        }),
      );
    },

    remove: async (keys) => {
      for (let start = 0; start < keys.length; start += DELETE_BATCH_SIZE) {
        const batch = keys.slice(start, start + DELETE_BATCH_SIZE);
        await client.send(
          new DeleteObjectsCommand({
            Bucket,
            Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
          }),
        );
      }
    },

    removePrefix: async (prefix) => {
      let token: string | undefined;
      do {
        const listed = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }),
        );
        const objects = (listed.Contents ?? []).flatMap((item) =>
          item.Key ? [{ Key: item.Key }] : [],
        );
        if (objects.length > 0) {
          await client.send(
            new DeleteObjectsCommand({ Bucket, Delete: { Objects: objects, Quiet: true } }),
          );
        }
        token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
      } while (token);
    },

    ensureBucket: async (allowedOrigins) => {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch (err) {
        if (!isNotFound(err)) throw err;
        const LocationConstraint = locationConstraint(config.region);
        await client.send(
          new CreateBucketCommand({
            Bucket,
            ...(LocationConstraint ? { CreateBucketConfiguration: { LocationConstraint } } : {}),
          }),
        );
      }
      await client.send(
        new PutBucketCorsCommand({
          Bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [...allowedOrigins],
                AllowedMethods: ["GET", "HEAD", "PUT"],
                AllowedHeaders: ["*"],
                ExposeHeaders: ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    },
  };
}
