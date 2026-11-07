import { expect } from "vitest";

export async function expectViolation(action: PromiseLike<unknown>, constraint: string) {
  const error: unknown = await Promise.resolve(action).then(
    () => undefined,
    (err: unknown) => err,
  );
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  expect(cause).toMatchObject({ constraint });
}
