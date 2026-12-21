import type { SyncCounts } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { plainStatusOf } from '../domain/file-status';
import {
  ATTENTION_FILES,
  GetAttentionSummary,
  RECENT_FILES,
  failedSyncEntries,
  missingEntries,
  unmatchedEntries,
  type AttentionSummary,
} from './attention-summary.use-case';
import { filterEntries, lastImportsOfEntries } from './fake-files-view.fixture';
import type { FileCatalog, FileEntry, FileFilter, FileLastRun } from './file-catalog';
import { viewOf } from './file-view';
import type { StoredFile } from './ports';
import { ProjectImportOverviewService, type ProjectImportSummary } from './project-import-overview';
import type { ReviewCounts, ReviewRows } from './review-ports';

/**
 * N2: the Import hub card and the admin project list read only the files they need, in the database. Over a history of
 * many versions they answer exactly what they answered from every file.
 */

const COUNTS: SyncCounts = {
  rows: 1, new: 0, changed: 0, removed: 0, unchanged: 1, skipped: 0, warnings: 0, correctionsResolved: 0, correctionsInConflict: 0,
  mepExcluded: 0, normalisedStatuses: 0, skippedByReason: {},
};
const ADMIN = { userId: 'admin', isAdmin: true, permissions: new Set<string>() };

interface Spec {
  readonly project?: string | null;
  readonly logType?: StoredFile['logType'];
  readonly item?: string | null;
  readonly run?: FileLastRun['status'];
  readonly finished?: string | null;
  readonly missingSince?: string | null;
}

function entry(id: string, status: StoredFile['status'], spec: Spec = {}): FileEntry {
  const file = {
    id, projectId: spec.project === undefined ? 'p1' : spec.project, logType: spec.logType ?? 'SD', source: 'UNIFIED', origin: 'SHAREPOINT',
    sharepointItemId: spec.item ?? null, eTag: null, path: `/${id}.xlsx`, fileName: `${id}.xlsx`, lastModifiedAt: '2026-11-01T08:00:00.000Z',
    sha256: null, storageKey: null, profileId: null, status, lastSyncRunId: `r-${id}`, replacesFileId: null,
  } satisfies StoredFile;
  const lastRun = {
    id: `r-${id}`, status: spec.run ?? 'SUCCEEDED', counts: COUNTS, rejectReason: null, holds: [], startedAt: '2026-11-01T08:00:00.000Z',
    finishedAt: spec.finished === undefined ? '2026-11-01T09:00:00.000Z' : spec.finished,
  } satisfies FileLastRun;
  return {
    file, projectCode: file.projectId, projectName: file.projectId, uploadedBy: null, uploadedAt: '2026-11-01T08:00:00.000Z', undoneAt: null,
    missingSince: spec.missingSince ?? null, projectArchived: false, dashboardFigures: null, lastRun,
  };
}

/** Newest first: many replaced SharePoint versions, a log whose older file is used again, refused files with and without a project. */
const HISTORY: readonly FileEntry[] = [
  entry('sd-9', 'SUPERSEDED', { item: 'i-sd', finished: '2026-12-09T09:00:00.000Z' }),
  entry('sd-8', 'REJECTED', { item: 'i-sd', run: 'FAILED', finished: null }),
  entry('ms-3', 'REJECTED', { logType: 'MS', item: 'i-ms', run: 'FAILED' }),
  entry('ms-2', 'ACTIVE', { logType: 'MS', item: 'i-ms', missingSince: '2026-12-01T08:00:00.000Z' }),
  entry('w-1', 'PENDING', { project: 'p2', item: 'i-w', run: 'NEEDS_CONFIRMATION', finished: null }),
  entry('un-2', 'REJECTED', { project: null, item: 'i-un', run: 'REJECTED' }),
  entry('y-1', 'SUPERSEDED', { project: 'p3', item: 'i-gone' }),
  entry('un-1', 'REJECTED', { project: null, item: 'i-un', run: 'FAILED' }),
  entry('x-2', 'ACTIVE', { project: 'p2', logType: 'MS', item: 'i-x', finished: '2026-12-12T09:00:00.000Z' }),
  entry('x-1', 'REJECTED', { project: null, item: 'i-x', run: 'FAILED' }),
  entry('gone-1', 'REJECTED', { project: null, item: 'i-gone', run: 'REJECTED' }),
  entry('d-1', 'REJECTED', { project: 'p2', logType: 'AB', run: 'DISCARDED', finished: '2026-12-15T09:00:00.000Z' }),
  ...Array.from({ length: 6 }, (_, i) => entry(`sd-old-${i}`, 'SUPERSEDED', { item: 'i-sd' })),
  entry('sd-1', 'ACTIVE', { item: 'i-sd', finished: '2026-10-01T09:00:00.000Z' }),
];
const PENDING_ROWS = new Map<string, ReviewCounts>([
  ['sd-1', { pending: 3, accepted: 0, rejected: 0 }],
  ['w-1', { pending: 2, accepted: 1, rejected: 0 }],
  ['sd-old-2', { pending: 5, accepted: 0, rejected: 0 }],
]);

function world() {
  const asked: FileFilter[] = [];
  const catalog = {
    list: (filter: FileFilter) => {
      asked.push(filter);
      return Promise.resolve(filterEntries(HISTORY, filter));
    },
    lastImportsOf: (ids: readonly string[]) => Promise.resolve(lastImportsOfEntries(filterEntries(HISTORY, { projectIds: ids }))),
  } as unknown as FileCatalog;
  const reviews = {
    countsByFile: (ids: readonly string[] | null) =>
      Promise.resolve(new Map([...PENDING_ROWS].filter(([id]) => ids === null || ids.includes(id)))),
  } as unknown as ReviewRows;
  return { asked, catalog, reviews };
}

/** The card as it was computed from every file (1.2.1). */
function fromEveryFile(entries: readonly FileEntry[]): AttentionSummary {
  const unmatchedFiles = unmatchedEntries(entries).map((e) => viewOf(e, undefined));
  const views = entries.filter((e) => e.file.projectId !== null).map((e) => viewOf(e, PENDING_ROWS.get(e.file.id)));
  const failedFiles = failedSyncEntries(entries).map((e) => viewOf(e, PENDING_ROWS.get(e.file.id)));
  const missingFiles = missingEntries(entries).map((e) => viewOf(e, PENDING_ROWS.get(e.file.id)));
  const waitingFiles = views.filter((v) => v.status === 'WAITING');
  const filesWithRowsToReview = views.filter((v) => (v.status === 'IN_USE' || v.status === 'WAITING') && v.rowsToReview > 0);
  const rowsToReview = filesWithRowsToReview.reduce((sum, v) => sum + v.rowsToReview, 0);
  const allClear = waitingFiles.length === 0 && rowsToReview === 0 && failedFiles.length === 0 && missingFiles.length === 0 && unmatchedFiles.length === 0;
  return { waitingFiles, filesWithRowsToReview, rowsToReview, recentFiles: views.slice(0, 5), failedFiles, missingFiles, unmatchedFiles, allClear };
}

/** The admin project list's files as computed from every file (1.2.1). */
function overviewFromEveryFile(entries: readonly FileEntry[], ids: readonly string[]): Map<string, ProjectImportSummary> {
  const none = { id: null, fileName: null, status: null, uploadedAt: null };
  const out = new Map<string, ProjectImportSummary>(ids.map((id) => [id, { SD: none, MS: none, AB: none, rowsToReview: 0, lastImportAt: null }]));
  for (const e of entries) {
    const now = out.get(e.file.projectId ?? '');
    if (now === undefined) continue;
    const status = plainStatusOf({ status: e.file.status, undoneAt: e.undoneAt });
    const log = e.file.logType;
    const current = status === 'IN_USE' && now[log].fileName === null ? { id: e.file.id, fileName: e.file.fileName, status, uploadedAt: e.uploadedAt } : now[log];
    const pending = status === 'IN_USE' || status === 'WAITING' ? (PENDING_ROWS.get(e.file.id)?.pending ?? 0) : 0;
    const finished = e.lastRun?.finishedAt == null || e.lastRun.status === 'DISCARDED' ? null : new Date(e.lastRun.finishedAt);
    const last = finished !== null && (now.lastImportAt === null || finished > now.lastImportAt) ? finished : now.lastImportAt;
    out.set(e.file.projectId ?? '', { ...now, [log]: current, rowsToReview: now.rowsToReview + pending, lastImportAt: last });
  }
  return out;
}

const idsOf = (views: readonly { id: string }[]): string[] => views.map((v) => v.id);

describe('Import hub card: only the files it needs (N2)', () => {
  it('asks the catalog for the files in use or waiting, the newest of each log and item, and the five newest; never for every file', async () => {
    const { asked, catalog, reviews } = world();
    await new GetAttentionSummary(catalog, reviews).execute(ADMIN);
    expect(asked).toEqual([ATTENTION_FILES, RECENT_FILES]);
    expect(ATTENTION_FILES).toEqual({ only: { statuses: ['ACTIVE', 'MISSING', 'PENDING'], newestOfLog: true, newestOfUnmatchedItem: true } });
    expect(RECENT_FILES).toEqual({ hasProject: true, take: 5 });
    expect(filterEntries(HISTORY, ATTENTION_FILES).length).toBeLessThan(HISTORY.length / 2);
  });

  it('answers exactly what it answered from every file', async () => {
    const { catalog, reviews } = world();
    const summary = await new GetAttentionSummary(catalog, reviews).execute(ADMIN);
    expect(summary).toEqual(fromEveryFile(HISTORY));
    expect(idsOf(summary.failedFiles)).toEqual(['ms-3']);
    expect(idsOf(summary.unmatchedFiles)).toEqual(['un-2']);
    expect(idsOf(summary.missingFiles)).toEqual(['ms-2']);
    expect(idsOf(summary.waitingFiles)).toEqual(['w-1']);
    expect(summary.rowsToReview).toBe(5);
    expect(idsOf(summary.recentFiles)).toEqual(['sd-9', 'sd-8', 'ms-3', 'ms-2', 'w-1']);
  });
});

describe('admin project list: only the files in use or waiting, the last import from the database (N2)', () => {
  it('answers exactly what it answered from every file', async () => {
    const { asked, catalog, reviews } = world();
    const ids = ['p1', 'p2', 'p3', 'p9'];
    expect(await new ProjectImportOverviewService(catalog, reviews).overviewOf(ids)).toEqual(overviewFromEveryFile(HISTORY, ids));
    expect(asked).toEqual([{ projectIds: ids, only: { statuses: ['ACTIVE', 'MISSING', 'PENDING'] } }]);
  });
});
