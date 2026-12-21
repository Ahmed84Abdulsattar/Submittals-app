import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { roundedRate } from './columns';
import type { SheetSpec, WorkbookOptions } from './spec';
import { writeWorkbook } from './write';

async function sheetOf(spec: SheetSpec, options: WorkbookOptions = { timeZone: 'Asia/Dubai' }): Promise<ExcelJS.Worksheet | undefined> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await writeWorkbook([spec], options)).slice().buffer as ArrayBuffer);
  return book.worksheets[0];
}

/** The text the app shows for a rate (packages/ui formatPercent). */
const appText = (fraction: number, decimals = 1): string =>
  `${new Intl.NumberFormat('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(fraction * 100)}%`;

describe('dates and date-times', () => {
  it('a Date in a date column is its calendar day; in a dateTime column an instant shown in the business time zone', async () => {
    const sheet = await sheetOf({
      name: 'S', header: ['Day', 'At', 'At (text)', 'Wall clock'],
      columns: [{ kind: 'date' }, { kind: 'dateTime' }, { kind: 'dateTime' }, { kind: 'dateTime' }],
      rows: [[new Date('2026-10-19T00:00:00.000Z'), new Date('2026-10-19T05:00:00.000Z'), '2026-10-19T22:30:00Z', '2026-10-19 09:00']],
    });
    expect(sheet?.getCell('A2').value).toEqual(new Date('2026-10-19T00:00:00.000Z'));
    expect(sheet?.getCell('B2').value).toEqual(new Date('2026-10-19T09:00:00.000Z'));
    // 22:30 UTC is already the next day in Dubai.
    expect(sheet?.getCell('C2').value).toEqual(new Date('2026-10-20T02:30:00.000Z'));
    expect(sheet?.getCell('D2').value).toEqual(new Date('2026-10-19T09:00:00.000Z'));
  });

  it('a date column keeps the day of a Date whatever the time zone (negative offsets included)', async () => {
    const sheet = await sheetOf({ name: 'S', header: ['Day'], columns: [{ kind: 'date' }], rows: [[new Date('2026-10-19T00:00:00.000Z')]] }, { timeZone: 'America/New_York' });
    expect(sheet?.getCell('A2').value).toEqual(new Date('2026-10-19T00:00:00.000Z'));
  });

  it('refuses an unknown time zone before writing anything', async () => {
    await expect(writeWorkbook([{ name: 'S', header: ['x'], rows: [] }], { timeZone: 'Mars/Olympus' })).rejects.toBeInstanceOf(RangeError);
  });
});

describe('percent cells show exactly the app text', () => {
  it.each([0.12345, 0.0625, 0.00045, 0.9995, 0.5634, 1, 0])('%s rounds as the app does', (fraction) => {
    const rounded = roundedRate(fraction, '0.0%');
    expect(appText(rounded)).toBe(appText(fraction));
    // Excel shows the stored value with one decimal: no half-way digit is left for it to round again.
    expect(Math.abs(rounded * 1000 - Math.round(rounded * 1000))).toBeLessThan(1e-9);
  });

  it('rounds to the decimals of the format and writes the rounded value', async () => {
    expect(roundedRate(0.12345, '0%')).toBe(0.12);
    expect(roundedRate(0.12345, '0.00%')).toBeCloseTo(0.1235, 12);
    const sheet = await sheetOf({ name: 'S', header: ['Rate'], columns: [{ kind: 'percent' }], rows: [[0.12345], [null], ['–']] });
    expect(sheet?.getCell('A2')).toMatchObject({ value: 0.123, numFmt: '0.0%' });
    expect(sheet?.getCell('A3').value).toBeNull();
    expect(sheet?.getCell('A4').value).toBe('–');
  });
});

describe('typed cells and meta lines', () => {
  it('a typed cell overrides its column: a label / value summary with counts and rates', async () => {
    const sheet = await sheetOf({
      name: 'Summary', layout: 'summary', header: ['Figure', 'Value'], columns: [{ kind: 'text' }, { kind: 'int' }],
      rows: [['Total', 120], ['Approved', { value: 0.625, kind: 'percent' }], ['Status', { value: 'B', kind: 'status' }]],
    });
    expect(sheet?.getCell('B2')).toMatchObject({ value: 120, numFmt: '0' });
    expect(sheet?.getCell('B3')).toMatchObject({ value: 0.625, numFmt: '0.0%' });
    expect(sheet?.getCell('B4').fill).toMatchObject({ type: 'pattern' });
  });

  it('a date meta value is a date cell; a text one stays in its own cell', async () => {
    const sheet = await sheetOf({
      name: 'S', header: ['Ref', 'Rev'], rows: [],
      meta: [{ label: 'Excel last saved', value: new Date('2026-10-18T07:30:00.000Z') }, { label: 'Report date', value: new Date('2026-10-19T00:00:00.000Z'), kind: 'date' }, { label: 'Filters', value: 'Status B' }],
    });
    expect(sheet?.getCell('B1')).toMatchObject({ value: new Date('2026-10-18T11:30:00.000Z'), numFmt: 'd mmm yyyy "·" hh:mm' });
    expect(sheet?.getCell('B2')).toMatchObject({ value: new Date('2026-10-19T00:00:00.000Z'), numFmt: 'd mmm yyyy' });
    expect(sheet?.getCell('B3').value).toBe('Status B');
    expect(sheet?.getColumn(1).width).toBeGreaterThanOrEqual('Excel last saved'.length + 2);
    expect(sheet?.getColumn(2).width).toBeGreaterThanOrEqual(21);
    expect(sheet?.getCell('A5').value).toBe('Ref');
  });
});
