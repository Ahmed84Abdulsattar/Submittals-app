import type { SubcontractorMerge } from '@innovo/contracts';
import type { SubcontractorAlias } from '@innovo/domain';

export interface NewSubcontractorMerge extends SubcontractorAlias {
  readonly fromName: string;
  readonly reason: string;
  readonly mergedById: string;
}

/** The names merged by hand (ADR-0015 A2): company-wide, one step deep. */
export interface SubcontractorMergeRepository {
  /** The merges in force, newest first. */
  list(): Promise<readonly SubcontractorMerge[]>;
  /** As `list`, and keeps other admins from merging or undoing until the unit of work ends. */
  listForChange(): Promise<readonly SubcontractorMerge[]>;
  create(merge: NewSubcontractorMerge): Promise<SubcontractorMerge>;
  remove(mergeId: string): Promise<void>;
}
export const SUBCONTRACTOR_MERGES = Symbol('SUBCONTRACTOR_MERGES');

export interface SubcontractorMergeAuditEntry {
  readonly actorId: string;
  readonly action: 'subcontractor.merged' | 'subcontractor.merge_undone';
  readonly mergeId: string;
  readonly reason: string;
  readonly before: Readonly<Record<string, string>> | null;
  readonly after: Readonly<Record<string, string>> | null;
}

export interface SubcontractorMergeAudit {
  record(entry: SubcontractorMergeAuditEntry): Promise<void>;
}
export const SUBCONTRACTOR_MERGE_AUDIT = Symbol('SUBCONTRACTOR_MERGE_AUDIT');

/** Runs a change and its audit entry in one transaction. */
export interface SubcontractorUnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const SUBCONTRACTOR_UNIT_OF_WORK = Symbol('SUBCONTRACTOR_UNIT_OF_WORK');
