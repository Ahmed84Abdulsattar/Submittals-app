import { describe, expect, it } from 'vitest';
import { buildSdSyntheticWorkbook } from '../fixtures/sd-synthetic';
import { importUnified, type ImportedRecord } from '../unified/import-unified';
import { planSync, type PlanInput, type PlanOptions, type PreviousRow } from './plan-sync';

const imported = importUnified(buildSdSyntheticWorkbook(), { reportDate: '2026-10-19' });
const records = imported.records;
const THRESHOLDS = { manyRemoved: 0.2, tooManySkipped: 0.25 };
const options = (over: Partial<PlanOptions> = {}): PlanOptions => ({ thresholds: THRESHOLDS, legacyLive: 0, ...over });
const stored = (list: readonly ImportedRecord[], removedAt: string | null = null): PreviousRow[] =>
  list.map((r) => ({ rowKey: r.rowKey, data: r.data, removedAt }));
const file = (list: readonly ImportedRecord[], over: Partial<PlanInput> = {}): PlanInput => ({ source: 'UNIFIED', records: list, skipped: [], ...over });

describe('planSync diff', () => {
  it('first sync: everything is added', () => {
    const plan = planSync([], file(records), options());
    expect(plan.added).toHaveLength(records.length);
    expect(plan.holds).toEqual([]);
  });

  it('same file again: all unchanged, even when rows moved', () => {
    const moved = records.map((r) => ({ ...r, data: { ...r.data, sourceRow: 999 } }));
    const plan = planSync(stored(records), file(moved), options());
    expect(plan.unchanged).toHaveLength(records.length);
    expect(plan.added.length + plan.changed.length + plan.removed.length).toBe(0);
  });

  it('a changed value, a soft-removed row coming back and a missing row', () => {
    const first = records[0];
    if (!first) throw new Error('no records');
    const edited = { ...first, data: { ...first.data, remarks: 'changed' } };
    const previous = stored(records);
    const back = previous.map((p, i) => (i === 1 ? { ...p, removedAt: '2026-10-01T00:00:00Z' } : p));
    const plan = planSync(back, file([edited, ...records.slice(1, -1)]), options({ thresholds: { manyRemoved: 1, tooManySkipped: 1 } }));
    expect(plan.changed.map((c) => c.record.rowKey)).toEqual([first.rowKey, records[1]?.rowKey]);
    expect(plan.removed.map((r) => r.rowKey)).toEqual([records[records.length - 1]?.rowKey]);
  });
});

describe('planSync holds (thresholds are configuration)', () => {
  it('empty file would remove everything', () => {
    const plan = planSync(stored(records), file([]), options());
    expect(plan.holds.map((h) => h.code)).toEqual(['EMPTY_FILE_WOULD_REMOVE_ALL']);
  });

  it('many rows removed follows the configured threshold', () => {
    const half = records.slice(0, Math.ceil(records.length / 2));
    expect(planSync(stored(records), file(half), options()).holds.map((h) => h.code)).toContain('MANY_ROWS_REMOVED');
    expect(planSync(stored(records), file(half), options({ thresholds: { manyRemoved: 0.9, tooManySkipped: 0.25 } })).holds).toEqual([]);
  });

  it('too many skipped rows', () => {
    const skipped = new Array<unknown>(records.length).fill(null);
    expect(planSync([], file(records, { skipped }), options()).holds.map((h) => h.code)).toEqual(['TOO_MANY_SKIPPED']);
  });

  it('first unified file over live legacy rows holds LEGACY_SWITCH; a legacy file never does', () => {
    const plan = planSync([], file(records), options({ legacyLive: 12 }));
    expect(plan.holds).toMatchObject([{ code: 'LEGACY_SWITCH', legacyRowsToRetire: 12 }]);
    expect(planSync([], file(records, { source: 'LEGACY' }), options({ legacyLive: 12 })).holds).toEqual([]);
  });
});
