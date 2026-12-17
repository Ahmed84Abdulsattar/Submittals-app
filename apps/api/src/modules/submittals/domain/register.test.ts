import { describe, expect, it } from 'vitest';
import { registerPredicate } from './register';
import { viewRows } from './row-views';
import { storedRow, testSettings, TODAY } from './rows.fixture';
import type { RowView } from './row-model';
import { sortViews } from './sort';

const SETTINGS = testSettings();

function views(): RowView[] {
  return viewRows(
    [
      storedRow({ submittalRef: 'A-1', dateSubmitted: '2026-09-10', consultantCode: 'B', subcontractor: 'Alpha Co', location2: 'Tower A', category: '1.04 Concrete Works' }),
      storedRow({ submittalRef: 'A-2', plannedSubmissionDate: '2026-09-20', subcontractor: 'Beta' }),
      storedRow({ submittalRef: 'A-3', dateSubmitted: '2026-09-25', overdueDays: 4, title: 'Slab reinforcement' }),
      storedRow({ submittalRef: 'A-4' }),
      storedRow({ logType: 'MS', submittalRef: 'M-1', materialItem: 'Ready mix concrete', dateSubmitted: '2026-09-02' }),
      storedRow({ submittalRef: 'A-1', rev: 1, dateSubmitted: '2026-10-01' }),
    ],
    [],
    SETTINGS,
    TODAY,
  );
}

const refs = (criteria: Parameters<typeof registerPredicate>[0]): string[] =>
  views()
    .filter(registerPredicate(criteria))
    .map((v) => `${v.effective.row.submittalRef}#${v.effective.row.rev}`);

describe('registerPredicate', () => {
  it('shows latest rows by default and every revision on request', () => {
    expect(refs({})).toEqual(['A-2#0', 'A-3#0', 'A-4#0', 'M-1#0', 'A-1#1']);
    expect(refs({ revisionStates: ['L', 'S', 'X'] })).toHaveLength(6);
    expect(refs({ revisionStates: ['S'] })).toEqual(['A-1#0']);
  });

  it('applies the date range to Date Submitted, to Planned date for rows not submitted, never to rows with neither', () => {
    expect(refs({ from: '2026-09-15', to: '2026-09-30' })).toEqual(['A-2#0', 'A-3#0']);
    expect(refs({ from: '2026-09-02', to: '2026-09-02' })).toEqual(['M-1#0']);
    expect(refs({ from: '2099-01-01' })).toEqual([]);
  });

  it('filters by status, overdue and text, case-insensitively', () => {
    expect(refs({ statuses: ['UR'] })).toEqual(['A-3#0', 'M-1#0', 'A-1#1']);
    expect(refs({ overdue: true })).toEqual(['A-3#0']);
    expect(refs({ lateVsPlan: true })).toEqual(['A-2#0']);
    expect(refs({ q: 'SLAB REINF' })).toEqual(['A-3#0']);
    expect(refs({ q: 'concrete' })).toEqual(['M-1#0']);
  });

  it('filters overdue rows by age, and never a returned row with an Overdue Days value left on it', () => {
    expect(refs({ overdueMin: 1, overdueMax: 7 })).toEqual(['A-3#0']);
    expect(refs({ overdueMin: 8 })).toEqual([]);
    const returned = viewRows([storedRow({ submittalRef: 'B-1', dateSubmitted: '2026-09-01', dateReturned: '2026-09-20', consultantCode: 'B', overdueDays: 5 })], [], SETTINGS, TODAY);
    expect(returned.filter(registerPredicate({ overdue: true }))).toEqual([]);
  });

  it('finds what was rejected in two or more revisions, whatever its latest answer', () => {
    const rejected = (submittalRef: string, rev: number) => storedRow({ submittalRef, rev, dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'C' });
    const rows = viewRows([rejected('B-1', 0), rejected('B-1', 1), storedRow({ submittalRef: 'B-1', rev: 2, dateSubmitted: '2026-10-01' }), rejected('B-2', 0)], [], SETTINGS, TODAY);
    expect(rows.filter(registerPredicate({ rejectedTwice: true })).map((v) => `${v.effective.row.submittalRef}#${v.effective.row.rev}`)).toEqual(['B-1#2']);
  });

  it('matches subcontractors trimmed and case-insensitive, with (none) for blanks', () => {
    expect(refs({ revisionStates: ['L', 'S'], subcontractors: ['ALPHA CO'] })).toEqual(['A-1#0']);
    expect(refs({ subcontractors: ['(none)'] })).toEqual(['A-3#0', 'A-4#0', 'M-1#0', 'A-1#1']);
  });

  it('location filters apply to Shop Drawings only', () => {
    expect(refs({ revisionStates: ['L', 'S'], location2: ['tower a'] })).toEqual(['A-1#0']);
    expect(refs({ logTypes: ['SD', 'MS'], location2: ['Tower Z'] })).toEqual([]);
  });

  it('hides retired and removed rows unless asked for', () => {
    const all = viewRows(
      [
        storedRow({ submittalRef: 'L-1', source: 'LEGACY', retired: true, overdueSource: 'CALCULATED' }, { retiredAt: '2026-10-01T00:00:00Z' }),
        storedRow({ submittalRef: 'R-1' }, { removedAt: '2026-10-02T00:00:00Z' }),
        storedRow({ submittalRef: 'K-1' }),
      ],
      [],
      SETTINGS,
      TODAY,
    );
    const names = (c: Parameters<typeof registerPredicate>[0]) =>
      all.filter(registerPredicate(c)).map((v) => v.effective.row.submittalRef);
    expect(names({})).toEqual(['K-1']);
    expect(names({ includeRetired: true })).toEqual(['L-1', 'K-1']);
    expect(names({ includeRemoved: true })).toEqual(['R-1', 'K-1']);
  });
});

describe('sortViews', () => {
  it('sorts by Ref then Rev by default and puts empty values last in both directions', () => {
    const asc = sortViews(views(), { field: 'dateSubmitted', direction: 'asc' });
    expect(asc.map((v) => v.effective.row.dateSubmitted)).toEqual([
      '2026-09-02', '2026-09-10', '2026-09-25', '2026-10-01', null, null,
    ]);
    const desc = sortViews(views(), { field: 'dateSubmitted', direction: 'desc' });
    expect(desc.at(-1)?.effective.row.dateSubmitted).toBeNull();
    expect(desc[0]?.effective.row.dateSubmitted).toBe('2026-10-01');
    expect(sortViews(views(), undefined).map((v) => v.effective.row.submittalRef)).toEqual([
      'A-1', 'A-1', 'A-2', 'A-3', 'A-4', 'M-1',
    ]);
  });
});
