import type { DbClient } from '../transaction-runner';

/**
 * The per-log advisory lock (ADR-0012, risk R-DB1 (database testing C1/C2)): every sync of a project + log type, and every Technical Manager correction of
 * a row of that log, takes it as the first statement of its transaction, so they run one after the other and always
 * take it before any row lock (no deadlock). Transaction-scoped: released at COMMIT / ROLLBACK; re-entrant in the same
 * transaction. ONE definition of the name and the SQL: the hash must never change between the api and the worker.
 */

/** `scope` = `<projectId>:<logType>`; a first import of an unknown Project Code passes the code (or the file id). */
export const logLockName = (scope: string): string => `sync:${scope}`;

/** Waits for the lock (bounded only by the transaction's lock_timeout). */
export async function lockLog(db: DbClient, scope: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${logLockName(scope)}, 0))`;
}

/** False when another transaction holds it (a manual sync answers SYNC_IN_PROGRESS instead of queueing). */
export async function tryLockLog(db: DbClient, scope: string): Promise<boolean> {
  const rows = await db.$queryRaw<{ locked: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${logLockName(scope)}, 0)) AS locked`;
  return rows[0]?.locked === true;
}

/**
 * The project's own Lists (reference set, groups, categories, items, status codes, locations) are replaced by every
 * sync of ANY of its logs; SD, MS and AB syncs hold different log locks, so this second lock serialises the replacement.
 * Always taken after the log lock (never the other way round), so the two cannot deadlock.
 */
export async function lockProjectLists(db: DbClient, projectId: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lists:${projectId}`}, 0))`;
}
