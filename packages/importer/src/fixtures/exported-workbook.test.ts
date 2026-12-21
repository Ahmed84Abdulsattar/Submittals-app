import { describe, expect, it } from 'vitest';
import { writeWorkbook } from '../write-sheets';
import { readExportSheets, readExportedWorkbook } from './exported-workbook';

describe('readExportedWorkbook (test helper)', () => {
  it('gives every row from row 1, the header row through the autofilter, dates as Dates and merged cells once', async () => {
    const bytes = await writeWorkbook([
      {
        name: 'SD Log', title: 'i128 · Register', meta: [{ label: 'Exported', value: new Date('2026-12-18T09:30:00.000Z') }],
        header: ['Ref', 'Rev', 'Date Submitted'], columns: [{ kind: 'text' }, { kind: 'int' }, { kind: 'date' }],
        rows: [['SD-001', 0, '2026-10-01'], ['=1+1', 1, null]],
      },
      { name: 'Summary', layout: 'summary', header: ['Figure', 'Value'], rows: [['Total', 2]] },
    ], { timeZone: 'Asia/Dubai' });
    const [register, summary] = await readExportedWorkbook(bytes);
    expect(register?.autoFilterRow).toBe(3);
    expect(register?.rows[0]?.[0]).toBe('i128 · Register');
    expect(register?.rows[1]).toEqual(['Exported', new Date('2026-12-18T13:30:00.000Z'), null]);
    expect(register?.rows.slice(3)).toEqual([
      ['Ref', 'Rev', 'Date Submitted'],
      ['SD-001', 0, new Date('2026-10-01T00:00:00.000Z')],
      ['=1+1', 1, null],
    ]);
    expect(summary).toMatchObject({ name: 'Summary', autoFilterRow: null, rows: [['Figure', 'Value'], ['Total', 2]] });
  });

  it('splits each sheet into title, meta, header and rows (a summary sheet included)', async () => {
    const bytes = await writeWorkbook([
      { name: 'Log', title: 'T', meta: [{ label: 'Project', value: 'i128' }], header: ['Ref', 'Rev'], rows: [['A', 0]] },
      { name: 'Summary', layout: 'summary', title: 'S', meta: [{ label: 'Exported', value: new Date('2026-12-18T09:30:00.000Z') }], header: ['Figure', 'Count'], rows: [['Total', 3]] },
      { name: 'Bare', header: ['x'], rows: [[1]] },
    ], { timeZone: 'Asia/Dubai' });
    expect(await readExportSheets(bytes)).toEqual([
      { name: 'Log', title: 'T', meta: [{ label: 'Project', value: 'i128' }], header: ['Ref', 'Rev'], rows: [['A', 0]] },
      { name: 'Summary', title: 'S', meta: [{ label: 'Exported', value: new Date('2026-12-18T13:30:00.000Z') }], header: ['Figure', 'Count'], rows: [['Total', 3]] },
      { name: 'Bare', title: null, meta: [], header: ['x'], rows: [[1]] },
    ]);
  });
});
