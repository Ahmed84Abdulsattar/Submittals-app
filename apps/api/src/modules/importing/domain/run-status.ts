/** Rules about the lifecycle of a sync run (contracts SyncRunStatus), pure. */

export type RunStatus =
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'SUCCEEDED_WITH_WARNINGS'
  | 'NEEDS_CONFIRMATION'
  | 'REJECTED'
  | 'FAILED'
  | 'DRY_RUN'
  | 'DISCARDED';

/** A run whose rows were applied. */
export const isApplied = (status: RunStatus): boolean => status === 'SUCCEEDED' || status === 'SUCCEEDED_WITH_WARNINGS';

/** Status of an applied run: clean only when nothing was warned about or skipped. */
export const appliedStatus = (counts: { readonly warnings: number; readonly skipped: number }): RunStatus =>
  counts.warnings === 0 && counts.skipped === 0 ? 'SUCCEEDED' : 'SUCCEEDED_WITH_WARNINGS';

/** What each source file status means for a version that waits for a decision or was only checked. */
export type FileOutcomeStatus = 'ACTIVE' | 'PENDING' | 'REJECTED';

/**
 * The file status that goes with a run result: an applied file is ACTIVE, a held one waits (PENDING), a rejected or
 * dry-run one is REJECTED (it never became the current file).
 */
export function fileStatusFor(status: RunStatus): FileOutcomeStatus {
  if (isApplied(status)) return 'ACTIVE';
  return status === 'NEEDS_CONFIRMATION' ? 'PENDING' : 'REJECTED';
}
