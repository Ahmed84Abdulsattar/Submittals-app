'use client';

import { ISSUE_STATUSES, ISSUE_STATUS_LABELS } from '@innovo/contracts';
import { Button, FilterRow, Select } from '@innovo/ui';
import { ProjectSelect, SearchField, filterMessages, type ProjectOptions } from '@/shared/filters';
import { useCan } from '@/shared/session';
import type { IssueList } from '../hooks/use-issue-list';
import { issuesMessages as m } from '../messages';

const STATUS_OPTIONS = ISSUE_STATUSES.map((value) => ({ value, label: ISSUE_STATUS_LABELS[value] }));

interface IssuesToolbarProps {
  /** The sheet, in the name of the search. */
  label: string;
  state: IssueList;
  projects: ProjectOptions;
  showNew: boolean;
  onNew: () => void;
}

/**
 * The shared control row geometry (`FilterRow`): the Project picker every page has, the inline search that takes the free
 * width (`/` focuses it, debounced), the status filter (Open / Closed / Reopened, D57), then New issue (for those who may
 * create). While the sheet is empty the empty state carries the button instead.
 */
export function IssuesToolbar({ label, state, projects, showNew, onNew }: IssuesToolbarProps) {
  const canWrite = useCan('issues:write');
  const add = canWrite && showNew ? <Button icon="plus" onClick={onNew}>{m.newIssue}</Button> : undefined;
  return (
    <div className="w-full">
      <FilterRow trailing={add}>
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
