import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import type { SubmittalRowData } from '../submittal';
import { combineDrawingRows, worstDrawingStatus } from './combine-drawings';

const drawing = (overrides: Partial<SubmittalRowData>): SubmittalRowData =>
  row({
    source: 'LEGACY',
    overdueSource: 'CALCULATED',
    submittalRef: 'i128-SD-001',
    dateSubmitted: '2026-03-01',
    ...overrides,
  });

describe('worstDrawingStatus', () => {
  it('ranks D > C > UR > B > A', () => {
    expect(worstDrawingStatus(['A', 'B', 'UR'])).toBe('UR');
    expect(worstDrawingStatus(['A', 'C', 'B'])).toBe('C');
    expect(worstDrawingStatus(['D', 'C'])).toBe('D');
    expect(worstDrawingStatus(['A', 'A'])).toBe('A');
  });

  it('gives E / TR only when every drawing has it; mixed with others they are ignored', () => {
    expect(worstDrawingStatus(['E', 'E'])).toBe('E');
    expect(worstDrawingStatus(['TR', 'TR'])).toBe('TR');
    expect(worstDrawingStatus(['E', 'B'])).toBe('B');
    expect(worstDrawingStatus(['TR', 'A'])).toBe('A');
    expect(worstDrawingStatus(['E', 'TR'])).toBe('E');
  });
});

describe('combineDrawingRows', () => {
  const rows = [
    drawing({
      sourceRow: 5,
      drawingNo: 'D-1',
      drawingTitle: 'Plan',
      consultantCode: 'B',
      dateReturned: '2026-03-10',
    }),
    drawing({
      sourceRow: 6,
      drawingNo: 'D-2',
      drawingTitle: 'Section',
      consultantCode: 'C',
      dateSubmitted: '2026-02-27',
      dateReturned: '2026-03-12',
      category: '1.04 Concrete Works',
      location2: 'Tower A',
    }),
    drawing({
      sourceRow: 7,
      submittalRef: 'i128-SD-002',
      drawingNo: 'X-1',
      consultantCode: 'A',
      title: 'Other',
    }),
    drawing({ sourceRow: 8, drawingNo: 'D-3', location2: 'Tower B', dateReturned: null }),
  ];
  const result = combineDrawingRows(rows);
  const [first, second] = result.rows;

  it('makes one record per Ref. + Rev. in order of first appearance', () => {
    expect(result.rows.map((r) => r.submittalRef)).toEqual(['i128-SD-001', 'i128-SD-002']);
    expect(first?.sourceRow).toBe(5);
  });

  it('takes the worst status, earliest submitted, latest returned only when all are returned', () => {
    expect(first?.consultantCode).toBe('C'); // B, C, UR -> C
    expect(first?.dateSubmitted).toBe('2026-02-27');
    expect(first?.dateReturned).toBeNull();
    expect(second?.consultantCode).toBe('A');
  });

  it('keeps the drawings and counts them as sheets; other fields take the first non-blank value', () => {
    expect(first?.sheetCount).toBe(3);
    expect(first?.drawings).toEqual([
      { drawingNo: 'D-1', title: 'Plan', status: 'B' },
      { drawingNo: 'D-2', title: 'Section', status: 'C' },
      { drawingNo: 'D-3', title: null, status: 'UR' },
    ]);
    expect(first?.drawingNo).toBe('D-1');
    expect(first?.category).toBe('1.04 Concrete Works');
    expect(first?.location2).toBe('Tower A');
  });

  it('warns when drawings differ in status or values', () => {
    expect(result.warnings.map((w) => [w.code, w.row])).toEqual([
      ['MIXED_DRAWING_STATUS', 5],
      ['MIXED_DRAWING_VALUES', 5],
    ]);
    expect(result.warnings[1]?.message).toContain('location2');
  });

  it('returns the latest Date Returned when every drawing is returned', () => {
    const all = combineDrawingRows([rows[0], rows[1]].filter((r) => r !== undefined)).rows[0];
    expect(all?.dateReturned).toBe('2026-03-12');
    const open = combineDrawingRows([rows[0], rows[3]].filter((r) => r !== undefined)).rows[0];
    expect(open?.consultantCode).toBeNull(); // B + no code -> UR = no consultant code
  });
});
