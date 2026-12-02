import { emailSchema, newPasswordSchema } from "@bhashacheck/contracts";
import { z } from "zod";

function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
}

const booleanFlag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const MEBIBYTE = 1024 * 1024;

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
    SUPER_ADMIN_NAME: z.string().trim().min(1).max(200).default("Super Admin"),
    SUPER_ADMIN_EMAIL: optional(emailSchema),
    SUPER_ADMIN_PASSWORD: optional(newPasswordSchema),
    S3_ENDPOINT: optional(z.url()),
    S3_PUBLIC_ENDPOINT: optional(z.url()),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(3).max(63),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: booleanFlag,
    MAX_AUDIO_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .default(500 * MEBIBYTE),
    UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    AUDIO_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(43200).default(3600),
    FFMPEG_PATH: z.string().min(1).default("ffmpeg"),
    FFMPEG_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  })
  .refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
    message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ",
    path: ["JWT_REFRESH_SECRET"],
  })
  .refine(
    (env) => (env.SUPER_ADMIN_EMAIL === undefined) === (env.SUPER_ADMIN_PASSWORD === undefined),
    {
      message: "Set both SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD, or neither",
      path: ["SUPER_ADMIN_EMAIL"],
    },
  );

type Env = z.infer<typeof envSchema>;

export type AuthConfig = {
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  bcryptRounds: number;
  rateLimitMax: number;
  secureCookies: boolean;
};

export type StorageConfig = {
  endpoint: string | undefined;
  publicEndpoint: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  maxAudioBytes: number;
  uploadUrlTtlSeconds: number;
  audioUrlTtlSeconds: number;
};

export type MediaConfig = {
  ffmpegPath: string;
  ffmpegConcurrency: number;
};

export type SuperAdminSeed = {
  name: string;
  email: string;
  password: string;
};

export type Config = {
  nodeEnv: Env["NODE_ENV"];
  port: number;
  databaseUrl: string;
  webOrigin: string;
  trustProxyHops: number;
  logLevel: Env["LOG_LEVEL"];
  auth: AuthConfig;
  storage: StorageConfig;
  media: MediaConfig;
  superAdmin: SuperAdminSeed | null;
};

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const parsed = result.data;
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    webOrigin: parsed.WEB_ORIGIN,
    trustProxyHops: parsed.TRUST_PROXY_HOPS,
    logLevel: parsed.LOG_LEVEL,
    auth: {
      jwtAccessSecret: parsed.JWT_ACCESS_SECRET,
      jwtRefreshSecret: parsed.JWT_REFRESH_SECRET,
      accessTokenTtlSeconds: parsed.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: parsed.REFRESH_TOKEN_TTL_DAYS,
      bcryptRounds: parsed.BCRYPT_ROUNDS,
      rateLimitMax: parsed.AUTH_RATE_LIMIT_MAX,
      secureCookies: parsed.NODE_ENV === "production",
    },
    storage: {
      endpoint: parsed.S3_ENDPOINT,
      publicEndpoint: parsed.S3_PUBLIC_ENDPOINT,
      region: parsed.S3_REGION,
      bucket: parsed.S3_BUCKET,
      accessKeyId: parsed.S3_ACCESS_KEY_ID,
      secretAccessKey: parsed.S3_SECRET_ACCESS_KEY,
      forcePathStyle: parsed.S3_FORCE_PATH_STYLE,
      maxAudioBytes: parsed.MAX_AUDIO_BYTES,
      uploadUrlTtlSeconds: parsed.UPLOAD_URL_TTL_SECONDS,
      audioUrlTtlSeconds: parsed.AUDIO_URL_TTL_SECONDS,
    },
    media: { ffmpegPath: parsed.FFMPEG_PATH, ffmpegConcurrency: parsed.FFMPEG_CONCURRENCY },
    superAdmin:
      parsed.SUPER_ADMIN_EMAIL && parsed.SUPER_ADMIN_PASSWORD
        ? {
            name: parsed.SUPER_ADMIN_NAME,
            email: parsed.SUPER_ADMIN_EMAIL,
            password: parsed.SUPER_ADMIN_PASSWORD,
          }
        : null,
  };
}
