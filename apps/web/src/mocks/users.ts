import {
  DEFAULT_ALLOWED_EMAIL_DOMAIN,
  generateTemporaryPassword as generateFromRule,
  type Role,
  type User,
} from '@innovo/contracts';
import { canSee } from './auth';
import type { MockDb } from './db';
import { MockProblem } from './problem';
import type { StoredProject, StoredUser } from './stored';

/**
 * Local accounts of the mock (ADR-0013): no SSO, an admin creates each user, the system generates a random temporary
 * password that is shown once. Only a salted SHA-256 hash is stored, never the password. The real backend will use a
 * slow password hash (argon2); the contract is the same.
 */

/** Allowed e-mail domain (`ALLOWED_EMAIL_DOMAIN`); NEXT_PUBLIC_* is inlined only when referenced literally like this. */
export const allowedEmailDomain: string = (
  process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN?.trim() || DEFAULT_ALLOWED_EMAIL_DOMAIN
).toLowerCase();

/** Session value after POST /auth/logout: the mock then answers 401 until somebody logs in (as it does before the first login). */
export const SESSION_LOGGED_OUT = '__logged_out__';
/** Header the contract tests use to act as a demo user without a password (mock only). */
export const USER_HEADER = 'x-mock-user';

/**
 * Demo accounts of the seed. The passwords are public on purpose: demo data only, never used by a real backend. They
 * meet the password rule (D61), so they do not contain the e-mail name.
 */
export const DEMO_ACCOUNTS: readonly {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
  readonly email: string;
  readonly password: string;
}[] = [
  {
    id: 'u-admin',
    name: 'Amira Admin',
    role: 'ADMIN',
    email: `admin@${allowedEmailDomain}`,
    password: 'Demo-Amira-2026!',
  },
  {
    id: 'u-tm',
    name: 'Tariq Technical Manager',
    role: 'TECHNICAL_MANAGER',
    email: `tm@${allowedEmailDomain}`,
    password: 'Demo-Tariq-2026!',
  },
  {
    id: 'u-eng',
    name: 'Elena Engineer',
    role: 'ENGINEER',
    email: `engineer@${allowedEmailDomain}`,
    password: 'Demo-Elena-2026!',
  },
  {
    id: 'u-viewer',
    name: 'Victor Viewer',
    role: 'VIEWER',
    email: `viewer@${allowedEmailDomain}`,
    password: 'Demo-Victor-2026!',
  },
];

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function digest(salt: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  return hex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data)));
}

/** `salt:hash`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(8)));
  return `${salt}:${await digest(salt, password)}`;
}

export async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, expected] = stored.split(':');
  return (
    salt !== undefined && expected !== undefined && (await digest(salt, password)) === expected
  );
}

/** A uniform random integer in [0, max) from Web Crypto (rejection sampling, no modulo bias). */
function secureRandomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const word = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(word);
    const value = word[0] ?? 0;
    if (value < limit) return value % max;
  }
}

/** The API's temporary password (contracts): 20 characters, one of each class, meets the password rule (D61). */
export function generateTemporaryPassword(email: string): string {
  return generateFromRule(secureRandomInt, email);
}

export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

/** True when the address ends with `@<allowed domain>` (case-insensitive). */
export const hasAllowedDomain = (email: string): boolean =>
  normaliseEmail(email).endsWith(`@${allowedEmailDomain}`);

/** Adds the demo accounts to an empty user store. */
export async function seedUsers(db: MockDb): Promise<void> {
  if ((await db.users()).length > 0) return;
  const accounts = await Promise.all(
    DEMO_ACCOUNTS.map(async (a): Promise<StoredUser> => ({
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      status: 'ACTIVE',
      mustChangePassword: false,
      passwordHash: await hashPassword(a.password),
    })),
  );
  await db.saveUsers(accounts);
}

/** The user, or 401 when there is none with that id (a stale session). */
export async function loadUser(db: MockDb, userId: string): Promise<StoredUser> {
  const user = (await db.users()).find((u) => u.id === userId);
  if (!user) throw new MockProblem('UNAUTHENTICATED', `Unknown user "${userId}".`);
  return user;
}

export function toUser(user: StoredUser, projects: readonly StoredProject[]): User {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    projectIds: projects
      .filter((p) => (user.role === 'ADMIN' ? canSee(user, p) : p.memberIds.includes(user.id)))
      .map((p) => p.id),
  };
}
