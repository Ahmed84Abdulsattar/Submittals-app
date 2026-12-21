import type { PrismaClient } from '../generated/client';
import { hashPassword } from '../password-hash';
import { generatePassword } from './password';

export type AdminResetResult =
  | { readonly reset: false; readonly reason: 'NO_ADMIN' | 'NOT_AN_ADMIN' }
  | { readonly reset: true; readonly email: string; readonly password: string };

/**
 * Break-glass recovery for a lost administrator password (ADR-0013): only an existing ADMIN is touched. It gets a new
 * generated password (printed once by the caller, only the hash is stored), must change it at the next login, is
 * unlocked and re-activated, and every open session is revoked. The reset is written to the audit log in the same
 * transaction. Run by whoever has shell access to the server; there is no HTTP route for it.
 */
export async function resetAdminPassword(prisma: PrismaClient, email?: string): Promise<AdminResetResult> {
  const admin = email
    ? await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
    : await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (admin === null) return { reset: false, reason: 'NO_ADMIN' };
  if (admin.role !== 'ADMIN') return { reset: false, reason: 'NOT_AN_ADMIN' };

  const password = generatePassword(admin.email);
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: admin.id },
      data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, status: 'ACTIVE' },
    }),
    prisma.session.deleteMany({ where: { userId: admin.id } }),
    prisma.auditLog.create({
      data: { action: 'user.password.reset.cli', entityType: 'user', entityId: admin.id, reason: 'admin reset from the server CLI' },
    }),
  ]);
  return { reset: true, email: admin.email, password };
}
