'use client';

import { useMemo } from 'react';
import type { Issue, IssueType } from '@innovo/contracts';
import { Button, DataTable, EmptyState, ErrorState } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { useProjectOptions } from '@/shared/filters';
import { useCan } from '@/shared/session';
import { PAGE_SIZE, useIssueList } from '../hooks/use-issue-list';
import { useIssues } from '../hooks/use-issues';
import { issuesMessages as m } from '../messages';
import { issueColumns } from './issues-columns';
import { IssuesToolbar } from './issues-toolbar';

interface IssuesTableProps {
  type: IssueType;
  selectedId: string | null;
  onOpen: (issue: Issue) => void;
  onCreate: (type: IssueType) => void;
}

/**
 * One sheet's issues (D46: everyone sees every issue), of all projects or of the one chosen: server-side search, filters,
 * sort and paging.
 */
export function IssuesTable({ type, selectedId, onOpen, onCreate }: IssuesTableProps) {
  const state = useIssueList(type);
  const issues = useIssues(state.query);
  const projects = useProjectOptions(false);
  const columns = useMemo(() => issueColumns(type, projects.projects), [type, projects.projects]);
  const label = m.sheetLabels[type];
  const create = () => onCreate(type);
  const showNew = (issues.data?.items.length ?? 0) > 0 || state.filtered;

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
      pagination={{ page: state.page, pageSize: PAGE_SIZE, total: issues.data?.total ?? 0, onPageChange: state.setPage }}
      onRowClick={onOpen}
      selectedRowId={selectedId}
      scroll="page"
      stacked
      toolbar={<IssuesToolbar label={label} state={state} projects={projects} showNew={showNew} onNew={create} />}
      empty={<EmptyIssues searching={state.filtered} onClear={state.clear} onNew={create} />}
    />
  );
}

function LoadFailed({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return <ErrorState title={m.table.loadFailed.title} message={busyMessageOf(error) ?? m.table.loadFailed.message} onRetry={onRetry} />;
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
