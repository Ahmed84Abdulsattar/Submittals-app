import type { LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { ActiveSourceFiles } from './active-source-files';
import { FakeFiles, FakeRuns, type FakeFile } from './fake-repositories.fixture';

/** P1: `reporting` reads the active unified files of all portfolio projects in one read. */

function file(id: string, projectId: string, logType: LogType, over: Partial<FakeFile> = {}): FakeFile {
  return {
    id, projectId, logType, source: 'UNIFIED', origin: 'UPLOAD', sharepointItemId: null, eTag: `"${id}"`, path: `/${id}.xlsx`,
    fileName: `${id}.xlsx`, lastModifiedAt: new Date('2026-10-18T07:30:00.000Z'), sizeBytes: 1, sha256: id, storageKey: null,
    templateVersion: null, profileId: null, status: 'ACTIVE', lastSyncRunId: 'run', replacesFileId: null, dashboardFigures: null, createdBy: null, ...over,
  };
}

describe('ActiveSourceFiles.listActiveSourceFilesOf', () => {
  it('every requested project is a key; only ACTIVE unified files; the same stamps as the per-project read', async () => {
    const files = new FakeFiles(new FakeRuns());
    for (const f of [
      file('a-ms', 'a', 'MS'),
      file('a-sd', 'a', 'SD'),
      file('a-old', 'a', 'SD', { status: 'SUPERSEDED' }),
      file('b-legacy', 'b', 'SD', { source: 'LEGACY' }),
      file('c-sd', 'c', 'SD'),
    ]) files.files.set(f.id, f);
    const active = new ActiveSourceFiles(files);
    const many = await active.listActiveSourceFilesOf(['a', 'b', 'a']);
    expect([...many.keys()]).toEqual(['a', 'b']);
    expect(many.get('a')).toEqual(await active.listActiveSourceFiles('a'));
    expect(many.get('a')?.map((f) => f.id)).toEqual(['a-ms', 'a-sd']);
    expect(many.get('b')).toEqual([]);
    expect(many.get('a')?.[0]).toEqual({ id: 'a-ms', logType: 'MS', eTag: '"a-ms"', lastSavedAt: expect.anything() });
  });
});
