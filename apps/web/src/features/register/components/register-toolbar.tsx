import type { Project, SubmittalListQuery } from '@innovo/contracts';
import { CheckboxGroup, Select, type SelectOption } from '@innovo/ui';
import { registerChips, removeRegisterChip } from '../lib/chips';
import {
  ReportFilterBar,
  SearchField,
  isMaterialOnly,
  noValues,
  valueOptions,
  useFilterOptions,
  type FilterField,
  type FilterOptionsState,
} from '@/shared/filters';
import type { RegisterScope } from '../hooks/use-register-scope';
import { ALL_REVISIONS, type FilterPatch, activeToggles, pick, revisionFilter, revisionSelectValue, single, togglePatch } from '../lib/filters';
import { REGISTER_FIELDS, sharedFilters } from '../lib/export-summary';
import { statusOptions } from '../lib/labels';
import { NO_FILTERS } from '../lib/url-state';
import { registerMessages } from '../messages';
import { RegisterExport } from './export/register-export';

const labels = registerMessages.toolbar;

interface RegisterToolbarProps {
  query: SubmittalListQuery;
  scope: RegisterScope;
  /** The projects in view: their status lists name the Status options. */
  projects: ReadonlyMap<string, Project>;
  onFilters: (patch: FilterPatch) => void;
}

/** The bar's shared filters: the project and the log are chosen in the scope bar (ADR-0026). */
const FIELDS: readonly FilterField[] = REGISTER_FIELDS.filter((field) => field !== 'project' && field !== 'logType');

const revisionOptions: readonly SelectOption[] = [
  { value: 'S', label: labels.revisionSuperseded },
  { value: 'X', label: labels.revisionTerminated },
  { value: ALL_REVISIONS, label: labels.revisionAll },
];

const toggleOptions = [
  { value: 'overdue', label: labels.overdue },
  { value: 'lateVsPlan', label: labels.lateVsPlan },
  { value: 'rejectedTwice', label: labels.rejectedTwice },
  { value: 'includeRetired', label: labels.includeRetired },
  { value: 'includeRemoved', label: labels.includeRemoved },
];

function LocationSelect(props: {
  name: 'location1' | 'location3';
  label: string;
  values: readonly string[] | undefined;
  loading: boolean;
  query: SubmittalListQuery;
  onFilters: (patch: FilterPatch) => void;
}) {
  const { name, label, values, loading, query, onFilters } = props;
  return (
    <Select
      label={label}
      placeholder={labels.allLocations}
      loading={loading}
      options={valueOptions(values)}
      value={single(query[name])}
      emptyText={noValues(values)}
      onValueChange={(v) => onFilters({ [name]: pick(v) })}
    />
  );
}

/** The filters only the register has: search, status, revision state and the show toggles. */
function RegisterOnlyFilters({ query, projects, onFilters, options }: RegisterToolbarProps & { options: FilterOptionsState }) {
  const shopDrawings = !isMaterialOnly(query);
  return (
    <>
      <Select
        label={labels.status}
        placeholder={labels.allStatuses}
        options={statusOptions([...projects.values()])}
        value={single(query.status)}
        onValueChange={(v) => onFilters({ status: pick(v) })}
      />
      <Select
        label={labels.revisionState}
        placeholder={labels.revisionLatest}
        options={revisionOptions}
        value={revisionSelectValue(query.revisionState)}
        onValueChange={(v) => onFilters({ revisionState: revisionFilter(v) })}
      />
      {shopDrawings && (
        <>
          <LocationSelect name="location1" label={labels.location1} values={options.data?.location1} loading={options.isLoading} query={query} onFilters={onFilters} />
          <LocationSelect name="location3" label={labels.location3} values={options.data?.location3} loading={options.isLoading} query={query} onFilters={onFilters} />
        </>
      )}
      <div className="sm:col-span-2 lg:col-span-3">
        <CheckboxGroup
          legend={labels.show}
          columns={3}
          options={toggleOptions}
          value={activeToggles(query)}
          onChange={(next) => onFilters(togglePatch(next))}
        />
      </div>
    </>
  );
}

/**
 * One row (docs/design/v2-direction.md 14.3): Date submitted, the search (flex 1, `/` focuses it), Filters and Export;
 * the other filters sit behind "Filters (n)" with removable chips. The project (All projects by default, D49) and the
 * log are in the scope bar; with All projects the filter lists merge the values of every project.
 */
export function RegisterToolbar(props: RegisterToolbarProps) {
  const { query, scope, onFilters } = props;
  const options = useFilterOptions(scope.projectIds, query.logType);
  const extra = registerChips(query, [...props.projects.values()]);
  return (
    <div className="flex w-full flex-col gap-3" role="search" aria-label={labels.label}>
      <ReportFilterBar
        filters={sharedFilters(query)}
        options={options.data}
        optionsLoading={options.isLoading}
        onChange={onFilters}
        onClear={() => onFilters(NO_FILTERS)}
        fields={FIELDS}
        search={
          <SearchField
            value={query.q ?? ''}
            onSearch={(q) => onFilters({ q })}
            label={labels.search}
            placeholder={labels.searchPlaceholder}
          />
        }
        actions={<RegisterExport scope={scope} query={query} projects={[...props.projects.values()]} />}
        extraChips={extra.chips}
        extraCount={extra.panelCount}
        onRemoveExtra={(id) => onFilters(removeRegisterChip(id))}
      >
        <RegisterOnlyFilters {...props} options={options} />
      </ReportFilterBar>
    </div>
  );
}
