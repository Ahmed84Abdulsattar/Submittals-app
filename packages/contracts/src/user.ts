import { z } from 'zod';
import { IdListSchema, IdSchema, listOf } from './common';
import { MAX_PASSWORD_LENGTH } from './password';
import { RoleSchema } from './reference';

/**
 * Users and sign-in (ADR-0013): local accounts only, no SSO. An admin creates each user with an e-mail on the allowed
 * domain (`ALLOWED_EMAIL_DOMAIN`, default `innovogroup.com`); the system generates a random password that is shown
 * once; the user must change it at the first login. Passwords are never part of a user and never listed.
 */

export const DEFAULT_ALLOWED_EMAIL_DOMAIN = 'innovogroup.com';
/** Failed sign-ins in a row that lock the account (423 ACCOUNT_LOCKED) for `LOCKOUT_MINUTES`; an admin reset unlocks at once. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export const UserStatusSchema = z.enum(['ACTIVE', 'DISABLED']);

/** GET /users (admin). `projectIds` = the projects the user is a member of (admins see every project). */
export const UserSchema = z.object({
  id: IdSchema,
  email: z.string(),
  name: z.string(),
  role: RoleSchema,
  status: UserStatusSchema,
  mustChangePassword: z.boolean(),
  projectIds: z.array(IdSchema),
});
export const UserListSchema = listOf(UserSchema);

const email = z.string().trim().min(3).max(254).email();

/** POST /users (admin). 400 EMAIL_DOMAIN_NOT_ALLOWED, 409 EMAIL_TAKEN. */
export const CreateUserSchema = z.strictObject({
  email,
  name: z.string().trim().min(1).max(120),
  role: RoleSchema,
  projectIds: IdListSchema.default([]),
});

/** The temporary password is returned this once; the server keeps only a hash. */
export const CreatedUserSchema = z.object({
  user: UserSchema,
  temporaryPassword: z.string(),
});

/** POST /users/{id}/reset-password (admin): new temporary password, account unlocked, must change at next login. */
export const ResetPasswordResponseSchema = z.object({ temporaryPassword: z.string() });

/** PATCH /users/{id} (admin). Disabling a user ends their access; the last active admin cannot be disabled or demoted. */
export const UpdateUserSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  role: RoleSchema.optional(),
  status: UserStatusSchema.optional(),
  projectIds: IdListSchema.optional(),
});

/** POST /auth/login. 401 INVALID_CREDENTIALS, 423 ACCOUNT_LOCKED. Answers the caller (`Me`, with `mustChangePassword`). */
export const LoginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

/**
 * POST /auth/change-password: the current password and a new one. The new one must meet the password rule
 * (password.ts, D61): the server checks it with the caller's e-mail and current password and answers 422
 * PASSWORD_TOO_WEAK with `failedRules`, so this body schema only bounds the length. Forms use `strongPasswordSchema`.
 */
export const ChangePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(MAX_PASSWORD_LENGTH),
  newPassword: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export type UserStatus = z.infer<typeof UserStatusSchema>;
export type User = z.infer<typeof UserSchema>;
export type UserList = z.infer<typeof UserListSchema>;
export type CreateUser = z.input<typeof CreateUserSchema>;
export type CreatedUser = z.infer<typeof CreatedUserSchema>;
export type ResetPasswordResponse = z.infer<typeof ResetPasswordResponseSchema>;
export type UpdateUser = z.infer<typeof UpdateUserSchema>;
export type Login = z.infer<typeof LoginSchema>;
export type ChangePassword = z.infer<typeof ChangePasswordSchema>;
