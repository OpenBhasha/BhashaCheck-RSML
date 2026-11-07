import { pino, type Logger } from "pino";
import type { Config } from "../config/env";

export type { Logger };

export function createLogger(config: Pick<Config, "nodeEnv" | "logLevel">): Logger {
  if (config.nodeEnv === "development") {
    return pino({ level: config.logLevel, transport: { target: "pino-pretty" } });
  }
  return pino({ level: config.logLevel });
}
