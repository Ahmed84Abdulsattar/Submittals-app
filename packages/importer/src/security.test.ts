import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildUnifiedWorkbook } from './unified/write-workbook';
import { importUnified } from './unified/import-unified';
import { UNIFIED_SD_V1 } from './unified/profiles';
import { writeWorkbook } from './write-sheets';
import { MAX_UNCOMPRESSED_BYTES, MAX_ZIP_ENTRIES } from './zip-scan';

const options = { reportDate: '2026-10-19' };
const MB = 1024 * 1024;

interface FakeEntry { readonly packed: number; readonly size: number }

/** A tiny zip: only the local signature, a central directory declaring the given sizes, and the end record. */
function fakeZip(entries: readonly FakeEntry[]): Uint8Array {
  const out = new Uint8Array(4 + entries.length * 46 + 22);
  const view = new DataView(out.buffer);
  out.set([0x50, 0x4b, 0x03, 0x04]);
  entries.forEach((e, i) => {
    const at = 4 + i * 46;
    view.setUint32(at, 0x02014b50, true);
    view.setUint32(at + 20, e.packed, true);
    view.setUint32(at + 24, e.size, true);
  });
  const end = 4 + entries.length * 46;
  view.setUint32(end, 0x06054b50, true);
  view.setUint16(end + 10, entries.length, true);
  view.setUint32(end + 12, entries.length * 46, true);
  view.setUint32(end + 16, 4, true);
  return out;
}

describe('zip bomb pre-scan (H2)', () => {
  it('rejects a part with a huge expansion ratio', () => {
    const result = importUnified(fakeZip([{ packed: 1000, size: 150 * MB }]), options);
    expect(result.rejection?.code).toBe('TOO_LARGE');
  });

  it('rejects more uncompressed bytes than the limit, even at a modest ratio', () => {
    const part = { packed: 30 * MB, size: 60 * MB };
    const result = importUnified(fakeZip([part, part, part, part]), options);
    expect(MAX_UNCOMPRESSED_BYTES).toBeLessThan(240 * MB);
    expect(result.rejection?.code).toBe('TOO_LARGE');
  });

  it('rejects too many entries', () => {
    const result = importUnified(fakeZip(Array.from({ length: MAX_ZIP_ENTRIES + 1 }, () => ({ packed: 10, size: 10 }))), options);
    expect(result.rejection?.code).toBe('TOO_LARGE');
  });

  it('a zip signature without a central directory is not an xlsx; a real workbook passes', () => {
    expect(importUnified(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), options).rejection?.code).toBe('NOT_XLSX');
    const book = buildUnifiedWorkbook({
      profile: UNIFIED_SD_V1, rows: [],
      header: { name: 'T', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 },
    });
    expect(importUnified(book, options).rejection).toBeNull();
  });
});

describe('no formulas in the exported workbooks (M1)', () => {
  const RISKY = ['=SUM(A1)', '+1', '-1', '@x', '\tx', '\rx', '=HYPERLINK("http://x","y")'];

  it('writes text starting with = + - @ tab or CR as plain text, unchanged, in the title, meta, header and rows', async () => {
    const bytes = await writeWorkbook([{
      name: 'S', title: '=CMD()', meta: [{ label: '@label', value: '-x' }], header: ['=HYPERLINK("x")', 'n'],
      columns: [{ kind: 'longText' }, { kind: 'int' }], rows: RISKY.map((text, i) => [text, i]),
    }]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes.slice().buffer as ArrayBuffer);
    const sheet = book.worksheets[0];
    const cells: ExcelJS.Cell[] = [];
    sheet?.eachRow((row) => row.eachCell((cell) => cells.push(cell)));
    expect(cells.length).toBeGreaterThan(RISKY.length);
    expect(cells.filter((c) => c.type === ExcelJS.ValueType.Formula || c.formula !== undefined)).toEqual([]);
    const texts = cells.map((c) => c.value).filter((v) => typeof v === 'string');
    // A bare CR comes back as a line break (XML normalises line ends); everything else exactly as given, with no leading '.
    const expected = RISKY.map((text) => text.replace('\r', '\n'));
    expect(texts).toEqual(expect.arrayContaining(['=CMD()', '@label', '-x', '=HYPERLINK("x")', ...expected]));
    // SheetJS (the importer's own reader) sees no formula either.
    const read = XLSX.read(bytes, { type: 'array', cellFormula: true }).Sheets.S ?? {};
    expect(Object.values(read).filter((c: unknown) => typeof c === 'object' && c !== null && 'f' in c)).toEqual([]);
  });

  it('with quoteFormulaText (register, corrections) prefixes such data cells with an apostrophe that survives a CSV copy', async () => {
    const SAFE = ['Door schedule', 'a=b', "'already quoted", '1-2'];
    const bytes = await writeWorkbook([{
      name: 'S', title: '=CMD()', header: ['Text', 'n'], quoteFormulaText: true,
      columns: [{ kind: 'longText' }, { kind: 'int' }], rows: [...RISKY, ...SAFE].map((text, i) => [text, i]),
    }]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes.slice().buffer as ArrayBuffer);
    const column = book.worksheets[0]?.getColumn(1).values.filter((v): v is string => typeof v === 'string') ?? [];
    const data = column.slice(column.indexOf('Text') + 1);
    // A bare CR comes back as a line break (XML normalises line ends).
    expect(data).toEqual([...RISKY.map((text) => `'${text.replace('\r', '\n')}`), ...SAFE]);
    // The apostrophe is part of the value, so a CSV copy keeps it.
    expect(XLSX.utils.sheet_to_csv(XLSX.read(bytes, { type: 'array' }).Sheets.S ?? {})).toContain("'=SUM(A1)");
    // The title block is app text, not data: unchanged.
    expect(column[0]).toBe('=CMD()');
  });
});

describe('reserved custom-field headers (M6)', () => {
  it('renames __proto__ / constructor / prototype columns, warns, and pollutes nothing', () => {
    const profile = UNIFIED_SD_V1;
    const book = buildUnifiedWorkbook({
      profile, customHeaders: ['__proto__', 'Constructor', 'Site'],
      header: { name: 'T', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 },
      rows: [{ fields: { submittalRef: 'R-1', rev: 0, category: '1.04 Concrete Works', plannedSubmissionDate: '2026-10-01', overdueDays: null }, custom: Object.fromEntries([['__proto__', 'x'], ['Constructor', 'y'], ['Site', 'z']]) }],
    });
    const result = importUnified(book, options);
    expect(result.skipped).toEqual([]);
    const custom = result.records[0]?.data.customFields ?? {};
    expect(Object.keys(custom).sort()).toEqual(['Constructor (custom)', 'Site', '__proto__ (custom)']);
    expect(Object.getPrototypeOf(custom)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(result.fileWarnings.some((w) => w.message.includes('renamed'))).toBe(true);
  });
});
