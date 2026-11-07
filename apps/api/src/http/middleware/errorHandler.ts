import type { ApiError, ErrorCode } from "@bhashacheck/contracts";
import type { ErrorRequestHandler, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../../lib/errors";

type BodyParserError = Error & { status: number; type: string };

function isBodyParserError(err: unknown): err is BodyParserError {
  return (
    err instanceof Error &&
    typeof (err as Partial<BodyParserError>).status === "number" &&
    typeof (err as Partial<BodyParserError>).type === "string"
  );
}

function send(res: Response, status: number, code: ErrorCode, message: string, details?: unknown) {
  const body: ApiError = {
    error: { code, message, ...(details === undefined ? {} : { details }) },
  };
  res.status(status).json(body);
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (err instanceof AppError) {
    send(res, err.status, err.code, err.message, err.details);
    return;
  }
  if (err instanceof ZodError) {
    const issues = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    send(res, 400, "VALIDATION", "Invalid request", issues);
    return;
  }
  if (isBodyParserError(err) && err.status === 413) {
    send(res, 413, "PAYLOAD_TOO_LARGE", "Request body is too large");
    return;
  }
  if (isBodyParserError(err) && err.status === 400) {
    send(res, 400, "VALIDATION", "Malformed request body");
    return;
  }
  req.log.error({ err }, "unhandled error");
  send(res, 500, "INTERNAL", "Something went wrong");
};
