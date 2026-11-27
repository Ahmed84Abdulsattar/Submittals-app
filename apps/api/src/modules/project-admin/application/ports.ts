/**
 * Runs the delete in ONE database transaction in purge mode: the append-only corrections and month snapshots accept a
 * DELETE only there (migration 20261119110000_purge_guard). Every module's purge joins it (ambient transaction).
 */
export interface PurgeTransaction {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const PURGE_TRANSACTION = Symbol('PURGE_TRANSACTION');

export interface DeletionAuditEntry {
  readonly actorId: string;
  readonly projectId: string;
  readonly after: Record<string, unknown>;
}

/** Writes `project.deleted` to the audit log (inside the purge transaction; audit rows are never deleted). */
export interface DeletionAudit {
  recordDeleted(entry: DeletionAuditEntry): Promise<void>;
}
export const DELETION_AUDIT = Symbol('DELETION_AUDIT');

/** After the commit: the stored bytes (attachments, kept log files) and the KPI read models. */
export interface AfterDeletion {
  /** Best effort: a key that cannot be removed is logged, never thrown (the delete is already committed). */
  removeStoredBytes(storageKeys: readonly string[]): Promise<void>;
  /** Rebuilds the KPI read models without the project. */
  refreshReadModels(): Promise<void>;
}
export const AFTER_DELETION = Symbol('AFTER_DELETION');
