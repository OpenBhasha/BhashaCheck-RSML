import type { UserRole, UserStatus } from "@bhashacheck/contracts";

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  annotator: "Annotator",
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  pending: "Awaiting approval",
  approved: "Approved",
  rejected: "Rejected",
  deactivated: "Deactivated",
};
