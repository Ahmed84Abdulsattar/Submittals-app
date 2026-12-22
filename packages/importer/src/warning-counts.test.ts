import type { RowWarning, RowWarningCode } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { columnLetters } from './unified/write-workbook';
import { countByCode } from './warning-counts';

describe('countByCode', () => {
  it('counts the warnings of an import by their code', () => {
    const warning = (code: RowWarningCode): RowWarning => ({ code, row: 5, field: null, message: code });
    const warnings = [warning('INVALID_DATE'), warning('INVALID_REV'), warning('INVALID_DATE')];
    expect(countByCode(warnings)).toEqual({ INVALID_DATE: 2, INVALID_REV: 1 });
    expect(countByCode([])).toEqual({});
  });
});

describe('columnLetters', () => {
  it('names a 0-based column as Excel does', () => {
    expect([0, 25, 26, 51, 701, 702].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'AZ', 'ZZ', 'AAA']);
  });
});
