import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { detectFile } from './detect-file';
import { ImportLimitError } from './limits';
import { assertNoMacroParts, isVbaPart } from './macros';
import { readWorkbook } from './sheet-reader';
import { importUnified } from './unified/import-unified';
import { UNIFIED_SD_V1 } from './unified/profiles';
import { buildUnifiedWorkbook } from './unified/write-workbook';
import { writeWorkbook } from './write-sheets';
import { assertArchiveLimits } from './zip-scan';

/** Risk R11 / penetration test F3: a macro-enabled workbook is never read as a log; it is refused as NOT_XLSX. */

const options = { reportDate: '2026-10-19' };
const HEADER = { name: 'T', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 };
const plainBook = (): Uint8Array => buildUnifiedWorkbook({ profile: UNIFIED_SD_V1, rows: [], header: HEADER });

/** The same workbook saved by SheetJS as .xlsm: macroEnabled main content type, plus `xl/vbaProject.bin` when given. */
function asXlsm(withVba: boolean): Uint8Array {
  const wb = XLSX.read(plainBook(), { type: 'array' });
  if (withVba) wb.vbaraw = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]);
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsm', type: 'array' }) as ArrayBuffer);
}

/** A zip of only a central directory naming the given parts (enough for the pre-scan, which never inflates). */
function directoryOnly(names: readonly string[]): Uint8Array {
  const encoded = names.map((n) => new TextEncoder().encode(n));
  const directory = encoded.reduce((sum, n) => sum + 46 + n.length, 0);
  const out = new Uint8Array(4 + directory + 22);
  const view = new DataView(out.buffer);
  out.set([0x50, 0x4b, 0x03, 0x04]);
  let at = 4;
  for (const name of encoded) {
    view.setUint32(at, 0x02014b50, true);
    view.setUint16(at + 28, name.length, true);
    out.set(name, at + 46);
    at += 46 + name.length;
  }
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 10, names.length, true);
  view.setUint32(at + 12, directory, true);
  view.setUint32(at + 16, 4, true);
  return out;
}

const codeOf = (run: () => void): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof ImportLimitError ? error.code : 'OTHER';
  }
};

describe('macro-enabled workbooks are refused as NOT_XLSX (R11, F3)', () => {
  it('an .xlsm with a VBA project: refused by the import and by the file detection', () => {
    const book = asXlsm(true);
    expect(importUnified(book, options).rejection?.code).toBe('NOT_XLSX');
    expect(detectFile(book, 'book.xlsm')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'NOT_XLSX' } });
    expect(detectFile(book, 'book.xlsx')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'NOT_XLSX' } });
  });

  it('a macroEnabled main content type alone is enough', () => {
    expect(importUnified(asXlsm(false), options).rejection?.code).toBe('NOT_XLSX');
  });

  it('the zip pre-scan refuses a vbaProject part by name, in any case, before anything is inflated', () => {
    expect(codeOf(() => assertArchiveLimits(directoryOnly(['[Content_Types].xml', 'xl/vbaProject.bin'])))).toBe('NOT_XLSX');
    expect(codeOf(() => assertArchiveLimits(directoryOnly(['XL/VBAPROJECT.BIN'])))).toBe('NOT_XLSX');
    expect(codeOf(() => assertArchiveLimits(directoryOnly(['[Content_Types].xml', 'xl/workbook.xml'])))).toBeNull();
  });

  it('workbooks SheetJS writes (fixtures) and our own styled exports still read: no macro is seen', async () => {
    expect(importUnified(plainBook(), options).rejection).toBeNull();
    const exported = await writeWorkbook([{ name: 'Register', title: 'i128 · Register', header: ['Ref'], rows: [['SD-001']] }]);
    expect(codeOf(() => readWorkbook(exported, ['Register']))).toBeNull();
    expect(detectFile(plainBook(), 'log.xlsx').kind).not.toBe('REFUSED');
  });
});

describe('assertNoMacroParts / isVbaPart', () => {
  const contentTypes = (xml: string, more: Record<string, { content: Uint8Array }> = {}) => ({
    '[Content_Types].xml': { content: new TextEncoder().encode(xml) },
    'xl/workbook.xml': { content: new Uint8Array(1) },
    ...more,
  });
  const MACRO_MAIN = 'application/vnd.ms-excel.sheet.macroEnabled.main+xml';

  it('refuses a real xlsm: the workbook part overridden with the macroEnabled main type (as Excel writes it)', () => {
    const main = `<Types><Override PartName="/xl/workbook.xml" ContentType="${MACRO_MAIN}"/></Types>`;
    expect(codeOf(() => assertNoMacroParts(contentTypes(main)))).toBe('NOT_XLSX');
    const swapped = `<Types><Override ContentType='${MACRO_MAIN}' PartName='/xl/workbook.xml'/></Types>`;
    expect(codeOf(() => assertNoMacroParts(contentTypes(swapped)))).toBe('NOT_XLSX');
  });

  it('refuses a vbaProject.bin part, and a VBA project type given to a part (Override, or Default of a used extension)', () => {
    expect(codeOf(() => assertNoMacroParts({ '/xl/vbaProject.bin': { content: new Uint8Array(1) } }))).toBe('NOT_XLSX');
    const override = '<Types><Override PartName="/xl/macros.dat" ContentType="application/vnd.ms-office.vbaProject"/></Types>';
    expect(codeOf(() => assertNoMacroParts(contentTypes(override)))).toBe('NOT_XLSX');
    const renamed = '<Types><Default Extension="dat" ContentType="application/vnd.ms-office.vbaProject"/></Types>';
    expect(codeOf(() => assertNoMacroParts(contentTypes(renamed, { 'xl/macros.dat': { content: new Uint8Array(1) } })))).toBe('NOT_XLSX');
  });

  it('leaves a plain workbook and anything that is not a part map alone', () => {
    // As SheetJS writes every .xlsx: a macroEnabled DEFAULT for the unused .bin extension is not a macro part.
    const plain = '<Types><Default Extension="bin" ContentType="application/vnd.ms-excel.sheet.binary.macroEnabled.main"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>';
    expect(codeOf(() => assertNoMacroParts(contentTypes(plain)))).toBeNull();
    // A <Default> for an extension no part has declares nothing, whatever its type.
    const unused = '<Types><Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>';
    expect(codeOf(() => assertNoMacroParts(contentTypes(unused)))).toBeNull();
    expect(codeOf(() => assertNoMacroParts(undefined))).toBeNull();
    expect(codeOf(() => assertNoMacroParts('files'))).toBeNull();
  });

  it('isVbaPart: the VBA project in any folder or case, nothing else', () => {
    expect(['xl/vbaProject.bin', 'XL\\VBAPROJECT.BIN', 'vbaProject.bin'].map(isVbaPart)).toEqual([true, true, true]);
    expect(['xl/workbook.xml', 'xl/notvbaProject.bin.xml', 'xl/myvbaProject.bin'].map(isVbaPart)).toEqual([false, false, false]);
  });
});
