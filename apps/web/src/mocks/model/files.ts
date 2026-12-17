import type {
  FileCounts,
  FileStatus,
  FileSummary,
  ImportHistoryEntry,
  ImportOutcome,
  SkippedRow,
  SyncRun,
} from '@innovo/contracts';
import type { MockDb } from '../db';
import type { StoredFile, StoredProject, StoredReviewRow } from '../stored';
import { waitingOf } from '../sync/old-format';

/** The Files area (D32): one project's files with the runs, skipped rows and review decisions that describe them. */
export interface ProjectFiles {
  readonly project: StoredProject;
  readonly files: StoredFile[];
  readonly runs: SyncRun[];
  readonly skipped: SkippedRow[];
  readonly reviewRows: StoredReviewRow[];
}

export async function loadProjectFiles(db: MockDb, project: StoredProject): Promise<ProjectFiles> {
  const [files, runs, skipped, reviewRows] = await Promise.all([
    db.all(project.id, 'files'),
    db.all(project.id, 'runs'),
    db.all(project.id, 'skipped'),
    db.all(project.id, 'reviewRows'),
  ]);
  return { project, files, runs, skipped, reviewRows };
}

export const runOf = (pf: ProjectFiles, file: StoredFile): SyncRun | undefined =>
  pf.runs.find((r) => r.id === file.lastSyncRunId);

/** In use / Replaced / Undone / Waiting for you / Refused, from the stored file and its latest run. */
export function fileStatusOf(file: StoredFile, run: SyncRun | undefined): FileStatus {
  switch (file.status) {
    case 'ACTIVE':
      return 'IN_USE';
    case 'PENDING':
      return 'WAITING';
    case 'SUPERSEDED':
      return run?.status === 'DISCARDED' ? 'UNDONE' : 'REPLACED';
    default:
      return 'REFUSED';
  }
}

/** Only files that are read now or wait for a decision have rows that still matter. */
export const reviewMatters = (status: FileStatus): boolean =>
  status === 'IN_USE' || status === 'WAITING';

/** The reason of a REFUSED file an admin rejected (a decision, not a failed sync: D62). */
export const ADMIN_REJECTED_REASON = 'An admin rejected this file.';

function refusedReason(file: StoredFile, run: SyncRun | undefined): string {
  if (run?.rejectReason != null) return run.rejectReason.message;
  if (run?.status === 'DISCARDED') return ADMIN_REJECTED_REASON;
  if (file.status === 'MISSING') return 'The file is no longer available.';
  return 'The file could not be read.';
}

export const countsOf = (run: SyncRun | undefined): FileCounts => ({
  added: run?.counts.new ?? 0,
  changed: run?.counts.changed ?? 0,
  removed: run?.counts.removed ?? 0,
});

export function summaryOf(pf: ProjectFiles, file: StoredFile): FileSummary {
  const run = runOf(pf, file);
  const status = fileStatusOf(file, run);
  const pending = reviewMatters(status)
    ? pf.reviewRows.filter((r) => r.fileId === file.id && r.decision === 'PENDING').length
    : 0;
  return {
    id: file.id,
    fileName: file.fileName,
    project: { id: pf.project.id, code: pf.project.code, name: pf.project.name },
    logType: file.logType,
    format: file.source,
    origin: file.origin === 'SHAREPOINT' ? 'SHAREPOINT' : 'UPLOAD',
    uploadedBy: file.uploadedBy ?? null,
    uploadedAt: file.uploadedAt ?? run?.startedAt ?? file.lastModified,
    lastModifiedAt: file.lastModified,
    status,
    counts: countsOf(run),
    rowsToReview: pending,
    refusedReason: status === 'REFUSED' ? refusedReason(file, run) : null,
    ...(status === 'WAITING' && run !== undefined ? { waitingRunId: run.id, waiting: waitingOf(run) } : {}),
  };
}

function outcomeOf(run: SyncRun, file: StoredFile): ImportOutcome | null {
  switch (run.status) {
    case 'SUCCEEDED':
    case 'SUCCEEDED_WITH_WARNINGS':
      return 'IMPORTED';
    case 'NEEDS_CONFIRMATION':
      return 'WAITING';
    case 'REJECTED':
      return 'REFUSED';
    case 'DISCARDED':
      return file.status === 'REJECTED' ? 'REFUSED' : 'UNDONE';
    case 'FAILED':
      return 'FAILED';
    default:
      return null;
  }
}

/** Each time the file was read, oldest first. Dry runs and runs in progress are left out. */
export function historyOf(pf: ProjectFiles, file: StoredFile): ImportHistoryEntry[] {
  const entries: ImportHistoryEntry[] = [];
  for (const run of pf.runs.filter((r) => r.fileId === file.id)) {
    const outcome = outcomeOf(run, file);
    if (outcome === null) continue;
    entries.push({
      runId: run.id,
      at: run.startedAt,
      by: run.trigger === 'SCHEDULE' ? null : (file.uploadedBy ?? null),
      trigger: run.trigger,
      outcome,
      counts: countsOf(run),
    });
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}
