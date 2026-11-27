import { describe, expect, it } from 'vitest';
import { buildMsSampleWorkbook, MS_SAMPLE_REPORT_DATE } from '../fixtures/ms-sample';
import { importUnified } from '../unified/import-unified';
import { analyse, fixtureJson } from './support';

interface MsExpected {
  rows: number;
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
  kpis: { total: number; approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number; approvalRate: number };
  monthlyProgress: { month: string; submitted: number; approved: number; cumulativeApprovalRate: number }[];
  rates: { approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number };
}

const expected = fixtureJson<MsExpected>('ms-sample-expected.json');
const result = importUnified(buildMsSampleWorkbook(), { reportDate: MS_SAMPLE_REPORT_DATE });
const analysis = analyse(result, MS_SAMPLE_REPORT_DATE);
const { kpis } = analysis;

describe('Material template sample (51 rows) reproduces ms-sample-expected.json', () => {
  it('is accepted, all rows imported, none skipped, no warnings other than the placeholder code', () => {
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ rowsRead: expected.rows, rowsImported: expected.rows, rowsSkipped: 0 });
    expect(result.profile).toEqual({ id: 'unified-ms', templateVersion: 'v1', logType: 'MS' });
    expect(result.fileWarnings.map((w) => w.code)).toEqual(['PROJECT_CODE_PLACEHOLDER']);
    expect(result.warnings).toEqual([]);
  });

  it('reads the project header cells and the review days', () => {
    expect(result.project).toMatchObject({ code: 'iXXX', client: 'Sample Client', mainContractor: 'Innovo Build LLC' });
    expect(result.project?.reviewDays).toEqual({ rev0: 14, resubmission: 14 });
  });

  it('revision states L 40 / S 11 / X 0', () => {
    expect(kpis.revisionStates).toEqual(expected.revisionStates);
  });

  it('latest status counts', () => {
    expect(kpis.statusCounts).toEqual(expected.latestStatusCounts);
  });

  it('KPI counts and approval rate', () => {
    const { tiles } = kpis;
    expect({
      total: tiles.total,
      approved: tiles.approved.count,
      underReview: tiles.underReview.count,
      reviseOrRejected: tiles.reviseOrRejected.count,
      overdue: tiles.overdue.count,
      lateVsPlan: tiles.lateVsPlan.count,
    }).toEqual({ ...expected.kpis, approvalRate: undefined });
    expect(kpis.approvalRate).toBeCloseTo(expected.kpis.approvalRate, 4);
  });

  it('summary rates', () => {
    const { tiles } = kpis;
    expect(tiles.approved.rate).toBeCloseTo(expected.rates.approved, 4);
    expect(tiles.underReview.rate).toBeCloseTo(expected.rates.underReview, 4);
    expect(tiles.reviseOrRejected.rate).toBeCloseTo(expected.rates.reviseOrRejected, 4);
    expect(tiles.overdue.rate).toBeCloseTo(expected.rates.overdue, 4);
    expect(tiles.lateVsPlan.rate).toBeCloseTo(expected.rates.lateVsPlan, 4);
  });

  it('monthly progress counts every revision (12 months)', () => {
    const got = analysis.progress.months.map((m) => ({
      month: m.month, submitted: m.submitted, approved: m.approved, rate: m.cumulativeApprovalRate ?? 0,
    }));
    expect(got).toHaveLength(12);
    expected.monthlyProgress.forEach((e, i) => {
      expect(got[i]).toMatchObject({ month: e.month, submitted: e.submitted, approved: e.approved });
      expect(Math.abs((got[i]?.rate ?? 0) - e.cumulativeApprovalRate)).toBeLessThan(0.0005);
    });
  });

  it('is idempotent: the same file gives the same records and keys', () => {
    const again = importUnified(buildMsSampleWorkbook(), { reportDate: MS_SAMPLE_REPORT_DATE });
    expect(again.records.map((r) => r.rowKey)).toEqual(result.records.map((r) => r.rowKey));
    expect(new Set(result.records.map((r) => r.rowKey)).size).toBe(expected.rows);
  });
});
