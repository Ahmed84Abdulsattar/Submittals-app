import { STATUSES, type Status } from '../codes';
import { monthOf, type IsoDate } from '../dates';
import type { ProjectSettings } from '../project';
import { ratio } from '../ratio';
import { SUBCONTRACTOR_LAYOUT, barsOf, layoutsOf } from './buckets';
import {
  mergeBuckets,
  mergeSubcontractorBuckets,
  sumStates,
  sumTallies,
  type DigestBucket,
  type ProjectDigest,
  type SubcontractorBucket,
} from './digest';
import type { SummaryDigest } from './digest-build';
import { mergeDisplaySettings } from './display-settings';
import { progressOfMonths } from './progress';
import { distributionOf, statusByCategoryOf, statusByGroupOf } from './status-tables';
import { overdueAgesOf, rejectionOf, tilesOf } from './tally';
import type { KpiSummary, MonthlyProgress, SubcontractorKpis } from './types';

function breakdownsOf(parts: readonly SummaryDigest[], settings: ProjectSettings) {
  const layouts = layoutsOf(settings);
  const merged = (pick: (p: SummaryDigest) => readonly DigestBucket[]): DigestBucket[] => mergeBuckets(parts.map(pick));
  const [groups, categories] = [merged((p) => p.group), merged((p) => p.category)];
  return {
    byDiscipline: barsOf(merged((p) => p.discipline), layouts.discipline),
    byGroup: barsOf(groups, layouts.group),
    byCategory: barsOf(categories, layouts.category),
    bySubcontractor: barsOf(merged((p) => p.subcontractor), SUBCONTRACTOR_LAYOUT),
    byLocation2: barsOf(merged((p) => p.location2), layouts.location2),
    statusByGroup: statusByGroupOf(groups, settings),
    statusByCategory: statusByCategoryOf(categories, settings),
  };
}

/**
 * The KPI summary (docs/05 section 5) of selections counted apart (one per project, in project order): counts are summed
 * and rates recomputed from the sums. `settings` gives the labels and the order of the bars; `targets` the rejection
 * targets of the projects.
 */
export function kpiSummaryOf(
  parts: readonly SummaryDigest[],
  settings: ProjectSettings,
  targets: readonly number[],
  today: IsoDate,
): KpiSummary {
  const t = sumTallies(parts.map((p) => p.tally));
  const tiles = tilesOf(t);
  return {
    reportDate: today,
    tiles,
    overdueAges: overdueAgesOf(t),
    bases: { total: t.total, withConsultant: t.withConsultant, notSubmitted: t.categories.NOT_SUBMITTED },
    approvalRate: tiles.approved.rate,
    rejection: rejectionOf(t, targets),
    statusDistribution: distributionOf(t, settings),
    statusCounts: Object.fromEntries(STATUSES.map((s) => [s, t.statuses[s] ?? 0])) as Record<Status, number>,
    revisionStates: sumStates(parts.map((p) => p.states)),
    ...breakdownsOf(parts, settings),
    clearCopyReminders: t.clearCopyReminders,
  };
}

/** `computePortfolioKpis` of the projects these digests were built from (same options), in the same order. */
export function kpiSummaryOfDigests(projects: readonly ProjectDigest[], today: IsoDate): KpiSummary {
  const settings = mergeDisplaySettings(projects.map((p) => p.settings));
  const targets = projects.map((p) => p.settings.rejectionTarget);
  return kpiSummaryOf(projects.map((p) => p.digest), settings, targets, today);
}

/** Spellings, most frequent first; ties keep first-seen order (stable sort). */
export function aliasesOf(bucket: SubcontractorBucket | undefined): string[] {
  return [...(bucket?.spellings ?? [])].sort((a, b) => b[1] - a[1]).map(([spelling]) => spelling);
}

/** `summariseSubcontractors` of the latest rows these buckets were counted from: the Subcontractors table, largest first. */
export function subcontractorRowsOf(buckets: readonly SubcontractorBucket[]): SubcontractorKpis[] {
  const found = new Map(buckets.map((b) => [b.key, b] as const));
  return barsOf(buckets, SUBCONTRACTOR_LAYOUT).map((bar) => ({
    key: bar.key,
    name: found.get(bar.key)?.mergedName ?? aliasesOf(found.get(bar.key))[0] ?? bar.label,
    total: bar.total,
    approved: bar.approved.count,
    underReview: bar.underReview.count,
    reviseOrRejected: bar.reviseOrRejected.count,
    overdue: bar.overdue.count,
    approvalRate: ratio(bar.approved.count, bar.total),
  }));
}

/** `computeSubcontractorKpis` from digests. */
export function subcontractorKpisOfDigests(projects: readonly ProjectDigest[]): SubcontractorKpis[] {
  return subcontractorRowsOf(mergeSubcontractorBuckets(projects.map((p) => p.digest.subcontractor)));
}

/** `computeMonthlyProgress` from digests. */
export function monthlyProgressOfDigests(projects: readonly ProjectDigest[], today: IsoDate): MonthlyProgress {
  return progressOfMonths(projects.map((p) => p.digest.months), monthOf(today));
}
