import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildUnifiedWorkbook } from './unified/write-workbook';
import { importUnified } from './unified/import-unified';
import { UNIFIED_SD_V1 } from './unified/profiles';
import { neutraliseFormula, writeWorkbook } from './write-sheets';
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

describe('formula neutralisation in the Excel writer (M1)', () => {
  it('prefixes text that starts with = + - @ tab or CR, leaves the rest', () => {
    for (const bad of ['=SUM(A1)', '+1', '-1', '@x', '\tx', '\rx']) expect(neutraliseFormula(bad)).toBe(`'${bad}`);
    expect(neutraliseFormula('plain')).toBe('plain');
    expect(neutraliseFormula(-5)).toBe(-5);
    expect(neutraliseFormula(null)).toBeNull();
  });

  it('applies to headers and rows of the written file', () => {
    const bytes = writeWorkbook([{ name: 'S', header: ['=HYPERLINK("x")'], rows: [['@cmd', 3]] }]);
    const sheet = XLSX.read(bytes, { type: 'array' }).Sheets.S;
    expect(sheet?.A1?.v).toBe(`'=HYPERLINK("x")`);
    expect(sheet?.A2?.v).toBe("'@cmd");
    expect(sheet?.B2?.v).toBe(3);
    expect(sheet?.A1?.f).toBeUndefined();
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
