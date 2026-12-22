import { describe, expect, it } from 'vitest';
import { PrismaAuditTrail, PrismaUnitOfWork } from './prisma-persistence';
import type { TransactionOptions, TransactionRunner } from './transaction-runner';

function fakeRunner() {
  const runs: TransactionOptions[] = [];
  const created: unknown[] = [];
  const auditLog = {
    create: ({ data }: { data: unknown }) => Promise.resolve(void created.push(data)),
    createMany: ({ data }: { data: unknown[] }) => Promise.resolve(void created.push(...data)),
  };
  const runner = {
    run: (work: () => Promise<unknown>, options: TransactionOptions = {}) => {
      runs.push(options);
      return work();
    },
    current: () => ({ auditLog }),
  } as unknown as TransactionRunner;
  return { runner, runs, created };
}

describe('PrismaUnitOfWork', () => {
  it('runs a plain transaction by default, a consistent one (RepeatableRead) and a longer one when asked', async () => {
    const { runner, runs } = fakeRunner();
    const uow = new PrismaUnitOfWork(runner);
    expect(await uow.run(() => Promise.resolve(7))).toBe(7);
    await uow.run(() => Promise.resolve(), { consistent: true, timeoutMs: 120_000 });
    await uow.run(() => Promise.resolve(), { timeoutMs: 5_000 });
    expect(runs).toEqual([{}, { isolationLevel: 'RepeatableRead', timeoutMs: 120_000 }, { timeoutMs: 5_000 }]);
  });
});

describe('PrismaAuditTrail', () => {
  it('writes every field, plain JSON copies of before and after, and null for what is missing', async () => {
    const { runner, created } = fakeRunner();
    const audit = new PrismaAuditTrail(runner);
    await audit.record({
      action: 'issue.closed', entityType: 'issue', entityId: 'i1', projectId: null, actorId: 'u1',
      before: { status: 'OPEN' }, after: { status: 'CLOSED', at: new Date('2026-12-21T08:00:00.000Z') },
    });
    await audit.append([]);
    await audit.append([{ action: 'a.b', entityType: 'x', entityId: 'e', projectId: 'p1', actorId: null, reason: 'why', ip: '10.0.0.1' }]);
    expect(created).toEqual([
      {
        projectId: null, actorId: 'u1', action: 'issue.closed', entityType: 'issue', entityId: 'i1',
        before: { status: 'OPEN' }, after: { status: 'CLOSED', at: '2026-12-21T08:00:00.000Z' }, reason: null, ip: null,
      },
      { projectId: 'p1', actorId: null, action: 'a.b', entityType: 'x', entityId: 'e', before: undefined, after: undefined, reason: 'why', ip: '10.0.0.1' },
    ]);
  });
});
