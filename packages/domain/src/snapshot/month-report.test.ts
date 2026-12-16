import { describe, expect, it } from 'vitest';
import { RecloseReasonRequiredError } from '../errors';
import {
  EMPTY_REPORT_TEXT,
  assertReportTextChange,
  autoFreezeDateOf,
  draftMonthOf,
  hasReportText,
  isAutoFreezeDue,
  lastConfirmDayOf,
  issuesOfMonth,
  monthReadiness,
} from './month-report';

describe('month-end draft dates', () => {
  it('drafts the month that just ended, also across a year', () => {
    expect(draftMonthOf('2026-12-01')).toBe('2026-11');
    expect(draftMonthOf('2027-01-03')).toBe('2026-12');
  });

  it('drafts nothing after the 5th: a month still open then waits for an admin', () => {
    expect(draftMonthOf('2026-12-05')).toBe('2026-11');
    expect(draftMonthOf('2026-12-06')).toBeNull();
    expect(draftMonthOf('2026-12-28')).toBeNull();
  });

  it('leaves five days to confirm and freezes on the next one', () => {
    const freezeOn = autoFreezeDateOf('2026-12-01');
    expect(freezeOn).toBe('2026-12-06');
    expect(lastConfirmDayOf(freezeOn)).toBe('2026-12-05');
    expect(isAutoFreezeDue(freezeOn, '2026-12-05')).toBe(false);
    expect(isAutoFreezeDue(freezeOn, '2026-12-06')).toBe(true);
    // The job did not run for a while: still due.
    expect(isAutoFreezeDue(freezeOn, '2026-12-20')).toBe(true);
  });
});

describe('issuesOfMonth', () => {
  const issue = (id: string, raisedOn: string, closedOn: string | null = null) => ({ id, raisedOn, closedOn });

  it('takes issues raised or closed in the month, oldest first, and leaves the others out', () => {
    const issues = [
      issue('raised', '2026-11-30'),
      issue('closed', '2026-08-02', '2026-11-01'),
      issue('open-before', '2026-10-31'),
      issue('raised-after', '2026-12-01'),
      issue('closed-after', '2026-10-05', '2026-12-01'),
    ];
    expect(issuesOfMonth(issues, '2026-11').map((i) => i.id)).toEqual(['closed', 'raised']);
  });
});

describe('monthReadiness', () => {
  const input = { month: '2026-11', logs: [], openConflicts: 0, rowsToReview: 0, text: EMPTY_REPORT_TEXT };

  it('wants every log file saved after the last day of the month', () => {
    const checks = monthReadiness({
      ...input,
      logs: [
        { logType: 'SD', savedOn: '2026-12-01' },
        { logType: 'MS', savedOn: '2026-11-30' },
        { logType: 'AB', savedOn: null },
      ],
    });
    expect(checks.filter((c) => c.id === 'FILE_SAVED_AFTER_MONTH_END').map((c) => [c.logType, c.ok])).toEqual([
      ['SD', true],
      ['MS', false],
      ['AB', false],
    ]);
  });

  it('counts open conflicts and rows to review, and asks for the written part', () => {
    const open = monthReadiness({ ...input, openConflicts: 2, rowsToReview: 7 });
    expect(open).toEqual([
      { id: 'NO_CONFLICTS', ok: false, logType: null, count: 2 },
      { id: 'ROWS_REVIEWED', ok: false, logType: null, count: 7 },
      { id: 'REPORT_WRITTEN', ok: false, logType: null, count: null },
    ]);
    const done = monthReadiness({ ...input, text: { ...EMPTY_REPORT_TEXT, impactNotes: 'Two days lost.' } });
    expect(done.every((c) => c.ok)).toBe(true);
  });
});

describe('report text', () => {
  it('treats blank text as not written', () => {
    expect(hasReportText({ ...EMPTY_REPORT_TEXT, actionsTaken: ' \n ' })).toBe(false);
  });

  it('needs a reason only once the report is frozen', () => {
    expect(() => assertReportTextChange(false, null)).not.toThrow();
    expect(() => assertReportTextChange(true, 'Typo in the impact note')).not.toThrow();
    expect(() => assertReportTextChange(true, '  ')).toThrow(RecloseReasonRequiredError);
  });
});
