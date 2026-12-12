import { z } from "zod";
import { emailSchema, newPasswordSchema, userNameSchema, userSchema } from "./users";

export const registerRequestSchema = z.object({
  name: userNameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  user: userSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const accessTokenResponseSchema = z.object({ accessToken: z.string() });
export type AccessTokenResponse = z.infer<typeof accessTokenResponseSchema>;

const resetTokenSchema = z.string().min(20).max(200);

export const passwordResetLinkResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
});
export type PasswordResetLinkResponse = z.infer<typeof passwordResetLinkResponseSchema>;

export const passwordResetLookupRequestSchema = z.object({ token: resetTokenSchema });
export type PasswordResetLookupRequest = z.infer<typeof passwordResetLookupRequestSchema>;

export const passwordResetLookupResponseSchema = z.object({ name: z.string(), email: z.string() });
export type PasswordResetLookupResponse = z.infer<typeof passwordResetLookupResponseSchema>;

export const passwordResetRequestSchema = z.object({
  token: resetTokenSchema,
  newPassword: newPasswordSchema,
});
export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;
