import type { ChartRow, ChartSeries, DonutSlice } from '@innovo/ui';
import { STATUS_CODES, type KpiSummary, type Rate, type Status, type StatusByGroupRow } from '@innovo/contracts';
import { displayLabel } from '@/shared/kpi';

/**
 * Status distribution slices. Each slice is coloured by its own status letter (the one status palette), so the
 * portfolio donut, which has no single project, reads exactly like a project's. The share is the API's rate.
 */
export function donutSlices(kpis: KpiSummary): DonutSlice[] {
  return kpis.statusDistribution.map((s) => ({
    label: s.description,
    value: s.count,
    color: s.status,
    code: s.status,
    description: s.description,
    share: s.rate ?? undefined,
  }));
}

/** The statuses that occur in the rows, in the template's order: each in its own letter colour, letters-only legend. */
export function statusByGroupSeries(rows: readonly StatusByGroupRow[]): ChartSeries[] {
  const described = new Map<Status, string>();
  for (const row of rows) for (const s of row.statuses) if (s.count > 0) described.set(s.status, s.description);
  return STATUS_CODES.filter((s) => described.has(s)).map((s) => {
    const description = described.get(s) ?? s;
    return { key: s, label: description, color: s, code: s, description, countKey: `${s}Count` };
  });
}

/** The bars: groups without submittals have none to draw and stay in the table only. */
export function statusByGroupRows(rows: readonly StatusByGroupRow[]): ChartRow[] {
  return rows.filter((row) => row.total > 0).map((row) => ({
    label: displayLabel(row.group),
    value: row.group,
    total: row.total,
    ...Object.fromEntries(row.statuses.map((s) => [s.status, s.rate])),
    ...Object.fromEntries(row.statuses.map((s) => [`${s.status}Count`, s.count])),
  }));
}

/** Display units of the rejection chart axis (percent); a rate with no base stays empty. */
function asPercent(rate: Rate): number | null {
  return rate === null ? null : rate * 100;
}

/**
 * Rejection rate per project (portfolio) or per discipline (project). The overall figure is a header, not a bar.
 * A project with no rows in the log in view has no bar, as it has no line in the Projects table.
 */
export function rejectionRows(kpis: KpiSummary): ChartRow[] {
  const parts =
    kpis.byProject.length > 0
      ? kpis.byProject.filter((p) => p.tiles.total > 0).map((p) => ({ label: p.name, rate: p.tiles.reviseOrRejected.rate }))
      : kpis.byDiscipline.map((d) => ({ label: d.label, rate: d.reviseOrRejected.rate }));
  return parts.map((p) => ({ label: displayLabel(p.label), rate: asPercent(p.rate) }));
}

/** How many rejection bars to show before "Show all": the rows with something to show (0 % rows go behind it). */
export function rejectionLimit(rows: readonly ChartRow[]): number {
  const nonZero = rows.filter((r) => typeof r.rate === 'number' && r.rate > 0).length;
  return Math.max(nonZero, 3);
}
