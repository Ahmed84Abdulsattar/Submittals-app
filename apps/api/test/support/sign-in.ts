import type { PrismaClient } from '../../src/database';
import { createFirstAdmin } from '../../src/database/seed/admin-create';

export const ADMIN_EMAIL = 'admin@innovogroup.com';
/** The permanent password every test user chooses at the first sign-in. */
export const NEW_PASSWORD = 'A-new-password-for-tests-1';

/** Creates the first admin (as the database CLI does) and returns the generated temporary password. */
export async function seedAdmin(prisma: PrismaClient, email = ADMIN_EMAIL): Promise<string> {
  const result = await createFirstAdmin(prisma, { email, name: 'Test Admin', allowedDomain: 'innovogroup.com' });
  if (!result.created) throw new TypeError(`no first admin: ${result.reason}`);
  return result.password;
}

/** What the HTTP clients of the tests have in common for signing in. */
export interface PasswordClient {
  login(email: string, password: string): Promise<{ readonly status: number }>;
  post(path: string, body?: unknown): Promise<{ readonly status: number }>;
}

/** A first sign-in (ADR-0013): with the temporary password, which is replaced at once. Throws when a step fails. */
export async function signInFirstTime(client: PasswordClient, email: string, temporary: string, password = NEW_PASSWORD): Promise<void> {
  const login = await client.login(email, temporary);
  const changed = await client.post('/auth/change-password', { currentPassword: temporary, newPassword: password });
  if (login.status !== 200 || changed.status >= 300) throw new TypeError(`first sign-in of ${email} failed: ${login.status} / ${changed.status}`);
}

/** Seeds the first admin (as the database CLI does) and signs `client` in as that admin with a permanent password. */
export async function signInFirstAdmin<C extends PasswordClient>(prisma: PrismaClient, client: C, password = NEW_PASSWORD): Promise<C> {
  await signInFirstTime(client, ADMIN_EMAIL, await seedAdmin(prisma), password);
  return client;
}
