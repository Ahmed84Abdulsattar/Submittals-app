import type { ChartRow, ChartSeries, DonutSlice } from '@innovo/ui';
import type { BreakdownBar, KpiSummary, Rate, Status, StatusByGroupRow } from '@innovo/contracts';
import { dashboardMessages } from './messages';

const text = dashboardMessages.charts;

/**
 * Series of the 100 % stacked bars: every KPI bucket, so the bars total 100 %. Letters-only (A·B, C·D, UR, NS, E·TR) in
 * the legend and segments; the meaning is the description. Colours come from the status map (a bucket takes its first
 * letter's colour), never from a project's status group.
 */
export function breakdownSeries(): ChartSeries[] {
  return [
    { key: 'approved', label: text.approved, color: 'A', code: 'A·B', description: text.approved, countKey: 'approvedCount' },
    { key: 'rejected', label: text.rejected, color: 'C', code: 'C·D', description: text.rejected, countKey: 'rejectedCount' },
    { key: 'underReview', label: text.underReview, color: 'UR', code: 'UR', description: text.underReview, countKey: 'underReviewCount' },
    { key: 'notSubmitted', label: text.notSubmitted, color: 'NS', code: 'NS', description: text.notSubmitted, countKey: 'notSubmittedCount' },
    { key: 'other', label: text.other, color: 'E', code: 'E·TR', description: text.other, countKey: 'otherCount' },
  ];
}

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

/** One 100 % bar per breakdown entry (discipline, group, category, Location 2): the API's rates and counts. */
export function breakdownRows(bars: readonly BreakdownBar[]): ChartRow[] {
  return bars.map((b) => ({
    label: displayLabel(b.label),
    total: b.total,
    approved: b.approved.rate,
    rejected: b.reviseOrRejected.rate,
    underReview: b.underReview.rate,
    notSubmitted: b.notSubmitted.rate,
    other: b.other.rate,
    approvedCount: b.approved.count,
    rejectedCount: b.reviseOrRejected.count,
    underReviewCount: b.underReview.count,
    notSubmittedCount: b.notSubmitted.count,
    otherCount: b.other.count,
  }));
}

const STATUS_ORDER: readonly Status[] = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'];

/** The statuses that occur in the rows, in the template's order: each in its own letter colour, letters-only legend. */
export function statusByGroupSeries(rows: readonly StatusByGroupRow[]): ChartSeries[] {
  const described = new Map<Status, string>();
  for (const row of rows) for (const s of row.statuses) if (s.count > 0) described.set(s.status, s.description);
  return STATUS_ORDER.filter((s) => described.has(s)).map((s) => {
    const description = described.get(s) ?? s;
    return { key: s, label: description, color: s, code: s, description, countKey: `${s}Count` };
  });
}

export function statusByGroupRows(rows: readonly StatusByGroupRow[]): ChartRow[] {
  return rows.map((row) => ({
    label: displayLabel(row.group),
    total: row.total,
    ...Object.fromEntries(row.statuses.map((s) => [s.status, s.rate])),
    ...Object.fromEntries(row.statuses.map((s) => [`${s.status}Count`, s.count])),
  }));
}

/** Display units of the rejection chart axis (percent); a rate with no base stays empty. */
function asPercent(rate: Rate): number | null {
  return rate === null ? null : rate * 100;
}

/** The API labels rows without a value "?": show them as "Unassigned" (always last in the charts). */
export const displayLabel = (label: string): string => (label.trim() === '?' ? text.unassigned : label);

/** Rejection rate per project (portfolio) or per discipline (project). The overall figure is a header, not a bar. */
export function rejectionRows(kpis: KpiSummary): ChartRow[] {
  const parts =
    kpis.byProject.length > 0
      ? kpis.byProject.map((p) => ({ label: p.name, rate: p.tiles.reviseOrRejected.rate }))
      : kpis.byDiscipline.map((d) => ({ label: d.label, rate: d.reviseOrRejected.rate }));
  return parts.map((p) => ({ label: displayLabel(p.label), rate: asPercent(p.rate) }));
}

/** How many rejection bars to show before "Show all": the rows with something to show (0 % rows go behind it). */
export function rejectionLimit(rows: readonly ChartRow[]): number {
  const nonZero = rows.filter((r) => typeof r.rate === 'number' && r.rate > 0).length;
  return Math.max(nonZero, 3);
}
