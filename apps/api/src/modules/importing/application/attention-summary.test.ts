import { describe, expect, it } from 'vitest';
import { failedSyncEntries, missingEntries, unmatchedEntries } from './attention-summary.use-case';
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

describe('SharePoint files that name no project', () => {
  const ofItem = (e: FileEntry, sharepointItemId: string, missingSince: string | null = null): FileEntry => ({ ...e, file: { ...e.file, sharepointItemId }, missingSince });

  it('lists each refused file once, newest first, and never as a failed sync of a log', () => {
    const entries = [
      ofItem(entry('b', null, 'REJECTED', 'REJECTED'), 'i2'),
      ofItem(entry('a2', null, 'REJECTED', 'FAILED'), 'i1'),
      ofItem(entry('a1', null, 'REJECTED', 'REJECTED'), 'i1'),
    ];
    expect(unmatchedEntries(entries).map((e) => e.file.id)).toEqual(['b', 'a2']);
    expect(failedSyncEntries(entries)).toEqual([]);
  });

  it('clears when a later version was read, the same content is in use, or the file left the folder', () => {
    const refused = entry('a', null, 'REJECTED', 'REJECTED');
    expect(unmatchedEntries([ofItem(entry('a2', 'p1', 'REJECTED', 'REJECTED'), 'i1'), ofItem(refused, 'i1')])).toEqual([]);
    expect(unmatchedEntries([ofItem(refused, 'i1'), ofItem(entry('old', 'p1', 'ACTIVE', 'SUCCEEDED'), 'i1')])).toEqual([]);
    expect(unmatchedEntries([ofItem(refused, 'i1', '2026-12-10T08:00:00.000Z')])).toEqual([]);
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
