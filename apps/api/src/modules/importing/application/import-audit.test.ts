import { describe, expect, it } from 'vitest';
import { importAuditRecord } from './import-audit';

describe('importAuditRecord', () => {
  it('writes a decision on a run as a sync_run entry with the detail as after', () => {
    const record = importAuditRecord({
      projectId: 'p1',
      actorId: 'u1',
      action: 'import.undone',
      runId: 'run-1',
      detail: { fileName: 'SD.xlsx' },
    });
    expect(record).toEqual({
      action: 'import.undone',
      entityType: 'sync_run',
      entityId: 'run-1',
      projectId: 'p1',
      actorId: 'u1',
      after: { fileName: 'SD.xlsx' },
    });
  });

  it('writes a deleted file as a source_file entry, also when it belonged to no project', () => {
    const record = importAuditRecord({
      projectId: null,
      actorId: 'u1',
      action: 'source-file.deleted',
      runId: 'file-1',
      detail: { fileName: 'MS.xlsx' },
    });
    expect(record).toMatchObject({ entityType: 'source_file', entityId: 'file-1', projectId: null });
  });
});
