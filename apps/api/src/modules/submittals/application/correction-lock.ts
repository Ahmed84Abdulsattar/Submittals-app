import type { LogType } from '@innovo/domain';
import { SyncRunningError } from '../domain/errors';
import type { LogLock } from './ports';

/**
 * ADR-0012, risk R-DB1 (database testing C1/C2): a correction write (create, withdraw, resolve) takes the sync's lock of its project + log before it reads
 * the rows and corrections it writes, so it serialises with a sync of that log: it lands before the sync (which then
 * reconciles it, ADR-0012) or after it (on the new Excel values), and the two never lock rows in opposite order. The
 * wait is bounded: a sync that keeps the lock answers SYNC_IN_PROGRESS and the transaction rolls back.
 */
export async function holdLogForCorrection(lock: LogLock, projectId: string, logType: LogType): Promise<void> {
  if (!(await lock.acquireWithin(projectId, logType))) throw new SyncRunningError();
}
