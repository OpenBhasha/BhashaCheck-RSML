import { z } from "zod";

export const USER_ROLES = ["super_admin", "admin", "annotator"] as const;
export const ASSIGNABLE_ROLES = ["admin", "annotator"] as const;
export const USER_STATUSES = ["pending", "approved", "rejected", "deactivated"] as const;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

export const userRoleSchema = z.enum(USER_ROLES);
export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES);
export const userStatusSchema = z.enum(USER_STATUSES);

export type UserRole = z.infer<typeof userRoleSchema>;
export type AssignableRole = z.infer<typeof assignableRoleSchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;

export const userNameSchema = z.string().trim().min(1).max(200);

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .refine((value) => utf8ByteLength(value) <= PASSWORD_MAX_BYTES, {
    message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  });

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
  isRoot: z.boolean(),
  approvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export type User = z.infer<typeof userSchema>;

export const userResponseSchema = z.object({ user: userSchema });
export type UserResponse = z.infer<typeof userResponseSchema>;

export const usersResponseSchema = z.object({ users: z.array(userSchema) });
export type UsersResponse = z.infer<typeof usersResponseSchema>;

export const userIdParamsSchema = z.object({ userId: z.uuid() });

export const listUsersQuerySchema = z.object({
  status: userStatusSchema.optional(),
  role: userRoleSchema.optional(),
});

export const approveUserRequestSchema = z.object({ role: userRoleSchema });
export type ApproveUserRequest = z.infer<typeof approveUserRequestSchema>;

export const updateUserRequestSchema = z.object({ role: userRoleSchema });
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

export const updateMeRequestSchema = z.object({ name: userNameSchema });
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: newPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;
