import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import type { SubmittalRowData } from '../submittal';
import { computeReviewTimes } from './review-times';

const TODAY = '2026-12-15';
let n = 0;
const sd = (over: Partial<SubmittalRowData>): SubmittalRowData =>
  row({ logType: 'SD', submittalRef: `SD-${(n += 1)}`, rev: 0, dateSubmitted: '2026-11-01', dateReturned: null, consultantCode: null, sourceDiscipline: 'ARC', category: null, ...over });
const answered = (dateReturned: string, over: Partial<SubmittalRowData> = {}) => sd({ dateReturned, consultantCode: 'B', ...over });
const times = (rows: SubmittalRowData[], settings = unifiedSettings(14, 7)) => computeReviewTimes([{ rows, settings }], { today: TODAY });

describe('computeReviewTimes', () => {
  it('averages calendar days over every answered revision, each against its own review days', () => {
    const result = times([
      answered('2026-11-11', { submittalRef: 'SD-A', consultantCode: 'C' }),
      answered('2026-11-11', { submittalRef: 'SD-A', rev: 1 }),
      answered('2026-11-21'),
      sd({}),
    ]);
    expect(result.all).toEqual({ answered: 3, averageDays: (10 + 10 + 20) / 3, inTime: { count: 1, rate: 1 / 3 } });
    expect(result.rev0).toEqual({ answered: 2, averageDays: 15, inTime: { count: 1, rate: 0.5 }, allowedDays: 14 });
    expect(result.resubmission).toEqual({ answered: 1, averageDays: 10, inTime: { count: 0, rate: 0 }, allowedDays: 7 });
  });

  it('leaves out what has no usable dates and counts it; a terminated row was never reviewed', () => {
    const result = times([answered('2026-10-20'), sd({ consultantCode: 'A' }), answered('2026-11-05', { consultantCode: 'TR' })]);
    expect(result.all).toEqual({ answered: 0, averageDays: null, inTime: { count: 0, rate: null } });
    expect(result.undated).toBe(2);
    expect(result.byDiscipline).toEqual([]);
  });

  it('splits by discipline and shows no review days when the projects differ', () => {
    const rows = [answered('2026-11-05'), answered('2026-11-09')];
    const result = computeReviewTimes([{ rows, settings: unifiedSettings(14, 7) }, { rows: [], settings: unifiedSettings(21, 7) }], { today: TODAY });
    expect(result.byDiscipline).toHaveLength(1);
    expect(result.byDiscipline[0]).toMatchObject({ answered: 2, averageDays: 6 });
    expect([result.rev0.allowedDays, result.resubmission.allowedDays]).toEqual([null, 7]);
  });
});
