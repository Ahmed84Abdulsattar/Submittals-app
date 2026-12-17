import { describe, expect, it } from 'vitest';
import { row, unifiedSettings as settings } from '../__tests__/builders';
import { evaluateRows } from '../evaluate/evaluate-rows';
import type { SubmittalRowData } from '../submittal';
import { countUpdates, latestFile, periodStart, sumUpdates, updatesSince, type LoggedChange, type LoggedRow } from './updates';

const TODAY = '2026-12-15';
const SINCE = '2026-12-08T06:00:00.000Z';
const OLD = '2026-10-01T06:00:00.000Z';
const IN_PERIOD = '2026-12-10T06:00:00.000Z';

function logged(id: string, data: Partial<SubmittalRowData>, over: Partial<LoggedRow> = {}): LoggedRow {
  const [ev] = evaluateRows([row({ logType: 'SD', submittalRef: id, ...data })], settings(), TODAY);
  if (ev === undefined) throw new Error('no row');
  return { id, createdAt: OLD, removedAt: null, ev, ...over };
}
const change = (submittalId: string, field: string, oldValue: LoggedChange['oldValue'], newValue: LoggedChange['newValue'], changedAt = IN_PERIOD): LoggedChange => ({
  submittalId,
  field,
  oldValue,
  newValue,
  changedAt,
});
const digest = (rows: LoggedRow[], changes: LoggedChange[]) =>
  updatesSince({ rows, changes, since: SINCE, settings: settings() }).map((g) => [g.id, g.items.map((i) => [i.id, i.before, i.after])]);

describe('updatesSince', () => {
  it('puts each changed row in the group that says most', () => {
    const sent = { dateSubmitted: '2026-12-01', dateReturned: '2026-12-09' };
    const rows = [
      logged('ok', { ...sent, consultantCode: 'B' }),
      logged('no', { ...sent, consultantCode: 'C' }),
      logged('sent', { dateSubmitted: '2026-12-09' }),
      logged('moved', { plannedSubmissionDate: '2026-12-30' }),
      logged('note', { plannedSubmissionDate: '2026-12-30', remarks: 'x' }),
      logged('same', {}),
    ];
    const changes = [
      change('ok', 'consultantCode', null, 'B'),
      change('ok', 'dateReturned', null, '2026-12-09'),
      change('no', 'consultantCode', null, 'C'),
      change('sent', 'dateSubmitted', null, '2026-12-09'),
      change('moved', 'plannedSubmissionDate', '2026-12-01', '2026-12-30'),
      change('note', 'remarks', null, 'x'),
    ];
    expect(digest(rows, changes)).toEqual([
      ['APPROVED', [['ok', null, 'B']]],
      ['REJECTED', [['no', null, 'C']]],
      ['SUBMITTED', [['sent', null, '2026-12-09']]],
      ['PLAN_MOVED', [['moved', '2026-12-01', '2026-12-30']]],
      ['OTHER', [['note', null, null]]],
    ]);
  });

  it('uses the first and last value of the period, and forgets a change that was undone', () => {
    const rows = [logged('a', { dateSubmitted: '2026-12-01', dateReturned: '2026-12-02', consultantCode: 'A' }), logged('b', {})];
    const changes = [
      change('a', 'consultantCode', 'C', 'A', '2026-12-11T06:00:00.000Z'),
      change('a', 'consultantCode', null, 'C', '2026-12-10T06:00:00.000Z'),
      change('b', 'remarks', null, 'x', '2026-12-10T06:00:00.000Z'),
      change('b', 'remarks', 'x', null, '2026-12-11T06:00:00.000Z'),
      change('b', 'title', 'old', 'older', OLD),
    ];
    expect(digest(rows, changes)).toEqual([['APPROVED', [['a', null, 'A']]]]);
  });

  it('lists new and removed rows, and a row that became overdue without any change in the file', () => {
    const rows = [
      logged('new', { plannedSubmissionDate: '2026-12-30' }, { createdAt: IN_PERIOD }),
      logged('gone', {}, { removedAt: IN_PERIOD }),
      logged('came-and-went', {}, { createdAt: IN_PERIOD, removedAt: IN_PERIOD }),
      logged('late', { dateSubmitted: '2026-11-26', overdueDays: 5 }),
      // Read from a file of the first days of the month: its Overdue Days stand still, the due date does not move.
      logged('late-before', { dateSubmitted: '2026-11-18', overdueDays: 1 }),
    ];
    expect(digest(rows, [])).toEqual([
      ['NEWLY_OVERDUE', [['late', null, 5]]],
      ['NEW', [['new', null, 'NS']]],
      ['REMOVED', [['gone', null, null]]],
    ]);
  });
});

describe('periodStart', () => {
  const now = '2026-12-15T08:00:00.000Z';
  it('goes back a number of days, or to the newest file that changed the log', () => {
    expect(periodStart('WEEK', null, now)).toBe('2026-12-08T08:00:00.000Z');
    expect(periodStart('MONTH', null, now)).toBe('2026-11-15T08:00:00.000Z');
    expect(periodStart('LATEST', { name: 'a.xlsx', readAt: '2026-12-03T10:00:00.000Z' }, now)).toBe('2026-12-03T09:55:00.000Z');
    expect(periodStart('LATEST', null, now)).toBeNull();
  });
});

describe('latestFile', () => {
  it('is the file of the newest row, change or removal', () => {
    const kept = { createdAt: OLD, removedAt: null, fileName: 'now.xlsx' };
    const gone = { createdAt: OLD, removedAt: IN_PERIOD, fileName: 'before.xlsx' };
    expect(latestFile([], null)).toBeNull();
    expect(latestFile([kept], null)).toEqual({ name: 'now.xlsx', readAt: OLD });
    expect(latestFile([gone, kept], { name: 'change.xlsx', readAt: OLD })).toEqual({ name: 'now.xlsx', readAt: IN_PERIOD });
    expect(latestFile([kept], { name: 'change.xlsx', readAt: IN_PERIOD })).toEqual({ name: 'change.xlsx', readAt: IN_PERIOD });
  });
});

describe('countUpdates and sumUpdates', () => {
  it('names every group, and adds projects up', () => {
    const item = { id: 'a', submittalRef: 'a', rev: 0, title: null, subcontractor: null, before: null, after: null };
    const one = countUpdates([{ id: 'NEW', items: [item, item] }, { id: 'APPROVED', items: [item] }]);
    expect(one.listed).toBe(3);
    expect(one.groups).toMatchObject({ NEW: 2, APPROVED: 1, REMOVED: 0 });
    expect(sumUpdates([one, one])).toMatchObject({ listed: 6, groups: { NEW: 4, APPROVED: 2, OTHER: 0 } });
    expect(sumUpdates([]).listed).toBe(0);
  });
});
