import { describe, expect, it } from 'vitest';
import { DomainProblems, toProblem } from '../../../common';
import { EmailDomainNotAllowedError, InvalidCredentialsError, LastAdminError, OwnAccountError, PasswordTooWeakError } from '../domain';
import { IDENTITY_PROBLEMS } from './identity-problems';

const answer = (error: Error) => toProblem(error, new DomainProblems([IDENTITY_PROBLEMS])).body;

describe('IDENTITY_PROBLEMS', () => {
  it('answers a weak password with 422 on newPassword and the failed rules (D61)', () => {
    expect(answer(new PasswordTooWeakError(['length', 'digit'], 'The password needs: ...'))).toMatchObject({
      status: 422,
      code: 'PASSWORD_TOO_WEAK',
      errors: [{ path: 'newPassword', code: 'PASSWORD_TOO_WEAK' }],
      failedRules: ['length', 'digit'],
    });
  });

  it('says which own change was refused, and points a foreign domain at the email field', () => {
    expect(answer(new OwnAccountError('role'))).toMatchObject({ status: 409, errors: [{ path: 'role', code: 'OWN_ACCOUNT' }] });
    expect(answer(new OwnAccountError('status')).errors?.[0]?.path).toBe('status');
    expect(answer(new LastAdminError())).toMatchObject({ status: 409, code: 'CONFLICT', errors: [{ code: 'LAST_ADMIN' }] });
    expect(answer(new EmailDomainNotAllowedError('example.com')).errors?.[0]?.path).toBe('email');
  });

  it('answers a failed sign-in with its own code and no failed rules', () => {
    const body = answer(new InvalidCredentialsError());
    expect(body).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(body).not.toHaveProperty('failedRules');
  });
});
