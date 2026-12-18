import type { WaitingFileInfo } from '@innovo/contracts';
import { compareWithDashboard, type DashboardCheck, type LogType } from '@innovo/domain';
import { canUseAgain, plainStatusOf, type PlainFileStatus } from '../domain/file-status';
import type { FileEntry, PersonRef } from './file-catalog';
import type { ReviewCounts } from './review-ports';

const NO_REVIEW: ReviewCounts = { pending: 0, accepted: 0, rejected: 0 };

/** One uploaded file as the Files pages show it (D32), in plain words. */
export interface FileView {
  readonly id: string;
  readonly fileName: string;
  /** Folder and name in SharePoint, or `uploads/<name>`. */
  readonly path: string;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly logType: LogType;
  /** UNIFIED = Current template, LEGACY = Old format. */
  readonly format: 'UNIFIED' | 'LEGACY';
  readonly origin: 'SHAREPOINT' | 'UPLOAD' | 'LEGACY_UPLOAD';
  readonly uploadedBy: PersonRef | null;
  readonly uploadedAt: string;
  /** When the file was last saved in Excel. */
  readonly fileLastSaved: string;
  /** When the app noticed that the file left its watched SharePoint folder; null while it is there. */
  readonly missingSince: string | null;
  readonly status: PlainFileStatus;
  /** Why a Refused file could not be read. */
  readonly refusedReason: string | null;
  /** What the newest import of the file did to the submittals; for a WAITING file what confirming it would do. */
  readonly submittals: { readonly added: number; readonly changed: number; readonly removed: number } | null;
  readonly rowsToReview: number;
  readonly review: ReviewCounts;
  /** Only for a WAITING file: the run an admin confirms or rejects. */
  readonly waitingRunId: string | null;
  /** Only for a WAITING file: why it waits and what confirming it does. */
  readonly waiting: WaitingFileInfo | null;
  /** The file's own Dashboard sheet against the app's figures (ADR-0027); null when there is nothing to compare. */
  readonly dashboardCheck: DashboardCheck | null;
  readonly canUndo: boolean;
  readonly canUseAgain: boolean;
}

function refusedReason(entry: FileEntry, status: PlainFileStatus): string | null {
  if (status !== 'REFUSED') return null;
  const reject = entry.lastRun?.rejectReason;
  if (reject !== null && reject !== undefined) return reject.message;
  return entry.lastRun?.status === 'DISCARDED' ? 'An administrator refused this file.' : 'The file could not be read.';
}

/** A held run keeps what it would do in its counts; one held before the submittals were counted knows only its rows. */
function waitingOf(entry: FileEntry, status: PlainFileStatus): WaitingFileInfo | null {
  const run = entry.lastRun;
  if (status !== 'WAITING' || run === null) return null;
  const switched = run.holds.find((h) => h.code === 'LEGACY_SWITCH');
  return {
    holds: [...run.holds],
    rows: run.counts.rows - run.counts.skipped,
    submittals: run.counts.submittals ?? null,
    oldFormat: switched === undefined ? null : { rows: switched.legacyRowsToRetire ?? 0, submittals: run.counts.oldFormatSubmittals ?? null },
  };
}

export function viewOf(entry: FileEntry, review: ReviewCounts | undefined): FileView {
  const status = plainStatusOf({ status: entry.file.status, undoneAt: entry.undoneAt });
  const counts = entry.lastRun?.counts;
  const applied = entry.lastRun?.status === 'SUCCEEDED' || entry.lastRun?.status === 'SUCCEEDED_WITH_WARNINGS';
  const counted = review ?? NO_REVIEW;
  const waiting = waitingOf(entry, status);
  return {
    id: entry.file.id,
    fileName: entry.file.fileName,
    path: entry.file.path,
    projectId: entry.file.projectId,
    projectCode: entry.projectCode,
    projectName: entry.projectName,
    logType: entry.file.logType,
    format: entry.file.source,
    origin: entry.file.origin,
    uploadedBy: entry.uploadedBy,
    uploadedAt: entry.uploadedAt,
    fileLastSaved: entry.file.lastModifiedAt,
    missingSince: entry.missingSince,
    status,
    refusedReason: refusedReason(entry, status),
    submittals: counts === undefined || (!applied && waiting === null) ? null : { added: counts.new, changed: counts.changed, removed: counts.removed },
    rowsToReview: counted.pending,
    review: counted,
    waitingRunId: status === 'WAITING' ? (entry.lastRun?.id ?? null) : null,
    waiting,
    dashboardCheck: entry.dashboardFigures === null ? null : compareWithDashboard(entry.dashboardFigures),
    canUndo: status === 'IN_USE' && applied,
    canUseAgain: canUseAgain(status) && entry.file.source === 'UNIFIED',
  };
}
