import type { Correction } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { rowData, storedRow } from '../domain/rows.fixture';
import type { RowChange } from '../domain/sync-plan';
import type { AuditTrail } from '../../../platform/persistence';
import type { CorrectionRecord, CorrectionRepository, RowOverrides, RowRepository } from './ports';
import { CorrectionReconciler } from './reconcile-corrections';

const PROJECT = 'project-1';

const correction = (id: string, rowKey: string, field: 'subcontractor' | 'remarks', corrected: string): Correction => ({
  id, rowKey, field, excelValue: 'Old', correctedValue: corrected, reason: 'typo', correctedBy: 'tm',
  correctedAt: `2026-10-0${id.length}T08:00:00.000Z`, status: 'ACTIVE', conflictExcelValue: null, resolution: null,
});

const recordOf = (c: Correction, rowId: string): CorrectionRecord => ({
  correction: c, projectId: PROJECT, submittalId: rowId, identity: { logType: 'SD', submittalRef: 'SD-1', rev: 0 },
  sheet: 'SD Log', rowNumber: 5, createdBy: { id: 'tm', name: 'TM' }, resolutionReason: null, resolvedBy: null, resolvedAt: null,
});

/** Three changed rows: one whose Excel now holds the correction, one with a new value, one with nothing to reconcile. */
function world() {
  const rows = [1, 2, 3].map((n) => storedRow({ submittalRef: `SD-${n}`, subcontractor: 'Old', remarks: 'Old' }, { id: `row-${n}` }));
  const [r1, r2, r3] = rows as [typeof rows[0], typeof rows[0], typeof rows[0]];
  const inEffect = [
    recordOf(correction('c1', r1.rowKey, 'subcontractor', 'Gamma'), r1.id),
    recordOf(correction('c22', r1.rowKey, 'remarks', 'Kept'), r1.id),
    recordOf(correction('c333', r2.rowKey, 'subcontractor', 'Delta'), r2.id),
  ];
  const changed: RowChange[] = [
    { row: r1, record: { rowKey: r1.rowKey, sheet: 'SD Log', warnings: [], data: rowData({ subcontractor: 'Gamma', remarks: 'Old' }) } },
    { row: r2, record: { rowKey: r2.rowKey, sheet: 'SD Log', warnings: [], data: rowData({ subcontractor: 'Epsilon', remarks: 'Old' }) } },
    { row: r3, record: { rowKey: r3.rowKey, sheet: 'SD Log', warnings: [], data: rowData({ subcontractor: 'New', remarks: 'Old' }) } },
  ];
  const calls = { batches: [] as (readonly RowOverrides[])[], single: 0, readsPerRow: 0 };
  const rowRepository = {
    setOverrides: () => Promise.resolve(void (calls.single += 1)),
    setOverridesMany: (batch: readonly RowOverrides[]) => Promise.resolve(void calls.batches.push(batch)),
  } as unknown as RowRepository;
  const corrections = {
    inEffect: () => Promise.resolve(inEffect),
    inEffectForRow: () => Promise.resolve(void (calls.readsPerRow += 1)),
    save: () => Promise.resolve(),
    list: () => Promise.resolve({ items: [], total: 1 }),
  } as unknown as CorrectionRepository;
  const audit: AuditTrail = { record: () => Promise.resolve(), append: () => Promise.resolve() };
  return { calls, changed, reconciler: new CorrectionReconciler(rowRepository, corrections, audit) };
}

describe('CorrectionReconciler', () => {
  it('writes the overrides of every reconciled row in one batch, without reading each row again', async () => {
    const { calls, changed, reconciler } = world();
    const outcome = await reconciler.reconcile(PROJECT, 'SD', changed, new Date('2026-10-19T08:00:00Z'));
    expect(outcome).toMatchObject({ resolved: 1, raised: [{ correctionId: 'c333', submittalRowId: 'row-2', excelNew: 'Epsilon' }] });
    expect(calls.readsPerRow).toBe(0);
    expect(calls.single).toBe(0);
    expect(calls.batches).toEqual([
      [
        // Resolved by the file: only the remarks correction still applies.
        { rowId: 'row-1', overrides: { remarks: 'Kept' } },
        // In conflict: still in effect.
        { rowId: 'row-2', overrides: { subcontractor: 'Delta' } },
      ],
    ]);
  });
});
