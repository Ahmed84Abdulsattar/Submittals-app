import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaUserDirectory } from './prisma-user-directory';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('PrismaUserDirectory.getUsers', () => {
  it('returns id, email and name and never queries with malformed ids', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: UUID, email: 'a@innovogroup.com', name: 'A' }]);
    const runner = { current: () => ({ user: { findMany } }) } as unknown as TransactionRunner;
    const users = await new PrismaUserDirectory(runner).getUsers([UUID, 'not-a-uuid']);
    expect(users).toEqual([{ id: UUID, email: 'a@innovogroup.com', name: 'A' }]);
    expect(findMany.mock.calls[0]?.[0].where).toEqual({ id: { in: [UUID] } });
    expect(findMany.mock.calls[0]?.[0].select).toEqual({ id: true, email: true, name: true });
  });
});
