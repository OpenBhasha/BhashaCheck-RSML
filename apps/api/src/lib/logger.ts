import { pino, type Logger, type LoggerOptions } from "pino";
import type { Config } from "../config/env";

export type { Logger };

export const LOG_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];

export function createLogger(config: Pick<Config, "nodeEnv" | "logLevel">): Logger {
  const options: LoggerOptions = {
    level: config.logLevel,
    redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" },
  };
  if (config.nodeEnv === "development") {
    return pino({ ...options, transport: { target: "pino-pretty" } });
  }
  return pino(options);
}
