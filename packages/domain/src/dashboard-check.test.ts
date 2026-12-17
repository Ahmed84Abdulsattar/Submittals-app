import { describe, expect, it } from 'vitest';
import { compareWithDashboard, NO_DASHBOARD_VALUES, type DashboardValues } from './dashboard-check';

const APP: DashboardValues = { total: 40, approved: 25, underReview: 3, reviseOrRejected: 3, overdue: 2, approvalRate: 0.625 };
const differing = (excel: DashboardValues, app = APP) =>
  compareWithDashboard({ excel, app }).figures.filter((f) => f.agrees === false).map((f) => f.figure);

describe('compareWithDashboard (ADR-0027)', () => {
  it('agrees when every figure is the same', () => {
    expect(compareWithDashboard({ excel: APP, app: APP }).result).toBe('AGREES');
  });

  it('names each figure that differs, with both values', () => {
    const check = compareWithDashboard({ excel: { ...APP, total: 41, overdue: 1 }, app: APP });
    expect(check.result).toBe('DIFFERS');
    expect(check.figures.filter((f) => f.agrees === false)).toEqual([
      { figure: 'total', excel: 41, app: 40, agrees: false },
      { figure: 'overdue', excel: 1, app: 2, agrees: false },
    ]);
  });

  it('takes a rounded rate as the same, a different one not', () => {
    const app = { ...APP, total: 3, approved: 2, approvalRate: 2 / 3 };
    expect(differing({ ...app, approvalRate: 0.667 }, app)).toEqual([]);
    expect(differing({ ...app, approvalRate: 0.67 }, app)).toEqual(['approvalRate']);
  });

  it('says not saved when Excel kept no values, or only some and the others agree', () => {
    expect(compareWithDashboard({ excel: NO_DASHBOARD_VALUES, app: APP }).result).toBe('NOT_SAVED');
    expect(compareWithDashboard({ excel: { ...APP, overdue: null }, app: APP }).result).toBe('NOT_SAVED');
    expect(compareWithDashboard({ excel: { ...APP, overdue: null, total: 41 }, app: APP }).result).toBe('DIFFERS');
  });

  it('a log without submittals has no rate in the app; Excel may leave it blank or show 0 %', () => {
    const empty: DashboardValues = { total: 0, approved: 0, underReview: 0, reviseOrRejected: 0, overdue: 0, approvalRate: null };
    expect(compareWithDashboard({ excel: empty, app: empty }).result).toBe('AGREES');
    expect(compareWithDashboard({ excel: { ...empty, approvalRate: 0 }, app: empty }).result).toBe('AGREES');
    expect(compareWithDashboard({ excel: NO_DASHBOARD_VALUES, app: empty }).result).toBe('NOT_SAVED');
  });
});
