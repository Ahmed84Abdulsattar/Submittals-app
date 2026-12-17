import { describe, expect, it } from 'vitest';
import { failedSyncEntries, missingEntries } from './attention-summary.use-case';
import type { FileEntry, FileLastRun } from './file-catalog';
import type { StoredFile } from './ports';

const COUNTS = { new: 0, changed: 0, removed: 0, unchanged: 0, skipped: 0, warnings: 0, correctionsResolved: 0, correctionsInConflict: 0 };

function entry(id: string, projectId: string | null, status: StoredFile['status'], run: FileLastRun['status'], logType: StoredFile['logType'] = 'SD'): FileEntry {
  const file = {
    id, projectId, logType, source: 'UNIFIED', origin: 'SHAREPOINT', sharepointItemId: null, eTag: null, path: `/${id}.xlsx`,
    fileName: `${id}.xlsx`, lastModifiedAt: '2026-11-01T08:00:00.000Z', sha256: null, storageKey: null, profileId: null, status,
    lastSyncRunId: `r-${id}`, replacesFileId: null,
  } satisfies StoredFile;
  const lastRun = { id: `r-${id}`, status: run, counts: COUNTS, rejectReason: null, startedAt: '2026-11-01T08:00:00.000Z', finishedAt: null } as FileLastRun;
  return { file, projectId: null, projectCode: null, projectName: null, uploadedBy: null, uploadedAt: '2026-11-01T08:00:00.000Z', undoneAt: null, missingSince: null, projectArchived: false, dashboardFigures: null, lastRun } as FileEntry;
}

describe('failed syncs on the Import hub (D62, no e-mail)', () => {
  it('lists a log whose newest file could not be read, once per log', () => {
    const failed = failedSyncEntries([
      entry('f3', 'p1', 'REJECTED', 'FAILED'),
      entry('f2', 'p1', 'REJECTED', 'REJECTED'),
      entry('f1', 'p1', 'ACTIVE', 'SUCCEEDED'),
      entry('m1', 'p1', 'REJECTED', 'REJECTED', 'MS'),
    ]);
    expect(failed.map((e) => e.file.id)).toEqual(['f3', 'm1']);
  });

  it('clears when a newer file of the log is in use, and ignores an admin Reject or an Undo', () => {
    expect(failedSyncEntries([entry('f2', 'p1', 'ACTIVE', 'SUCCEEDED'), entry('f1', 'p1', 'REJECTED', 'FAILED')])).toEqual([]);
    expect(failedSyncEntries([entry('f1', 'p1', 'REJECTED', 'DISCARDED')])).toEqual([]);
    expect(failedSyncEntries([{ ...entry('f1', 'p1', 'REJECTED', 'SUCCEEDED'), undoneAt: '2026-11-02T08:00:00.000Z' }])).toEqual([]);
  });
});

describe('logs that left their SharePoint folder', () => {
  const gone = (id: string, since: string | null, archived = false, status: StoredFile['status'] = 'ACTIVE'): FileEntry => ({
    ...entry(id, id, status, 'SUCCEEDED'), missingSince: since, projectArchived: archived,
  });

  it('lists the files in use that are gone, longest gone first', () => {
    const entries = [gone('a', '2026-12-16T08:00:00.000Z'), gone('b', null), gone('c', '2026-12-10T08:00:00.000Z')];
    expect(missingEntries(entries).map((e) => e.file.id)).toEqual(['c', 'a']);
  });

  it('leaves out a replaced file and an archived project', () => {
    const since = '2026-12-10T08:00:00.000Z';
    expect(missingEntries([gone('a', since, false, 'SUPERSEDED'), gone('b', since, true)])).toEqual([]);
  });
});
