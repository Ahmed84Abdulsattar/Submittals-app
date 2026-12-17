import { NO_DASHBOARD_VALUES, compareWithDashboard, type DashboardValues } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { buildAbSyntheticWorkbook } from '../fixtures/ab-synthetic';
import { SAMPLE_DASHBOARDS } from '../fixtures/dashboards';
import { buildMsSampleWorkbook, MS_SAMPLE_REPORT_DATE, msSampleRows } from '../fixtures/ms-sample';
import { buildSdSyntheticWorkbook } from '../fixtures/sd-synthetic';
import type { Cell, Grid } from '../sheet-reader';
import { dashboardFiguresOf, readDashboard } from './dashboard-sheet';
import { importUnified } from './import-unified';
import { promoteAccepted, reviewKeyOfRow } from './review';
import { DASHBOARD_V1, type LogType } from './profile';
import { UNIFIED_MS_V1 } from './profiles';
import { buildUnifiedWorkbook } from './write-workbook';

const SAVED = SAMPLE_DASHBOARDS.MS;
const grid = (rows: Cell[][]): Grid => ({ name: 'Dashboard', rows, truncated: false });
const read = (rows: Cell[][]): DashboardValues => readDashboard(grid(rows), DASHBOARD_V1);

const HEADER = {
  name: 'Sample', code: 'i128', client: 'Client', consultant: 'Consultant', mainContractor: 'Innovo', reviewDaysRev0: 14, reviewDaysResubmission: 14,
};
const workbook = (dashboard?: DashboardValues) =>
  buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: HEADER, rows: msSampleRows(), ...(dashboard === undefined ? {} : { dashboard }) });
const imported = (dashboard?: DashboardValues) => importUnified(workbook(dashboard), { reportDate: MS_SAMPLE_REPORT_DATE });

describe('readDashboard', () => {
  const LABELS = ['Total Submittals', 'Approved (A + B)', 'Under Review', 'Revise / Rejected', 'Overdue w/ Consultant', 'Late vs Plan', 'Approval Rate'];
  const VALUES = [40, 25, 3, 3, 2, 2, 0.625];
  /** The tables under the tiles repeat the words for other counts. */
  const TABLES: Cell[][] = [[], ['Month', 'Submitted', 'Approved (A+B)'], ['Jan', 4, 2], ['Group', 'Total', 'Overdue', '% Approved'], ['Civil', 9, 8, 0.7]];

  it('finds each figure by its label, wherever the tiles are, and reads the cell under it', () => {
    expect(read([LABELS, VALUES, ...TABLES])).toEqual(SAVED);
    expect(read([[], ['Title'], [null, null, ...LABELS.map((l) => ` ${l.toUpperCase()} `)], [null, null, ...VALUES], ...TABLES])).toEqual(SAVED);
  });

  it('a tile without a value stays without one: never the number of a table further down', () => {
    const values: Cell[] = [40, { error: '#NAME?' }, 3, 3, null, 2, '62.5%'];
    expect(read([LABELS, values, ...TABLES])).toEqual({ ...SAVED, approved: null, overdue: null });
    expect(read([LABELS, [], ...TABLES])).toEqual(NO_DASHBOARD_VALUES);
    expect(read(TABLES)).toMatchObject({ total: null, approvalRate: null });
    expect(readDashboard(undefined, DASHBOARD_V1)).toEqual(NO_DASHBOARD_VALUES);
  });
});

describe('the Dashboard sheet of an imported log', () => {
  const check = (file: ReturnType<typeof imported>) =>
    compareWithDashboard(
      dashboardFiguresOf({
        excel: file.dashboard, rows: file.records.map((r) => r.data), lists: file.lists, today: MS_SAMPLE_REPORT_DATE,
      }),
    );

  it('agrees for the sample of the Material template, whose Dashboard shows 40 / 25 / 3 / 3 / 2 / 62.5 %', () => {
    const file = imported(SAVED);
    expect(file.rejection).toBeNull();
    expect(file.dashboard).toEqual(SAVED);
    expect(check(file).result).toBe('AGREES');
  });

  it('differs, or is not saved, without touching the rows', () => {
    const other = imported({ ...SAVED, overdue: 3 });
    expect(check(other).figures.filter((f) => f.agrees === false)).toEqual([{ figure: 'overdue', excel: 3, app: 2, agrees: false }]);
    expect(other.records).toEqual(imported().records);
    expect(check(imported()).result).toBe('NOT_SAVED');
  });

  it('a workbook never calculated by Excel has formulas without a value: not saved, not zero', () => {
    const wb = XLSX.read(workbook(SAVED), { type: 'array' });
    const sheet = wb.Sheets['Dashboard'] ?? {};
    for (const ref of ['A5', 'C5', 'E5', 'G5', 'I5', 'M5']) sheet[ref] = { t: 'n', f: 'COUNTIFS(A1:A2,"L")' };
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(XLSX.read(bytes, { type: 'array' }).Sheets['Dashboard']?.['A5']).toMatchObject({ f: 'COUNTIFS(A1:A2,"L")' });
    const file = importUnified(bytes, { reportDate: MS_SAMPLE_REPORT_DATE });
    expect(file.dashboard).toEqual(NO_DASHBOARD_VALUES);
    expect(check(file).result).toBe('NOT_SAVED');
  });
});

describe('the Dashboard values of the sample logs (demo data)', () => {
  const SAMPLES: [LogType, Uint8Array][] = [['MS', buildMsSampleWorkbook('i128')], ['SD', buildSdSyntheticWorkbook()], ['AB', buildAbSyntheticWorkbook()]];

  it.each(SAMPLES)('%s: what the app counts once every held row is accepted', (logType, bytes) => {
    const file = importUnified(bytes, { reportDate: MS_SAMPLE_REPORT_DATE });
    const accepted = promoteAccepted(file.records, file.review, new Map(file.review.map((r) => [reviewKeyOfRow(r), 'ACCEPTED'])));
    const of = (records: typeof file.records) =>
      compareWithDashboard(
        dashboardFiguresOf({ excel: SAMPLE_DASHBOARDS[logType], rows: records.map((r) => r.data), lists: file.lists, today: MS_SAMPLE_REPORT_DATE }),
      ).result;
    expect(of(accepted)).toBe('AGREES');
    expect(of(file.records)).toBe(file.review.length === 0 ? 'AGREES' : 'DIFFERS');
  });
});
