/**
 * One entry of the append-only `audit_log`: who did what to which record, with the values before and after and the
 * reason when one was given. `projectId` null: a company-wide record (users, issues, lessons, subcontractor names).
 */
export interface AuditRecord {
  /** e.g. `project.created`, `correction.withdrawn`, `issue.closed`. */
  readonly action: string;
  /** e.g. `project`, `correction`, `issue`. */
  readonly entityType: string;
  readonly entityId: string;
  readonly projectId: string | null;
  /** Null for a change made by the system (a sync, a job). */
  readonly actorId: string | null;
  readonly before?: object | null;
  readonly after?: object | null;
  readonly reason?: string | null;
  /** The client address, for the security record of account changes. */
  readonly ip?: string | null;
}

/**
 * Port: writes audit entries in the running unit of work (ADR-0014), so the trail commits with the change. One adapter,
 * provided by the database module for every module; the database refuses updates and deletes of entries.
 */
export interface AuditTrail {
  record(entry: AuditRecord): Promise<void>;
  /** Several entries of one change at once (nothing is written for none). */
  append(entries: readonly AuditRecord[]): Promise<void>;
}

export const AUDIT_TRAIL = Symbol('AUDIT_TRAIL');
