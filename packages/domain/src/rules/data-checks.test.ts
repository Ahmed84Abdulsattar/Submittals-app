import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import type { SubmittalRowData } from '../submittal';
import { checkRows, dataChecksOf } from './data-checks';

const checks = (data: Partial<SubmittalRowData>, warnings: string[] = [], revisionState: 'L' | 'S' | 'X' = 'L') =>
  dataChecksOf(
    row({ logType: 'SD', submittalRef: 'SD-1', consultantCode: null, dateSubmitted: null, dateReturned: null, plannedSubmissionDate: null, ...data }),
    { revisionState },
    warnings,
  );

describe('dataChecksOf', () => {
  it('finds a code and dates that do not fit together', () => {
    expect(checks({ consultantCode: 'B', dateSubmitted: '2026-12-01' })).toEqual(['CODE_WITHOUT_RETURN_DATE']);
    expect(checks({ consultantCode: 'B' })).toEqual(['CODE_WITHOUT_RETURN_DATE', 'CODE_WITHOUT_SUBMISSION_DATE']);
    expect(checks({ dateSubmitted: '2026-12-01', dateReturned: '2026-12-05' })).toEqual(['RETURN_DATE_WITHOUT_CODE']);
    expect(checks({})).toEqual(['NO_DATE_AT_ALL']);
  });

  it('has nothing to say about a complete, a planned or a terminated row', () => {
    expect(checks({ consultantCode: 'B', dateSubmitted: '2026-12-01', dateReturned: '2026-12-05' })).toEqual([]);
    expect(checks({ plannedSubmissionDate: '2026-12-20' })).toEqual([]);
    expect(checks({ consultantCode: 'TR' })).toEqual([]);
  });

  it('adds the warnings of the last sync, without the ones that are not a mistake in the file', () => {
    const complete = { plannedSubmissionDate: '2026-12-20' };
    expect(checks(complete, ['UNKNOWN_CATEGORY', 'CORRECTION_CONFLICT', 'INVALID_DATE'])).toEqual(['INVALID_DATE', 'UNKNOWN_CATEGORY']);
  });

  it('asks for old revisions only what decides which one counts', () => {
    expect(checks({ consultantCode: 'C' }, ['UNKNOWN_CATEGORY', 'DUPLICATE_REF_REV'], 'S')).toEqual(['DUPLICATE_REF_REV']);
  });
});

describe('checkRows', () => {
  it('groups the rows by mistake with their place in the Excel, and counts a row once', () => {
    const at = (id: string, sourceRow: number, data: Partial<SubmittalRowData>) => ({
      id,
      excel: row({ logType: 'SD', submittalRef: id, title: `Title ${id}`, sourceRow, ...data }),
      ev: { revisionState: 'L' as const },
      warnings: [],
      fileName: 'SD-Log.xlsx',
      sheet: 'SD Log',
    });
    const planned = { plannedSubmissionDate: '2026-12-20', dateSubmitted: null, dateReturned: null, consultantCode: null };
    const result = checkRows([at('a', 7, { ...planned, consultantCode: 'B' }), at('b', 8, planned)]);
    expect(result.rows).toBe(1);
    expect(result.groups.map((g) => [g.id, g.items.map((i) => [i.title, i.excelRow])])).toEqual([
      ['CODE_WITHOUT_RETURN_DATE', [['Title a', 7]]],
      ['CODE_WITHOUT_SUBMISSION_DATE', [['Title a', 7]]],
    ]);
  });
});
