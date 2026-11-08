import type { UserStatus } from "@bhashacheck/contracts";
import { ForbiddenError } from "../../lib/errors";

const BLOCKED_MESSAGES: Record<Exclude<UserStatus, "approved">, string> = {
  pending: "This account is awaiting approval",
  rejected: "This account was not approved",
  deactivated: "This account has been deactivated",
};

export function assertCanSignIn(status: UserStatus): void {
  if (status === "rejected" || status === "deactivated") {
    throw new ForbiddenError(BLOCKED_MESSAGES[status]);
  }
}

export function assertApproved(status: UserStatus): void {
  if (status !== "approved") throw new ForbiddenError(BLOCKED_MESSAGES[status]);
}
