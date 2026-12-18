import { submittalQueryToParams, type FilterOptions, type Project, type SubmittalListQuery } from '@innovo/contracts';
import { CheckboxGroup, Select, type SelectOption } from '@innovo/ui';
import { registerChips, removeRegisterChip } from '../lib/chips';
import {
  ReportFilterBar,
  SearchField,
  filterMessages,
  isMaterialOnly,
  noValues,
  valueOptions,
  parseReportFilters,
  useFilterOptions,
  useProjectLogTypes,
  useProjectOptions,
  type ProjectPicker,
  type ReportFilters,
} from '@/shared/filters';
import type { RegisterScope } from '../hooks/use-register-scope';
import { ALL_REVISIONS, type FilterPatch, activeToggles, pick, revisionFilter, revisionSelectValue, single, togglePatch } from '../lib/filters';
import { statusOptions } from '../lib/labels';
import { NO_FILTERS } from '../lib/url-state';
import { registerMessages } from '../messages';
import { RegisterExport } from './register-header-tools';

const labels = registerMessages.toolbar;

interface RegisterToolbarProps {
  query: SubmittalListQuery;
  scope: RegisterScope;
  /** The projects in view: their status lists name the Status options. */
  projects: ReadonlyMap<string, Project>;
  onFilters: (patch: FilterPatch) => void;
  /** A project id, or "" for All projects. */
  onProject: (projectId: string) => void;
}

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
  query: SubmittalListQuery;
  onFilters: (patch: FilterPatch) => void;
}) {
  const { name, label, values, query, onFilters } = props;
  return (
    <Select
      label={label}
      placeholder={labels.allLocations}
      options={valueOptions(values)}
      value={single(query[name])}
      emptyText={noValues(values)}
      onValueChange={(v) => onFilters({ [name]: pick(v) })}
    />
  );
}

/** The filters only the register has: search, status, revision state and the show toggles. */
function RegisterOnlyFilters({ query, projects, onFilters, options }: RegisterToolbarProps & { options: FilterOptions | undefined }) {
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
          <LocationSelect name="location1" label={labels.location1} values={options?.location1} query={query} onFilters={onFilters} />
          <LocationSelect name="location3" label={labels.location3} values={options?.location3} query={query} onFilters={onFilters} />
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

/** The shared filters of the query (the bar owns these keys); the rest belongs to the register. */
function sharedFilters(query: SubmittalListQuery): ReportFilters {
  const { logType, discipline, group, category, subcontractor, location2, from, to } = query;
  // The contract's writer escapes a comma inside a value ("Doors, windows" is one category).
  return parseReportFilters(submittalQueryToParams({ logType, discipline, group, category, subcontractor, location2, from, to }));
}

/** The Project select: "All projects" (value "") first and the default, then every project the caller can see. */
function useProjectPicker(scope: RegisterScope, onProject: (projectId: string) => void): ProjectPicker {
  const list = useProjectOptions(false);
  return {
    value: scope.projectId ?? '',
    options: list.options,
    allLabel: filterMessages.allProjects,
    isLoading: list.isLoading,
    onChange: onProject,
  };
}

/**
 * One row (docs/design/v2-direction.md 14.3): Project ("All projects" first, the default, D49), Log, Date submitted, the
 * search (flex 1, `/` focuses it), Filters and Export; the other filters sit behind "Filters (n)" with removable chips.
 * With All projects every log is offered and the filter lists merge the values of every project.
 */
export function RegisterToolbar(props: RegisterToolbarProps) {
  const { query, scope, onFilters } = props;
  const picker = useProjectPicker(scope, props.onProject);
  const options = useFilterOptions(scope.projectIds, query.logType);
  const logTypes = useProjectLogTypes(scope.projectId, query.logType, (logType) => onFilters({ logType }));
  const extra = registerChips(query, [...props.projects.values()]);
  return (
    <div className="flex w-full flex-col gap-3" role="search" aria-label={labels.label}>
      <ReportFilterBar
        filters={sharedFilters(query)}
        options={options}
        onChange={onFilters}
        onClear={() => onFilters(NO_FILTERS)}
        project={picker}
        logFit="content"
        logTypes={logTypes}
        fields={['project', 'logType', 'discipline', 'group', 'category', 'subcontractor', 'location2', 'dateRange']}
        search={
          <SearchField
            value={query.q ?? ''}
            onSearch={(q) => onFilters({ q })}
            label={labels.search}
            placeholder={labels.searchPlaceholder}
          />
        }
        actions={<RegisterExport project={scope.project} allProjects={scope.projectId === null} query={query} />}
        extraChips={extra.chips}
        extraCount={extra.panelCount}
        onRemoveExtra={(id) => onFilters(removeRegisterChip(id))}
      >
        <RegisterOnlyFilters {...props} options={options} />
      </ReportFilterBar>
    </div>
  );
}
