import { describe, expect, it } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { CORRECTION_LOCK_WAIT, PgLogLock, isLockTimeout } from './pg-log-lock';

/** ADR-0012, risk R-DB1 (database testing C1/C2): the statements the lock sends inside the caller's transaction (the database itself: dbtests). */

interface Sent {
  readonly sql: string;
  readonly values: readonly unknown[];
}

/** A transaction client that records each raw statement; `fail` throws for the statement whose SQL matches it. */
function fakeTx(options: { previous?: string; fail?: { match: string; error: Error } } = {}) {
  const sent: Sent[] = [];
  const run = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    sent.push({ sql, values });
    if (options.fail !== undefined && sql.includes(options.fail.match)) return Promise.reject(options.fail.error);
    return Promise.resolve(sql.includes('current_setting') ? [{ previous: options.previous ?? '0' }] : 1);
  };
  const runner = { current: () => ({ $executeRaw: run, $queryRaw: run }) } as unknown as TransactionRunner;
  return { sent, lock: new PgLogLock(runner) };
}

/** What a Prisma raw query failure looks like through the pg driver adapter (code in the message and the meta). */
function lockTimeoutError(): Error {
  return Object.assign(new Error('Raw query failed. Code: `55P03`. Message: `canceling statement due to lock timeout`'), {
    code: 'P2010',
    meta: { code: '55P03', message: 'canceling statement due to lock timeout' },
  });
}

describe('PgLogLock', () => {
  it('acquire: the transaction-scoped advisory lock of the sync, same statement and hash as the run lock', async () => {
    const { sent, lock } = fakeTx();
    await lock.acquire('p1', 'SD');
    expect(sent).toEqual([{ sql: 'SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', values: ['sync:p1:SD'] }]);
  });

  it('acquireWithin: bounds the wait with lock_timeout, takes the lock, then restores the previous lock_timeout', async () => {
    const { sent, lock } = fakeTx({ previous: '30s' });
    expect(await lock.acquireWithin('p1', 'MS')).toBe(true);
    expect(sent.map((s) => s.values)).toEqual([[], [CORRECTION_LOCK_WAIT], ['sync:p1:MS'], ['30s']]);
    expect(sent[1]?.sql).toContain("set_config('lock_timeout', ?, true)");
    expect(sent[2]?.sql).toContain('pg_advisory_xact_lock');
    expect(sent[3]?.sql).toContain("set_config('lock_timeout', ?, true)");
  });

  it('acquireWithin: false when the wait ran out (the caller throws, the transaction rolls back)', async () => {
    const { sent, lock } = fakeTx({ fail: { match: 'pg_advisory_xact_lock', error: lockTimeoutError() } });
    expect(await lock.acquireWithin('p1', 'SD')).toBe(false);
    expect(sent).toHaveLength(3);
  });

  it('acquireWithin: any other database error is not hidden', async () => {
    const broken = new Error('connection terminated');
    const { lock } = fakeTx({ fail: { match: 'pg_advisory_xact_lock', error: broken } });
    await expect(lock.acquireWithin('p1', 'SD')).rejects.toBe(broken);
  });
});

describe('isLockTimeout', () => {
  it('recognises lock_not_available (55P03) in the message or the meta of the error', () => {
    expect(isLockTimeout(lockTimeoutError())).toBe(true);
    expect(isLockTimeout(Object.assign(new Error('Raw query failed'), { meta: { driverAdapterError: { cause: { originalCode: '55P03' } } } }))).toBe(true);
    expect(isLockTimeout(new Error('canceling statement due to lock timeout'))).toBe(true);
  });

  it('nothing else: a deadlock, a statement timeout, a non-error', () => {
    expect(isLockTimeout(Object.assign(new Error('deadlock detected'), { meta: { code: '40P01' } }))).toBe(false);
    expect(isLockTimeout(new Error('canceling statement due to statement timeout'))).toBe(false);
    expect(isLockTimeout('55P03')).toBe(false);
  });
});
