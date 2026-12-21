import { submittalQueryToParams, type Project, type SubmittalListQuery } from '@innovo/contracts';
import { filterChips, parseReportFilters, type ReportFilters } from '@/shared/filters';
import { registerChips } from './chips';

/** The shared filter fields of the register's bar. */
export const REGISTER_FIELDS = ['project', 'logType', 'discipline', 'group', 'category', 'subcontractor', 'location2', 'dateRange'] as const;

/** The shared filters of the query (the bar owns these keys); the rest belongs to the register. */
export function sharedFilters(query: SubmittalListQuery): ReportFilters {
  const { logType, discipline, group, category, subcontractor, location2, from, to } = query;
  // The contract's writer escapes a comma inside a value ("Doors, windows" is one category).
  return parseReportFilters(submittalQueryToParams({ logType, discipline, group, category, subcontractor, location2, from, to }));
}

/** The export takes every filter of the bar but the day range: its period is chosen as whole months (ADR-0031). */
const EXPORTED_FIELDS = REGISTER_FIELDS.filter((field) => field !== 'dateRange');

/** The register shows a Date submitted range, which the export does not apply. */
export const hasDayFilter = (query: SubmittalListQuery): boolean => query.from !== undefined || query.to !== undefined;

/**
 * The filters in view that the export applies, as "Label: value" (the chips of the bar, the search included). The log
 * is not one of them (the dialog names it on its own line), nor the day range.
 */
export function exportFilterTexts(query: SubmittalListQuery, projects: readonly Project[]): string[] {
  const chips = [...filterChips(sharedFilters(query), EXPORTED_FIELDS), ...registerChips(query, projects).chips];
  return chips.map((chip) => `${chip.label}: ${chip.value}`);
}
