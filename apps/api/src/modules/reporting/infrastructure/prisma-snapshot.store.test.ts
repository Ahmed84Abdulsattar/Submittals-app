import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaSnapshotStore } from './prisma-snapshot.store';

describe('PrismaSnapshotStore.versions', () => {
  it('reads the columns of the list only: the frozen figures stay in the database', async () => {
    const row = {
      projectId: 'p1', logType: 'MS', month: '2026-09', version: 1, trigger: 'CLOSE', reason: null,
      closedAt: new Date('2026-10-01T08:00:00Z'), closedBy: 'u1',
    };
    const findMany = vi.fn((query: { select: object }) => Promise.resolve([{ ...row, asked: query.select }]));
    const store = new PrismaSnapshotStore({ current: () => ({ monthSnapshot: { findMany } }) } as unknown as TransactionRunner);
    const { closedBy, ...rest } = row;
    expect(await store.versions('p1', { month: '2026-09' })).toEqual([{ ...rest, closedAt: '2026-10-01T08:00:00.000Z', closedById: closedBy }]);
    expect(Object.keys(findMany.mock.calls[0]?.[0].select ?? {}).sort()).toEqual(Object.keys(row).sort());
  });
});
