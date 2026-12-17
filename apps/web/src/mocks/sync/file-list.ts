import type {
  FileDetail,
  FileListQuery,
  FilePage,
  FileSummary,
  ImportAttention,
} from '@innovo/contracts';
import { canSee } from '../auth';
import type { HandlerContext } from '../context';
import { dashboardCheckOf } from '../model/dashboard-check';
import {
  ADMIN_REJECTED_REASON,
  historyOf,
  loadProjectFiles,
  runOf,
  summaryOf,
  type ProjectFiles,
} from '../model/files';
import { paginate } from '../model/filters';
import type { StoredUser } from '../stored';
import { previewAction, type FileTarget } from './file-actions';
import { pendingReviewCount } from './review-decisions';

/** The Files table, one file's detail and the Import hub (D32, D35). */

async function visibleFiles(ctx: HandlerContext, user: StoredUser): Promise<ProjectFiles[]> {
  const projects = (await ctx.db.projects()).filter((p) => canSee(user, p));
  return Promise.all(projects.map((p) => loadProjectFiles(ctx.db, p)));
}

async function allSummaries(ctx: HandlerContext, user: StoredUser): Promise<FileSummary[]> {
  const all = await visibleFiles(ctx, user);
  return all
    .flatMap((pf) => pf.files.map((f) => summaryOf(pf, f)))
    .reverse() // stored oldest first: files that arrived in the same instant keep newest first
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

function matches(f: FileSummary, q: FileListQuery): boolean {
  const day = f.uploadedAt.slice(0, 10);
  return (
    (q.projectId === undefined || f.project.id === q.projectId) &&
    (q.logType === undefined || f.logType === q.logType) &&
    (q.status === undefined || q.status.length === 0 || q.status.includes(f.status)) &&
    (q.uploadedBy === undefined || f.uploadedBy?.id === q.uploadedBy) &&
    (q.from === undefined || day >= q.from) &&
    (q.to === undefined || day <= q.to)
  );
}

/** GET /files. */
export async function listFiles(
  ctx: HandlerContext,
  user: StoredUser,
  query: FileListQuery,
): Promise<FilePage> {
  const shown = (await allSummaries(ctx, user)).filter((f) => matches(f, query));
  return paginate(shown, query.page, query.pageSize);
}

/** GET /files/{fileId}. */
export async function fileDetail(ctx: HandlerContext, t: FileTarget): Promise<FileDetail> {
  const { pf, file } = t;
  const run = runOf(pf, file);
  const skippedRows = pf.skipped.filter((s) => s.fileId === file.id).length;
  const [undo, reuse, remove] = await Promise.all([
    previewAction(ctx, t, 'UNDO'),
    previewAction(ctx, t, 'REUSE'),
    previewAction(ctx, t, 'DELETE'),
  ]);
  return {
    ...summaryOf(pf, file),
    latestRunId: run?.id ?? null,
    holds: run?.holds ?? [],
    fileWarnings: run?.fileWarnings ?? [],
    skippedRows,
    history: historyOf(pf, file),
    dashboardCheck: dashboardCheckOf(file),
    allowed: { undo: undo.allowed, reuse: reuse.allowed, delete: remove.allowed },
  };
}

/**
 * Failed syncs (D62, as the API): logs whose newest file could not be read (REFUSED, not an admin's Reject). The last
 * good data stays live; a newer file of the log clears it. `files` are newest first.
 */
export function failedSyncs(files: readonly FileSummary[]): FileSummary[] {
  const seen = new Set<string>();
  const failed: FileSummary[] = [];
  for (const f of files) {
    const log = `${f.project.id}:${f.logType}`;
    if (seen.has(log)) continue;
    seen.add(log);
    if (f.status === 'REFUSED' && f.refusedReason !== ADMIN_REJECTED_REASON) failed.push(f);
  }
  return failed;
}

/** GET /imports/attention. */
export async function importAttention(
  ctx: HandlerContext,
  user: StoredUser,
): Promise<ImportAttention> {
  const files = await allSummaries(ctx, user);
  const waiting = files.filter((f) => f.status === 'WAITING');
  const failed = failedSyncs(files);
  return {
    waitingSyncs: waiting.length,
    waitingFiles: waiting.slice(0, 5),
    rowsToReview: await pendingReviewCount(ctx, user),
    recentFiles: files.slice(0, 5),
    failedSyncs: failed.length,
    failedFiles: failed.slice(0, 5),
    // No SharePoint in the mock, so no file can leave a watched folder.
    missingLogs: 0,
    missingFiles: [],
  };
}
