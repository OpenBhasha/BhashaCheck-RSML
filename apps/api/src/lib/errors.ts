import type { ErrorCode } from "@bhashacheck/contracts";

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, "VALIDATION", message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Not signed in") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(403, "FORBIDDEN", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, "CONFLICT", message, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message: string) {
    super(413, "PAYLOAD_TOO_LARGE", message);
  }
}

export class UnsupportedMediaError extends AppError {
  constructor(message: string) {
    super(415, "UNSUPPORTED_MEDIA", message);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = "Too many attempts, try again later") {
    super(429, "RATE_LIMITED", message);
  }
}

export class RuleViolationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(422, "RULE_VIOLATION", message, details);
  }
}

export class StorageWriteError extends AppError {
  constructor(message: string) {
    super(500, "INTERNAL", message);
  }
}
