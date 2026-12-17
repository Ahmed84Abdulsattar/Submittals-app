// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { HandlerContext } from '../context';
import { olderFields } from './older-file';
import type { ParsedFile } from './parsed-file';

const IN_USE = '2026-12-15T10:00:00.000Z';
const project = { id: 'p1', code: 'i300' };
const file = { id: 'f1', logType: 'MS', source: 'UNIFIED', status: 'ACTIVE', fileName: 'current.xlsx', lastModified: IN_USE, lastSyncRunId: 'r1' };

const ctxWith = (finishedAt: string): HandlerContext => {
  const tables: Record<string, unknown[]> = { files: [file], runs: [{ id: 'r1', finishedAt }] };
  const db = { projects: () => Promise.resolve([project]), all: (_id: string, table: string) => Promise.resolve(tables[table] ?? []) };
  return { db } as unknown as HandlerContext;
};
const parsed = (fileLastSaved: string | null): ParsedFile => ({ logType: 'MS', fileLastSaved }) as ParsedFile;
const analysed = { code: 'i300', name: null, exists: true, projectId: 'p1' };

/** Same rule as the backend (older-file.test.ts in apps/api). */
describe('olderFields (mock analysis)', () => {
  const ctx = ctxWith('2026-12-15T11:00:00.000Z');

  it('names both times when the upload was saved before the file in use', async () => {
    expect(await olderFields(ctx, analysed, parsed('2026-10-19T07:00:00.000Z'))).toEqual({
      olderThanInUse: { fileSavedAt: '2026-10-19T07:00:00.000Z', inUseSavedAt: IN_USE, inUseFileName: 'current.xlsx' },
    });
  });

  it('adds nothing for the same or a newer file, an unknown project, or an unknown saved time', async () => {
    for (const saved of [IN_USE, '2026-12-16T07:00:00.000Z', null]) expect(await olderFields(ctx, analysed, parsed(saved))).toEqual({});
    expect(await olderFields(ctx, { ...analysed, projectId: null }, parsed('2026-10-19T07:00:00.000Z'))).toEqual({});
    expect(await olderFields(ctxWith(IN_USE), analysed, parsed('2026-10-19T07:00:00.000Z'))).toEqual({});
  });
});
