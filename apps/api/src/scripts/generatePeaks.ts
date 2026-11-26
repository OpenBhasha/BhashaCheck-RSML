import path from "node:path";
import { loadConfig } from "../config/env";
import { migrateDatabase, openDatabase } from "../db/client";
import { createLogger } from "../lib/logger";
import { createObjectStorage } from "../lib/storage";
import { createServices } from "../services";

const config = loadConfig(process.env);
const logger = createLogger(config);
const database = openDatabase(config.databaseUrl, logger);

try {
  await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../../drizzle"));
  const services = createServices({
    db: database.db,
    storage: createObjectStorage(config.storage),
    logger,
    auth: config.auth,
    storageConfig: config.storage,
    media: config.media,
  });
  const outcome = await services.tasks.generateMissingPeaks();
  logger.info(outcome, "waveform peaks generated for tasks that had none");
} finally {
  await database.close();
}
