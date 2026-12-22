import { DomainError } from '@innovo/domain';

/** Base of the identity business errors; the HTTP layer maps them by `code` (http/identity-problems.ts). */
export abstract class IdentityError extends DomainError {}

/** Unknown e-mail, wrong password or disabled account: deliberately indistinguishable (no account enumeration). */
export class InvalidCredentialsError extends IdentityError {
  readonly code = 'INVALID_CREDENTIALS';

  constructor() {
    super('Wrong e-mail or password.');
    this.name = 'InvalidCredentialsError';
  }
}

export class AccountLockedError extends IdentityError {
  readonly code = 'ACCOUNT_LOCKED';

  constructor(readonly lockMinutes: number) {
    super(
      `Too many failed attempts. Try again in ${lockMinutes} minutes or ask an admin to reset the password.`,
    );
    this.name = 'AccountLockedError';
  }
}

export class EmailDomainNotAllowedError extends IdentityError {
  readonly code = 'EMAIL_DOMAIN_NOT_ALLOWED';

  constructor(readonly domain: string) {
    super(`E-mail must end with @${domain}.`);
    this.name = 'EmailDomainNotAllowedError';
  }
}

export class EmailTakenError extends IdentityError {
  readonly code = 'EMAIL_TAKEN';

  constructor() {
    super('An account with this e-mail already exists.');
    this.name = 'EmailTakenError';
  }
}

/** The last active admin cannot be disabled or demoted (ADR-0013). */
export class LastAdminError extends IdentityError {
  readonly code = 'LAST_ADMIN';

  constructor() {
    super('The last active admin cannot be disabled or demoted.');
    this.name = 'LastAdminError';
  }
}

/** Administrators cannot disable or demote themselves: one click would shut them out. Another administrator can. */
export class OwnAccountError extends IdentityError {
  readonly code = 'OWN_ACCOUNT';

  constructor(readonly change: 'status' | 'role') {
    super(
      change === 'status'
        ? 'You cannot disable your own account. Ask another administrator.'
        : 'You cannot change your own role. Ask another administrator.',
    );
    this.name = 'OwnAccountError';
  }
}

export class UserNotFoundError extends IdentityError {
  readonly code = 'USER_NOT_FOUND';

  constructor(readonly userId: string) {
    super(`User "${userId}" was not found.`);
    this.name = 'UserNotFoundError';
  }
}

export class UnknownProjectsError extends IdentityError {
  readonly code = 'UNKNOWN_PROJECTS';

  constructor(readonly projectIds: readonly string[]) {
    super(`Unknown projects: ${projectIds.join(', ')}`);
    this.name = 'UnknownProjectsError';
  }
}

/**
 * The new password fails the password rule (D61): `failedRules` are the rule ids of `checkPassword` (contracts), the
 * message is the sentence the user sees ("The password needs: ...").
 */
export class PasswordTooWeakError extends IdentityError {
  readonly code = 'PASSWORD_TOO_WEAK';

  constructor(
    readonly failedRules: readonly string[],
    message: string,
  ) {
    super(message);
    this.name = 'PasswordTooWeakError';
  }
}
