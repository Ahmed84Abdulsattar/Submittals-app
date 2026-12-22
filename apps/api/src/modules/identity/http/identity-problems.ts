import { PasswordRuleIdSchema } from '@innovo/contracts';
import type { DomainProblemTable } from '../../../common';
import { OwnAccountError, PasswordTooWeakError } from '../domain';

/** How the identity business errors are answered; the field is the input of the form the rule points at. */
export const IDENTITY_PROBLEMS: DomainProblemTable = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  EMAIL_DOMAIN_NOT_ALLOWED: { problem: 'EMAIL_DOMAIN_NOT_ALLOWED', field: 'email' },
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  LAST_ADMIN: 'CONFLICT',
  // `status` (disable) or `role` (demote): the screen says which of the two was refused.
  OWN_ACCOUNT: { problem: 'CONFLICT', field: (error) => (error instanceof OwnAccountError ? error.change : '') },
  USER_NOT_FOUND: 'NOT_FOUND',
  UNKNOWN_PROJECTS: { problem: 'VALIDATION_FAILED', field: 'projectIds' },
  // D61: the answer names the unmet rules, so the form lists them under the New password field.
  PASSWORD_TOO_WEAK: {
    problem: 'PASSWORD_TOO_WEAK',
    field: 'newPassword',
    extend: (error) =>
      error instanceof PasswordTooWeakError ? { failedRules: PasswordRuleIdSchema.array().parse(error.failedRules) } : {},
  },
};
