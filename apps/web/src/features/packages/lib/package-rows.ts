import type { PackageCounts, PackageKpis } from '@innovo/contracts';
import { listParam, type LogType, type PackageBreakdown } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';
import { PROJECT_PARAM, buildReportParams } from '@/shared/filters';

/** Key of the rows without a Location 1 (packages/domain `LOCATION_NOT_SET`); the register filters on it too. */
export const NOT_SET_KEY = '(not set)';

/** A table row: a package, or the whole log (always the last row). Every figure is the API's. */
export type PackageRow =
  | { readonly kind: 'package'; readonly item: PackageKpis }
  | { readonly kind: 'all'; readonly item: PackageCounts };

export const rowIdOf = (row: PackageRow): string => (row.kind === 'all' ? 'all' : `package:${row.item.key}`);

const FIGURES = ['total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'lateVsPlan', 'approvalRate'] as const;

/** A rate with no base (null) sorts below every real rate. */
function sortValue(item: PackageKpis, columnId: string): string | number {
  const figure = FIGURES.find((f) => f === columnId);
  return figure === undefined ? item.name.toLowerCase() : (item[figure] ?? -1);
}

/** Sorting only reorders the packages the API returned; without a sort they keep its order (the project's Lists). */
function sorted(packages: readonly PackageKpis[], sort: SortState | null): PackageKpis[] {
  if (sort === null) return [...packages];
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...packages].sort((a, b) => {
    const x = sortValue(a, sort.columnId);
    const y = sortValue(b, sort.columnId);
    return x === y ? a.name.localeCompare(b.name) : (x < y ? -1 : 1) * factor;
  });
}

/** The packages in the chosen order, then the whole log. */
export function packageRows(data: PackageBreakdown, sort: SortState | null): PackageRow[] {
  return [
    ...sorted(data.packages, sort).map((item) => ({ kind: 'package' as const, item })),
    { kind: 'all', item: data.totals },
  ];
}

/** The register on this project and log, narrowed to one package when given. */
export function registerHref(projectId: string, logType: LogType, item?: PackageKpis): string {
  const params = buildReportParams(new URLSearchParams({ [PROJECT_PARAM]: projectId }), { logType });
  if (item !== undefined) params.set('location1', listParam([item.key === NOT_SET_KEY ? NOT_SET_KEY : item.name]));
  return `/submittals?${params.toString()}`;
}

/** Where a row opens: the register on its submittals. */
export function rowHrefOf(row: PackageRow, { projectId, logType }: PackageBreakdown): string {
  return registerHref(projectId, logType, row.kind === 'all' ? undefined : row.item);
}
