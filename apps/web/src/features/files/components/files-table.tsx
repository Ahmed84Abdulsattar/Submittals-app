'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { FileSummary } from '@innovo/contracts';
import { Button, Card, DataTable, EmptyState, ErrorState, Pagination, useLastPage, type Column } from '@innovo/ui';
import { useNavigate } from '@/shared/layout';
import type { FileFilterState, FileFilters } from '../hooks/use-file-filters';
import { useFiles } from '../hooks/use-files';
import { LIST_PAGE_SIZE, useNarrowScreen } from '@/shared/lists';
import { groupFiles, type StackedFile } from '../lib/groups';
import { fileHref } from '../lib/href';
import { filesMessages as m } from '../messages';
import { FileCards } from './file-cards';
import { FileNameCell, ProjectCell, ReviewCell, StatusCell, SubmittalsCell, UploadedCell } from './file-cells';
import { FileFiltersBar, isActive, type FileView } from './file-filters';
import { busyMessageOf } from '@/shared/api';


export { fileHref };

interface Row extends StackedFile {
  /** Grouped view: the project + log group ("i125 Marina Heights · Material"); DataTable draws its header row. */
  group?: { id: string; label: string };
}

/**
 * v4 §14.3 Files: File · Status · Submittals ("40 added · 2 changed · 0 removed") · To review · Uploaded · chevron. The grouped view drops Project
 * and Log (the group says them), so the table fits at 1440 with the panel expanded or collapsed; the list view adds
 * one Project cell (code tag, name, log).
 */
function columns(view: FileView, fixedProject: boolean): readonly Column<Row>[] {
  const all: (Column<Row> | null)[] = [
    { id: 'file', header: m.columns.file, wrap: true, cell: (r) => <FileNameCell file={r.file} depth={r.depth} /> },
    { id: 'status', header: m.columns.status, width: '8rem', wrap: true, cell: (r) => <StatusCell file={r.file} /> },
    view === 'list' && !fixedProject
      ? { id: 'project', header: m.columns.project, width: '11rem', wrap: true, cell: (r) => <ProjectCell file={r.file} /> }
      : null,
    { id: 'submittals', header: m.columns.submittals, width: view === 'list' ? '12rem' : '17rem', wrap: true, cell: (r) => <SubmittalsCell file={r.file} /> },
    { id: 'review', header: m.columns.review, width: '6.5rem', align: 'end', cell: (r) => <ReviewCell file={r.file} /> },
    { id: 'uploaded', header: m.columns.uploaded, width: '9rem', wrap: true, cell: (r) => <UploadedCell file={r.file} /> },
  ];
  return all.filter((c): c is Column<Row> => c !== null);
}

/** Grouped: project + log stacks (history indented); list: newest first, flat. */
function rowsOf(files: readonly FileSummary[], view: FileView, fixedProject: boolean): Row[] {
  if (view === 'list') return files.map((file) => ({ file, depth: 0, last: true }));
  return groupFiles(files).flatMap((g) => {
    const label = fixedProject ? m.logs[g.logType] : m.group(`${g.project.code} ${g.project.name}`, m.logs[g.logType]);
    return g.files.map((f) => ({ ...f, group: { id: g.id, label } }));
  });
}

function Empty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return filtered ? (
    <EmptyState graphic={false} title={m.empty.filtered} description={m.empty.filteredHint} action={<Button variant="secondary" icon="x" onClick={onClear}>{m.filters.clear}</Button>} />
  ) : (
    <EmptyState graphic={false} title={m.empty.title} description={m.empty.description} />
  );
}

/** The row's name and status chip become the File detail's H1 and lifecycle node (shared elements, §14.4.3). */
/** Stable (module level), like the columns and rows below: the table's rows are memoised on their props. */
const fileIdOf = (r: Row): string => r.file.id;
const groupOf = (r: Row) => r.group ?? null;

function useOpenFile() {
  const navigate = useNavigate();
  return useCallback((row: Row) => {
    const tr = document.querySelector(`[data-file-row="${row.file.id.replace(/["\\]/g, '')}"]`)?.closest('tr');
    void navigate(fileHref(row.file.id), {
      from: { 'file-name': tr?.querySelector('[data-file-name]'), 'file-status': tr?.querySelector('[data-file-status]') },
      to: () => ({ 'file-name': document.querySelector('h1'), 'file-status': document.querySelector('.ui-track-node[data-state="current"]') }),
    });
  }, [navigate]);
}

interface Props {
  /** Show the files of one project only (the project page). */
  projectId?: string;
  title?: string;
  /** The page header, given the total of the current filter (the Files page subtitle). */
  renderHeader?: (total: number | undefined) => ReactNode;
  /** Filters kept by the page (in its URL). Without it the table keeps its own. */
  filterState?: FileFilterState;
}

/** Every uploaded or synced file, newest first, with filters and server-side paging. Click a row to open the file. */
function useFileList(projectId: string | undefined, kept: FileFilterState | undefined) {
  const [own, setOwn] = useState<FileFilters>({});
  const { filters, setFilters } = kept ?? { filters: own, setFilters: setOwn };
  const [view, setView] = useState<FileView>('grouped');
  const [page, setPage] = useState(1);
  const files = useFiles({ ...filters, ...(projectId ? { projectId } : {}), page, pageSize: LIST_PAGE_SIZE });
  const change = (next: FileFilters) => {
    setFilters(next);
    setPage(1);
  };
  return { filters, change, view, setView, page, setPage, files };
}

interface FileRowsProps {
  items: readonly FileSummary[];
  view: FileView;
  fixedProject: boolean;
  loading: boolean;
  empty: ReactNode;
  pagination: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void };
}

/** The wide-screen table: columns and rows kept between renders, so unchanged rows are not drawn again. */
function FileRowsTable({ items, view, fixedProject, loading, empty, pagination }: FileRowsProps) {
  const open = useOpenFile();
  const tableColumns = useMemo(() => columns(view, fixedProject), [view, fixedProject]);
  const rows = useMemo(() => rowsOf(items, view, fixedProject), [items, view, fixedProject]);
  return (
    <DataTable
      caption={m.caption}
      columns={tableColumns}
      rows={rows}
      getRowId={fileIdOf}
      layout="fixed"
      minTableWidth="40rem"
      groupBy={groupOf}
      loading={loading}
      onRowClick={open}
      empty={empty}
      pagination={pagination}
    />
  );
}

export function FilesTable({ projectId, title, renderHeader, filterState }: Props) {
  const narrow = useNarrowScreen();
  const { filters, change, view, setView, page, setPage, files } = useFileList(projectId, filterState);
  const fixedProject = projectId !== undefined;
  const data = files.data?.items;
  const items = useMemo(() => data ?? [], [data]);
  const pagination = { page, pageSize: LIST_PAGE_SIZE, total: files.data?.total ?? 0, onPageChange: setPage };
  // The table does this by itself; the cards of a narrow screen have the paging bar only.
  useLastPage(narrow ? pagination : undefined, items.length, files.isPending);
  const empty = <Empty filtered={isActive(filters)} onClear={() => change({})} />;
  return (
    <>
      {renderHeader?.(files.data?.total)}
      <Card title={title} flush>
        <FileFiltersBar filters={filters} onChange={change} fixedProject={fixedProject} view={view} onViewChange={setView} />
        {files.isError ? (
          <ErrorState title={m.error.title} message={busyMessageOf(files.error)} onRetry={() => void files.refetch()} />
        ) : narrow ? (
          <>
            <FileCards files={items} loading={files.isPending} fixedProject={fixedProject} empty={empty} />
            {pagination.total > LIST_PAGE_SIZE && <Pagination {...pagination} />}
          </>
        ) : (
          <FileRowsTable {...{ items, view, fixedProject, empty, pagination }} loading={files.isPending} />
        )}
      </Card>
    </>
  );
}
