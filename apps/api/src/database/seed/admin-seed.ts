import { hash } from '@node-rs/argon2';
import type { PrismaClient } from '../generated/client';
import { generatePassword } from './password';

export interface AdminSeedInput {
  readonly email: string;
  readonly name: string;
}

export type AdminSeedResult =
  | { readonly created: false; readonly email: string }
  | { readonly created: true; readonly email: string; readonly password: string };

/** argon2id (the library default algorithm) with the OWASP minimum profile (19 MiB, 2 passes, 1 lane); only the hash is stored (ADR-0013). */
export const hashPassword = (password: string): Promise<string> =>
  hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });

/**
 * Creates the first administrator once, with a generated password that the caller prints a single time (ADR-0013).
 * Does nothing when an ADMIN user already exists, so re-running the seed never resets a password.
 */
export async function ensureFirstAdmin(prisma: PrismaClient, input: AdminSeedInput): Promise<AdminSeedResult> {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { email: true } });
  if (existing !== null) return { created: false, email: existing.email };

  const password = generatePassword(email);
  await prisma.user.create({
    data: {
      email,
      name: input.name,
      role: 'ADMIN',
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
    },
  });
  return { created: true, email, password };
}
