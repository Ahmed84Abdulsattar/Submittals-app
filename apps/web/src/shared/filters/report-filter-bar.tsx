'use client';

import { useId, useState, type ReactNode } from 'react';
import { LOG_TYPES, type FilterOptions, type LogType } from '@innovo/contracts';
import { FilterChips, FilterPanel, FilterRow, FilterToggle, SegmentedControl, Select, type FilterChip, type SelectOption } from '@innovo/ui';
import { DateRange, DateRangeButton } from './date-range-filter';
import { ProjectSelect, type ProjectSelectProps } from './project-select';
import { useCompactFilters } from './use-compact';
import { useStuck } from './use-stuck';
import { filterMessages as text, logTypeLabel } from './messages';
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

/** The project picker; the screen decides what choosing a project does (filter, `?project=`, or a route). */
export type ProjectPicker = ProjectSelectProps;

export interface ReportFilterBarProps {
  filters: ReportFilters;
  options: FilterOptions | undefined;
  onChange: (patch: ReportFilterPatch) => void;
  onClear: () => void;
  project?: ProjectPicker;
  /** Which controls to show (default all); the project picker also needs `project`. */
  fields?: readonly FilterField[];
  /** Screen-specific controls inside the "Filters (n)" panel (e.g. the register's status and toggles). */
  children?: ReactNode;
  /** Screen-specific controls that stay visible at the end of the row, before "Filters" (e.g. the Key pill). */
  primaryExtra?: ReactNode;
  /**
   * The page search (`SearchField`): after the dates, taking the free width (flex 1). It shares one end group with
   * "Filters" and the actions, so they wrap to the next line together, never "Filters" alone (D53).
   */
  search?: ReactNode;
  /** Log control width: `content` sizes each segment to its label (tight toolbars: the Register at 1440). Default equal. */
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

const toOptions = (values: readonly string[] | undefined): SelectOption[] =>
  (values ?? []).map((value) => ({ value, label: value }));

function listSelect(
  key: 'discipline' | 'group' | 'category' | 'subcontractor' | 'location2',
  label: string,
  all: string,
  values: readonly string[] | undefined,
  { filters, onChange }: Pick<ReportFilterBarProps, 'filters' | 'onChange'>,
) {
  return (
    <Select
      label={label}
      placeholder={all}
      options={toOptions(values)}
      value={filters[key]?.[0] ?? ''}
      onChange={(e) => onChange({ [key]: e.target.value === '' ? undefined : [e.target.value] })}
    />
  );
}


type LogTypeSelectProps = Pick<ReportFilterBarProps, 'filters' | 'onChange' | 'logFit' | 'logTypes'> & { inPanel: boolean };

/**
 * Shop Drawings / Materials / As Built: one log at a time, Shop Drawings by default, no combined view (D40). In the phone
 * panel it spans the panel with compact labels, so all three fit at 360 px (D45).
 */
function LogTypeSelect(props: LogTypeSelectProps) {
  const { filters, onChange, logFit, logTypes = LOG_TYPES, inPanel } = props;
  if (logTypes.length === 1 && logTypes[0]) return <SingleLog logType={logTypes[0]} />;
  return (
    <SegmentedControl
      label={text.logType}
      showLabel
      fit={inPanel ? 'content' : logFit}
      fullWidth={inPanel}
      density={inPanel ? 'compact' : 'default'}
      options={logTypes.map((value) => ({ value, label: logTypeLabel(value) }))}
      value={filters.logType}
      onValueChange={(value) => {
        const logType = LOG_TYPES.find((t) => t === value);
        if (logType) onChange({ logType });
      }}
    />
  );
}

/**
 * D53: a project with one log has nothing to switch: the log is stated as static text on the same 20 px label line and
 * 44 px control line as its neighbours, never a lone segment that looks like a stray button.
 */
function SingleLog({ logType }: { logType: LogType }) {
  return (
    <div role="group" aria-label={text.logType} className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden="true" className="flex h-5 items-center text-caption font-medium leading-5 text-fg">
        {text.logType}
      </span>
      <span data-single-log="" className="flex min-h-11 items-center whitespace-nowrap px-1 text-base font-medium text-fg">
        {logTypeLabel(logType)}
      </span>
    </div>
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

/**
 * Log and date range: in the row on desktop (the dates as one popover button, so the row stays one line), in the
 * panel on phones (the two date inputs in full). The screen's own `primaryExtra` is never here.
 */
function RowControls({ inPanel, ...props }: ReportFilterBarProps & { inPanel: boolean }) {
  const show = (field: FilterField) => (props.fields ?? ALL_FIELDS).includes(field);
  const Dates = inPanel ? DateRange : DateRangeButton;
  return (
    <>
      {show('logType') && <LogTypeSelect {...props} inPanel={inPanel} />}
      {show('dateRange') && <Dates filters={props.filters} onChange={props.onChange} />}
    </>
  );
}

interface RowEndProps extends ReportFilterBarProps {
  count: number;
  open: boolean;
  onToggle: () => void;
  panelId: string;
}

/** The row end: the screen's extras (Key), "Filters (n)", then the screen's actions (Export). */
function RowEnd({ primaryExtra, actions, count, open, onToggle, panelId }: RowEndProps) {
  return (
    <>
      {primaryExtra}
      <FilterToggle count={count} open={open} onToggle={onToggle} panelId={panelId} label={text.filtersLabel} />
      {actions}
    </>
  );
}

/**
 * Filters shared by the dashboards, the subcontractors table and the register (docs/design/v2-direction.md 4.4, 14.3):
 * one row of Project, Log, the date range, the page search (flex 1), "Filters (n)" and the page actions; discipline,
 * group, category, subcontractor and Location 2 (plus the screen's own, as `children`) sit behind "Filters (n)"; every active filter is a removable chip. It only edits the
 * filter values; the API applies them. The panel starts open when a link arrives with panel filters already set.
 */
export function ReportFilterBar(props: ReportFilterBarProps) {
  const { filters, onChange, onClear, fields = ALL_FIELDS, children } = props;
  const compact = useCompactFilters();
  const chips = [...filterChips(filters, fields), ...(props.extraChips ?? [])];
  const count = compact ? chips.length : panelFilterCount(filters, fields) + (props.extraCount ?? 0);
  const [open, setOpen] = useState(count > 0);
  const remove = (id: string) =>
    isSharedChip(id) ? onChange({ [id]: undefined }) : props.onRemoveExtra?.(id);
  const panelId = useId();
  const { sentinel, stuck } = useStuck<HTMLDivElement>();
  return (
    <>
    <div ref={sentinel} aria-hidden="true" className="h-px" />
    <div
      role="group"
      aria-label={text.label}
      className={`sticky top-0 z-20 mt-4 min-h-14 rounded-2xl px-3 py-2 transition-colors ${stuck ? 'glass-sticky' : 'bg-transparent'}`}
    >
      <FilterRow
        trailingAt={props.search ? 'grow' : 'after'}
        trailing={
          <>
            {props.search}
            <RowEnd {...props} count={count} open={open} onToggle={() => setOpen(!open)} panelId={panelId} />
          </>
        }
      >
        <BarProjectSelect {...props} />
        {!compact && <RowControls {...props} inPanel={false} />}
      </FilterRow>
      <FilterPanel id={panelId} open={open}>
        {compact && <RowControls {...props} inPanel />}
        <DimensionSelects {...props} />
        {children}
      </FilterPanel>
      <FilterChips chips={chips} onRemove={remove} onClearAll={onClear} clearAllLabel={text.clear} />
    </div>
    </>
  );
}

function isSharedChip(id: string): id is SharedChipId {
  return SHARED_CHIP_IDS.includes(id as SharedChipId);
}
