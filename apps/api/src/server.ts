import path from "node:path";
import { createApp } from "./app";
import { loadConfig } from "./config/env";
import { migrateDatabase, openDatabase } from "./db/client";
import { createLogger } from "./lib/logger";

const config = loadConfig(process.env);
const logger = createLogger(config);

const database = openDatabase(config.databaseUrl, logger);
await migrateDatabase(database.db, path.resolve(import.meta.dirname, "../drizzle"));

const app = createApp({ config, db: database.db, logger });
const server = app.listen(config.port, () => {
  logger.info({ port: config.port }, "api listening");
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "shutting down");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await database.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
