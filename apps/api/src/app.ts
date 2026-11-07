import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Config } from "./config/env";
import type { Db } from "./db/client";
import { errorHandler } from "./http/middleware/errorHandler";
import { notFound } from "./http/middleware/notFound";
import type { Logger } from "./lib/logger";
import { metaRoutes } from "./modules/meta/meta.routes";

export type AppDeps = {
  config: Pick<Config, "webOrigin">;
  db: Db;
  logger: Logger;
};

export function createApp({ config, db, logger }: AppDeps): Express {
  const app = express();

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(metaRoutes(db));
  app.use("/api/v1", api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
