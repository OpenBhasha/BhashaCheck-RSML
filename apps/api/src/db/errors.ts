type PostgresError = { code?: unknown; constraint?: unknown };

function postgresCause(err: unknown): PostgresError | null {
  const cause = err instanceof Error && err.cause !== undefined ? err.cause : err;
  return typeof cause === "object" && cause !== null ? cause : null;
}

export function isUniqueViolation(err: unknown, constraint: string): boolean {
  const cause = postgresCause(err);
  return cause?.code === "23505" && cause.constraint === constraint;
}

export function isForeignKeyViolation(err: unknown, constraint: string): boolean {
  const cause = postgresCause(err);
  return cause?.code === "23503" && cause.constraint === constraint;
}
