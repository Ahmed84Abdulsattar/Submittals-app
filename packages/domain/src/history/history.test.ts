import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import { fieldChangesOf } from './field-changes';
import { holderStages, type RevisionDates } from './holders';

describe('fieldChangesOf', () => {
  it('lists the input columns that changed with both values, never Overdue Days', () => {
    const before = row({ logType: 'SD', submittalRef: 'SD-1', consultantCode: null, dateReturned: null, overdueDays: 3 });
    const after = { ...before, consultantCode: 'B' as const, dateReturned: '2026-12-10', overdueDays: 4 };
    expect(fieldChangesOf(before, after)).toEqual([
      { field: 'dateReturned', oldValue: null, newValue: '2026-12-10' },
      { field: 'consultantCode', oldValue: null, newValue: 'B' },
    ]);
  });

  it('a blank that stays blank, outer spaces and letter case are not changes', () => {
    const before = row({ logType: 'MS', submittalRef: 'MS-1', remarks: null, manufacturer: 'Acme' });
    expect(fieldChangesOf(before, { ...before, remarks: ' ', manufacturer: 'ACME ' })).toEqual([]);
  });
});

const revision = (rev: number, dates: Partial<RevisionDates>): RevisionDates => ({
  rev,
  dateReceivedFromSubcon: null,
  dateSubmitted: null,
  dateReturned: null,
  dateSentToSubcon: null,
  consultantCode: null,
  ...dates,
});

describe('holderStages', () => {
  it('follows a material through two rounds and ends with the approval', () => {
    const stages = holderStages(
      [
        revision(0, { dateReceivedFromSubcon: '2026-10-01', dateSubmitted: '2026-10-04', dateReturned: '2026-10-18', dateSentToSubcon: '2026-10-20', consultantCode: 'C' }),
        revision(1, { dateReceivedFromSubcon: '2026-10-30', dateSubmitted: '2026-11-01', dateReturned: '2026-11-08', dateSentToSubcon: '2026-11-09', consultantCode: 'A' }),
      ],
      '2026-12-15',
    );
    expect(stages.map((s) => [s.rev, s.holder, s.days])).toEqual([
      [0, 'CONTRACTOR', 3],
      [0, 'CONSULTANT', 14],
      [0, 'CONTRACTOR', 2],
      [0, 'SUBCONTRACTOR', 10],
      [1, 'CONTRACTOR', 2],
      [1, 'CONSULTANT', 7],
    ]);
    expect(stages.every((s) => s.to !== null)).toBe(true);
  });

  it('counts an open stage up to today', () => {
    expect(holderStages([revision(0, { dateSubmitted: '2026-12-01' })], '2026-12-15')).toEqual([
      { rev: 0, holder: 'CONSULTANT', from: '2026-12-01', to: null, days: 14 },
    ]);
  });

  it('a rejected drawing waits with the contractor until it is submitted again', () => {
    const stages = holderStages([revision(0, { dateSubmitted: '2026-12-01', dateReturned: '2026-12-05', consultantCode: 'D' })], '2026-12-15');
    expect(stages.at(-1)).toEqual({ rev: 0, holder: 'CONTRACTOR', from: '2026-12-05', to: null, days: 10 });
  });

  it('an answer without a return date is never still with the consultant', () => {
    const approved = revision(0, { dateReceivedFromSubcon: '2026-10-01', dateSubmitted: '2026-10-04', consultantCode: 'A' });
    expect(holderStages([approved], '2026-12-15').map((s) => [s.holder, s.to])).toEqual([['CONTRACTOR', '2026-10-04']]);
    const again = [revision(0, { dateSubmitted: '2026-10-04', consultantCode: 'C' }), revision(1, { dateSubmitted: '2026-11-01' })];
    expect(holderStages(again, '2026-12-15').map((s) => [s.rev, s.holder, s.days])).toEqual([[1, 'CONSULTANT', 44]]);
  });

  it('skips a date that lies before the previous one, and is empty without dates', () => {
    const stages = holderStages([revision(0, { dateSubmitted: '2026-12-10', dateReturned: '2026-11-10', consultantCode: 'C' })], '2026-12-15');
    expect(stages).toEqual([]);
    expect(holderStages([revision(0, {})], '2026-12-15')).toEqual([]);
  });
});
