import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import { evaluateRow } from './evaluate-rows';
import { matchesDateRange, matchesFilter, rangeDateOf } from './filter';

const settings = unifiedSettings();
const evaluated = (overrides: Parameters<typeof row>[0]) =>
  evaluateRow(row(overrides), 'L', settings, '2026-10-19');

describe('matchesFilter', () => {
  it('filters locations on SD rows only; blank Location 2 = "(not set)"', () => {
    const filter = { location2: ['tower a'] };
    expect(matchesFilter(evaluated({ location2: 'Tower A' }), filter)).toBe(true);
    expect(matchesFilter(evaluated({ location2: 'Tower B' }), filter)).toBe(false);
    expect(matchesFilter(evaluated({ logType: 'MS' }), filter)).toBe(false);
    expect(matchesFilter(evaluated({}), { location2: ['(not set)'] })).toBe(true);
  });

  it('treats empty lists as no filter and can ignore the date range', () => {
    const e = evaluated({ dateSubmitted: '2026-01-01' });
    const range = { from: '2026-09-01', to: null };
    expect(matchesFilter(e, { disciplines: [], dateRange: range })).toBe(false);
    expect(matchesFilter(e, { dateRange: range }, false)).toBe(true);
  });
});

describe('matchesDateRange (D5)', () => {
  it('uses inclusive bounds on Date Submitted, else Planned', () => {
    const range = { from: '2026-09-01', to: '2026-09-30' };
    expect(matchesDateRange(row({ dateSubmitted: '2026-09-30' }), range)).toBe(true);
    expect(matchesDateRange(row({ plannedSubmissionDate: '2026-09-01' }), range)).toBe(true);
    expect(matchesDateRange(row(), range)).toBe(false);
    expect(matchesDateRange(row(), { from: null, to: null })).toBe(true);
  });
});

describe('rangeDateOf (D5)', () => {
  it('is Date Submitted, else Planned Submission Date, else none', () => {
    expect(rangeDateOf(row({ dateSubmitted: '2026-09-30', plannedSubmissionDate: '2026-09-01' }))).toBe('2026-09-30');
    expect(rangeDateOf(row({ plannedSubmissionDate: '2026-09-01' }))).toBe('2026-09-01');
    expect(rangeDateOf(row())).toBeNull();
  });
});
