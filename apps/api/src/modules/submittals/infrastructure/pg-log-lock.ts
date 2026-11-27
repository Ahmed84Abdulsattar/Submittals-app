import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { lockLog, TransactionRunner } from '../../../database';
import type { LogLock } from '../application/ports';

/**
 * How long a correction waits for a running sync of its log before it answers 409 SYNC_IN_PROGRESS. A sync of a
 * full log commits in seconds; this keeps a request from hanging behind a stuck one (well under the 60 s transaction limit).
 */
export const CORRECTION_LOCK_WAIT = '10s';

/** PostgreSQL `lock_not_available`: the wait for a lock ran past `lock_timeout`. */
const LOCK_NOT_AVAILABLE = '55P03';

/** True when a database error is a lock wait that ran out (the code is in the driver error Prisma wraps). */
export function isLockTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message.includes(LOCK_NOT_AVAILABLE) || /lock timeout/i.test(error.message)) return true;
  try {
    return JSON.stringify((error as { meta?: unknown }).meta ?? null).includes(LOCK_NOT_AVAILABLE);
  } catch {
    return false;
  }
}

/**
 * The sync's transaction-scoped advisory lock of a project + log (the shared `lockLog` of importing's run lock, scope
 * `<projectId>:<logType>`), taken inside the caller's transaction and released when it ends. Call it inside a unit of work.
 */
@Injectable()
export class PgLogLock implements LogLock {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  acquire(projectId: string, logType: LogType): Promise<void> {
    return lockLog(this.tx.current(), `${projectId}:${logType}`);
  }

  async acquireWithin(projectId: string, logType: LogType): Promise<boolean> {
    const db = this.tx.current();
    const rows = await db.$queryRaw<{ previous: string }[]>`SELECT current_setting('lock_timeout') AS previous`;
    await db.$executeRaw`SELECT set_config('lock_timeout', ${CORRECTION_LOCK_WAIT}, true)`;
    try {
      await this.acquire(projectId, logType);
    } catch (error) {
      if (isLockTimeout(error)) return false;
      throw error;
    }
    // The bounded wait is for this lock only: the rest of the transaction keeps the session's setting.
    await db.$executeRaw`SELECT set_config('lock_timeout', ${rows[0]?.previous ?? '0'}, true)`;
    return true;
  }
}
