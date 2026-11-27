import { describe, expect, it } from 'vitest';
import { logLockName, type TransactionRunner } from '../../../database';
import { buildWorld } from '../application/importing.fixture';
import { msWorkbook, upload } from '../application/workbooks.fixture';
import { PgRunLock } from './run-lock';

/**
 * ADR-0012, risk R-DB1 (database testing C1/C2): the Technical Manager's corrections take the sync's lock with the scope `<projectId>:<logType>` (submittals'
 * PgLogLock); this keeps the run lock on exactly that scope and name, so a correction and a sync always serialise.
 */

function recordingRunner() {
  const sent: { sql: string; values: unknown[] }[] = [];
  const run = (strings: TemplateStringsArray, ...values: unknown[]) => {
    sent.push({ sql: strings.join('?'), values });
    return Promise.resolve([{ locked: true }]);
  };
  return { sent, runner: { current: () => ({ $executeRaw: run, $queryRaw: run }) } as unknown as TransactionRunner };
}

describe('the sync run lock and the corrections lock are one lock', () => {
  it('a run of an existing project locks "<projectId>:<logType>"', async () => {
    const w = buildWorld();
    const project = w.projects.add('i200');
    await w.sync.execute(upload(msWorkbook('i200'), { projectId: project.id }));
    expect(w.lock.keys[0]).toBe(`${project.id}:MS`);
  });

  it('PgRunLock locks that key through the shared lockLog / tryLockLog, name "sync:" + key', async () => {
    const { sent, runner } = recordingRunner();
    const lock = new PgRunLock(runner);
    await lock.acquire('p1:SD');
    await lock.tryAcquire('p1:MS');
    expect(sent.map((s) => s.values)).toEqual([[logLockName('p1:SD')], [logLockName('p1:MS')]]);
    expect(sent[0]?.sql).toBe('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))');
    expect(sent[1]?.sql).toContain('pg_try_advisory_xact_lock(hashtextextended(?, 0))');
  });
});
