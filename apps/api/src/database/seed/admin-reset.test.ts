import { verify } from '@node-rs/argon2';
import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../generated/client';
import { resetAdminPassword } from './admin-reset';

interface FakeUser {
  id: string;
  email: string;
  role: 'ADMIN' | 'ENGINEER';
  passwordHash: string;
  mustChangePassword: boolean;
  failedLoginCount: number;
  lockedUntil: Date | null;
  status: string;
  createdAt: Date;
}

/** In-memory stand-in for the three Prisma calls the reset uses (no database needed). */
function fakePrisma(users: FakeUser[]) {
  const state = { users, deletedSessionsFor: [] as string[], audits: [] as unknown[] };
  const prisma = {
    user: {
      findUnique: async ({ where }: { where: { email: string } }) => users.find((u) => u.email === where.email) ?? null,
      findFirst: async () =>
        [...users].filter((u) => u.role === 'ADMIN').sort((a, b) => +a.createdAt - +b.createdAt)[0] ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<FakeUser> }) =>
        Object.assign(users.find((u) => u.id === where.id) ?? {}, data),
    },
    session: { deleteMany: async ({ where }: { where: { userId: string } }) => state.deletedSessionsFor.push(where.userId) },
    auditLog: { create: async ({ data }: { data: unknown }) => state.audits.push(data) },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  };
  return { prisma: prisma as unknown as PrismaClient, state };
}

const user = (over: Partial<FakeUser>): FakeUser => ({
  id: 'u1',
  email: 'admin@innovogroup.com',
  role: 'ADMIN',
  passwordHash: 'old',
  mustChangePassword: false,
  failedLoginCount: 5,
  lockedUntil: new Date('2026-11-18T10:00:00Z'),
  status: 'DISABLED',
  createdAt: new Date('2026-11-01T00:00:00Z'),
  ...over,
});

describe('resetAdminPassword (ADR-0013 break-glass)', () => {
  it('refuses when there is no administrator', async () => {
    const { prisma } = fakePrisma([]);
    expect(await resetAdminPassword(prisma)).toEqual({ reset: false, reason: 'NO_ADMIN' });
  });

  it('refuses to reset a user who is not an administrator', async () => {
    const { prisma } = fakePrisma([user({ email: 'eng@innovogroup.com', role: 'ENGINEER' })]);
    expect(await resetAdminPassword(prisma, 'eng@innovogroup.com')).toEqual({ reset: false, reason: 'NOT_AN_ADMIN' });
  });

  it('sets a new generated password (hash only), unlocks, forces a change, signs out and audits', async () => {
    const { prisma, state } = fakePrisma([user({})]);
    const result = await resetAdminPassword(prisma);
    if (!result.reset) throw new Error('expected a reset');
    expect(result.email).toBe('admin@innovogroup.com');
    expect(result.password.length).toBeGreaterThanOrEqual(16);
    const saved = state.users[0];
    expect(saved?.passwordHash).not.toBe(result.password);
    expect(await verify(saved?.passwordHash ?? '', result.password)).toBe(true);
    expect(saved).toMatchObject({ mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, status: 'ACTIVE' });
    expect(state.deletedSessionsFor).toEqual(['u1']);
    expect(state.audits).toEqual([expect.objectContaining({ action: 'user.password.reset.cli', entityId: 'u1' })]);
  });

  it('finds the administrator by e-mail case-insensitively', async () => {
    const { prisma } = fakePrisma([user({})]);
    const result = await resetAdminPassword(prisma, '  Admin@InnovoGroup.com ');
    expect(result.reset).toBe(true);
  });
});
