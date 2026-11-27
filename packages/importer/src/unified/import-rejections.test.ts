import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildUnifiedWorkbook, type FixtureRow, type FixtureWorkbookSpec } from './write-workbook';
import { importUnified } from './import-unified';
import type { MappingProfile } from './profile';
import { UNIFIED_MS_V1, UNIFIED_SD_V1 } from './profiles';

const TODAY = '2026-10-19';
const HEADER = {
  name: 'Test', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7,
};
const ROW: FixtureRow = {
  fields: { submittalRef: 'R-1', rev: 0, category: '1.04 Concrete Works', plannedSubmissionDate: '2026-10-01', overdueDays: null },
};

function sdFile(over: Partial<FixtureWorkbookSpec> = {}): Uint8Array {
  return buildUnifiedWorkbook({ profile: UNIFIED_SD_V1, header: HEADER, rows: [ROW], ...over });
}

const without = (profile: MappingProfile, header: string): MappingProfile => ({
  ...profile, fields: profile.fields.filter((f) => f.header !== header),
});

function bookBytes(book: XLSX.WorkBook): Uint8Array {
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

function bookWith(sheets: Record<string, unknown[][]>): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return bookBytes(book);
}

describe('file rejections (nothing imported)', () => {
  it('not an xlsx', () => {
    const result = importUnified(new TextEncoder().encode('hello'), { reportDate: TODAY });
    expect(result.rejection?.code).toBe('NOT_XLSX');
    expect(result.records).toEqual([]);
  });

  it('no log sheet / both log sheets', () => {
    expect(importUnified(bookWith({ Other: [['x']] }), { reportDate: TODAY }).rejection?.code).toBe('SHEET_NOT_FOUND');
    const both = bookWith({ 'SD Log': [['x']], 'ms log': [['x']] });
    expect(importUnified(both, { reportDate: TODAY }).rejection?.message).toContain('more than one');
  });

  it('wrong log type for the upload target', () => {
    expect(importUnified(sdFile(), { reportDate: TODAY, expectedLogType: 'MS' }).rejection?.code).toBe('SHEET_NOT_FOUND');
  });

  it('empty header row, unrecognised layout', () => {
    const empty = bookWith({ 'SD Log': [['Project'], [], [null, null, 'x']] });
    expect(importUnified(empty, { reportDate: TODAY }).rejection?.code).toBe('HEADER_ROW_EMPTY');
    const renamed = UNIFIED_SD_V1.fields.map((f, i) => ({ ...f, header: i < 15 ? `Other ${i}` : f.header, aliases: [] }));
    const odd = sdFile({ profile: { ...UNIFIED_SD_V1, fields: renamed } });
    expect(importUnified(odd, { reportDate: TODAY }).rejection?.code).toBe('PROFILE_NOT_RECOGNISED');
  });

  it('a required column missing names it', () => {
    const result = importUnified(sdFile({ profile: without(UNIFIED_SD_V1, 'Overdue Days') }), { reportDate: TODAY });
    expect(result.rejection).toMatchObject({ code: 'REQUIRED_COLUMN_MISSING', names: ['Overdue Days'] });
    const ms = buildUnifiedWorkbook({ profile: without(UNIFIED_MS_V1, 'Material Item'), header: HEADER, rows: [] });
    expect(importUnified(ms, { reportDate: TODAY }).rejection?.names).toEqual(['Material Item']);
  });

  it('project code missing / mismatch, review days invalid', () => {
    expect(importUnified(sdFile({ header: { ...HEADER, code: '' } }), { reportDate: TODAY }).rejection?.code).toBe('PROJECT_CODE_MISSING');
    expect(importUnified(sdFile(), { reportDate: TODAY, expectedProjectCode: 'OTHER' }).rejection).toEqual({
      code: 'PROJECT_CODE_MISMATCH',
      message: 'This file belongs to project T1 (cell C4). Upload it to that project or correct cell C4.',
    });
    expect(importUnified(sdFile(), { reportDate: TODAY, expectedProjectCode: 't1' }).rejection).toBeNull();
    const zero = sdFile({ header: { ...HEADER, reviewDaysRev0: 0 } });
    expect(importUnified(zero, { reportDate: TODAY }).rejection?.code).toBe('REVIEW_DAYS_INVALID');
  });
});

describe('accepted files', () => {
  it('missing Lists sheet falls back to the built-in lists', () => {
    const result = importUnified(sdFile({ lists: null }), { reportDate: TODAY });
    expect(result.rejection).toBeNull();
    expect(result.fileWarnings.map((w) => w.code)).toContain('LISTS_SHEET_MISSING');
    expect(result.warnings).toEqual([]);
    expect(result.lists.categories).toHaveLength(46);
  });

  it('optional column missing and header alias are reported', () => {
    const base = without(UNIFIED_SD_V1, 'BBS');
    const profile: MappingProfile = {
      ...base, fields: base.fields.map((f) => (f.header === 'Date Submitted' ? { ...f, header: 'Submitted date' } : f)),
    };
    const result = importUnified(buildUnifiedWorkbook({ profile, header: HEADER, rows: [ROW] }), { reportDate: TODAY });
    expect(result.fileWarnings.map((w) => w.code)).toEqual(expect.arrayContaining(['OPTIONAL_COLUMN_MISSING', 'HEADER_ALIAS_USED']));
    expect(result.fileWarnings.find((w) => w.code === 'OPTIONAL_COLUMN_MISSING')?.names).toEqual(['BBS']);
  });

  it('an empty log is valid: 0 records, no skipped rows', () => {
    const result = importUnified(sdFile({ rows: [] }), { reportDate: TODAY });
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ rowsRead: 0, rowsImported: 0, rowsSkipped: 0 });
  });

  it('blank rows between data rows do not stop the scan', () => {
    const gap: FixtureRow = { fields: {} };
    const second: FixtureRow = { fields: { ...ROW.fields, submittalRef: 'R-2' } };
    const result = importUnified(sdFile({ rows: [ROW, gap, gap, second] }), { reportDate: TODAY });
    expect(result.records.map((r) => r.data.sourceRow)).toEqual([10, 13]);
  });

  it('a formula error in a mandatory cell holds the row for review, in an optional cell warns', () => {
    const book = XLSX.read(sdFile(), { type: 'array' });
    const sheet = book.Sheets['SD Log'];
    if (!sheet) throw new Error('no sheet');
    sheet['G10'] = { t: 'e', v: 15, w: '#REF!' };
    const skipped = importUnified(bookBytes(book), { reportDate: TODAY });
    expect(skipped.skipped).toEqual([]);
    expect(skipped.review).toMatchObject([{ row: 10, reason: 'FORMULA_ERROR_IN_MANDATORY', missing: ['Category'] }]);
    sheet['G10'] = { t: 's', v: '1.04 Concrete Works' };
    sheet['K10'] = { t: 'e', v: 42, w: '#N/A' };
    const warned = importUnified(bookBytes(book), { reportDate: TODAY });
    expect(warned.warnings).toMatchObject([{ row: 10, code: 'FORMULA_ERROR', field: 'title' }]);
    expect(warned.records[0]?.data.title).toBeNull();
  });
});
