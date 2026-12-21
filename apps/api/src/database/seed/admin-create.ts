import type { PrismaClient } from '../generated/client';
import { hashPassword } from '../password-hash';
import { generatePassword } from './password';

export interface FirstAdminInput {
  readonly email: string;
  readonly name: string;
  /** ALLOWED_EMAIL_DOMAIN (ADR-0013): the address must be in it. */
  readonly allowedDomain: string;
}

export type FirstAdminResult =
  | { readonly created: true; readonly email: string; readonly password: string }
  | {
      readonly created: false;
      readonly reason: 'ADMIN_EXISTS' | 'EMAIL_TAKEN' | 'EMAIL_INVALID' | 'EMAIL_DOMAIN_NOT_ALLOWED';
    };

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Lower-cased, trimmed address, or the reason it is refused. */
export function checkAdminEmail(raw: string, allowedDomain: string): string | 'EMAIL_INVALID' | 'EMAIL_DOMAIN_NOT_ALLOWED' {
  const email = raw.trim().toLowerCase();
  if (!EMAIL.test(email)) return 'EMAIL_INVALID';
  return email.endsWith(`@${allowedDomain.toLowerCase()}`) ? email : 'EMAIL_DOMAIN_NOT_ALLOWED';
}

/**
 * Production first-admin bootstrap (D58, ADR-0013): creates the first ADMIN with a generated temporary password that the
 * caller prints once (only the argon2id hash is stored) and that must be changed at the first sign-in. Refuses when any
 * administrator exists, so it can never take over or reset an installation. Audited in the same transaction.
 */
export async function createFirstAdmin(prisma: PrismaClient, input: FirstAdminInput): Promise<FirstAdminResult> {
  const email = checkAdminEmail(input.email, input.allowedDomain);
  if (email === 'EMAIL_INVALID' || email === 'EMAIL_DOMAIN_NOT_ALLOWED') return { created: false, reason: email };
  const password = generatePassword(email);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    // Serialises two bootstraps started at the same time (the second one then sees the first admin).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('innovo.first-admin'))`;
    if ((await tx.user.count({ where: { role: 'ADMIN' } })) > 0) return { created: false, reason: 'ADMIN_EXISTS' } as const;
    if ((await tx.user.count({ where: { email } })) > 0) return { created: false, reason: 'EMAIL_TAKEN' } as const;
    const user = await tx.user.create({
      data: { email, name: input.name.trim() || 'Administrator', role: 'ADMIN', passwordHash, mustChangePassword: true },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: { action: 'user.created.cli', entityType: 'user', entityId: user.id, reason: 'first administrator (bootstrap CLI)' },
    });
    return { created: true, email, password } as const;
  });
}
