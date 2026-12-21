import { describe, expect, it } from 'vitest';
import { buildMsSampleWorkbook } from './fixtures/ms-sample';
import { workbookSheets } from './workbook-sheets';
import { writePlainWorkbook } from './write-sheets';

describe('workbookSheets (D39)', () => {
  it('lists every sheet in workbook order with its filled rows and marks the one read (tolerant name)', () => {
    const bytes = writePlainWorkbook([
      { name: 'Cover', header: ['Project'], rows: [] },
      { name: 'Log', header: ['Ref', 'Rev'], rows: [['A-1', 0], [null, null], ['A-2', 1]] },
      { name: 'Empty', header: [], rows: [] },
    ]);
    expect(workbookSheets(bytes, ' log ')).toEqual([
      { name: 'Cover', rows: 1, used: false },
      { name: 'Log', rows: 3, used: true },
      { name: 'Empty', rows: 0, used: false },
    ]);
  });

  it('marks the log sheet of a unified file', () => {
    const sheets = workbookSheets(buildMsSampleWorkbook(), 'MS Log');
    expect(sheets.filter((s) => s.used).map((s) => s.name)).toEqual(['MS Log']);
    expect(sheets.find((s) => s.used)?.rows).toBeGreaterThan(1);
  });

  it('gives an empty list for bytes that are not a workbook', () => {
    expect(workbookSheets(new Uint8Array([1, 2, 3]), 'Log')).toEqual([]);
  });
});
