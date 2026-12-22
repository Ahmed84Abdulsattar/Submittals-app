import { describe, expect, it } from 'vitest';
import type { KpiSummary } from '@innovo/contracts';
import { kpis } from '../project/test-utils';
import { ledgerOf } from './ledger-model';
import { sparklinePoints } from './sparkline';

/** The distribution as the API sends it: each status with the figure the project counts it in. */
const distribution: KpiSummary['statusDistribution'] = [
  { status: 'A', description: 'Approved', count: 0, rate: 0, category: 'APPROVED' },
  { status: 'B', description: 'Approved as Noted', count: 1614, rate: 0.9522, category: 'APPROVED' },
  { status: 'C', description: 'Revise and Resubmit', count: 31, rate: 0.0183, category: 'REJECTED' },
  { status: 'D', description: 'Rejected', count: 0, rate: 0, category: 'REJECTED' },
  { status: 'UR', description: 'Under Review', count: 50, rate: 0.0295, category: 'UNDER_REVIEW' },
];

const withTrend: KpiSummary = {
  ...kpis,
  statusDistribution: distribution,
  fileLastSavedAt: '2026-10-19T09:00:00.000Z',
  monthlyProgress: {
    reportMonth: '2026-10',
    months: [
      { month: '2026-09', submitted: 4, approved: 1, cumulativeSubmitted: 4, cumulativeApproved: 1, cumulativeApprovalRate: 0.25 },
      { month: '2026-10', submitted: 4, approved: 3, cumulativeSubmitted: 8, cumulativeApproved: 4, cumulativeApprovalRate: 0.5 },
    ],
  },
};

describe('ledgerOf', () => {
  it('leads with Approved and keeps the API figures and bases untouched', () => {
    const ledger = ledgerOf(withTrend);
    expect(ledger.lead).toMatchObject({ id: 'kpi-approved', rate: 0.9522, count: 1614, base: 1695 });
    expect(ledger.rest.map((f) => f.id)).toEqual(['kpi-under-review', 'kpi-revise-rejected', 'kpi-overdue', 'kpi-late-vs-plan']);
    expect(ledger.total).toBe(1695);
  });

  it('uses the overdue base (with the consultant) and the not-submitted base for late vs plan', () => {
    const [, , overdue, late] = ledgerOf(withTrend).rest;
    expect(overdue).toMatchObject({ count: 12, base: 50, rate: 0.24 });
    expect(late).toMatchObject({ count: 0, base: 0, rate: null });
  });

  it('adds the Excel saved time to Overdue only, never a combined log split (D40)', () => {
    const ledger = ledgerOf(withTrend);
    expect(ledger.lead.extra).toEqual([]);
    expect(ledger.rest[2]?.extra).toEqual(['Excel 19 Oct 2026 · 13:00']);
    expect(ledger.rest[0]?.extra).toEqual([]);
    expect(ledgerOf({ ...withTrend, fileLastSavedAt: null }).rest[2]?.extra).toEqual([]);
  });

  it('names the letters with the descriptions the API sent and passes the trend through', () => {
    const ledger = ledgerOf(withTrend);
    expect(ledger.lead.codes).toEqual([
      { code: 'A', description: 'Approved' },
      { code: 'B', description: 'Approved as Noted' },
    ]);
    expect(ledger.lead.open).toEqual({ status: ['A', 'B'] });
    expect(ledger.rest[0]?.open).toEqual({ status: ['UR'] });
    expect(ledger.rest[1]?.codes.map((c) => c.code)).toEqual(['C', 'D']);
    expect(ledger.trend).toEqual([0.25, 0.5]);
  });

  it("takes a figure's letters from the project's status codes, never from a fixed list", () => {
    const onlyA = distribution.map((s) => (s.status === 'B' ? { ...s, category: 'OTHER' as const } : s));
    const { lead } = ledgerOf({ ...withTrend, statusDistribution: onlyA });
    expect(lead.codes.map((c) => c.code)).toEqual(['A']);
    expect(lead.open).toEqual({ status: ['A'] });
  });

  it('shows no letters and opens nothing for a month frozen before the statuses carried their figure', () => {
    const frozen = distribution.map(({ status, description, count, rate }) => ({ status, description, count, rate }));
    const { lead, rest } = ledgerOf({ ...withTrend, statusDistribution: frozen });
    expect(lead.codes).toEqual([]);
    expect(lead.open).toBeUndefined();
    expect(rest[2]?.open).toEqual({ overdue: true });
  });
});

describe('sparklinePoints', () => {
  it('spreads the months evenly, maps 0 to the bottom and 100 % to the top, and skips months without a rate', () => {
    const points = sparklinePoints([0, null, 1]);
    expect(points).toHaveLength(2);
    expect(points[0]).toEqual({ x: 3, y: 29 });
    expect(points[1]).toEqual({ x: 237, y: 3 });
  });

  it('keeps a rate above 100 % on the plot (the cumulative rate is not capped)', () => {
    const [low, high] = sparklinePoints([0.6, 1.2]);
    expect(high?.y).toBe(3);
    expect(low?.y).toBeGreaterThan(3);
  });
});
