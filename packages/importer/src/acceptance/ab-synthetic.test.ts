import { describe, expect, it } from 'vitest';
import { abSyntheticRows, buildAbSyntheticWorkbook, AB_SYNTHETIC_REPORT_DATE as TODAY } from '../fixtures/ab-synthetic';
import { buildSdSyntheticWorkbook } from '../fixtures/sd-synthetic';
import { detectFile } from '../detect-file';
import { UNIFIED_AB_V1, UNIFIED_SD_V1 } from '../unified/profiles';
import { importUnified } from '../unified/import-unified';
import { writePlainWorkbook } from '../write-sheets';
import { analyse, evaluated, fixtureJson } from './support';

interface AbExpected {
  profile: { id: string; templateVersion: string; logType: string };
  project: { code: string; name: string };
  rowsWritten: number;
  rowsImported: number;
  rowsSkipped: number;
  rowsInReview: number;
  review: { row: number; reason: string; fields: string[] }[];
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
  latestDisciplineCounts: Record<string, number>;
  kpis: { total: number; approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number; approvalRate: number };
  rates: { approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number };
  overdueRows: [number, number][];
  clearCopyFlags: { count: number; rows: number[] };
  normalisedStatuses: number;
  warningsTotal: number;
  monthlyProgress: { month: string; submitted: number; approved: number; cumulativeApprovalRate: number }[];
  sheetNameAliases: string[];
}

const expected = fixtureJson<AbExpected>('ab-synthetic-expected.json');
const result = importUnified(buildAbSyntheticWorkbook(), { reportDate: TODAY });
const analysis = analyse(result, TODAY);
const { kpis } = analysis;

describe('AB profile is the Shop Drawing profile with its own sheet and log type (D41)', () => {
  it('same columns, header rows, project cells and mandatory fields as SD', () => {
    expect(UNIFIED_AB_V1.fields.map((f) => [f.field, f.header, f.kind, f.type, f.required])).toEqual(
      UNIFIED_SD_V1.fields.map((f) => [f.field, f.header, f.kind, f.type, f.required]),
    );
    expect(UNIFIED_AB_V1).toMatchObject({
      headerRow: UNIFIED_SD_V1.headerRow, firstDataRow: UNIFIED_SD_V1.firstDataRow, projectCells: UNIFIED_SD_V1.projectCells,
      mandatory: UNIFIED_SD_V1.mandatory, logType: 'AB', sheet: 'AB Log',
    });
  });
});

describe('synthetic As Built log reproduces ab-synthetic-expected.json', () => {
  it('reads the AB profile, the project header and the row counts', () => {
    expect(abSyntheticRows()).toHaveLength(expected.rowsWritten);
    expect(result.rejection).toBeNull();
    expect(result.profile).toEqual(expected.profile);
    expect(result.sheet).toBe('AB Log');
    expect(result.project).toMatchObject({ code: expected.project.code, name: expected.project.name, reviewDays: { rev0: 14, resubmission: 7 } });
    expect(result.summary).toMatchObject({
      rowsRead: expected.rowsWritten, rowsImported: expected.rowsImported, rowsSkipped: expected.rowsSkipped, rowsInReview: expected.rowsInReview,
    });
    expect(result.review.map((r) => ({ row: r.row, reason: r.reason, fields: [...r.missing] }))).toEqual(expected.review);
  });

  it('every record is an AB record with the Shop Drawing fields filled', () => {
    expect(new Set(result.records.map((r) => r.data.logType))).toEqual(new Set(['AB']));
    const first = result.records[0]?.data;
    expect(first).toMatchObject({ category: '1.04 Concrete Works', title: 'As built STR-0001', materialItem: null, location2: 'Tower A' });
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

  it('reads Overdue Days as written; clear-copy flags on latest B rows without Y', () => {
    const overdue = analysis.rows.filter((r) => r.overdueDays > 0).map((r) => [r.sourceRow, r.overdueDays]);
    expect(overdue).toEqual(expected.overdueRows);
    const flagged = evaluated(analysis, TODAY).filter((e) => e.clearCopyReminder).map((e) => e.row.sourceRow);
    expect(flagged).toEqual(expected.clearCopyFlags.rows);
    expect(kpis.clearCopyReminders).toBe(expected.clearCopyFlags.count);
  });

  it('no warnings; status normalisations are info only', () => {
    expect(result.warnings).toHaveLength(expected.warningsTotal);
    expect(result.summary.normalisedStatuses).toBe(expected.normalisedStatuses);
  });

  it('monthly progress counts every revision', () => {
    const months = analysis.progress.months;
    expected.monthlyProgress.forEach((e, i) => {
      expect(months[i]).toMatchObject({ month: e.month, submitted: e.submitted, approved: e.approved });
      expect(Math.abs((months[i]?.cumulativeApprovalRate ?? 0) - e.cumulativeApprovalRate)).toBeLessThan(0.0005);
    });
  });
});

describe('AB sheet names and detection', () => {
  it.each(expected.sheetNameAliases)('"%s" is read as the AB log and detected as UNIFIED AB', (sheetName) => {
    const bytes = buildAbSyntheticWorkbook({ sheetName });
    expect(detectFile(bytes, 'whatever.xlsx')).toEqual({ kind: 'UNIFIED', logType: 'AB' });
    const again = importUnified(bytes, { reportDate: TODAY });
    expect(again.rejection).toBeNull();
    expect(again.sheet).toBe(sheetName);
    expect(again.summary.rowsImported).toBe(expected.rowsImported);
  });

  it('the file name never decides the log type: an AB file named "SD" is still AB', () => {
    expect(detectFile(buildAbSyntheticWorkbook(), 'i200 SD Log.xlsx')).toEqual({ kind: 'UNIFIED', logType: 'AB' });
  });

  it('an upload targeted at SD refuses the AB file, and the reverse', () => {
    expect(importUnified(buildAbSyntheticWorkbook(), { reportDate: TODAY, expectedLogType: 'SD' }).rejection?.code).toBe('SHEET_NOT_FOUND');
    expect(importUnified(buildSdSyntheticWorkbook(), { reportDate: TODAY, expectedLogType: 'AB' }).rejection?.code).toBe('SHEET_NOT_FOUND');
    expect(importUnified(buildAbSyntheticWorkbook(), { reportDate: TODAY, expectedLogType: 'AB' }).rejection).toBeNull();
  });

  it('a different Project Code in C4 is refused for an AB upload', () => {
    const r = importUnified(buildAbSyntheticWorkbook(), { reportDate: TODAY, expectedProjectCode: 'i200' });
    expect(r.rejection?.code).toBe('PROJECT_CODE_MISMATCH');
  });

  it('a workbook with an SD and an AB log sheet is refused: one log per file', () => {
    const both = writePlainWorkbook([{ name: 'SD Log', header: ['x'], rows: [] }, { name: 'As-Built Log', header: ['x'], rows: [] }]);
    expect(detectFile(both, 'both.xlsx')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'SHEET_NOT_FOUND' } });
    expect(importUnified(both, { reportDate: TODAY }).rejection?.code).toBe('SHEET_NOT_FOUND');
  });

  it('an old-format log is never proposed as AB, even when its file name says As Built (no legacy AB importer)', () => {
    const old = writePlainWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Description', 'Date Submitted', 'Reply Date', 'Status'], rows: [['AB-1', 0, 'Pump room', null, null, 'A']] }]);
    const found = detectFile(old, 'i200 As Built Log old.xlsx');
    if (found.kind !== 'LEGACY') throw new TypeError(`expected an old-format log, got ${found.kind}`);
    expect(['SD', 'MS']).toContain(found.logType);
  });
});
