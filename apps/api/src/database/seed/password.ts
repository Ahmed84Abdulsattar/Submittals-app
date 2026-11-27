import { randomInt } from 'node:crypto';
import { generateTemporaryPassword } from '@innovo/contracts';

/**
 * One-time password of `admin:create` / `admin:reset` (ADR-0013): the same generator as the API's temporary passwords
 * (contracts), cryptographically random (node:crypto), 20 characters without look-alikes, one of each character class,
 * and it always meets the password rule (D61). Given the account's e-mail, it never contains the e-mail name either.
 */
export function generatePassword(email?: string): string {
  return generateTemporaryPassword(randomInt, email);
}
