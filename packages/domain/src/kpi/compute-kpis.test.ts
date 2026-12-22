import { describe, expect, it } from 'vitest';
import { msSampleRows, row, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import { computeKpis, computePortfolioKpis } from './compute-kpis';
import { computeSubcontractorKpis } from './subcontractors';

const today = '2026-10-19';
const settings = unifiedSettings(14, 7);

describe('computeKpis', () => {
  it('counts latest rows only and never retired legacy rows', () => {
    const rows = [
      row({ rev: 0, consultantCode: 'C', dateSubmitted: '2026-01-01' }),
      row({ rev: 1, consultantCode: 'A', dateSubmitted: '2026-02-01' }),
      row({
        submittalRef: 'OLD',
        source: 'LEGACY',
        retired: true,
        consultantCode: 'B',
        dateSubmitted: '2025-01-01',
      }),
      row({ submittalRef: 'BLANK' }),
    ];
    const k = computeKpis(rows, settings, { today });
    // BLANK has no code and no dates: in the Total as in the Excel, in no status.
    expect(k.tiles.total).toBe(2);
    expect(k.tiles.approved).toEqual({ count: 1, rate: 0.5 });
    expect(Object.values(k.statusCounts).reduce((a, b) => a + b, 0)).toBe(1);
    expect(k.revisionStates).toEqual({ L: 2, S: 1, X: 0 });
  });

  it('counts Overdue only on rows with the consultant, so the rate never exceeds 100 %', () => {
    const rows = [
      row({ submittalRef: 'OPEN', dateSubmitted: '2026-09-01', overdueDays: 5 }),
      row({
        submittalRef: 'BACK',
        dateSubmitted: '2026-09-01',
        dateReturned: '2026-10-01',
        consultantCode: 'B',
        overdueDays: 3,
      }),
      row({ submittalRef: 'NS', plannedSubmissionDate: '2026-09-01', overdueDays: 2 }),
    ];
    const k = computeKpis(rows, settings, { today });
    expect(k.bases.withConsultant).toBe(1);
    expect(k.tiles.overdue).toEqual({ count: 1, rate: 1 });
    expect(k.byDiscipline.reduce((n, b) => n + b.overdue.count, 0)).toBe(1);
  });

  it('returns null rates for a zero base ("–")', () => {
    const k = computeKpis([], settings, { today });
    expect(k.tiles.total).toBe(0);
    expect(k.approvalRate).toBeNull();
    expect(k.tiles.overdue.rate).toBeNull();
    expect(k.rejection).toEqual({ rate: null, target: 0.1, met: null });
  });

  it('compares the rejection rate with the project target (met when strictly below)', () => {
    const k = computeKpis(sdSyntheticRows(), settings, { today });
    expect(k.rejection.rate).toBeCloseTo(3 / 31, 6);
    expect(k.rejection.met).toBe(true);
    const strict = computeKpis(
      sdSyntheticRows(),
      { ...settings, rejectionTarget: 3 / 31 },
      { today },
    );
    expect(strict.rejection.met).toBe(false);
  });

  it('applies the D5 date range: Date Submitted, NS rows on Planned, rows without dates excluded', () => {
    const rows = [
      row({ submittalRef: 'S', dateSubmitted: '2026-09-10' }),
      row({ submittalRef: 'N', plannedSubmissionDate: '2026-09-30' }),
      row({ submittalRef: 'O', dateSubmitted: '2026-08-31', plannedSubmissionDate: '2026-09-05' }),
      row({ submittalRef: 'X', consultantCode: 'A' }),
    ];
    const k = computeKpis(rows, settings, {
      today,
      filter: { dateRange: { from: '2026-09-01', to: '2026-09-30' } },
    });
    expect(k.tiles.total).toBe(2);
    expect(k.statusCounts).toMatchObject({ UR: 1, NS: 1 });
  });

  it('filters by discipline, subcontractor (case-insensitive) and log type without changing L/S', () => {
    const k = computeKpis(msSampleRows(), settings, {
      today,
      filter: { disciplines: ['stu'], subcontractors: ['sc-05 waterproofing'] },
    });
    expect(k.tiles.total).toBeGreaterThan(0);
    expect(k.byDiscipline.filter((b) => b.total > 0).map((b) => b.label)).toEqual(['STU']);
    expect(
      computeKpis(msSampleRows(), settings, { today, filter: { logTypes: ['SD'] } }).tiles.total,
    ).toBe(0);
  });

  it('lists the 9 canonical disciplines in settings order with zero bars kept, OT last (D48)', () => {
    const k = computeKpis(sdSyntheticRows(), settings, { today });
    expect(k.byDiscipline.map((b) => b.label)).toEqual([
      'GEN',
      'STU',
      'CIVIL',
      'ARC',
      'INT',
      'VET',
      'LAN',
      'BMU',
      'OT',
    ]);
    const arc = k.byDiscipline.find((b) => b.label === 'ARC');
    expect(arc?.total).toBe(12);
    expect(arc?.approved.rate).toBeCloseTo((arc?.approved.count ?? 0) / 12, 6);
  });

  it('builds Location 2 bars for SD rows only; values outside the Lists are shown as typed', () => {
    const k = computeKpis(sdSyntheticRows(), settings, { today });
    const labels = k.byLocation2.map((b) => b.label);
    expect(labels.slice(0, 2)).toEqual(['Project-wide', 'Tower A']);
    expect(labels).toContain('Tower C');
    expect(computeKpis(msSampleRows(), settings, { today }).byLocation2).toEqual([]);
  });

  it('gives status by group with all 8 statuses and rates of the group total', () => {
    const k = computeKpis(msSampleRows(), settings, { today });
    const structure = k.statusByGroup.find((g) => g.group === '1. Structure');
    expect(structure?.total).toBe(9);
    expect(structure?.statuses).toHaveLength(8);
    expect(k.statusDistribution.map((s) => s.status)).toEqual(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
  });

  it("tells for each status of the distribution which figure it counts in, from the project's status codes", () => {
    const own = {
      ...settings,
      statusCodes: settings.statusCodes.map((s) => (s.code === 'B' ? { ...s, category: 'OTHER' as const } : s)),
    };
    const categoryOf = (status: string) =>
      computeKpis(msSampleRows(), own, { today }).statusDistribution.find((s) => s.status === status)?.category;
    expect(categoryOf('A')).toBe('APPROVED');
    expect(categoryOf('B')).toBe('OTHER');
    expect(categoryOf('C')).toBe('REJECTED');
    expect(categoryOf('UR')).toBe('UNDER_REVIEW');
  });
});

describe('computePortfolioKpis', () => {
  it('sums the counts of all projects and recomputes the rates', () => {
    const ms = { rows: msSampleRows(), settings: unifiedSettings(14, 14) };
    const sd = { rows: sdSyntheticRows(), settings };
    const k = computePortfolioKpis([ms, sd], { today });
    expect(k.tiles.total).toBe(71);
    expect(k.tiles.approved.count).toBe(38);
    expect(k.approvalRate).toBeCloseTo(38 / 71, 6);
    expect(k.tiles.overdue).toEqual({ count: 7, rate: 7 / 10 });
    expect(k.rejection.target).toBe(0.1);
  });

  it('shows no common target when the projects differ', () => {
    const a = { rows: [], settings };
    const b = { rows: [], settings: { ...settings, rejectionTarget: 0.2 } };
    expect(computePortfolioKpis([a, b], { today }).rejection.target).toBeNull();
  });
});

describe('computeSubcontractorKpis', () => {
  it('groups names by subcontractorKey (case, spaces, punctuation); blank = "(none)"; counts as in Excel', () => {
    const rows = [
      row({ submittalRef: '1', subcontractor: 'SC-01 Piling', consultantCode: 'A' }),
      row({
        submittalRef: '2',
        subcontractor: ' sc-01 piling ',
        dateSubmitted: '2026-09-01',
        overdueDays: 4,
      }),
      row({ submittalRef: '3', subcontractor: null, consultantCode: 'C' }),
    ];
    expect(computeSubcontractorKpis([{ rows, settings }], { today })).toEqual([
      {
        key: 'sc01piling',
        name: 'SC-01 Piling',
        total: 2,
        approved: 1,
        underReview: 1,
        reviseOrRejected: 0,
        overdue: 1,
        approvalRate: 0.5,
      },
      {
        key: '(none)',
        name: '(none)',
        total: 1,
        approved: 0,
        underReview: 0,
        reviseOrRejected: 1,
        overdue: 0,
        approvalRate: 0,
      },
    ]);
  });
});
