import { LoginSchema, checkPassword, passwordNeedsMessage } from '@innovo/contracts';
import { ApiError, SERVICE_BUSY_MESSAGE, isApiUnreachable, isServiceBusy } from '@/shared/api';
import { authMessages as m } from '../messages';

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export interface LoginDraft {
  email: string;
  password: string;
}

export interface ChangeDraft {
  currentPassword: string;
  newPassword: string;
  confirm: string;
}

/** Validates with the API's own schema; the messages are the screen's wording, not Zod's. */
export function checkLogin(draft: LoginDraft): FieldErrors<keyof LoginDraft> {
  const errors: FieldErrors<keyof LoginDraft> = {};
  if (draft.email.trim() === '') errors.email = m.login.emailRequired;
  else if (!LoginSchema.shape.email.safeParse(draft.email).success) {
    errors.email = m.login.emailInvalid;
  }
  if (draft.password === '') errors.password = m.login.passwordRequired;
  return errors;
}

/**
 * Checks the change-password form before it is sent: the current password is given, the new one meets every rule of
 * the policy (D61, the same check as the API, from @innovo/contracts) and the confirmation matches.
 */
export function checkChange(draft: ChangeDraft, email: string | undefined): FieldErrors<keyof ChangeDraft> {
  const errors: FieldErrors<keyof ChangeDraft> = {};
  if (draft.currentPassword === '') errors.currentPassword = m.change.currentRequired;
  const failed = checkPassword(draft.newPassword, { email, currentPassword: draft.currentPassword || undefined });
  if (failed.length > 0) errors.newPassword = passwordNeedsMessage(failed);
  if (draft.confirm !== draft.newPassword) errors.confirm = m.change.mismatch;
  return errors;
}

/** The message of a failed sign-in, by the API's stable code. */
export function loginFailure(error: unknown): string {
  if (isApiUnreachable(error)) return m.login.serverUnavailable;
  if (isServiceBusy(error)) return SERVICE_BUSY_MESSAGE;
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_LOCKED') return m.login.accountLocked;
    if (error.code === 'INVALID_CREDENTIALS') return m.login.invalidCredentials;
    // D58: the API limits sign-in attempts per client address (429 TOO_MANY_REQUESTS).
    // The API's detail says how long to wait (Retry-After); our sentence when it sent none.
    if (error.status === 429) return error.problem?.detail ?? m.login.tooManyAttempts;
  }
  return m.login.failed;
}

/** Field message of a failed password change (the wrong current password, or a rule the server enforces). */
export function changeFailure(error: unknown): FieldErrors<keyof ChangeDraft | 'form'> {
  if (isServiceBusy(error)) return { form: SERVICE_BUSY_MESSAGE };
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return { currentPassword: m.change.wrongCurrent };
    const first = error.problem?.errors?.[0];
    // D61: the API's policy answer (422) names the unmet rules; it is the New password field's message.
    if (error.code === 'PASSWORD_TOO_WEAK') return { newPassword: first?.message ?? error.reason.message };
    if (error.status === 429) return { form: error.problem?.detail ?? m.login.tooManyAttempts };
    if (error.code === 'VALIDATION_FAILED' && first) return { newPassword: first.message };
  }
  return { form: m.change.failed };
}
