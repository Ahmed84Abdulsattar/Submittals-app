/** How a unit of work runs, when the default (ReadCommitted, 60 s) does not fit. */
export interface UnitOfWorkOptions {
  /** Every read sees one state of the database (RepeatableRead), e.g. a month close whose figures and rows must agree. */
  readonly consistent?: boolean;
  /** Longer than the default 60 s before the transaction is rolled back, e.g. a project delete. */
  readonly timeoutMs?: number;
}

/**
 * Port: runs a use case in one database transaction (ADR-0014). Repositories and the audit trail join it, so the change
 * and its audit entry commit together or not at all; a nested run joins the outer transaction. One adapter, provided by
 * the database module for every module.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T>;
}

export const UNIT_OF_WORK = Symbol('UNIT_OF_WORK');
