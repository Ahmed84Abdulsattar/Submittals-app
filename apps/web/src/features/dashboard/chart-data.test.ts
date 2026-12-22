import { describe, expect, it } from 'vitest';
import type { BreakdownBar, StatusByGroupRow } from '@innovo/contracts';
import { breakdownRows, breakdownSeries } from '@/shared/kpi';
import { kpis } from '@/shared/project/test-utils';
import {
  donutSlices,
  rejectionLimit,
  rejectionRows,
  statusByGroupRows,
  statusByGroupSeries,
} from './chart-data';
import { categoryTable, groupTable } from './status-table';

const zero = { count: 0, rate: null };

const bar: BreakdownBar = {
  key: 'A',
  label: 'Block A',
  total: 40,
  approved: { count: 25, rate: 0.625 },
  underReview: { count: 10, rate: 0.25 },
  reviseOrRejected: { count: 5, rate: 0.125 },
  notSubmitted: zero,
  other: zero,
  overdue: zero,
  withConsultant: 15,
};

describe('chart data', () => {
  it('passes the API rates to the bars untouched and keeps the bar total as its count', () => {
    expect(breakdownRows([bar])).toEqual([
      {
        label: 'Block A',
        value: 'Block A',
        total: 40,
        approved: 0.625,
        rejected: 0.125,
        underReview: 0.25,
        notSubmitted: null,
        other: null,
        approvedCount: 25,
        rejectedCount: 5,
        underReviewCount: 10,
        notSubmittedCount: 0,
        otherCount: 0,
      },
    ]);
  });

  it('colours every donut slice by its own status letter, with no project and no fallback colour', () => {
    const slices = donutSlices(kpis);
    expect(slices.map((s) => [s.code, s.color])).toEqual([
      ['A', 'A'],
      ['B', 'B'],
      ['C', 'C'],
      ['D', 'D'],
      ['UR', 'UR'],
    ]);
    expect(slices[1]).toMatchObject({ description: 'Approved as Noted', value: 1614, share: 0.9522 });
  });

  it('uses letters-only bucket series that cover every bucket, in their status colours', () => {
    const series = breakdownSeries();
    expect(series.map((s) => s.code)).toEqual(['A·B', 'C·D', 'UR', 'NS', 'E·TR']);
    expect(series.map((s) => s.color)).toEqual(['A', 'C', 'UR', 'NS', 'E']);
    expect(series.every((s) => s.description && s.countKey)).toBe(true);
  });

  it('builds status-by-group series only for statuses that occur, in template order', () => {
    const rows: StatusByGroupRow[] = [
      {
        group: 'Doors',
        groupCode: 'DR',
        total: 10,
        overdue: 1,
        approvalRate: 0.6,
        statuses: [
          { status: 'UR', description: 'Under Review', count: 4, rate: 0.4 },
          { status: 'B', description: 'Approved as Noted', count: 6, rate: 0.6 },
          { status: 'C', description: 'Revise and Resubmit', count: 0, rate: 0 },
        ],
      },
    ];
    expect(statusByGroupSeries(rows).map((s) => s.key)).toEqual(['B', 'UR']);
    expect(statusByGroupRows(rows)[0]).toMatchObject({ label: 'Doors', total: 10, B: 0.6, UR: 0.4, BCount: 6 });
    expect(statusByGroupSeries(rows).map((s) => s.color)).toEqual(['B', 'UR']);
    const empty: StatusByGroupRow = { group: 'Roofs', groupCode: 'RF', total: 0, overdue: 0, approvalRate: null, statuses: [] };
    expect(statusByGroupRows([...rows, empty]).map((r) => r.label)).toEqual(['Doors']);
    expect(groupTable({ ...kpis, statusByGroup: [...rows, empty] })).toEqual({
      columns: ['Group', 'A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS', 'Total', 'Overdue', '% Approved'],
      rows: [
        ['Doors', '0', '6', '0', '0', '0', '0', '4', '0', '10', '1', '60%'],
        ['Roofs', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', ''],
        expect.arrayContaining(['TOTAL', '1,614', '1,695']),
      ],
    });
  });

  it('keeps the table of shares for a month closed before the category table existed', () => {
    expect(categoryTable(kpis)).toBeUndefined();
  });

  it('shows one rejection bar per project in a portfolio, without an "All submittals" bar', () => {
    const portfolio = {
      ...kpis,
      byProject: [{ projectId: 'p1', code: 'i128', name: 'Project i128', tiles: kpis.tiles }],
    };
    expect(rejectionRows(portfolio).map((r) => r.label)).toEqual(['Project i128']);
  });

  it('draws no bar for a project with no rows in the log in view', () => {
    const empty = { ...kpis.tiles, total: 0, reviseOrRejected: { count: 0, rate: 0 } };
    const portfolio = {
      ...kpis,
      byProject: [
        { projectId: 'p1', code: 'i128', name: 'Project i128', tiles: kpis.tiles },
        { projectId: 'p2', code: 'i125', name: 'Marina Heights', tiles: empty },
      ],
    };
    expect(rejectionRows(portfolio).map((r) => r.label)).toEqual(['Project i128']);
    // Only projects without rows: no bar at all, never the project's disciplines instead.
    expect(rejectionRows({ ...portfolio, byProject: portfolio.byProject.slice(1) })).toEqual([]);
  });

  it('shows one bar per discipline in a project, naming rows without a value "Unassigned"', () => {
    expect(rejectionRows(kpis).map((r) => r.label)).toEqual(['Architectural']);
    const withUnknown = { ...kpis, byDiscipline: [{ ...bar, label: '?' }] };
    expect(rejectionRows(withUnknown)[0]?.label).toBe('Unassigned');
  });

  it('keeps 0 % rows behind "Show all": the limit counts only rows with a rate', () => {
    expect(rejectionLimit([{ label: 'a', rate: 12 }, { label: 'b', rate: 0 }])).toBe(3);
    const many = Array.from({ length: 5 }, (_, i) => ({ label: String(i), rate: 1 + i }));
    expect(rejectionLimit([...many, { label: 'z', rate: 0 }])).toBe(5);
  });
});
