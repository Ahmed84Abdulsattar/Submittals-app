import type { LogType } from '@innovo/domain';
import type { LegacyMapping } from '@innovo/importer';
import type { JsonObject } from '../../../platform/json';

/** Audit, legacy mappings, pending uploads, lock, unit of work and settings ports of `importing` (re-exported by ports.ts). */

export interface Page<T> {
  readonly items: T[];
  readonly total: number;
}

export interface Window {
  readonly skip: number;
  readonly take: number;
}

/** Where a version of a SharePoint file sits. */
export interface SharePointItem {
  readonly itemId: string;
  readonly eTag: string;
  readonly path: string;
}

/** One line of the append-only audit trail (who decided what on which run). */
export interface AuditEntry {
  /** Null only for a deleted file that belonged to no project. */
  readonly projectId: string | null;
  readonly actorId: string | null;
  /** `legacy.switched` puts an old-format log aside, `legacy.restored` brings it back (ADR-0011 A4). */
  readonly action:
    | 'sync.hold.confirmed'
    | 'sync.hold.rejected'
    | 'legacy.switched'
    | 'legacy.restored'
    | 'legacy.mapping.saved'
    | 'import.committed'
    | 'import.undone'
    | 'import.reused'
    | 'source-file.deleted'
    | 'review.accepted'
    | 'review.rejected';
  readonly runId: string;
  readonly detail: JsonObject;
}

export interface ImportAudit {
  record(entry: AuditEntry): Promise<void>;
}
export const IMPORT_AUDIT = Symbol('IMPORT_AUDIT');

/** The column mapping an admin confirmed for a project + log type: data, not code (ADR-0011 amendment, D23). */
export interface LegacyMappings {
  find(projectCode: string, logType: LogType): Promise<LegacyMapping | null>;
  /** Every saved mapping of the project (one per log type) with when it was last saved (ISO). */
  listFor(projectCode: string): Promise<{ readonly mapping: LegacyMapping; readonly savedAt: string }[]>;
  /** Saves (or replaces) the mapping; returns its profile id and the new version (1, 2, ...). */
  save(projectCode: string, mapping: LegacyMapping, userId: string | null): Promise<{ readonly profileId: string; readonly version: number }>;
}
export const LEGACY_MAPPINGS = Symbol('LEGACY_MAPPINGS');

/** An upload that needs the admin's mapping: kept for 24 hours so the confirmation does not need the file again. */
export interface PendingUpload {
  readonly uploadId: string;
  /** Null for an analysed upload (D30): the project is chosen at the commit. */
  readonly projectId: string | null;
  readonly fileName: string;
  readonly logType: LogType | null;
  /** Who uploaded it (an analysed upload is committed by the same person, or an admin). */
  readonly uploadedBy?: string | null;
  readonly format?: 'UNIFIED' | 'LEGACY';
  /** The name the file gives its project (unified C3), for creating it at the commit. */
  readonly projectName?: string | null;
  /** Reference of the kept bytes (SourceFilesPort.download). */
  readonly storageKey: string;
  readonly createdAt: string;
}

export interface PendingUploads {
  save(upload: PendingUpload): Promise<void>;
  /** Null when unknown, of another project, or older than 24 hours. */
  find(uploadId: string, projectId: string, now: Date): Promise<PendingUpload | null>;
  /** Null when unknown or older than 24 hours (the analysed upload of D30 has no project yet). */
  findById(uploadId: string, now: Date): Promise<PendingUpload | null>;
  delete(uploadId: string): Promise<void>;
}
export const PENDING_UPLOADS = Symbol('PENDING_UPLOADS');

/** Serialises syncs of one project + log (advisory lock, released at the end of the transaction). */
export interface RunLock {
  /** Waits for the lock. */
  acquire(key: string): Promise<void>;
  /** False when another transaction holds it. */
  tryAcquire(key: string): Promise<boolean>;
}
export const RUN_LOCK = Symbol('RUN_LOCK');

export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const IMPORT_UNIT_OF_WORK = Symbol('IMPORT_UNIT_OF_WORK');

/** Safety-hold thresholds (ADR-0008 A1): configuration of the deployment. */
export interface ImportSettings {
  readonly manyRemoved: number;
  readonly tooManySkipped: number;
}
export const IMPORT_SETTINGS = Symbol('IMPORT_SETTINGS');
