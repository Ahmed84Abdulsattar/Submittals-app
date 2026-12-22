'use client';

import { useMemo } from 'react';
import type { Issue, IssueType } from '@innovo/contracts';
import { Button, DataTable, EmptyState, ErrorState } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { useProjectOptions } from '@/shared/filters';
import { LIST_PAGE_SIZE } from '@/shared/lists';
import { useIssueList } from '../hooks/use-issue-list';
import { useIssues } from '../hooks/use-issues';
import { issuesMessages as m } from '../messages';
import { issueColumns } from './issues-columns';
import { IssuesToolbar } from './issues-toolbar';

interface IssuesTableProps {
  type: IssueType;
  selectedId: string | null;
  onOpen: (issue: Issue) => void;
}

/**
 * One sheet's issues (D46: everyone sees every issue), of all projects or of the one chosen: server-side search, filters,
 * sort and paging.
 */
export function IssuesTable({ type, selectedId, onOpen }: IssuesTableProps) {
  const state = useIssueList(type);
  const issues = useIssues(state.query);
  const projects = useProjectOptions(false);
  const columns = useMemo(() => issueColumns(type, projects.projects), [type, projects.projects]);
  const label = m.sheetLabels[type];

  if (issues.isError) return <LoadFailed error={issues.error} onRetry={() => void issues.refetch()} />;
  return (
    <DataTable
      caption={label}
      columns={columns}
      density="compact"
      layout="fixed"
      minTableWidth="60rem"
      rows={issues.data?.items ?? []}
      getRowId={(r) => r.id}
      loading={issues.isPending}
      sort={state.sort}
      onSortChange={state.changeSort}
      pagination={{ page: state.page, pageSize: LIST_PAGE_SIZE, total: issues.data?.total ?? 0, onPageChange: state.setPage }}
      onRowClick={onOpen}
      selectedRowId={selectedId}
      scroll="page"
      stacked
      toolbar={<IssuesToolbar label={label} state={state} projects={projects} />}
      empty={<EmptyIssues searching={state.filtered} onClear={state.clear} />}
    />
  );
}

function LoadFailed({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return <ErrorState title={m.table.loadFailed.title} message={busyMessageOf(error) ?? m.table.loadFailed.message} onRetry={onRetry} />;
}

interface EmptyIssuesProps {
  searching: boolean;
  onClear: () => void;
}

/** Empty or filtered to nothing. New issue stays in the page header (one primary action per page). */
function EmptyIssues({ searching, onClear }: EmptyIssuesProps) {
  if (searching) {
    return (
      <EmptyState
        graphic={false}
        title={m.table.noMatch}
        action={<Button variant="secondary" icon="x" onClick={onClear}>{m.table.clearFilters}</Button>}
      />
    );
  }
  return (
    <EmptyState graphic={false} title={m.table.emptyTitle} description={m.table.emptyHint} />
  );
}
