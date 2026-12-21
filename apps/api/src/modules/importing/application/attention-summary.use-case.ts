import { Inject, Injectable } from '@nestjs/common';
import { NotPermittedError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog, type FileEntry, type FileFilter } from './file-catalog';
import { viewOf, type FileView } from './file-view';
import type { Actor } from './ports';
import { REVIEW_ROWS, type ReviewRows } from './review-ports';

/** What the Import hub's "Needs your attention" card shows (D35). */
export interface AttentionSummary {
  /** SharePoint syncs that wait for Confirm / Reject. */
  readonly waitingFiles: readonly FileView[];
  /** Files in use (or waiting) with rows that still need an accept / reject decision. */
  readonly filesWithRowsToReview: readonly FileView[];
  /** Total rows to review: the badge on Import. */
  readonly rowsToReview: number;
  /** The newest files, whatever their status. */
  readonly recentFiles: readonly FileView[];
  /** Failed syncs (D62: shown here instead of an e-mail): the newest file of a log could not be read. Newest first. */
  readonly failedFiles: readonly FileView[];
  /** Refused SharePoint files that belong to no project, newest first. */
  readonly unmatchedFiles: readonly FileView[];
  /** Files in use that are no longer in their watched SharePoint folder, longest gone first. */
  readonly missingFiles: readonly FileView[];
  readonly allClear: boolean;
}

/** The read failed (unreadable or refused by a rule), as opposed to an admin's Reject of a held sync (DISCARDED). */
const readFailed = (entry: FileEntry): boolean => entry.lastRun?.status === 'FAILED' || entry.lastRun?.status === 'REJECTED';

/**
 * Files whose log's newest file failed to be read: the last good data of that log stays live until a newer file is in use.
 * `entries` are newest first; a file without a project is no log (see `unmatchedEntries`).
 */
export function failedSyncEntries(entries: readonly FileEntry[]): FileEntry[] {
  const seen = new Set<string>();
  const failed: FileEntry[] = [];
  for (const entry of entries) {
    if (entry.file.projectId === null) continue;
    const log = `${entry.file.projectId}:${entry.file.logType}`;
    if (seen.has(log)) continue;
    seen.add(log);
    if (entry.file.status === 'REJECTED' && entry.undoneAt === null && readFailed(entry)) failed.push(entry);
  }
  return failed;
}

/**
 * SharePoint files that were refused and name no project. One clears when a later version of it is read, or when it leaves
 * the watched folder. `entries` are newest first.
 */
export function unmatchedEntries(entries: readonly FileEntry[]): FileEntry[] {
  const inUse = new Set(entries.filter((e) => e.file.status === 'ACTIVE').map((e) => e.file.sharepointItemId));
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const itemId = entry.file.sharepointItemId;
    if (itemId === null || seen.has(itemId)) return false;
    seen.add(itemId);
    return entry.file.projectId === null && entry.missingSince === null && !inUse.has(itemId) && readFailed(entry);
  });
}

/**
 * Files in use whose SharePoint item left its folder: the log will get no new version until somebody puts it back. A
 * finished (archived) project may well have its folder emptied, so it is left out.
 */
export function missingEntries(entries: readonly FileEntry[]): FileEntry[] {
  return entries
    .filter((e) => e.file.status === 'ACTIVE' && e.missingSince !== null && !e.projectArchived)
    .sort((a, b) => (a.missingSince ?? '').localeCompare(b.missingSince ?? ''));
}

/**
 * The files the card is made of, read in the database (N2: every SharePoint version is a file of its own): the ones in use
 * or waiting (waiting, rows to review, missing, what is in use), the newest of each log (failed syncs) and the newest of
 * each SharePoint item that had a file without a project (unmatched). Each list below is the same as over every file.
 */
export const ATTENTION_FILES: FileFilter = { only: { statuses: ['ACTIVE', 'MISSING', 'PENDING'], newestOfLog: true, newestOfUnmatchedItem: true } };
/** "Recent": the newest files of projects. */
export const RECENT_FILES: FileFilter = { hasProject: true, take: 5 };

@Injectable()
export class GetAttentionSummary {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(REVIEW_ROWS) private readonly reviews: ReviewRows,
  ) {}

  async execute(actor: Actor): Promise<AttentionSummary> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entries = await this.catalog.list(ATTENTION_FILES);
    const recent = await this.catalog.list(RECENT_FILES);
    const counts = await this.reviews.countsByFile([...new Set([...entries, ...recent].map((e) => e.file.id))]);
    const unmatchedFiles = unmatchedEntries(entries).map((e) => viewOf(e, undefined));
    const views = entries.filter((e) => e.file.projectId !== null).map((e) => viewOf(e, counts.get(e.file.id)));
    const failedFiles = failedSyncEntries(entries).map((e) => viewOf(e, counts.get(e.file.id)));
    const missingFiles = missingEntries(entries).map((e) => viewOf(e, counts.get(e.file.id)));
    const waitingFiles = views.filter((v) => v.status === 'WAITING');
    // Rows of a replaced, undone or refused file no longer reach the dashboards, so they need no decision now.
    const filesWithRowsToReview = views.filter((v) => (v.status === 'IN_USE' || v.status === 'WAITING') && v.rowsToReview > 0);
    const rowsToReview = filesWithRowsToReview.reduce((sum, v) => sum + v.rowsToReview, 0);
    const allClear = waitingFiles.length === 0 && rowsToReview === 0 && failedFiles.length === 0 && missingFiles.length === 0 && unmatchedFiles.length === 0;
    return { waitingFiles, filesWithRowsToReview, rowsToReview, recentFiles: recent.map((e) => viewOf(e, counts.get(e.file.id))), failedFiles, missingFiles, unmatchedFiles, allClear };
  }
}
