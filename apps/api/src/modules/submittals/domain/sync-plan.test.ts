import { describe, expect, it } from 'vitest';
import { planSyncChanges, rowContent, type FileRecord } from './sync-plan';
import { rowData, storedRow } from './rows.fixture';

const record = (rev: number, overrides: Partial<FileRecord['data']> = {}, extra: Partial<FileRecord> = {}): FileRecord => ({
  rowKey: `SD|UNIFIED|T-0001|${rev}`,
  data: rowData({ rev, ...overrides }),
  warnings: [],
  sheet: 'SD Log',
  ...extra,
});

describe('planSyncChanges', () => {
  it('splits a file into added, changed, touched, unchanged and removed rows', () => {
    const stored = [
      storedRow({ rev: 0 }),
      storedRow({ rev: 1, remarks: 'old' }),
      storedRow({ rev: 2 }),
      storedRow({ rev: 3 }),
    ];
    const plan = planSyncChanges(
      stored,
      [
        record(0),
        record(1, { remarks: 'new' }),
        record(2, { sourceRow: 40 }),
        record(9),
      ],
      'file-1',
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.changed.map((c) => c.record.data.rev)).toEqual([1]);
    expect(plan.touched.map((c) => c.record.data.rev)).toEqual([2]);
    expect(plan.added.map((r) => r.data.rev)).toEqual([9]);
    expect(plan.removed.map((r) => r.data.rev)).toEqual([3]);
  });

  it('treats a soft-removed row that is in the file again as changed, and does not remove it twice', () => {
    const gone = storedRow({ rev: 0 }, { removedAt: '2026-10-01T00:00:00Z' });
    const alsoGone = storedRow({ rev: 5 }, { removedAt: '2026-10-01T00:00:00Z' });
    const plan = planSyncChanges([gone, alsoGone], [record(0)], 'file-1');
    expect(plan.changed.map((c) => c.row.id)).toEqual([gone.id]);
    expect(plan.removed).toEqual([]);
  });

  it('touches a row whose file or warnings changed without any change of values', () => {
    const stored = [storedRow({ rev: 0 }), storedRow({ rev: 1 })];
    const plan = planSyncChanges(
      stored,
      [record(0, {}, { warnings: ['DUPLICATE_REF_REV'] }), record(1)],
      'file-2',
    );
    expect(plan.touched).toHaveLength(2);
    expect(plan.unchanged).toBe(0);
  });
});

describe('rowContent', () => {
  it('ignores the position in the file and the order of keys', () => {
    const a = rowData({ customFields: { x: 1, y: 2 }, sourceRow: 3, sourceFileId: 'a' });
    const b = rowData({ customFields: { y: 2, x: 1 }, sourceRow: 9, sourceFileId: 'b' });
    expect(rowContent(a)).toBe(rowContent(b));
    expect(rowContent(a)).not.toBe(rowContent(rowData({ remarks: 'x' })));
  });
});
