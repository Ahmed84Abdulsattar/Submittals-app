import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaProjectFilesReader } from './prisma-project-files.reader';

const P1 = '11111111-1111-4111-8111-111111111111';

function file(id: string, logType: string, source: string, status: string) {
  return {
    id, projectId: P1, logType, source, origin: 'SHAREPOINT', sharepointItemId: null, eTag: null, path: `/${id}`, fileName: id,
    lastModifiedAt: new Date('2026-12-01T08:00:00.000Z'), templateVersion: null, profile: null, status, lastSyncRunId: null, dashboardFigures: null,
  };
}

describe('PrismaProjectFilesReader.filesOf (N2)', () => {
  it('reads only the ACTIVE unified files and the legacy ones, not every SharePoint version', async () => {
    const rows = [file('sd-1', 'SD', 'UNIFIED', 'ACTIVE'), file('old-1', 'SD', 'LEGACY', 'SUPERSEDED'), file('sd-2', 'SD', 'UNIFIED', 'ACTIVE')];
    const findMany = vi.fn<(args: unknown) => Promise<typeof rows>>(() => Promise.resolve(rows));
    const reader = new PrismaProjectFilesReader({ current: () => ({ sourceFile: { findMany } }) } as unknown as TransactionRunner);
    const { sourceFiles } = await reader.filesOf(P1);
    expect(findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { projectId: P1, OR: [{ source: 'UNIFIED', status: 'ACTIVE' }, { source: 'LEGACY' }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(sourceFiles.SD?.id).toBe('sd-2');
    expect(sourceFiles.MS).toBeNull();
    expect(sourceFiles.legacy.map((f) => f.id)).toEqual(['old-1']);
  });
});
