import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import type { SubmittalRowData } from '../submittal';
import { rowsAsAt } from './as-at';
import { buildMonthEndSnapshot } from './build-snapshot';

const DAY = '2026-11-30';
const one = (data: Partial<SubmittalRowData>) => rowsAsAt([row({ submittalRef: 'S-1', ...data })], DAY)[0];

describe('rowsAsAt: the log on the last day of a month', () => {
  it('keeps what had happened by then, the day itself included', () => {
    const past = one({ dateSubmitted: '2026-11-02', dateReturned: DAY, consultantCode: 'B' });
    expect(past).toMatchObject({ dateSubmitted: '2026-11-02', dateReturned: DAY, consultantCode: 'B' });
  });

  it('an answer that came later: still under review', () => {
    const past = one({ dateSubmitted: '2026-11-02', dateReturned: '2026-12-01', consultantCode: 'C' });
    expect(past).toMatchObject({ dateSubmitted: '2026-11-02', dateReturned: null, consultantCode: null });
  });

  it('a first submission sent later: planned when it has a planned date, else not in the log yet', () => {
    const sent = { dateSubmitted: '2026-12-05', dateReturned: '2026-12-10', consultantCode: 'A' } as const;
    expect(one({ ...sent, plannedSubmissionDate: '2026-11-20' })).toMatchObject({ dateSubmitted: null, consultantCode: null });
    expect(one({ ...sent, plannedSubmissionDate: null })).toBeNull();
  });

  it('a resubmission sent later is left out, so the revision before it is the latest one', () => {
    const first = row({ submittalRef: 'S-1', rev: 0, dateSubmitted: '2026-11-02', dateReturned: '2026-11-20', consultantCode: 'C' });
    const second = row({ submittalRef: 's-1 ', rev: 1, plannedSubmissionDate: '2026-11-28', dateSubmitted: '2026-12-03' });
    const [a, b] = rowsAsAt([first, second], DAY);
    expect(a).toMatchObject({ consultantCode: 'C' });
    expect(b).toBeNull();
  });

  it('a planned resubmission stays only when the answer before it had come', () => {
    const planned = row({ submittalRef: 'S-1', rev: 1, plannedSubmissionDate: '2026-12-20' });
    const answered = (dateReturned: string) =>
      row({ submittalRef: 'S-1', rev: 0, dateSubmitted: '2026-11-02', dateReturned, consultantCode: 'C' });
    expect(rowsAsAt([answered('2026-11-20'), planned], DAY)[1]).not.toBeNull();
    expect(rowsAsAt([answered('2026-12-02'), planned], DAY)[1]).toBeNull();
  });

  it('rows whose dates do not tell stay as they are', () => {
    expect(one({ dateSubmitted: '2026-11-02', consultantCode: 'B' })).toMatchObject({ consultantCode: 'B' });
    expect(one({})).not.toBeNull();
    expect(one({ plannedSubmissionDate: '2027-02-01' })).toMatchObject({ plannedSubmissionDate: '2027-02-01' });
  });

  it('a submittal terminated later was still running; the same Ref. of another log is another submittal', () => {
    const [sd, ms] = rowsAsAt(
      [
        row({ submittalRef: 'S-1', dateSubmitted: '2026-11-02', dateReturned: '2026-12-02', consultantCode: 'TR' }),
        row({ logType: 'MS', submittalRef: 'S-1', rev: 1, plannedSubmissionDate: '2026-12-20' }),
      ],
      DAY,
    );
    expect(sd?.consultantCode).toBeNull();
    expect(ms).not.toBeNull();
  });
});

describe('a month closed late', () => {
  const rows = [
    row({ submittalRef: 'S-1', dateSubmitted: '2026-10-01', dateReturned: '2026-10-10', consultantCode: 'A' }),
    row({ submittalRef: 'S-2', dateSubmitted: '2026-10-05', dateReturned: '2026-12-01', consultantCode: 'B' }),
    row({ submittalRef: 'S-3', dateSubmitted: '2026-12-02', overdueDays: 0 }),
  ].map((r, i) => ({ ...r, rowKey: `k${i}` }));
  const close = (month: string) =>
    buildMonthEndSnapshot({ rows, corrections: [], settings: unifiedSettings(14, 14), logType: 'SD', month, today: '2027-01-10' });
  const figures = (month: string) => {
    const { tiles } = close(month).kpis;
    return [tiles.total, tiles.approved.count, tiles.underReview.count, tiles.overdue.count];
  };

  it('every month holds its own figures, overdue counted up to its last day', () => {
    expect(figures('2026-09')).toEqual([0, 0, 0, 0]);
    expect(figures('2026-10')).toEqual([2, 1, 1, 1]);
    expect(figures('2026-12')).toEqual([3, 2, 1, 1]);
  });

  it('the frozen row list and the monthly progress are of the same day', () => {
    const october = close('2026-10');
    expect(october.rows.map((r) => [r.row.submittalRef, r.status, r.overdueDays])).toEqual([['S-1', 'A', 0], ['S-2', 'UR', 12]]);
    expect(october.monthlyProgress.months.at(-1)).toMatchObject({ month: '2026-10', submitted: 2, approved: 1 });
  });
});
