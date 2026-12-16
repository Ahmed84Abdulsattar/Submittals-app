import { describe, expect, it } from 'vitest';
import { PackageBreakdownSchema, issueCategoryQueryFromParams } from './index';

const counts = { total: 4, approved: 1, underReview: 1, reviseOrRejected: 1, overdue: 1, lateVsPlan: 1, approvalRate: 0.25 };

describe('packages and issue categories (ADR-0023)', () => {
  it('a breakdown carries its log, the packages and the totals of the log', () => {
    const body = {
      projectId: 'p1', logType: 'SD', reportDate: '2026-12-15', hasPackages: true,
      packages: [{ key: 'p01', name: 'P01', ...counts }], totals: counts, fileLastSavedAt: null,
    };
    expect(PackageBreakdownSchema.parse(body)).toEqual(body);
    expect(PackageBreakdownSchema.safeParse({ ...body, totals: { ...counts, total: -1 } }).success).toBe(false);
    expect(PackageBreakdownSchema.safeParse({ ...body, logType: 'ALL' }).success).toBe(false);
  });

  it('the category query names one sheet, the Impact Log by default', () => {
    const read = (query: string) => issueCategoryQueryFromParams(new URLSearchParams(query));
    expect(read('').data).toEqual({ type: 'IMPACT' });
    expect(read('type=CONCERN').data).toEqual({ type: 'CONCERN' });
    for (const bad of ['type=IMPACT,CONCERN', 'type=IMPACT&type=CONCERN', 'type=x', 'status=OPEN'])
      expect(read(bad).success, bad).toBe(false);
  });
});
