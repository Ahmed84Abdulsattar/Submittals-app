import { describe, expect, it } from 'vitest';
import { msSampleRows, row, unifiedSettings } from '../__tests__/builders';
import type { Correction } from '../corrections/types';
import { MonthNotEndedError } from '../errors';
import { assignRowKeys } from '../rules/row-key';
import type { SubmittalRowData } from '../submittal';
import { buildMonthEndSnapshot, canCloseMonth, combineSnapshots } from './build-snapshot';

const settings = unifiedSettings(14, 14);

function keyed(rows: SubmittalRowData[]): (SubmittalRowData & { rowKey: string })[] {
  const { keys } = assignRowKeys(rows);
  return rows.map((r, i) => ({ ...r, rowKey: keys[i] ?? '' }));
}

describe('canCloseMonth', () => {
  it('allows only months that have ended', () => {
    expect(canCloseMonth('2026-09', '2026-10-01')).toBe(true);
    expect(canCloseMonth('2026-10', '2026-10-31')).toBe(false);
  });
});

const rows = keyed([
  ...msSampleRows(),
  row({ submittalRef: 'SD-1', consultantCode: 'B', dateSubmitted: '2026-09-01' }),
  row({
    logType: 'MS',
    submittalRef: 'RET',
    source: 'LEGACY',
    retired: true,
    consultantCode: 'A',
  }),
]);

describe('buildMonthEndSnapshot', () => {
  const base = { rows, corrections: [], settings, logType: 'MS' as const, today: '2026-11-04' };

  it('refuses a month that has not ended', () => {
    expect(() => buildMonthEndSnapshot({ ...base, month: '2026-11' })).toThrow(MonthNotEndedError);
  });

  it('uses the last day of the month as report date and keeps one log type, retired rows out', () => {
    const s = buildMonthEndSnapshot({ ...base, month: '2026-10' });
    expect(s.reportDate).toBe('2026-10-31');
    expect(s.kpis.reportDate).toBe('2026-10-31');
    expect(s.kpis.tiles.total).toBe(40);
    expect(s.rows).toHaveLength(40);
    expect(s.rows.every((r) => r.revisionState === 'L' && r.row.logType === 'MS')).toBe(true);
    expect(s.monthlyProgress.reportMonth).toBe('2026-10');
    expect(s.monthlyProgress.months).toHaveLength(12);
    expect(s.rejectionTarget).toBe(0.1);
  });

  it('freezes effective values and keeps the Excel value of each corrected field', () => {
    const target = rows.find((r) => r.logType === 'MS' && r.consultantCode === 'E');
    const correction: Correction = {
      id: 'c1',
      rowKey: target?.rowKey ?? '',
      field: 'consultantCode',
      excelValue: 'E',
      correctedValue: 'A',
      reason: 'Typing error',
      correctedBy: 'tm',
      correctedAt: '2026-10-20T10:00:00Z',
      status: 'ACTIVE',
      conflictExcelValue: null,
      resolution: null,
    };
    const s = buildMonthEndSnapshot({ ...base, month: '2026-10', corrections: [correction] });
    expect(s.kpis.tiles.approved.count).toBe(26);
    const frozen = s.rows.find((r) => r.rowKey === target?.rowKey);
    expect(frozen?.status).toBe('A');
    expect(frozen?.corrections).toEqual([
      {
        field: 'consultantCode',
        excelValue: 'E',
        correctedValue: 'A',
        correctionId: 'c1',
        inConflict: false,
      },
    ]);
  });

  it('attaches the source file stamp of each row', () => {
    const stamp = { id: 'file-1', eTag: 'e1', lastSavedAt: '2026-10-30T09:00:00Z' };
    const s = buildMonthEndSnapshot({ ...base, month: '2026-10', sourceFiles: [stamp] });
    expect(s.rows[0]?.sourceFile).toEqual(stamp);
  });
});

describe('combineSnapshots', () => {
  const base = { rows, corrections: [], settings, today: '2026-11-04', month: '2026-10' };
  const ms = buildMonthEndSnapshot({ ...base, logType: 'MS' });
  const sd = buildMonthEndSnapshot({ ...base, logType: 'SD' });

  it('sums the snapshots of a closed month and gives the tiles per log type, SD first', () => {
    const combined = combineSnapshots([ms, sd, ms]);
    expect(combined.kpis.tiles.total).toBe(2 * ms.kpis.tiles.total + sd.kpis.tiles.total);
    expect(combined.byLogType.map((b) => b.logType)).toEqual(['SD', 'MS']);
    expect(combined.byLogType[0]?.tiles).toEqual(sd.kpis.tiles);
    const msTiles = combined.byLogType[1]?.tiles;
    expect(msTiles?.total).toBe(2 * ms.kpis.tiles.total);
    expect(msTiles?.approved.rate).toBe(ms.kpis.tiles.approved.rate);
    const bar = combined.byLogType[1]?.bar;
    expect(bar).toMatchObject({ key: 'MS', total: msTiles?.total });
    const parts = [
      bar?.approved,
      bar?.underReview,
      bar?.reviseOrRejected,
      bar?.notSubmitted,
      bar?.other,
    ];
    expect(parts.reduce((n, p) => n + (p?.count ?? 0), 0)).toBe(bar?.total);
  });

  it('leaves out log types without a snapshot', () => {
    expect(combineSnapshots([ms]).byLogType.map((b) => b.logType)).toEqual(['MS']);
    expect(combineSnapshots([]).byLogType).toEqual([]);
  });
});
