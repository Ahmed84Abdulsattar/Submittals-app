'use client';

import { ISSUE_STATUSES, ISSUE_STATUS_LABELS } from '@innovo/contracts';
import { FilterRow, Select } from '@innovo/ui';
import { ProjectSelect, SearchField, filterMessages, type ProjectOptions } from '@/shared/filters';
import type { IssueList } from '../hooks/use-issue-list';
import { issuesMessages as m } from '../messages';

const STATUS_OPTIONS = ISSUE_STATUSES.map((value) => ({ value, label: ISSUE_STATUS_LABELS[value] }));

interface IssuesToolbarProps {
  /** The sheet, in the name of the search. */
  label: string;
  state: IssueList;
  projects: ProjectOptions;
}

/**
 * The shared control row geometry (`FilterRow`): the Project picker every page has, the inline search that takes the free
 * width (`/` focuses it, debounced) and the status filter (Open / Closed / Reopened, D57). New issue is the page header's
 * action.
 */
export function IssuesToolbar({ label, state, projects }: IssuesToolbarProps) {
  return (
    <div className="w-full">
      <FilterRow>
        <ProjectSelect
          value={state.projectId}
          options={projects.options}
          allLabel={filterMessages.allProjects}
          isLoading={projects.isLoading}
          onChange={state.filterProject}
        />
        <SearchField
          label={m.table.searchLabel(label.toLowerCase())}
          placeholder={m.table.searchPlaceholder}
          value={state.q}
          onSearch={state.search}
        />
        <Select
          label={m.table.statusFilter}
          placeholder={m.table.allStatuses}
          options={STATUS_OPTIONS}
          value={state.status ?? ''}
          onValueChange={state.filterStatus}
          wrapperClassName="w-40 max-sm:w-full"
        />
      </FilterRow>
    </div>
  );
}
