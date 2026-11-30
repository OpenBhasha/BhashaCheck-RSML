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
  let tasks = 0;
  let versions = 0;
  for (const task of await services.tasks.listAll()) {
    const registered = await services.transcripts.registerLegacyFiles(task);
    if (registered > 0) tasks += 1;
    versions += registered;
  }
  logger.info({ tasks, versions }, "registered RSML files saved before version history");
} finally {
  await database.close();
}
