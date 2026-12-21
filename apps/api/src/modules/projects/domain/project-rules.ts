import { ratio } from '@innovo/domain';
import { ProjectStatusChangeNotAllowedError } from './errors';

export type ProjectStatus = 'PENDING' | 'ACTIVE' | 'ARCHIVED';

/** One group of the latest-row counts of the KPI read model (all counts, no rates). */
export interface LatestCountRow {
  readonly kpiCategory: string;
  readonly rows: number;
  readonly overdueRows: number;
}

export interface ProjectCounts {
  readonly total: number;
  readonly approved: number;
  readonly underReview: number;
  readonly reviseOrRejected: number;
  readonly overdue: number;
  /** Approved / all latest rows (incl. NS and E, confirmed Q8); null when there are none. */
  readonly approvalRate: number | null;
}

const sumWhere = (rows: readonly LatestCountRow[], category: string): number =>
  rows.filter((r) => r.kpiCategory === category).reduce((sum, r) => sum + r.rows, 0);

/** Counts of latest (L) rows of both logs for the project list. The rate comes from `@innovo/domain` (one place). */
export function summariseCounts(rows: readonly LatestCountRow[]): ProjectCounts {
  const total = rows.reduce((sum, r) => sum + r.rows, 0);
  const approved = sumWhere(rows, 'APPROVED');
  return {
    total,
    approved,
    underReview: sumWhere(rows, 'UNDER_REVIEW'),
    reviseOrRejected: sumWhere(rows, 'REJECTED'),
    overdue: rows.reduce((sum, r) => sum + r.overdueRows, 0),
    approvalRate: ratio(approved, total),
  };
}

export type RunState =
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'SUCCEEDED_WITH_WARNINGS'
  | 'NEEDS_CONFIRMATION'
  | 'REJECTED'
  | 'FAILED'
  | 'DRY_RUN'
  | 'DISCARDED';

export type ProjectSyncState = 'NEVER_SYNCED' | 'OK' | 'WARNINGS' | 'NEEDS_CONFIRMATION' | 'FAILED';

/**
 * Runs that say nothing about the state of the data: dry runs, discarded holds and runs still going. The project list's
 * query leaves them out too (prisma-project-figures.ts), so the newest run it picks per log is one that counts.
 */
export const IGNORED_RUN_STATES: readonly RunState[] = ['DRY_RUN', 'DISCARDED', 'RUNNING'];

/**
 * The sync state of a project from the newest finished run of each (log type, source). A hold beats a failure, a
 * failure beats warnings.
 */
export function syncStateOf(latestRuns: readonly RunState[]): ProjectSyncState {
  const states = latestRuns.filter((s) => !IGNORED_RUN_STATES.includes(s));
  if (states.length === 0) return 'NEVER_SYNCED';
  if (states.includes('NEEDS_CONFIRMATION')) return 'NEEDS_CONFIRMATION';
  if (states.some((s) => s === 'FAILED' || s === 'REJECTED')) return 'FAILED';
  return states.includes('SUCCEEDED_WITH_WARNINGS') ? 'WARNINGS' : 'OK';
}

/**
 * ACTIVE <-> ARCHIVED (D34). Nothing becomes PENDING: there is no approval step any more (product owner, 18 Dec 2026); a
 * project left PENDING from before may be set ACTIVE or ARCHIVED. Same status is a no-op.
 */
export function assertStatusChange(from: ProjectStatus, to: ProjectStatus): void {
  if (from === to) return;
  if (to === 'PENDING') throw new ProjectStatusChangeNotAllowedError(from, to);
}

/**
 * When a log of the project was last read into the app (ISO), null when never. A current-template file stamps the project
 * itself; an old-format log is only ever uploaded by hand and leaves that stamp empty, so its own import time counts too.
 */
export function lastUpdateOf(synced: Date | null, oldFormatImport: Date | undefined): string | null {
  const newest = Math.max(synced?.getTime() ?? 0, oldFormatImport?.getTime() ?? 0);
  return newest === 0 ? null : new Date(newest).toISOString();
}
