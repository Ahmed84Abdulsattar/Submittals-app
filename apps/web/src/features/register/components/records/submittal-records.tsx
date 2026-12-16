'use client';

import type { PortfolioSubmittalQuery, Project, Submittal } from '@innovo/contracts';
import { DataTable, EmptyState, ErrorState } from '@innovo/ui';
import { useMemo, useState } from 'react';
import { useExpanded } from '../../hooks/use-expanded';
import { useProjectsById, useRecordsPage, type RecordsPage } from '../../hooks/use-records';
import { registerMessages } from '../../messages';
import { RowRevisions } from '../revision-history';
import { SubmittalDrawer } from '../submittal-drawer';
import { recordsColumns } from './records-columns';
import { groupRowsByProject, isSingleProject, projectGroupOf } from './records-groups';
import { busyMessageOf } from '@/shared/api';

const text = registerMessages.records;
const NO_ROWS: readonly Submittal[] = [];

export interface SubmittalRecordsProps {
  /** Filters of the records (one log type, D40); paging and sort are the table's own. */
  query: PortfolioSubmittalQuery;
  caption: string;
}

function useRecordColumns(projects: ReadonlyMap<string, Project>, onOpen: (id: string, projectId: string) => void) {
  const revisions = useExpanded();
  const columns = useMemo(
    () => recordsColumns({ projects, expanded: revisions.expanded, onToggleRevisions: revisions.toggle }),
    [projects, revisions.expanded, revisions.toggle],
  );
  const expansion = {
    renderExpansion: (row: Submittal) => {
      const project = projects.get(row.projectId);
      if (!project) return null;
      return <RowRevisions project={project} submittalId={row.id} submittalRef={row.submittalRef} onSelect={(id) => onOpen(id, row.projectId)} />;
    },
    expandedRowIds: [...revisions.expanded],
    onExpandedChange: revisions.set,
  };
  return { columns, expansion };
}

interface OpenRow {
  id: string;
  projectId: string;
}

/** The open row and its project: a revision opened from the ribbon is not on the page, but is of the same project. */
function useOpenRow(rows: readonly Submittal[]) {
  const [open, setOpen] = useState<OpenRow | null>(null);
  const openRow = (id: string, projectId?: string) =>
    setOpen((current) => {
      const owner = projectId ?? rows.find((r) => r.id === id)?.projectId ?? current?.projectId;
      return owner === undefined ? null : { id, projectId: owner };
    });
  return { open, openRow, close: () => setOpen(null) };
}

function paginationOf(page: RecordsPage) {
  return {
    page: page.page,
    pageSize: page.pageSize,
    total: page.query.data?.total ?? 0,
    onPageChange: page.setPage,
    onPageSizeChange: page.setPageSize,
  };
}

/**
 * Submittal records across projects in the register's table (D42: a subcontractor's records): server-side paging and
 * sort, the rows of each page grouped by project (no group header when the scope is one project), the revision ribbon,
 * and the register's detail drawer for the row's own project.
 */
export function SubmittalRecords({ query, caption }: SubmittalRecordsProps) {
  const page = useRecordsPage(query);
  const items = page.query.data?.items ?? NO_ROWS;
  const rows = useMemo(() => groupRowsByProject(items), [items]);
  const projects = useProjectsById(rows.map((r) => r.projectId));
  const groupBy = isSingleProject(query.projectIds) ? undefined : projectGroupOf(projects);
  const { open, openRow, close } = useOpenRow(rows);
  const { columns, expansion } = useRecordColumns(projects, (id, projectId) => openRow(id, projectId));
  const openProject = open ? projects.get(open.projectId) : undefined;
  if (page.query.isError) {
    return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(page.query.error) ?? text.loadFailedMessage} onRetry={() => void page.query.refetch()} />;
  }
  return (
    <>
      <DataTable
        caption={caption}
        columns={columns}
        {...expansion}
        rows={rows}
        getRowId={(row) => row.id}
        groupBy={groupBy}
        loading={page.query.isPending}
        empty={<EmptyState title={text.emptyTitle} description={text.emptyDescription} />}
        layout="fixed"
        minTableWidth="52rem"
        density="compact"
        scroll="page"
        showSummary={false}
        sort={page.sort}
        onSortChange={page.setSort}
        onRowClick={(row) => openRow(row.id, row.projectId)}
        selectedRowId={open?.id ?? null}
        pagination={paginationOf(page)}
      />
      {openProject && (
        <SubmittalDrawer project={openProject} submittalId={open?.id ?? null} rows={rows} onOpen={(id) => openRow(id)} onClose={close} />
      )}
    </>
  );
}
