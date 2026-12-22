import type { AuditRecord, AuditTrail } from './audit-trail';
import type { UnitOfWork, UnitOfWorkOptions } from './unit-of-work';

/** Test helpers only (imported by *.test.ts and *.fixture.ts files). */

/** Runs the work as it comes; records how it was asked to run. */
export class ImmediateUnitOfWork implements UnitOfWork {
  readonly runs: (UnitOfWorkOptions | undefined)[] = [];

  run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T> {
    this.runs.push(options);
    return work();
  }
}

/** Keeps every entry in memory, in order. */
export class RecordingAuditTrail implements AuditTrail {
  readonly entries: AuditRecord[] = [];

  record(entry: AuditRecord): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }

  append(entries: readonly AuditRecord[]): Promise<void> {
    this.entries.push(...entries);
    return Promise.resolve();
  }
}
