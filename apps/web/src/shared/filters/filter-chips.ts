import type { FilterChip } from '@innovo/ui';
import { displayLabel } from '../kpi/display-label';
import { filterMessages as text } from './messages';
import { isMaterialOnly, type ReportFilterKey, type ReportFilters } from './report-filters';

/**
 * Filters that live behind "Filters (n)"; the rest (project, log, dates) stay in the main row. The log is a view switch
 * that always has a value (D40), never a removable chip.
 */
const PANEL_IDS = ['discipline', 'group', 'category', 'subcontractor', 'location2'] as const;
export const SHARED_CHIP_IDS = [...PANEL_IDS, 'from', 'to'] as const satisfies readonly ReportFilterKey[];
export type SharedChipId = (typeof SHARED_CHIP_IDS)[number];

const CHIP_LABELS: Record<SharedChipId, string> = {
  discipline: text.discipline,
  group: text.group,
  category: text.category,
  subcontractor: text.subcontractor,
  location2: text.location2,
  from: text.from,
  to: text.to,
};

const FIELD_OF: Record<SharedChipId, string> = {
  discipline: 'discipline',
  group: 'group',
  category: 'category',
  subcontractor: 'subcontractor',
  location2: 'location2',
  from: 'dateRange',
  to: 'dateRange',
};

function textOf(filters: ReportFilters, id: SharedChipId): string {
  const value = filters[id];
  if (value === undefined) return '';
  return Array.isArray(value) ? value.map(displayLabel).join(', ') : String(value);
}

/** Number of active filters behind the "Filters (n)" button. */
export function panelFilterCount(filters: ReportFilters, fields: readonly string[]): number {
  return PANEL_IDS.filter(
    (id) => fields.includes(id) && textOf(filters, id) !== '' && !(id === 'location2' && isMaterialOnly(filters)),
  ).length;
}

/** One removable chip per active filter of the bar (the project picks the scope and is not a chip). */
export function filterChips(filters: ReportFilters, fields: readonly string[]): FilterChip[] {
  return SHARED_CHIP_IDS.filter((id) => fields.includes(FIELD_OF[id]) && textOf(filters, id) !== '').map((id) => ({
    id,
    label: CHIP_LABELS[id],
    value: textOf(filters, id),
  }));
}
