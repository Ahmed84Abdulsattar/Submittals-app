import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import {
  calculatedOverdueDays,
  clearCopyReminder,
  daysUnderReview,
  dueDateOf,
  overdueMissing,
  reviewPeriodOf,
  submissionDelay,
} from './timing';

const days = { reviewDaysRev0: 14, reviewDaysResubmission: 7 };
const today = '2026-10-19';

describe('reviewPeriodOf / dueDateOf', () => {
  it('uses Rev 0 days for rev 0 and resubmission days otherwise', () => {
    expect(reviewPeriodOf(row({ rev: 0 }), days)).toBe(14);
    expect(reviewPeriodOf(row({ rev: 2 }), days)).toBe(7);
  });

  it('due date = Date Submitted + review period; null when not submitted', () => {
    expect(dueDateOf(row({ rev: 0, dateSubmitted: '2026-09-20' }), days)).toBe('2026-10-04');
    expect(dueDateOf(row({ rev: 1, dateSubmitted: '2026-10-05' }), days)).toBe('2026-10-12');
    expect(dueDateOf(row(), days)).toBeNull();
  });
});

describe('daysUnderReview', () => {
  it('counts to Date Returned, or to today while not returned', () => {
    expect(
      daysUnderReview(row({ dateSubmitted: '2026-01-08', dateReturned: '2026-01-20' }), today),
    ).toBe(12);
    expect(daysUnderReview(row({ dateSubmitted: '2026-10-01' }), today)).toBe(18);
  });

  it('is null when not submitted or when the result would be negative', () => {
    expect(daysUnderReview(row(), today)).toBeNull();
    expect(
      daysUnderReview(row({ dateSubmitted: '2026-09-22', dateReturned: '2026-09-18' }), today),
    ).toBeNull();
  });
});

describe('submissionDelay', () => {
  it('is Date Submitted − Planned when submitted (may be negative)', () => {
    expect(
      submissionDelay(
        row({ plannedSubmissionDate: '2026-01-05', dateSubmitted: '2026-01-08' }),
        today,
      ),
    ).toBe(3);
    expect(
      submissionDelay(
        row({ plannedSubmissionDate: '2025-10-18', dateSubmitted: '2025-10-15' }),
        today,
      ),
    ).toBe(-3);
  });

  it('is today − Planned while not submitted and late; null when on time or unplanned', () => {
    expect(submissionDelay(row({ plannedSubmissionDate: '2026-10-05' }), today)).toBe(14);
    expect(submissionDelay(row({ plannedSubmissionDate: today }), today)).toBeNull();
    expect(submissionDelay(row({ plannedSubmissionDate: '2026-11-02' }), today)).toBeNull();
    expect(submissionDelay(row({ dateSubmitted: '2026-10-01' }), today)).toBeNull();
  });
});

describe('calculatedOverdueDays (legacy rows)', () => {
  it('is days past the review period for UR rows', () => {
    expect(calculatedOverdueDays(row({ rev: 0, dateSubmitted: '2026-09-20' }), days, today)).toBe(
      15,
    );
    expect(calculatedOverdueDays(row({ rev: 1, dateSubmitted: '2026-10-05' }), days, today)).toBe(
      7,
    );
  });

  it('is 0 when within the period, returned, coded or not submitted', () => {
    expect(calculatedOverdueDays(row({ dateSubmitted: '2026-10-10' }), days, today)).toBe(0);
    const returned = row({ dateSubmitted: '2026-06-01', dateReturned: '2026-06-20' });
    expect(calculatedOverdueDays(returned, days, today)).toBe(0);
    const coded = row({ dateSubmitted: '2026-04-01', consultantCode: 'TR' });
    expect(calculatedOverdueDays(coded, days, today)).toBe(0);
    expect(calculatedOverdueDays(row({ plannedSubmissionDate: '2026-01-01' }), days, today)).toBe(
      0,
    );
  });
});

describe('overdueMissing', () => {
  it('flags a blank Overdue Days cell only on UR rows past their review period', () => {
    expect(overdueMissing(row({ dateSubmitted: '2026-10-01' }), true, days, today)).toBe(true);
    expect(overdueMissing(row({ dateSubmitted: '2026-10-10' }), true, days, today)).toBe(false);
    expect(overdueMissing(row({ dateSubmitted: '2026-10-01' }), false, days, today)).toBe(false);
    const coded = row({ dateSubmitted: '2026-09-01', consultantCode: 'B' });
    expect(overdueMissing(coded, true, days, today)).toBe(false);
  });
});

describe('clearCopyReminder', () => {
  it('flags latest SD rows with status B and Clear Copy not Y', () => {
    expect(clearCopyReminder(row({ clearCopy: null }), 'B', true)).toBe(true);
    expect(clearCopyReminder(row({ clearCopy: 'N' }), 'B', true)).toBe(true);
    expect(clearCopyReminder(row({ clearCopy: ' y ' }), 'B', true)).toBe(false);
    expect(clearCopyReminder(row(), 'A', true)).toBe(false);
    expect(clearCopyReminder(row(), 'B', false)).toBe(false);
    expect(clearCopyReminder(row({ logType: 'MS' }), 'B', true)).toBe(false);
  });
});
