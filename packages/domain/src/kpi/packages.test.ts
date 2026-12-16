import { describe, expect, it } from 'vitest';
import { msSampleRows, row, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import type { LogType } from '../codes';
import type { SubmittalRowData } from '../submittal';
import { computeKpis } from './compute-kpis';
import { computePackageKpis, type PackageCounts } from './packages';

const settings = unifiedSettings();
const today = '2026-10-19';
const packagesOf = (rows: readonly SubmittalRowData[], logType: LogType = 'SD') =>
  computePackageKpis({ rows, settings }, logType, { today });

const COUNTS = ['total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'lateVsPlan'] as const;

/** Every count of the packages added up, next to the project KPIs of the same log. */
function expectToAddUp(rows: readonly SubmittalRowData[], logType: LogType): void {
  const { packages, totals } = packagesOf(rows, logType);
  const { tiles } = computeKpis(rows, settings, { today, filter: { logTypes: [logType] } });
  const project: Omit<PackageCounts, 'approvalRate'> = {
    total: tiles.total,
    approved: tiles.approved.count,
    underReview: tiles.underReview.count,
    reviseOrRejected: tiles.reviseOrRejected.count,
    overdue: tiles.overdue.count,
    lateVsPlan: tiles.lateVsPlan.count,
  };
  for (const key of COUNTS) {
    expect(packages.reduce((sum, p) => sum + p[key], 0), key).toBe(project[key]);
    expect(totals[key], key).toBe(project[key]);
  }
  expect(totals.approvalRate).toBe(tiles.approved.rate);
}

describe('computePackageKpis (Location 1, ADR-0023)', () => {
  it('adds up to the project KPIs of the log, blank Location 1 included', () => {
    const synthetic = sdSyntheticRows();
    expectToAddUp(synthetic, 'SD');
    expectToAddUp(
      synthetic.map((r, i) => (i % 3 === 0 ? { ...r, location1: i % 2 === 0 ? null : '  ' } : r)),
      'SD',
    );
  });

  it('puts every row without a Location 1 in one group, last', () => {
    const { packages } = packagesOf([
      row({ submittalRef: 'R-1', dateSubmitted: '2026-10-01', location1: null }),
      row({ submittalRef: 'R-2', dateSubmitted: '2026-10-01', location1: '   ' }),
      row({ submittalRef: 'R-3', dateSubmitted: '2026-10-01', location1: 'Zeta' }),
    ]);
    expect(packages.map((p) => [p.key, p.name, p.total])).toEqual([
      ['zeta', 'Zeta', 1],
      ['(not set)', '(not set)', 2],
    ]);
  });

  it('joins spellings that differ in case and spaces, and keeps the order of the project Lists first', () => {
    const listed = { ...settings, locations: { ...settings.locations, location1: ['P02', 'P01'] } };
    const at = (submittalRef: string, location1: string) =>
      row({ submittalRef, location1, dateSubmitted: '2026-10-01' });
    const rows = [at('R-1', 'Annex'), at('R-2', ' p01 '), at('R-3', 'P01'), at('R-4', 'P02')];
    const { packages } = computePackageKpis({ rows, settings: listed }, 'SD', { today });
    expect(packages.map((p) => [p.name, p.total])).toEqual([['P02', 1], ['P01', 2], ['Annex', 1]]);
  });

  it('counts latest revisions only, with the approval rate over all of them (NS included)', () => {
    const p = (over: Partial<SubmittalRowData>) => row({ location1: 'P01', ...over });
    const { packages } = packagesOf([
      p({ submittalRef: 'R-1', rev: 0, dateSubmitted: '2026-08-01', dateReturned: '2026-08-10', consultantCode: 'C' }),
      p({ submittalRef: 'R-1', rev: 1, dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'B' }),
      p({ submittalRef: 'R-2', dateSubmitted: '2026-09-01', overdueDays: 9 }),
      p({ submittalRef: 'R-3', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'D' }),
      p({ submittalRef: 'R-4', plannedSubmissionDate: '2026-09-01' }),
    ]);
    expect(packages).toEqual([
      {
        key: 'p01', name: 'P01', total: 4, approved: 1, underReview: 1, reviseOrRejected: 1,
        overdue: 1, lateVsPlan: 1, approvalRate: 0.25,
      },
    ]);
  });

  it('is one log at a time, and says that a Material log has no packages', () => {
    const rows = [
      ...msSampleRows(),
      row({ submittalRef: 'A-1', logType: 'AB', location1: 'P01', dateSubmitted: '2026-10-01' }),
      row({ submittalRef: 'S-1', logType: 'SD', location1: 'P02', dateSubmitted: '2026-10-01' }),
    ];
    expect(packagesOf(rows, 'AB').packages.map((p) => p.name)).toEqual(['P01']);
    const material = packagesOf(rows, 'MS');
    expect(material).toMatchObject({ hasPackages: false, packages: [] });
    expect(material.totals.total).toBe(
      computeKpis(rows, settings, { today, filter: { logTypes: ['MS'] } }).tiles.total,
    );
  });

  it('answers an empty log with no packages and no rate', () => {
    expect(packagesOf([])).toEqual({
      hasPackages: true,
      packages: [],
      totals: { total: 0, approved: 0, underReview: 0, reviseOrRejected: 0, overdue: 0, lateVsPlan: 0, approvalRate: null },
    });
  });
});
