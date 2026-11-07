import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { Logger } from "../lib/logger";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

export type DatabaseHandle = {
  db: Db;
  close: () => Promise<void>;
};

export function openDatabase(connectionString: string, logger: Logger): DatabaseHandle {
  const pool = new Pool({ connectionString });
  pool.on("error", (err) => logger.error({ err }, "idle database client error"));
  return {
    db: drizzle({ client: pool, schema, casing: "snake_case" }),
    close: () => pool.end(),
  };
}

export async function migrateDatabase(db: Db, migrationsFolder: string): Promise<void> {
  await migrate(db, { migrationsFolder });
}
