import { LOCATION_NOT_SET, NO_SUBCONTRACTOR, STATUSES, UNKNOWN_CLASSIFICATION, type RevisionState, type Status } from '../codes';
import { monthOf, monthsEnding, type IsoDate, type IsoMonth } from '../dates';
import type { ProjectSettings } from '../project';
import { ratio } from '../ratio';
import { listKey } from '../rules/classification';
import {
  addMonthCounts,
  emptyStates,
  mergeBuckets,
  mergeSubcontractorBuckets,
  sumTallies,
  type DigestBucket,
  type MonthCounts,
  type ProjectDigest,
  type SubcontractorBucket,
} from './digest';
import { mergeDisplaySettings } from './display-settings';
import { PROGRESS_MONTHS } from './progress';
import { sharesOf } from './status-tables';
import { emptyTally, overdueAgesOf, rejectionOf, tilesOf, toBar } from './tally';
import type {
  BreakdownBar,
  KpiSummary,
  MonthlyProgress,
  MonthlyProgressPoint,
  StatusByCategoryRow,
  StatusByGroupRow,
  StatusTableRow,
  SubcontractorKpis,
} from './types';

type Order = (a: DigestBucket, b: DigestBucket) => number;

/** How the bars of one dimension are laid out: the Lists entries first, in their order, then what else the rows hold. */
interface Layout {
  readonly configured: readonly { readonly key: string; readonly label: string }[];
  readonly keepEmpty: boolean;
  readonly sortOthers: Order;
}

const byLabel: Order = (a, b) => a.label.localeCompare(b.label);
const byTotalThenLabel: Order = (a, b) => b.tally.total - a.tally.total || byLabel(a, b);
/** Placeholders ("?", "(none)", "(not set)") go last. */
const PLACEHOLDERS = [UNKNOWN_CLASSIFICATION, NO_SUBCONTRACTOR, LOCATION_NOT_SET].map((p) => p.toLowerCase());
const placeholder = (b: DigestBucket): number => Number(PLACEHOLDERS.includes(b.key));

/** The bars `breakdown` gives for the rows these buckets were counted from. */
function barsOf(buckets: readonly DigestBucket[], layout: Layout): BreakdownBar[] {
  const listed = new Map(layout.configured.map((c) => [c.key, c.label] as const));
  const found = new Map(buckets.map((b) => [b.key, b] as const));
  const configured: DigestBucket[] = [...listed].map(([key, label]) => ({ key, label, tally: found.get(key)?.tally ?? emptyTally() }));
  const others = buckets.filter((b) => !listed.has(b.key)).sort((a, b) => placeholder(a) - placeholder(b) || layout.sortOthers(a, b));
  return [...configured, ...others]
    .filter((b) => layout.keepEmpty || b.tally.total > 0)
    .map((b) => toBar(b.key, b.label, b.tally));
}

function uniqueBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(keyOf(item)) && Boolean(seen.add(keyOf(item))));
}

const SUBCONTRACTOR_LAYOUT: Layout = { configured: [], keepEmpty: false, sortOthers: byTotalThenLabel };

function layoutsOf(settings: ProjectSettings): Record<'discipline' | 'group' | 'category' | 'location2', Layout> {
  const groups = uniqueBy(settings.categories, (c) => listKey(c.group));
  return {
    discipline: {
      configured: settings.disciplines.map((d) => ({ key: listKey(d.code), label: d.code })),
      keepEmpty: true,
      sortOthers: byLabel,
    },
    group: { configured: groups.map((c) => ({ key: listKey(c.group), label: c.group })), keepEmpty: true, sortOthers: byLabel },
    category: {
      configured: settings.categories.map((c) => ({ key: listKey(c.name), label: c.name })),
      keepEmpty: false,
      sortOthers: byLabel,
    },
    location2: {
      configured: settings.locations.location2.map((l) => ({ key: listKey(l), label: l })),
      keepEmpty: false,
      sortOthers: byLabel,
    },
  };
}

/** The lines of a status table: those of the Lists sheet in its order (first spelling), then the others by name. */
function tableOf<T>(
  configured: readonly string[],
  buckets: readonly DigestBucket[],
  settings: ProjectSettings,
  build: (line: StatusTableRow, label: string) => T,
): T[] {
  const listed = new Map(configured.map((label) => [listKey(label), label] as const).reverse());
  const order = [...new Set(configured.map(listKey))].map((key) => ({ key, label: listed.get(key) ?? key }));
  const others = buckets
    .filter((b) => !listed.has(b.key))
    .map(({ key, label }) => ({ key, label }))
    .sort((a, b) => Number(a.label === UNKNOWN_CLASSIFICATION) - Number(b.label === UNKNOWN_CLASSIFICATION) || a.label.localeCompare(b.label));
  const found = new Map(buckets.map((b) => [b.key, b.tally] as const));
  const statuses = settings.statusCodes.map((s) => s.code);
  return [...order, ...others].map(({ key, label }) => {
    const tally = found.get(key) ?? emptyTally();
    const line = { total: tally.total, statuses: sharesOf(tally, settings, statuses), overdue: tally.overdue, approvalRate: ratio(tally.categories.APPROVED, tally.total) };
    return build(line, label);
  });
}

function sumStates(projects: readonly ProjectDigest[]): Record<RevisionState, number> {
  const states = emptyStates();
  for (const { digest } of projects) for (const s of Object.keys(states) as RevisionState[]) states[s] += digest.states[s];
  return states;
}

function breakdownsOf(projects: readonly ProjectDigest[], settings: ProjectSettings) {
  const layouts = layoutsOf(settings);
  const merged = (pick: (p: ProjectDigest) => readonly DigestBucket[]): DigestBucket[] => mergeBuckets(projects.map(pick));
  const [groups, categories] = [merged((p) => p.digest.group), merged((p) => p.digest.category)];
  return {
    byDiscipline: barsOf(merged((p) => p.digest.discipline), layouts.discipline),
    byGroup: barsOf(groups, layouts.group),
    byCategory: barsOf(categories, layouts.category),
    bySubcontractor: barsOf(merged((p) => p.digest.subcontractor), SUBCONTRACTOR_LAYOUT),
    byLocation2: barsOf(merged((p) => p.digest.location2), layouts.location2),
    statusByGroup: tableOf(settings.categories.map((c) => c.group), groups, settings, (line, group): StatusByGroupRow => ({
      group,
      groupCode: settings.categories.find((c) => listKey(c.group) === listKey(group))?.groupCode ?? null,
      ...line,
    })),
    statusByCategory: tableOf(settings.categories.map((c) => c.name), categories, settings, (line, category): StatusByCategoryRow => ({ category, ...line })),
  };
}

/** `computePortfolioKpis` of the projects these digests were built from (same options), in the same order. */
export function kpiSummaryOfDigests(projects: readonly ProjectDigest[], today: IsoDate): KpiSummary {
  const settings = mergeDisplaySettings(projects.map((p) => p.settings));
  const t = sumTallies(projects.map((p) => p.digest.tally));
  const tiles = tilesOf(t);
  return {
    reportDate: today,
    tiles,
    overdueAges: overdueAgesOf(t),
    bases: { total: t.total, withConsultant: t.withConsultant, notSubmitted: t.categories.NOT_SUBMITTED },
    approvalRate: tiles.approved.rate,
    rejection: rejectionOf(t, projects.map((p) => p.settings.rejectionTarget)),
    statusDistribution: sharesOf(t, settings, settings.statusCodes.filter((s) => s.inDistribution).map((s) => s.code)),
    statusCounts: Object.fromEntries(STATUSES.map((s) => [s, t.statuses[s] ?? 0])) as Record<Status, number>,
    revisionStates: sumStates(projects),
    ...breakdownsOf(projects, settings),
    clearCopyReminders: t.clearCopyReminders,
  };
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

/** `summariseProgress`: the 12 months ending in the report month, cumulative figures inside the window. */
export function progressOfMonths(lists: readonly MonthCounts[], reportMonth: IsoMonth): MonthlyProgress {
  const sum: Record<IsoMonth, [number, number]> = {};
  for (const months of lists) addMonthCounts(sum, months);
  let cumulativeSubmitted = 0;
  let cumulativeApproved = 0;
  const points = monthsEnding(reportMonth, PROGRESS_MONTHS).map((month): MonthlyProgressPoint => {
    const [submitted, approved] = sum[month] ?? [0, 0];
    cumulativeSubmitted += submitted;
    cumulativeApproved += approved;
    const cumulativeApprovalRate = ratio(cumulativeApproved, cumulativeSubmitted);
    return { month, submitted, approved, cumulativeSubmitted, cumulativeApproved, cumulativeApprovalRate };
  });
  return { reportMonth, months: points };
}

/** `computeMonthlyProgress` from digests. */
export function monthlyProgressOfDigests(projects: readonly ProjectDigest[], today: IsoDate): MonthlyProgress {
  return progressOfMonths(projects.map((p) => p.digest.months), monthOf(today));
}
