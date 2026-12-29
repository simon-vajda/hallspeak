import { z } from '@hono/zod-openapi';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_NUMBER_PATTERN } from './patterns';

export const AdminUsername = z.string().min(1).max(64).openapi({ example: 'admin' });

export const NewPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH)
  .regex(PASSWORD_NUMBER_PATTERN);

export const SetupBody = z
  .object({ username: AdminUsername, password: NewPassword })
  .openapi('SetupBody');

// Deliberately not NewPassword: the rules govern what may be chosen, and restating them
// here would refuse a stored password the day the rules are tightened. The length ceiling
// is a request-size bound, so it applies on both setup and sign-in.
export const LoginBody = z
  .object({ username: z.string().min(1), password: z.string().min(1).max(PASSWORD_MAX_LENGTH) })
  .openapi('LoginBody');

// Deliberately not NewPassword for the current password, for the reason given on LoginBody.
export const ChangePasswordBody = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: NewPassword,
  })
  .openapi('ChangePasswordBody');

/** `username` only ever accompanies `authenticated: true`. */
export const SessionState = z
  .object({
    configured: z.boolean(),
    authenticated: z.boolean(),
    username: AdminUsername.optional(),
  })
  .openapi('SessionState');
