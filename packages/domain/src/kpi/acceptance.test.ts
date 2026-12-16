import { describe, expect, it } from 'vitest';
import msExpected from '../../../../docs/data/fixtures/ms-sample-expected.json';
import sdExpected from '../../../../docs/data/fixtures/sd-synthetic-expected.json';
import { msSampleRows, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import { evaluateRows } from '../evaluate/evaluate-rows';
import type { SubmittalRowData } from '../submittal';
import type { ProjectSettings } from '../project';
import { computeKpis } from './compute-kpis';
import { computeMonthlyProgress } from './progress';
import type { KpiSummary, MonthlyProgress } from './types';

type Common =
  | 'reportDate'
  | 'revisionStates'
  | 'latestStatusCounts'
  | 'kpis'
  | 'rateBases'
  | 'rates'
  | 'monthlyProgress';
type Expected = Pick<typeof msExpected, Common> &
  Partial<Pick<typeof sdExpected, 'latestDisciplineCounts' | 'clearCopyFlags'> & Pick<typeof msExpected, 'statusByGroup'>>;

const cases: readonly [string, () => SubmittalRowData[], ProjectSettings, Expected][] = [
  ['MS template sample', msSampleRows, unifiedSettings(14, 14), msExpected],
  ['SD synthetic fixture', sdSyntheticRows, unifiedSettings(14, 7), sdExpected],
];

function kpisOf(k: KpiSummary): Record<string, number | null> {
  return {
    total: k.tiles.total,
    approved: k.tiles.approved.count,
    underReview: k.tiles.underReview.count,
    reviseOrRejected: k.tiles.reviseOrRejected.count,
    overdue: k.tiles.overdue.count,
    lateVsPlan: k.tiles.lateVsPlan.count,
    approvalRate: k.approvalRate,
  };
}

function progressOf(
  p: MonthlyProgress,
): { month: string; submitted: number; approved: number; cumulativeApprovalRate: number }[] {
  // The fixtures write 0 where nothing was submitted yet; the domain returns null ("–", docs/05 §10.9).
  return p.months.map((m) => ({
    month: m.month,
    submitted: m.submitted,
    approved: m.approved,
    cumulativeApprovalRate: m.cumulativeApprovalRate ?? 0,
  }));
}

describe.each(cases)(
  'acceptance: %s (report date 2026-10-19)',
  (_name, rowsOf, settings, expected) => {
    const today = expected.reportDate;
    const rows = rowsOf();
    const kpis = computeKpis(rows, settings, { today });

    it('has the expected revision states', () => {
      expect(kpis.revisionStates).toEqual(expected.revisionStates);
    });

    it('has the expected latest status counts', () => {
      expect(kpis.statusCounts).toEqual(expected.latestStatusCounts);
    });

    it('reproduces the KPI tiles', () => {
      const actual = kpisOf(kpis);
      for (const [key, value] of Object.entries(expected.kpis)) {
        expect(actual[key], key).toBeCloseTo(value, 4);
      }
    });

    it('reproduces the rate bases and rates', () => {
      expect(kpis.bases).toEqual(expected.rateBases);
      const t = kpis.tiles;
      const rates = expected.rates;
      expect(t.approved.rate).toBeCloseTo(rates.approved, 4);
      expect(t.underReview.rate).toBeCloseTo(rates.underReview, 4);
      expect(t.reviseOrRejected.rate).toBeCloseTo(rates.reviseOrRejected, 4);
      expect(t.overdue.rate).toBeCloseTo(rates.overdue, 4);
      expect(t.lateVsPlan.rate).toBeCloseTo(rates.lateVsPlan, 4);
      for (const share of kpis.statusDistribution) {
        const want = rates.statusShares[share.status as keyof typeof rates.statusShares];
        expect(share.rate, share.status).toBeCloseTo(want, 4);
      }
    });

    it('reproduces monthly progress (all revisions, 12 months)', () => {
      const actual = progressOf(computeMonthlyProgress([{ rows, settings }], { today }));
      expect(actual.map((m) => m.month)).toEqual(expected.monthlyProgress.map((m) => m.month));
      actual.forEach((m, i) => {
        const want = expected.monthlyProgress[i];
        expect(m.submitted, m.month).toBe(want?.submitted);
        expect(m.approved, m.month).toBe(want?.approved);
        expect(
          Math.abs(m.cumulativeApprovalRate - (want?.cumulativeApprovalRate ?? NaN)),
        ).toBeLessThan(0.0005);
      });
    });

    if (expected.statusByGroup !== undefined) {
      it('reproduces the table "Status by group" of the Dashboard, line by line', () => {
        const lines = kpis.statusByGroup.map(({ group, total, overdue, approvalRate, statuses }) => ({
          group,
          ...Object.fromEntries(statuses.map((s) => [s.status, s.count])),
          total,
          overdue,
          approvedShare: approvalRate === null ? null : Number(approvalRate.toFixed(4)),
        }));
        expect(lines).toEqual(expected.statusByGroup);
      });
    }

    it('adds the categories of a group up to its line, as the SUMIF of the Dashboard', () => {
      const groupOf = new Map(settings.categories.map((c) => [c.name, c.group]));
      for (const line of kpis.statusByGroup) {
        const parts = kpis.statusByCategory.filter((c) => (groupOf.get(c.category) ?? c.category) === line.group);
        expect(parts.reduce((n, c) => n + c.total, 0), line.group).toBe(line.total);
        expect(parts.reduce((n, c) => n + (c.overdue ?? 0), 0), line.group).toBe(line.overdue);
      }
      expect(kpis.statusByCategory.length).toBeGreaterThanOrEqual(settings.categories.length);
    });

    if (expected.latestDisciplineCounts !== undefined) {
      it('counts latest rows by discipline', () => {
        const counts = Object.fromEntries(
          kpis.byDiscipline.filter((b) => b.total > 0).map((b) => [b.label, b.total]),
        );
        expect(counts).toEqual(expected.latestDisciplineCounts);
      });
    }

    const flags = expected.clearCopyFlags;
    if (flags !== undefined) {
      it('flags clear copies', () => {
        const flagged = evaluateRows(rows, settings, today).filter((e) => e.clearCopyReminder);
        expect(kpis.clearCopyReminders).toBe(flags.count);
        expect(flagged.map((e) => e.row.sourceRow)).toEqual(flags.rows);
      });
    }
  },
);
