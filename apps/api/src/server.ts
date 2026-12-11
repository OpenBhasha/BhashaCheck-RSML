import path from "node:path";
import { createApp } from "./app";
import { loadConfig } from "./config/env";
import { migrateDatabase, openDatabase } from "./db/client";
import { createLogger } from "./lib/logger";
import { createObjectStorage } from "./lib/storage";
import { createServices } from "./services";

const config = loadConfig(process.env);
const logger = createLogger(config);

const database = openDatabase(config.databaseUrl, logger);
await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../drizzle"));

const services = createServices({
  db: database.db,
  storage: createObjectStorage(config.storage),
  logger,
  auth: config.auth,
  storageConfig: config.storage,
  media: config.media,
});

if (config.superAdmin) {
  const outcome = await services.users.seedSuperAdmin(config.superAdmin);
  logger.info({ email: config.superAdmin.email, outcome }, "super admin seed");
} else if (!(await services.users.hasSuperAdmin())) {
  logger.warn("no super admin exists; set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD");
}

const app = createApp({ config, db: database.db, logger, services });
const server = app.listen(config.port, () => {
  logger.info({ port: config.port }, "api listening");
});

void services.transcriptImport
  .restoreFromImports()
  .then((outcome) => logger.info(outcome, "restored values from imported files"))
  .catch((err: unknown) => logger.error({ err }, "restoring from imported files failed"));

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "shutting down");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await database.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
