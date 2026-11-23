import {
  BHASHACHECK_VERSION,
  type HealthResponse,
  type MetaResponse,
} from "@bhashacheck/contracts";
import { VERSION as RSML_VERSION } from "rsml/core";
import { sql } from "drizzle-orm";
import type { RequestHandler } from "express";
import type { Db } from "../../db/client";

export function healthController(db: Db): RequestHandler {
  return async (_req, res) => {
    await db.execute(sql`select 1`);
    const body: HealthResponse = { status: "ok" };
    res.json(body);
  };
}

export const metaController: RequestHandler = (_req, res) => {
  const body: MetaResponse = { bhashacheckVersion: BHASHACHECK_VERSION, rsmlVersion: RSML_VERSION };
  res.json(body);
};
