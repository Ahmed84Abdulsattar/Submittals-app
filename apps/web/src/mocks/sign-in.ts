import {
  ChangePasswordSchema,
  LOCKOUT_MINUTES,
  LoginSchema,
  MAX_FAILED_LOGINS,
  checkPassword,
  passwordNeedsMessage,
} from '@innovo/contracts';
import { toMe } from './auth';
import { readBody, type HandlerContext } from './context';
import { MockProblem } from './problem';
import type { StoredUser } from './stored';
import { hashPassword, normaliseEmail, passwordMatches } from './users';

/**
 * Sign-in and change-password (ADR-0013, security review M5); the new password must meet the password rule (D61, 422
 * PASSWORD_TOO_WEAK with `failedRules`, as the API). One failed-attempt counter per e-mail address serves both:
 * five failures lock the address for LOCKOUT_MINUTES, whether or not an account exists behind it, and a wrong
 * current password in change-password counts like a wrong login password. Unknown and wrong-password e-mails take
 * the same path (a hash is always compared) and answer the same way.
 */

/** Compared against when the e-mail is unknown, so the work done does not tell whether an account exists. */
const DUMMY_HASH = `${'0'.repeat(16)}:${'0'.repeat(64)}`;

const invalidCredentials = () =>
  new MockProblem('INVALID_CREDENTIALS', 'Wrong e-mail or password.');

const lockedProblem = () =>
  new MockProblem(
    'ACCOUNT_LOCKED',
    `Too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes or ask an admin to reset the password.`,
  );

/** True while the address is locked; an expired lock is cleared. */
async function isLocked(ctx: HandlerContext, email: string): Promise<boolean> {
  const attempts = await ctx.db.attempts();
  const entry = attempts[email];
  if (entry === undefined || entry.lockedUntil === null) return false;
  if (entry.lockedUntil > ctx.nowIso()) return true;
  await clearAttempts(ctx, email);
  return false;
}

async function recordFailure(ctx: HandlerContext, email: string): Promise<void> {
  const attempts = await ctx.db.attempts();
  const failed = (attempts[email]?.failed ?? 0) + 1;
  const locks = failed >= MAX_FAILED_LOGINS;
  const until = new Date(Date.parse(ctx.nowIso()) + LOCKOUT_MINUTES * 60_000).toISOString();
  await ctx.db.saveAttempts({
    ...attempts,
    [email]: { failed, lockedUntil: locks ? until : null },
  });
}

/** Forgets the failures of an address (a successful sign-in, an admin password reset, an expired lock). */
export async function clearAttempts(ctx: HandlerContext, email: string): Promise<void> {
  const attempts = await ctx.db.attempts();
  await ctx.db.saveAttempts(
    Object.fromEntries(Object.entries(attempts).filter(([key]) => key !== email)),
  );
}

async function replaceUser(ctx: HandlerContext, next: StoredUser): Promise<void> {
  const users = await ctx.db.users();
  await ctx.db.saveUsers(users.map((u) => (u.id === next.id ? next : u)));
}

export async function login(ctx: HandlerContext, request: Request) {
  const { email, password } = await readBody(request, LoginSchema);
  const address = normaliseEmail(email);
  const user = (await ctx.db.users()).find((u) => u.email === address);
  const matches = await passwordMatches(password, user?.passwordHash ?? DUMMY_HASH);
  if (await isLocked(ctx, address)) throw lockedProblem();
  if (user === undefined || user.status === 'DISABLED' || !matches) {
    await recordFailure(ctx, address);
    throw invalidCredentials();
  }
  await clearAttempts(ctx, address);
  await ctx.db.setSessionUser(user.id);
  return toMe(user, await ctx.db.projects());
}

export async function changePassword(ctx: HandlerContext, request: Request): Promise<void> {
  const caller = await ctx.caller(request);
  const { currentPassword, newPassword } = await readBody(request, ChangePasswordSchema);
  const matches = await passwordMatches(currentPassword, caller.passwordHash);
  if (await isLocked(ctx, caller.email)) throw lockedProblem();
  if (!matches) {
    await recordFailure(ctx, caller.email);
    throw invalidCredentials();
  }
  const failedRules = checkPassword(newPassword, { email: caller.email, currentPassword });
  if (failedRules.length > 0) {
    const message = passwordNeedsMessage(failedRules);
    throw new MockProblem(
      'PASSWORD_TOO_WEAK',
      message,
      [{ path: 'newPassword', message, code: 'PASSWORD_TOO_WEAK' }],
      { failedRules },
    );
  }
  await clearAttempts(ctx, caller.email);
  await replaceUser(ctx, {
    ...caller,
    passwordHash: await hashPassword(newPassword),
    mustChangePassword: false,
  });
}
