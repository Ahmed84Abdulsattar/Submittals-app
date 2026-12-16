'use client';

import { useState } from 'react';
import type { Issue, IssueListQuery, IssueStatus, IssueType } from '@innovo/contracts';
import { ISSUE_SORT_FIELDS, ISSUE_STATUSES, ISSUE_STATUS_LABELS, IssueStatusSchema } from '@innovo/contracts';
import { Button, DataTable, EmptyState, ErrorState, FilterRow, Select, formatDate, type Column, type SortState } from '@innovo/ui';
import { SearchField } from '@/shared/filters';
import { useCan } from '@/shared/session';
import { useIssues } from '../hooks/use-issues';
import { issuesMessages as m } from '../messages';
import { IssueStatusTag } from './issue-status-tag';
import { busyMessageOf } from '@/shared/api';

const PAGE_SIZE = 25;
const EMPTY = <span className="text-fg-muted" aria-label="Not set">–</span>;
const dash = (value: string | null) => (value ? value : EMPTY);

const common: readonly Column<Issue>[] = [
  {
    id: 'title',
    header: m.table.columns.title,
    sortable: true,
    cell: (r) => (
      <>
        <span className="font-medium">{r.title}</span>
        {r.submittals.length > 0 && <span className="block text-caption text-fg-muted">{m.table.affects(r.submittals.length)}</span>}
      </>
    ),
    className: 'min-w-48 max-w-md',
    wrap: true,
  },
  {
    id: 'buildings',
    header: m.table.columns.buildings,
    cell: (r) => (r.buildingCodes.length > 0 ? r.buildingCodes.join(', ') : EMPTY),
    className: 'min-w-24',
  },
  {
    id: 'status',
    header: m.table.columns.status,
    sortable: true,
    cell: (r) => <IssueStatusTag status={r.status} />,
    className: 'min-w-28',
  },
];

const columnsByType: Record<IssueType, readonly Column<Issue>[]> = {
  CONCERN: [
    ...common,
    {
      id: 'actionBy',
      header: m.table.columns.actionBy,
      cell: (r) => dash(r.actionBy),
      className: 'min-w-32',
    },
    {
      id: 'targetDate',
      header: m.table.columns.targetDate,
      sortable: true,
      // "15 Dec 2026" like every other date in the app (the ISO "2026-12-15" read as raw data; audit 2026-11-23).
      cell: (r) => (r.targetDate ? <span className="whitespace-nowrap">{formatDate(r.targetDate)}</span> : EMPTY),
      className: 'min-w-32',
    },
    {
      id: 'suggestion',
      header: m.table.columns.suggestion,
      cell: (r) => dash(r.suggestion),
      className: 'min-w-64 max-w-md',
      wrap: true,
    },
  ],
  IMPACT: [
    ...common,
    {
      id: 'letter',
      header: m.table.columns.letter,
      cell: (r) => dash(r.letterReference),
      className: 'min-w-32',
    },
    { id: 'eiNo', header: m.table.columns.eiNo, cell: (r) => dash(r.eiNo), className: 'min-w-24' },
    {
      id: 'risk',
      header: m.table.columns.risk,
      sortable: true,
      cell: (r) => dash(r.risk),
      className: 'min-w-24',
    },
    {
      id: 'activities',
      header: m.table.columns.activities,
      cell: (r) => dash(r.affectedActivities),
      className: 'min-w-64 max-w-md',
      wrap: true,
    },
    {
      id: 'originator',
      header: m.table.columns.originator,
      cell: (r) => dash(r.originator),
      className: 'min-w-32',
    },
  ],
};

type SortField = (typeof ISSUE_SORT_FIELDS)[number];

function toSortField(columnId: string): SortField | null {
  return (ISSUE_SORT_FIELDS as readonly string[]).includes(columnId)
    ? (columnId as SortField)
    : null;
}

const STATUS_OPTIONS = ISSUE_STATUSES.map((value) => ({ value, label: ISSUE_STATUS_LABELS[value] }));

/** Search, status filter, sort and page of one sheet, as the query the API understands. */
function useTableState(type: IssueType) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<IssueStatus | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState | null>(null);
  const field = sort ? toSortField(sort.columnId) : null;
  const query: IssueListQuery = {
    type: [type],
    page,
    pageSize: PAGE_SIZE,
    ...(q ? { q } : {}),
    ...(status ? { status: [status] } : {}),
    ...(sort && field ? { sort: { field, direction: sort.direction } } : {}),
  };
  const search = (value: string) => {
    setQ(value);
    setPage(1);
  };
  const filterStatus = (value: string) => {
    const parsed = IssueStatusSchema.safeParse(value);
    setStatus(parsed.success ? parsed.data : null);
    setPage(1);
  };
  const changeSort = (next: SortState | null) => {
    setSort(next);
    setPage(1);
  };
  const clear = () => {
    search('');
    filterStatus('');
  };
  const filtered = q !== '' || status !== null;
  return { q, status, page, sort, query, filtered, setPage, search, filterStatus, clear, changeSort };
}

interface IssuesTableProps {
  type: IssueType;
  selectedId: string | null;
  onOpen: (issue: Issue) => void;
  onCreate: (type: IssueType) => void;
}

/** One sheet's company-wide issues (D46): server-side search, sort and paging. */
export function IssuesTable({ type, selectedId, onOpen, onCreate }: IssuesTableProps) {
  const state = useTableState(type);
  const issues = useIssues(state.query);
  const label = m.sheetLabels[type];

  if (issues.isError) {
    return (
      <ErrorState
        title={m.table.loadFailed.title}
        message={busyMessageOf(issues.error) ?? m.table.loadFailed.message}
        onRetry={() => void issues.refetch()}
      />
    );
  }
  return (
    <DataTable
      caption={label}
      columns={columnsByType[type]}
      density="compact"
      rows={issues.data?.items ?? []}
      getRowId={(r) => r.id}
      loading={issues.isPending}
      sort={state.sort}
      onSortChange={state.changeSort}
      pagination={{
        page: state.page,
        pageSize: PAGE_SIZE,
        total: issues.data?.total ?? 0,
        onPageChange: state.setPage,
      }}
      onRowClick={onOpen}
      selectedRowId={selectedId}
      scroll="page"
      stacked
      toolbar={<Toolbar label={label} state={state} showNew={(issues.data?.items.length ?? 0) > 0 || state.filtered} onNew={() => onCreate(type)} />}
      empty={<EmptyIssues searching={state.filtered} onClear={state.clear} onNew={() => onCreate(type)} />}
    />
  );
}

interface ToolbarProps {
  label: string;
  state: ReturnType<typeof useTableState>;
  showNew: boolean;
  onNew: () => void;
}

/**
 * The shared control row geometry (`FilterRow`): the inline search takes the free width (`/` focuses it, debounced), the status
 * filter (Open / Closed / Reopened, D57), then New issue (for those who may create). While the sheet is empty the empty
 * state carries the button instead.
 */
function Toolbar({ label, state, showNew, onNew }: ToolbarProps) {
  const canWrite = useCan('issues:write');
  const add = canWrite && showNew ? <Button icon="plus" onClick={onNew}>{m.newIssue}</Button> : undefined;
  return (
    <div className="w-full">
      <FilterRow trailing={add}>
        <SearchField
          label={m.table.searchLabel(label.toLowerCase())}
          placeholder={m.table.searchPlaceholder}
          value={state.q}
          onSearch={(q) => state.search(q ?? '')}
        />
        <Select
          label={m.table.statusFilter}
          placeholder={m.table.allStatuses}
          options={STATUS_OPTIONS}
          value={state.status ?? ''}
          onChange={(e) => state.filterStatus(e.target.value)}
          wrapperClassName="w-40 max-sm:w-full"
        />
      </FilterRow>
    </div>
  );
}

interface EmptyIssuesProps {
  searching: boolean;
  onClear: () => void;
  onNew: () => void;
}

function EmptyIssues({ searching, onClear, onNew }: EmptyIssuesProps) {
  const canWrite = useCan('issues:write');
  if (searching) {
    return (
      <EmptyState
        title={m.table.noMatch}
        action={<Button variant="secondary" icon="x" onClick={onClear}>{m.table.clearFilters}</Button>}
      />
    );
  }
  return (
    <EmptyState
      title={m.table.emptyTitle}
      description={m.table.emptyHint}
      action={canWrite ? <Button icon="plus" onClick={onNew}>{m.newIssue}</Button> : undefined}
    />
  );
}
