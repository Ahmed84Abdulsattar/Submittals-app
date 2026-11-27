import { describe, expect, it } from 'vitest';
import { evaluateRows } from '@innovo/domain';
import { buildSdSyntheticWorkbook, sdSyntheticRows, SD_SYNTHETIC_REPORT_DATE as TODAY } from '../fixtures/sd-synthetic';
import { importUnified } from '../unified/import-unified';
import { analyse, countBy, fixtureJson } from './support';

interface SdExpected {
  rowsWritten: number;
  rowsImported: number;
  rowsSkipped: number;
  rowsInReview: number;
  review: { row: number; reason: string; fields: string[] }[];
  skipped: { row: number; reason: string; fields: string[] }[];
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
  latestDisciplineCounts: Record<string, number>;
  kpis: { total: number; approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number; approvalRate: number };
  clearCopyFlags: { count: number; rows: number[] };
  normalisedStatuses: number;
  warningsTotal: number;
  warningsByCode: Record<string, number>;
  warnings: { row: number; code: string; field: string }[];
  customFields: { headers: string[]; valuesByRow: Record<string, Record<string, string>> };
  monthlyProgress: { month: string; submitted: number; approved: number; cumulativeApprovalRate: number }[];
  rates: { approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number };
}

const expected = fixtureJson<SdExpected>('sd-synthetic-expected.json');
const result = importUnified(buildSdSyntheticWorkbook(), { reportDate: TODAY });
const analysis = analyse(result, TODAY);
const { kpis } = analysis;
const sortKey = (w: { row: number | null; code: string }): string => `${w.code}:${w.row}`;

describe('synthetic Shop Drawing log reproduces sd-synthetic-expected.json', () => {
  it('writes the 43 rows of the plan', () => {
    expect(sdSyntheticRows()).toHaveLength(expected.rowsWritten);
  });

  it('counts rows: imported, skipped and held for review (with the missing field names)', () => {
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ rowsRead: expected.rowsWritten, rowsImported: expected.rowsImported, rowsSkipped: expected.rowsSkipped, rowsInReview: expected.rowsInReview });
    expect(result.skipped).toEqual(expected.skipped);
    expect(result.review.map((s) => ({ row: s.row, reason: s.reason, fields: [...s.missing] }))).toEqual(expected.review);
  });

  it('revision states, latest status counts and disciplines', () => {
    expect(kpis.revisionStates).toEqual(expected.revisionStates);
    expect(kpis.statusCounts).toEqual(expected.latestStatusCounts);
    const disciplines = Object.fromEntries(kpis.byDiscipline.filter((b) => b.total > 0).map((b) => [b.key.toUpperCase(), b.total]));
    expect(disciplines).toEqual(expected.latestDisciplineCounts);
  });

  it('KPIs and rates', () => {
    const { tiles } = kpis;
    expect({
      total: tiles.total, approved: tiles.approved.count, underReview: tiles.underReview.count,
      reviseOrRejected: tiles.reviseOrRejected.count, overdue: tiles.overdue.count, lateVsPlan: tiles.lateVsPlan.count,
    }).toEqual({ ...expected.kpis, approvalRate: undefined });
    expect(kpis.approvalRate).toBeCloseTo(expected.kpis.approvalRate, 4);
    expect(tiles.overdue.rate).toBeCloseTo(expected.rates.overdue, 4);
    expect(tiles.lateVsPlan.rate).toBeCloseTo(expected.rates.lateVsPlan, 4);
  });

  it('reads Overdue Days as-is (rows 22 and 25 use the resubmission period)', () => {
    const overdue = analysis.rows.filter((r) => r.overdueDays > 0).map((r) => [r.sourceRow, r.overdueDays]);
    expect(overdue).toContainEqual([22, 7]);
    expect(overdue).toContainEqual([25, 2]);
  });

  it('clear-copy flags: latest B rows whose Clear Copy is not Y', () => {
    const rows = evaluateRows(analysis.rows, analysis.settings, TODAY).filter((e) => e.clearCopyReminder).map((e) => e.row.sourceRow);
    expect(rows).toEqual(expected.clearCopyFlags.rows);
    expect(kpis.clearCopyReminders).toBe(expected.clearCopyFlags.count);
  });

  it('warnings: the same rows, codes and fields; status normalisations are info only', () => {
    expect(result.warnings).toHaveLength(expected.warningsTotal);
    expect(countBy(result.warnings)).toEqual(expected.warningsByCode);
    const got = result.warnings.map((w) => ({ row: w.row, code: w.code, field: w.field }));
    expect(got.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))).toEqual(
      [...expected.warnings].sort((a, b) => sortKey(a).localeCompare(sortKey(b))),
    );
    expect(result.summary.normalisedStatuses).toBe(expected.normalisedStatuses);
  });

  it('custom column "Zone Lead" is kept per row', () => {
    expect(result.customHeaders).toEqual(expected.customFields.headers);
    const byRow = Object.fromEntries(result.records.filter((r) => Object.keys(r.data.customFields).length > 0).map((r) => [String(r.data.sourceRow), r.data.customFields]));
    expect(byRow).toEqual(expected.customFields.valuesByRow);
    expect(result.fileWarnings.map((w) => w.code)).toContain('CUSTOM_COLUMN_FOUND');
  });

  it('stores trimmed refs and text-typed Rev 0; duplicate Ref+Rev rows keep both with distinct keys', () => {
    const refs = result.records.map((r) => r.data.submittalRef);
    expect(refs).toContain('SYN1-SD-ARC-0034');
    const dups = result.records.filter((r) => r.data.submittalRef === 'SYN1-SD-STR-0028');
    expect(dups).toHaveLength(2);
    expect(new Set(dups.map((d) => d.rowKey)).size).toBe(2);
    expect(result.records.find((r) => r.data.sourceRow === 46)?.data.rev).toBe(0);
  });

  it('monthly progress counts every revision, skipped rows excluded', () => {
    const months = analysis.progress.months;
    expected.monthlyProgress.forEach((e, i) => {
      expect(months[i]).toMatchObject({ month: e.month, submitted: e.submitted, approved: e.approved });
      expect(Math.abs((months[i]?.cumulativeApprovalRate ?? 0) - e.cumulativeApprovalRate)).toBeLessThan(0.0005);
    });
  });
});
