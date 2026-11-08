import { loadConfig } from "../config/env";
import { createLogger } from "../lib/logger";
import { createObjectStorage } from "../lib/storage";

const config = loadConfig(process.env);
const logger = createLogger(config);

await createObjectStorage(config.storage).ensureBucket([config.webOrigin]);
logger.info(
  { bucket: config.storage.bucket, allowedOrigin: config.webOrigin },
  "storage bucket ready (created if missing, CORS applied)",
);
