import { UNKNOWN_CLASSIFICATION, type Status } from '../codes';
import type { ProjectSettings } from '../project';
import { ratio } from '../ratio';
import { listKey } from '../rules/classification';
import type { DigestBucket } from './digest';
import { emptyTally, type Tally } from './tally';
import type { StatusByCategoryRow, StatusByGroupRow, StatusDistributionShare, StatusShare, StatusTableRow } from './types';

/** Count and share of each status over a tally's total. */
export function sharesOf(t: Tally, settings: ProjectSettings, statuses: readonly Status[]): StatusShare[] {
  return statuses.map((status) => {
    const count = t.statuses[status] ?? 0;
    const description = settings.statusCodes.find((s) => s.code === status)?.description ?? status;
    return { status, description, count, rate: ratio(count, t.total) };
  });
}

/** The status distribution (the statuses the project shows in it), each with the KPI bucket the project puts it in. */
export function distributionOf(t: Tally, settings: ProjectSettings): StatusDistributionShare[] {
  return settings.statusCodes
    .filter((s) => s.inDistribution)
    .map(({ code, description, category }) => {
      const count = t.statuses[code] ?? 0;
      return { status: code, description, count, rate: ratio(count, t.total), category };
    });
}

interface Line {
  readonly key: string;
  readonly label: string;
}

/** The lines of one table: those of the Lists sheet in its order (first spelling), then the others by name ("?" last). */
function linesOf(configured: readonly string[], buckets: readonly DigestBucket[]): Line[] {
  const listed = new Map(configured.map((label) => [listKey(label), label] as const).reverse());
  const order = [...new Set(configured.map(listKey))].map((key) => ({ key, label: listed.get(key) ?? key }));
  const unknownLast = (a: Line, b: Line): number =>
    Number(a.label === UNKNOWN_CLASSIFICATION) - Number(b.label === UNKNOWN_CLASSIFICATION) || a.label.localeCompare(b.label);
  const others = buckets.filter((b) => !listed.has(b.key)).map(({ key, label }) => ({ key, label }));
  return [...order, ...others.sort(unknownLast)];
}

/** One table of the template's Dashboard from the counted rows by line (`classifiedBuckets`). */
function tableOf<T>(
  configured: readonly string[],
  buckets: readonly DigestBucket[],
  settings: ProjectSettings,
  build: (line: StatusTableRow, label: string) => T,
): T[] {
  const found = new Map(buckets.map((b) => [b.key, b.tally] as const));
  const statuses = settings.statusCodes.map((s) => s.code);
  return linesOf(configured, buckets).map(({ key, label }) => {
    const tally = found.get(key) ?? emptyTally();
    const approvalRate = ratio(tally.categories.APPROVED, tally.total);
    return build({ total: tally.total, statuses: sharesOf(tally, settings, statuses), overdue: tally.overdue, approvalRate }, label);
  });
}

/** The template's table "Status by group" (docs/05 section 5), from the counted rows by group. */
export const statusByGroupOf = (groups: readonly DigestBucket[], settings: ProjectSettings): StatusByGroupRow[] =>
  tableOf(settings.categories.map((c) => c.group), groups, settings, (line, group) => ({
    group,
    groupCode: settings.categories.find((c) => listKey(c.group) === listKey(group))?.groupCode ?? null,
    ...line,
  }));

/** The template's table "Status by category" (Shop Drawing dashboard), from the counted rows by category. */
export const statusByCategoryOf = (categories: readonly DigestBucket[], settings: ProjectSettings): StatusByCategoryRow[] =>
  tableOf(settings.categories.map((c) => c.name), categories, settings, (line, category) => ({ category, ...line }));
