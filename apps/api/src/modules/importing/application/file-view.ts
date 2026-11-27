import type { LogType } from '@innovo/domain';
import { canUseAgain, plainStatusOf, type PlainFileStatus } from '../domain/file-status';
import type { FileEntry, PersonRef } from './file-catalog';
import type { ReviewCounts } from './review-ports';

const NO_REVIEW: ReviewCounts = { pending: 0, accepted: 0, rejected: 0 };

/** One uploaded file as the Files pages show it (D32), in plain words. */
export interface FileView {
  readonly id: string;
  readonly fileName: string;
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
  readonly status: PlainFileStatus;
  /** Why a Refused file could not be read. */
  readonly refusedReason: string | null;
  /** What the newest import of the file did to the submittals. */
  readonly submittals: { readonly added: number; readonly changed: number; readonly removed: number } | null;
  readonly rowsToReview: number;
  readonly review: ReviewCounts;
  /** Only for a WAITING file: the run an admin confirms or rejects. */
  readonly waitingRunId: string | null;
  readonly canUndo: boolean;
  readonly canUseAgain: boolean;
}

function refusedReason(entry: FileEntry, status: PlainFileStatus): string | null {
  if (status !== 'REFUSED') return null;
  const reject = entry.lastRun?.rejectReason;
  if (reject !== null && reject !== undefined) return reject.message;
  return entry.lastRun?.status === 'DISCARDED' ? 'An administrator refused this file.' : 'The file could not be read.';
}

export function viewOf(entry: FileEntry, review: ReviewCounts | undefined): FileView {
  const status = plainStatusOf({ status: entry.file.status, undoneAt: entry.undoneAt });
  const counts = entry.lastRun?.counts;
  const applied = entry.lastRun?.status === 'SUCCEEDED' || entry.lastRun?.status === 'SUCCEEDED_WITH_WARNINGS';
  const counted = review ?? NO_REVIEW;
  return {
    id: entry.file.id,
    fileName: entry.file.fileName,
    projectId: entry.file.projectId,
    projectCode: entry.projectCode,
    projectName: entry.projectName,
    logType: entry.file.logType,
    format: entry.file.source,
    origin: entry.file.origin,
    uploadedBy: entry.uploadedBy,
    uploadedAt: entry.uploadedAt,
    fileLastSaved: entry.file.lastModifiedAt,
    status,
    refusedReason: refusedReason(entry, status),
    submittals: counts === undefined || !applied ? null : { added: counts.new, changed: counts.changed, removed: counts.removed },
    rowsToReview: counted.pending,
    review: counted,
    waitingRunId: status === 'WAITING' ? (entry.lastRun?.id ?? null) : null,
    canUndo: status === 'IN_USE' && applied,
    canUseAgain: canUseAgain(status) && entry.file.source === 'UNIFIED',
  };
}
