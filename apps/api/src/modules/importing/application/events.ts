import type { LogType } from '@innovo/domain';
import { defineEvent } from '../../../platform/events';

/**
 * Published events of `importing` (docs/02 §6 step 7, ADR-0014). Owner: data-engineer. Payloads may gain fields
 * (additive); renaming or removing a field needs the architect's approval.
 */

/** A sync run applied a file version: reporting refreshes its read models. */
export type LogSyncedPayload = {
  readonly syncRunId: string;
  readonly projectId: string;
  readonly logType: LogType;
  readonly sourceFileRef: string;
  readonly rowsAdded: number;
  readonly rowsChanged: number;
  readonly rowsRemoved: number;
  readonly warnings: number;
  readonly correctionsResolved: number;
  readonly correctionsInConflict: number;
};

/** A file was rejected (last good data stays live); shown under the Import page's "Needs your attention" (D62). */
export type SyncFailedPayload = {
  readonly syncRunId: string;
  /** Null when the Project Code could not be read. */
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly sourceFileRef: string;
  /** Stable error code, e.g. MISSING_REQUIRED_COLUMN, NO_PROJECT_CODE, UNREADABLE_FILE. */
  readonly reason: string;
};

/** A sync run waits for confirmation (ADR-0008 A1 / A3); nothing was applied. */
export type SyncHeldPayload = {
  readonly syncRunId: string;
  readonly projectId: string;
  readonly logType: LogType;
  readonly hold: 'MANY_ROWS_REMOVED' | 'EMPTY_FILE_WOULD_REMOVE_ALL' | 'TOO_MANY_SKIPPED' | 'LEGACY_SWITCH';
};

export const LogSynced = defineEvent<LogSyncedPayload>('importing.LogSynced');
export const SyncFailed = defineEvent<SyncFailedPayload>('importing.SyncFailed');
export const SyncHeld = defineEvent<SyncHeldPayload>('importing.SyncHeld');
