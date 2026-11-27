import { Inject, Injectable } from '@nestjs/common';
import { lockLog, TransactionRunner, tryLockLog } from '../../../database';
import type { RunLock, UnitOfWork } from '../application/ports';

/**
 * Transaction-scoped advisory lock per project + log (one sync at a time; the API and the worker are separate
 * processes, so the lock is in PostgreSQL). Released automatically when the sync's transaction ends. The Technical
 * Manager's corrections take the same lock (`lockLog`, ADR-0012, risk R-DB1 (database testing C1/C2)).
 */
@Injectable()
export class PgRunLock implements RunLock {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  acquire(key: string): Promise<void> {
    return lockLog(this.tx.current(), key);
  }

  tryAcquire(key: string): Promise<boolean> {
    return tryLockLog(this.tx.current(), key);
  }
}

/** One database transaction per run: file, rows, corrections, project and run record commit together. */
@Injectable()
export class ImportUnitOfWork implements UnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
