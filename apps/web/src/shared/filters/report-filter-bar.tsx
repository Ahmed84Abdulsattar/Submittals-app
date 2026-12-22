'use client';

import { useId, useState, type ReactNode } from 'react';
import type { FilterOptions, LogType } from '@innovo/contracts';
import { FilterChips, FilterPanel, FilterRow, FilterToggle, Select, type FilterChip, type SelectOption } from '@innovo/ui';
import { CONTROL_ROW_BOX } from './control-row';
import { DateRange, DateRangeButton } from './date-range-filter';
import { FilterOptionsNotice } from './filter-options-notice';
import { LogSwitch } from './log-switch';
import { ProjectSelect, type ProjectSelectProps } from './project-select';
import { displayLabel } from '../kpi/display-label';
import { useCompactFilters, useTightFilters } from './use-compact';
import { useStuck } from './use-stuck';
import { filterMessages as text } from './messages';
import { SHARED_CHIP_IDS, filterChips, panelFilterCount, type SharedChipId } from './filter-chips';
import { isMaterialOnly, type ReportFilterPatch, type ReportFilters } from './report-filters';

export type FilterField =
  | 'project'
  | 'logType'
  | 'discipline'
  | 'group'
  | 'category'
  | 'subcontractor'
  | 'location2'
  | 'dateRange';

const ALL_FIELDS: readonly FilterField[] = [
  'project',
  'logType',
  'discipline',
  'group',
  'category',
  'subcontractor',
  'location2',
  'dateRange',
];

/**
 * The project picker of a page outside the scope bar (a subcontractor's page). The dashboards and report pages leave
 * `project` and `logType` out of `fields`: the scope bar holds them (ADR-0026).
 */
export type ProjectPicker = ProjectSelectProps;

export interface ReportFilterBarProps {
  filters: ReportFilters;
  options: FilterOptions | undefined;
  /** The lists are on their way (`useFilterOptions().isLoading`): the selects show a loading state. */
  optionsLoading?: boolean;
  onChange: (patch: ReportFilterPatch) => void;
  onClear: () => void;
  project?: ProjectPicker;
  /** Which controls to show (default all); the project picker also needs `project`. */
  fields?: readonly FilterField[];
  /** Label of the date range when it is not the submission date (Lessons). */
  dateLabel?: string;
  /** Screen-specific controls inside the "Filters (n)" panel (e.g. the register's status and toggles). */
  children?: ReactNode;
  /** Screen-specific controls that stay visible at the end of the row, before "Filters" (e.g. the Key pill). */
  primaryExtra?: ReactNode;
  /**
   * The page search (`SearchField`): after the dates, taking the free width (flex 1). It shares one end group with
   * "Filters" and the actions, so they wrap to the next line together, never "Filters" alone (D53).
   */
  search?: ReactNode;
  /** Log control width: `content` (default) sizes each segment to its label, so the row stays one line on a laptop. */
  logFit?: 'equal' | 'content';
  /** The logs the Log switch offers (default all three): one project's logs, from `useProjectLogTypes`. */
  logTypes?: readonly LogType[];
  /** Actions after "Filters" at the row end (e.g. the register's Export). */
  actions?: ReactNode;
  /** Screen-specific active filters: how many sit in the panel, and their chips (removed through `onRemoveExtra`). */
  extraCount?: number;
  extraChips?: readonly FilterChip[];
  onRemoveExtra?: (id: string) => void;
}

/** An empty filter says why it is off: still loading, or the log has no such value (e.g. no locations). */
export const noValues = (values: readonly string[] | undefined): string => (values === undefined ? text.loadingValues : text.noValues);

const UNASSIGNED = '?';

/** The values as choices; rows without a known value ("?" in the API) are "Unassigned", as in the charts, and last. */
export const valueOptions = (values: readonly string[] | undefined): SelectOption[] =>
  [...(values ?? [])]
    .sort((a, b) => Number(a === UNASSIGNED) - Number(b === UNASSIGNED))
    .map((value) => ({ value, label: displayLabel(value) }));

function listSelect(
  key: 'discipline' | 'group' | 'category' | 'subcontractor' | 'location2',
  label: string,
  all: string,
  values: readonly string[] | undefined,
  { filters, onChange, optionsLoading }: Pick<ReportFilterBarProps, 'filters' | 'onChange' | 'optionsLoading'>,
) {
  return (
    <Select
      label={label}
      placeholder={all}
      loading={optionsLoading}
      options={valueOptions(values)}
      value={filters[key]?.[0] ?? ''}
      emptyText={noValues(values)}
      onValueChange={(v) => onChange({ [key]: v === '' ? undefined : [v] })}
    />
  );
}

/** The dimension filters, each shown only when its field is asked for (Location 2 never for a Material-only view). */
function DimensionSelects(props: ReportFilterBarProps) {
  const { filters, options, fields = ALL_FIELDS } = props;
  const show = (field: FilterField) => fields.includes(field);
  return (
    <>
      {show('discipline') && listSelect('discipline', text.discipline, text.allDisciplines, options?.disciplines, props)}
      {show('group') && listSelect('group', text.group, text.allGroups, options?.groups, props)}
      {show('category') && listSelect('category', text.category, text.allCategories, options?.categories, props)}
      {show('subcontractor') &&
        listSelect('subcontractor', text.subcontractor, text.allSubcontractors, options?.subcontractors, props)}
      {show('location2') &&
        !isMaterialOnly(filters) &&
        listSelect('location2', text.location2, text.allLocations, options?.location2, props)}
    </>
  );
}

function BarProjectSelect({ project, fields = ALL_FIELDS }: ReportFilterBarProps) {
  if (!project || !fields.includes('project')) return null;
  return <ProjectSelect {...project} />;
}

interface RowControlsProps extends ReportFilterBarProps {
  compact: boolean;
  /** The date range sits in the panel (phones, and laptop rows that also hold the search). */
  datesInPanel: boolean;
}

/**
 * Log and date range in the row. On desktop both (the dates as one popover button, so the row stays one line). On
 * phones only the Log, full width with compact labels: the log decides what every figure on the page is of (D40), so it
 * must be seen and switched without opening anything; the two date inputs go to the panel. The screen's own
 * `primaryExtra` is never here.
 */
function RowControls({ compact, datesInPanel, ...props }: RowControlsProps) {
  const show = (field: FilterField) => (props.fields ?? ALL_FIELDS).includes(field);
  return (
    <>
      {show('logType') && (
        <LogSwitch
          value={props.filters.logType}
          options={props.logTypes}
          fit={props.logFit}
          compact={compact}
          onChange={(logType) => props.onChange({ logType })}
        />
      )}
      {!datesInPanel && show('dateRange') && (
        <DateRangeButton filters={props.filters} onChange={props.onChange} label={props.dateLabel} />
      )}
    </>
  );
}

/** How many active filters sit behind "Filters (n)": on phones every chip, else the panel's (with the dates if there). */
function panelCount(props: ReportFilterBarProps, compact: boolean, datesInPanel: boolean, chips: number): number {
  if (compact) return chips;
  const { filters, fields = ALL_FIELDS } = props;
  const dates = datesInPanel && fields.includes('dateRange') && (filters.from !== undefined || filters.to !== undefined);
  return panelFilterCount(filters, fields) + (props.extraCount ?? 0) + (dates ? 1 : 0);
}

/** The date range as two full inputs at the top of the panel. */
function PanelDates(props: ReportFilterBarProps) {
  if (!(props.fields ?? ALL_FIELDS).includes('dateRange')) return null;
  return <DateRange filters={props.filters} onChange={props.onChange} label={props.dateLabel} />;
}

interface RowEndProps extends ReportFilterBarProps {
  count: number;
  open: boolean;
  onToggle: () => void;
  panelId: string;
}

/** The row end: the page search, the screen's extras (Key), "Filters (n)", then the screen's actions (Export). */
function RowEnd({ search, primaryExtra, actions, count, open, onToggle, panelId }: RowEndProps) {
  return (
    <>
      {search}
      {primaryExtra}
      <FilterToggle count={count} open={open} onToggle={onToggle} panelId={panelId} label={text.filtersLabel} />
      {actions}
    </>
  );
}

/**
 * Filters shared by the dashboards, the subcontractors table and the register (docs/design/v2-direction.md 4.4, 14.3):
 * one row of the date range, the page search (flex 1), "Filters (n)" and the page actions; discipline,
 * group, category, subcontractor and Location 2 (plus the screen's own, as `children`) sit behind "Filters (n)"; every active filter is a removable chip. It only edits the
 * filter values; the API applies them. The panel starts open when a link arrives with panel filters already set.
 */
export function ReportFilterBar(props: ReportFilterBarProps) {
  const { filters, onChange, onClear, fields = ALL_FIELDS, children } = props;
  const compact = useCompactFilters();
  const datesInPanel = useTightFilters() && props.search !== undefined ? true : compact;
  const chips = [...filterChips(filters, fields), ...(props.extraChips ?? [])];
  const count = panelCount(props, compact, datesInPanel, chips.length);
  const [open, setOpen] = useState(count > 0);
  const remove = (id: string) => (isSharedChip(id) ? onChange({ [id]: undefined }) : props.onRemoveExtra?.(id));
  const panelId = useId();
  const { bar, stuck } = useStuck<HTMLDivElement>();
  return (
    <div
      ref={bar}
      role="group"
      aria-label={text.label}
      // Sticky from 1024 px only: on a phone a stuck row under the top bar would take a third of the screen. On a page
      // with the scope bar (the shell marks the column `data-scoped`) only that bar sticks: two stuck bars over a
      // table's stuck header took a quarter of a laptop screen.
      className={`z-20 lg:sticky lg:top-0 lg:in-data-scoped:static ${CONTROL_ROW_BOX} transition-colors ${stuck ? 'glass-sticky' : 'bg-transparent'}`}
    >
      <FilterRow
        trailingAt={props.search ? 'grow' : 'after'}
        trailing={<RowEnd {...props} count={count} open={open} onToggle={() => setOpen(!open)} panelId={panelId} />}
      >
        <BarProjectSelect {...props} />
        <RowControls {...props} compact={compact} datesInPanel={datesInPanel} />
      </FilterRow>
      <FilterPanel id={panelId} open={open}>
        {datesInPanel && <PanelDates {...props} />}
        <DimensionSelects {...props} />
        {children}
      </FilterPanel>
      <FilterChips chips={chips} onRemove={remove} onClearAll={onClear} clearAllLabel={text.clear} />
      <FilterOptionsNotice />
    </div>
  );
}

function isSharedChip(id: string): id is SharedChipId {
  return SHARED_CHIP_IDS.includes(id as SharedChipId);
}
