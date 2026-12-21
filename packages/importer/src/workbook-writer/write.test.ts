import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { BRAND, STATUS_PALETTE, TINT_ALPHA, argb, blend } from './palette';
import type { SheetSpec } from './spec';
import { writeWorkbook } from './write';

const CREATED = new Date('2026-12-18T09:30:00.000Z');

const register: SheetSpec = {
  name: 'SD Log',
  title: 'i128 · Shop Drawing register',
  meta: [{ label: 'Project', value: 'i128' }, { label: 'Exported', value: new Date('2026-12-18T09:30:00.000Z') }],
  header: ['Submittal Ref. No.', 'Rev.', 'Date Submitted', 'Returned at', 'Overdue Days', 'Approval rate', 'Consultant Code', 'Remarks', 'Corrected in app'],
  columns: [
    { kind: 'text' }, { kind: 'int' }, { kind: 'date' }, { kind: 'dateTime' }, { kind: 'int' }, { kind: 'percent' },
    { kind: 'code' }, { kind: 'longText' }, { kind: 'flag' },
  ],
  frozenColumns: 2,
  rows: [
    ['SD-001', 0, '2026-10-01', '2026-10-05 14:30', 3, 0.625, 'B', 'First issue', ''],
    ['SD-002', 1, '2026-02-30', null, '-', null, 'C', '=not a formula', 'Yes'],
    ['SD-003', 0, null, null, null, 1, 'XX', null, ''],
  ],
  correctedRows: [false, true, false],
};

async function readBack(sheets: readonly SheetSpec[]): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await writeWorkbook(sheets, { createdAt: CREATED, timeZone: 'Asia/Dubai' })).slice().buffer as ArrayBuffer);
  return book;
}

const fillOf = (cell: ExcelJS.Cell): string | undefined => (cell.fill?.type === 'pattern' ? cell.fill.fgColor?.argb : undefined);

describe('writeWorkbook: the styled export', () => {
  it('puts the title block on top, then the slate header with white bold wrapped text', async () => {
    const sheet = (await readBack([register])).getWorksheet('SD Log');
    expect(sheet?.getCell('A1').value).toBe('i128 · Shop Drawing register');
    expect(sheet?.getCell('A1').font).toMatchObject({ bold: true, size: 14 });
    expect([sheet?.getCell('A2').value, sheet?.getCell('B2').value]).toEqual(['Project', 'i128']);
    expect(sheet?.getCell('A3').value).toBe('Exported');
    // A real date-time cell in the business time zone (Dubai, UTC+4), merged to the right until it fits.
    expect(sheet?.getCell('B3')).toMatchObject({ value: new Date('2026-12-18T13:30:00.000Z'), numFmt: 'd mmm yyyy "·" hh:mm' });
    expect(sheet?.getCell('C3').isMerged).toBe(true);
    expect(sheet?.getCell('A4').value).toBeNull();
    const header = sheet?.getCell('A5');
    expect(header?.value).toBe('Submittal Ref. No.');
    expect(header && fillOf(header)).toBe(argb(BRAND.slate));
    expect(header?.font).toMatchObject({ bold: true, color: { argb: argb(BRAND.white) } });
    expect(header?.alignment).toMatchObject({ wrapText: true });
  });

  it('freezes below the header and after Ref + Rev, and filters the header range', async () => {
    const sheet = (await readBack([register])).getWorksheet('SD Log');
    expect(sheet?.views[0]).toMatchObject({ state: 'frozen', xSplit: 2, ySplit: 5 });
    expect(sheet?.autoFilter).toEqual('A5:I8');
  });

  it('writes real dates and numbers; what is not one stays text', async () => {
    const sheet = (await readBack([register])).getWorksheet('SD Log');
    expect(sheet?.getCell('C6').value).toEqual(new Date('2026-10-01T00:00:00.000Z'));
    expect(sheet?.getCell('C6').numFmt).toBe('d mmm yyyy');
    expect(sheet?.getCell('D6').value).toEqual(new Date('2026-10-05T14:30:00.000Z'));
    expect(sheet?.getCell('D6').numFmt).toBe('d mmm yyyy "·" hh:mm');
    expect(sheet?.getCell('C7').value).toBe('2026-02-30');
    expect(sheet?.getCell('B7').value).toBe(1);
    expect(sheet?.getCell('E6')).toMatchObject({ value: 3, numFmt: '0' });
    expect(sheet?.getCell('E6').alignment).toMatchObject({ horizontal: 'right' });
    expect(sheet?.getCell('E7').value).toBe('-');
    expect(sheet?.getCell('F6')).toMatchObject({ value: 0.625, numFmt: '0.0%' });
    expect(sheet?.getCell('F7').value).toBeNull();
  });

  it('fills status letters with the app tint, corrected rows amber, every other row in the zebra grey', async () => {
    const sheet = (await readBack([register])).getWorksheet('SD Log');
    const cell = (ref: string) => sheet?.getCell(ref) ?? null;
    const fill = (ref: string) => { const c = cell(ref); return c === null ? undefined : fillOf(c); };
    expect(fill('G6')).toBe(argb(blend(STATUS_PALETTE.B.mark, TINT_ALPHA)));
    expect(fill('G7')).toBe(argb(blend(STATUS_PALETTE.C.mark, TINT_ALPHA)));
    expect(fill('A6')).toBeUndefined();
    expect(fill('A7')).toBe(argb(BRAND.cream));
    expect(fill('I7')).toBe(argb(BRAND.cream));
    expect(fill('G8')).toBe(undefined);
    expect(fill('A8')).toBeUndefined();
    expect(cell('H6')?.alignment).toMatchObject({ wrapText: true });
    expect(cell('A6')?.border?.bottom).toMatchObject({ style: 'thin' });
  });

  it('sets the print setup, the footer and the workbook properties', async () => {
    const book = await readBack([register, { ...register, name: 'Narrow', header: ['Ref'], columns: [], rows: [['x']] }]);
    const wide = book.getWorksheet('SD Log');
    expect(wide?.pageSetup).toMatchObject({ orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:5' });
    expect(wide?.headerFooter.oddFooter).toContain('i128 · Shop Drawing register');
    expect(wide?.headerFooter.oddFooter).toContain('Page &P of &N');
    expect(book.getWorksheet('Narrow')?.pageSetup.paperSize).toBe(9);
    expect(book.creator).toBe('Innovo Submittals');
    expect(book.created).toEqual(CREATED);
  });

  it('prints a register with many columns on A3', async () => {
    const header = Array.from({ length: 20 }, (_, i) => `Column ${i}`);
    const sheet = (await readBack([{ name: 'Wide', header, rows: [] }])).getWorksheet('Wide');
    expect(sheet?.pageSetup).toMatchObject({ paperSize: 8, orientation: 'landscape' });
  });

  it('writes a summary sheet in the lighter style: no filter, no frozen panes, portrait A4', async () => {
    const summary: SheetSpec = {
      name: 'Summary', layout: 'summary', title: 'i128 · Month-end report Nov 2026', header: ['Figure', 'Value'],
      columns: [{ kind: 'text' }, { kind: 'percent' }], rows: [['Approval rate', 0.625]],
    };
    const sheet = (await readBack([summary])).getWorksheet('Summary');
    const header = sheet?.getCell('A3');
    expect(header && fillOf(header)).toBe(argb(BRAND.surface));
    expect(sheet?.autoFilter).toBeUndefined();
    expect(sheet?.views[0]?.state).not.toBe('frozen');
    expect(sheet?.pageSetup).toMatchObject({ orientation: 'portrait', paperSize: 9 });
    expect(sheet?.getCell('B4')).toMatchObject({ value: 0.625, numFmt: '0.0%' });
  });

  it('keeps older specs working and makes valid, unique tab names', async () => {
    const book = await readBack([{ name: 'A/B: log?', header: ['x'], rows: [[1]] }, { name: 'A/B: log?', header: ['x'], rows: [] }]);
    expect(book.worksheets.map((s) => s.name)).toEqual(['A B  log', 'A B  log (2)']);
    expect(book.worksheets[0]?.getCell('A1')).toMatchObject({ value: 'x' });
    expect(book.worksheets[0]?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1, xSplit: 0 });
  });
});
