import { describe, expect, it } from 'vitest';
import { groupIssuesByCategory, type IssueCategoryCount } from './issue-categories';

const of = (category: string | null, status: IssueCategoryCount['status'], count = 1) => ({ category, status, count });

describe('groupIssuesByCategory (ADR-0023)', () => {
  it('counts open (Open and Reopened) and closed issues per category, largest first', () => {
    expect(
      groupIssuesByCategory([
        of('Design change', 'OPEN'),
        of('Late approval', 'OPEN', 2),
        of('Late approval', 'REOPENED'),
        of('Late approval', 'CLOSED', 4),
      ]),
    ).toEqual([
      { category: 'Late approval', open: 3, closed: 4, total: 7 },
      { category: 'Design change', open: 1, closed: 0, total: 1 },
    ]);
  });

  it('joins spellings that differ in capitals and spaces under the most frequent one', () => {
    const counts = [of('late  approval ', 'OPEN'), of('Late approval', 'CLOSED', 2), of('LATE APPROVAL', 'OPEN')];
    expect(groupIssuesByCategory(counts)).toEqual([{ category: 'Late approval', open: 2, closed: 2, total: 4 }]);
    expect(groupIssuesByCategory([...counts].reverse())).toEqual(groupIssuesByCategory(counts));
  });

  it('keeps the issues without a category as one group, last, however many there are', () => {
    expect(groupIssuesByCategory([of(null, 'OPEN', 9), of('  ', 'CLOSED'), of('Weather', 'OPEN')])).toEqual([
      { category: 'Weather', open: 1, closed: 0, total: 1 },
      { category: null, open: 9, closed: 1, total: 10 },
    ]);
  });

  it('answers an empty log with no group', () => {
    expect(groupIssuesByCategory([])).toEqual([]);
  });
});
