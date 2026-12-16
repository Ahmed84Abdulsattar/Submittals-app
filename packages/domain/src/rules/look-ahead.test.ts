import { describe, expect, it } from 'vitest';
import { isAhead, nextStepOf } from './look-ahead';

const TODAY = '2026-12-15';
const planned = (date: string | null) => nextStepOf('NS', { plannedSubmissionDate: date, dueDate: null, overdue: false }, TODAY);
const due = (date: string | null, overdue = false) => nextStepOf('UR', { plannedSubmissionDate: '2026-12-20', dueDate: date, overdue }, TODAY);

describe('look-ahead', () => {
  it('takes the planned date of a row not submitted and the due date of a row with the consultant', () => {
    expect(planned('2026-12-20')).toEqual({ kind: 'SUBMIT', inDays: 5 });
    expect(due('2026-12-18')).toEqual({ kind: 'RETURN', inDays: 3 });
  });

  it('has nothing ahead for an answered, undated or uncounted row', () => {
    const dates = { plannedSubmissionDate: '2026-12-20', dueDate: '2026-12-20', overdue: false };
    expect(nextStepOf('B', dates, TODAY)).toBeNull();
    expect(nextStepOf(null, dates, TODAY)).toBeNull();
    expect(planned(null)).toBeNull();
    expect(due(null)).toBeNull();
  });

  it('counts today and the last day of the window, not the day after and not a date that has passed', () => {
    expect(isAhead(planned('2026-12-15'), 'SUBMIT_14')).toBe(true);
    expect(isAhead(planned('2026-12-29'), 'SUBMIT_14')).toBe(true);
    expect(isAhead(planned('2026-12-30'), 'SUBMIT_14')).toBe(false);
    expect(isAhead(planned('2026-12-30'), 'SUBMIT_28')).toBe(true);
    expect(isAhead(planned('2026-12-14'), 'SUBMIT_28')).toBe(false);
  });

  it('keeps a row whose due date passed after the Excel was saved, until the Excel counts it as overdue', () => {
    expect(isAhead(due('2026-12-12'), 'RETURN_14')).toBe(true);
    expect(isAhead(due('2026-12-12', true), 'RETURN_14')).toBe(false);
  });

  it('never mixes the two steps', () => {
    expect(isAhead(planned('2026-12-16'), 'RETURN_14')).toBe(false);
    expect(isAhead(due('2026-12-16'), 'RETURN_14')).toBe(true);
    expect(isAhead(null, 'RETURN_28')).toBe(false);
  });
});
