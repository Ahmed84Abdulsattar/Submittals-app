import type {
  FileAction,
  FileActionPreview as FileActionPreviewDto,
  FileDetail,
  FileSummary,
  ImportHistoryEntry,
  ReviewRow,
} from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import type { FileHistoryEntry } from '../application/file-catalog';
import type { FileView } from '../application/file-view';
import type { FileActionPreview } from '../application/preview-file-action.use-case';
import type { ReviewRowView } from '../application/review-ports';

/** Application views to contract shapes, in the plain words of docs/product/import-area.md. No rules here. */

const LOG_NAME: Readonly<Record<LogType, string>> = { SD: 'Shop Drawing', MS: 'Material', AB: 'As Built' };

/** A file without a project has not been read yet (or is only an analysis): it is not listed. */
export function summaryOf(v: FileView): FileSummary | null {
  if (v.projectId === null || v.projectCode === null) return null;
  return {
    id: v.id,
    fileName: v.fileName,
    project: { id: v.projectId, code: v.projectCode, name: v.projectName ?? v.projectCode },
    logType: v.logType,
    format: v.format,
    origin: v.origin === 'SHAREPOINT' ? 'SHAREPOINT' : 'UPLOAD',
    uploadedBy: v.uploadedBy,
    uploadedAt: v.uploadedAt,
    lastModifiedAt: v.fileLastSaved,
    status: v.status,
    counts: v.submittals ?? { added: 0, changed: 0, removed: 0 },
    rowsToReview: v.rowsToReview,
    refusedReason: v.refusedReason,
    ...(v.waitingRunId === null ? {} : { waitingRunId: v.waitingRunId }),
  };
}

export const summaries = (views: readonly FileView[]): FileSummary[] => views.flatMap((v) => summaryOf(v) ?? []);

function outcomeOf(entry: FileHistoryEntry, newest: boolean, undone: boolean): ImportHistoryEntry['outcome'] {
  switch (entry.run.status) {
    case 'SUCCEEDED':
    case 'SUCCEEDED_WITH_WARNINGS':
      return 'IMPORTED';
    case 'NEEDS_CONFIRMATION':
      return 'WAITING';
    case 'FAILED':
      return 'FAILED';
    case 'DISCARDED':
      return undone && newest ? 'UNDONE' : 'REFUSED';
    default:
      return 'REFUSED';
  }
}

export function historyOf(entries: readonly FileHistoryEntry[], undone: boolean): ImportHistoryEntry[] {
  return entries.map((e, i) => ({
    runId: e.run.id,
    at: e.run.finishedAt ?? e.run.startedAt,
    by: e.by,
    trigger: e.run.trigger,
    outcome: outcomeOf(e, i === 0, undone),
    counts: { added: e.run.counts.new, changed: e.run.counts.changed, removed: e.run.counts.removed },
  }));
}

export function detailOf(view: FileView, entries: readonly FileHistoryEntry[]): FileDetail | null {
  const summary = summaryOf(view);
  if (summary === null) return null;
  const newest = entries[0]?.run;
  return {
    ...summary,
    latestRunId: newest?.id ?? null,
    holds: newest === undefined ? [] : [...newest.holds],
    fileWarnings: newest === undefined ? [] : [...newest.fileWarnings],
    skippedRows: newest?.counts.skipped ?? 0,
    history: historyOf(entries, view.status === 'UNDONE'),
    allowed: { undo: view.canUndo, reuse: view.canUseAgain, delete: true },
  };
}

/** Header labels of the mandatory columns, in the words the review list shows. */
const MISSING_WORDS: Readonly<Record<string, string>> = {
  'Rev.': 'Rev',
  Category: 'Category',
  'Material Item': 'Material Item',
  'Planned Submission Date or Date Submitted': 'Submitted date or planned date',
};

export const plainMissing = (labels: readonly string[]): string[] => labels.map((l) => MISSING_WORDS[l] ?? l);

export function reviewRowOf(row: ReviewRowView): ReviewRow | null {
  if (row.projectId === null) return null;
  return {
    id: row.id,
    fileId: row.fileId,
    project: { id: row.projectId, code: row.projectCode ?? '', name: row.projectName ?? row.projectCode ?? '' },
    logType: row.logType,
    sheet: row.sheet,
    rowNumber: row.rowNumber,
    ref: row.ref,
    rev: row.rev === null ? null : String(row.rev),
    missing: plainMissing(row.missing),
    decision: row.decision,
    decidedBy: row.decidedBy === null ? null : { id: row.decidedBy, name: row.decidedByName ?? '' },
    decidedAt: row.decidedAt,
  };
}

const noSubmittals = (project: string | null, log: LogType): string =>
  `Project ${project ?? ''} will have no ${LOG_NAME[log]} submittals until you upload a file.`;

/** The consequence sentence of the confirm dialog: exactly what will happen, never a silent empty dashboard. */
export function consequenceOf(p: FileActionPreview): string {
  const sharePoint = p.followsSharePoint ? ' It is read again at the next sync while it stays in the SharePoint folder.' : '';
  const back = p.previousFile === null ? '' : `The previous file ${p.previousFile.fileName} will be used again.`;
  const empty = p.logBecomesEmpty ? noSubmittals(p.projectCode, p.logType) : '';
  if (p.action === 'undo') return back !== '' ? back : empty !== '' ? empty : 'Nothing is in use for this log.';
  if (p.action === 'reuse') {
    const replaced = p.replacedFile === null ? '' : ` ${p.replacedFile.fileName} will be kept as a replaced file.`;
    return `${p.fileName} will be used for ${p.projectCode ?? 'the project'} ${LOG_NAME[p.logType]}.${replaced}`;
  }
  const gone = `${p.fileName} and its ${p.removes?.submittals ?? p.submittalsAffected} submittals will be deleted for good.`;
  return [gone, back, empty].filter((t) => t !== '').join(' ') + sharePoint;
}

const ACTION: Readonly<Record<FileActionPreview['action'], FileAction>> = { undo: 'UNDO', reuse: 'REUSE', delete: 'DELETE' };

export function previewOf(p: FileActionPreview): FileActionPreviewDto {
  return {
    action: ACTION[p.action],
    allowed: p.allowed,
    reason: p.reason,
    consequence: consequenceOf(p),
    willUse: p.action === 'reuse' ? { id: p.fileId, fileName: p.fileName } : p.previousFile,
    logBecomesEmpty: p.logBecomesEmpty,
    submittalsAffected: p.removes?.submittals ?? p.submittalsAffected,
    commentsAffected: p.removes?.comments ?? 0,
    correctionsAffected: p.removes?.corrections ?? 0,
    attachmentsAffected: p.removes?.attachments ?? 0,
    permanent: p.removesSubmittals,
  };
}
