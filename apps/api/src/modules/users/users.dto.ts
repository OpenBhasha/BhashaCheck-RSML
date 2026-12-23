import type { User } from "@bhashacheck/contracts";
import type { PublicUser } from "./users.repository";

export function toUserDto(user: PublicUser): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    isRoot: user.isRoot,
    approvedAt: user.approvedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}
