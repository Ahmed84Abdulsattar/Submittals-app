'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { LogType, ProjectAdminRow } from '@innovo/contracts';
import { DataTable, ProjectThumb, formatCount, inlineLinkClass, type Column, type SortState } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { useNavigate } from '@/shared/layout';
import { toFocalPoint } from '../lib/photo';
import { PROJECTS_PAGE_SIZE, pageOf, sortProjects } from '../lib/project-sort';
import { projectsMessages as m } from '../messages';
import { LogFileCell, lastImport, projectHref, submittalsOf } from './project-cells';
import { ProjectRowMenu } from './project-row-menu';
import { ProjectStatusChip } from './project-status-chip';

type OnDelete = ((p: ProjectAdminRow) => void) | null;

/** 28 px thumb, the code as a tag and the name as the link to the project's settings. */
function ProjectNameCell({ project }: { project: ProjectAdminRow }) {
  const image = project.image;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <ProjectThumb photoUrl={image?.thumbUrl ?? null} {...(image ? { focal: toFocalPoint(image) } : {})} code={project.code} size="sm" />
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-fg-muted">{project.code}</span>
        <Link href={projectHref(project.code)} className={`${inlineLinkClass} line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]`}>
          {project.name}
        </Link>
      </span>
    </span>
  );
}

const count = (n: number) => <span className="tabular-nums">{formatCount(n)}</span>;

function columnsFor(log: LogType, onDelete: OnDelete): Column<ProjectAdminRow>[] {
  const columns: Column<ProjectAdminRow>[] = [
    // The name wraps (two lines at most) and takes the width the fixed columns leave: it is never cut mid-word.
    { id: 'project', header: m.columns.project, sortable: true, wrap: true, cell: (p) => <ProjectNameCell project={p} /> },
    { id: 'status', header: m.columns.status, sortable: true, width: '8rem', cell: (p) => <ProjectStatusChip status={p.status} /> },
    { id: 'file', header: m.columns.file(logTypeLabel(log)), width: '13rem', hideBelow: 'lg', cell: (p) => <LogFileCell file={p.files[log]} /> },
    { id: 'submittals', header: m.columns.submittals, sortable: true, align: 'end', width: '7rem', muteZero: true, cell: (p) => count(submittalsOf(p, log)) },
    { id: 'rowsToReview', header: m.columns.rowsToReview, sortable: true, align: 'end', width: '7rem', hideBelow: 'md', cell: (p) => count(p.rowsToReview) },
    { id: 'lastImport', header: m.columns.lastImport, sortable: true, width: '11rem', hideBelow: 'xl', cell: (p) => lastImport(p) },
    { id: 'members', header: m.columns.members, sortable: true, align: 'end', width: '6.5rem', hideBelow: 'lg', cell: (p) => count(p.memberCount) },
  ];
  if (onDelete) {
    columns.push({ id: 'actions', header: m.columns.actions, align: 'end', width: '4.5rem', cell: (p) => <ProjectRowMenu project={p} onDelete={onDelete} /> });
  }
  return columns;
}

interface Props {
  projects: readonly ProjectAdminRow[];
  /** The log whose file and submittals the table shows (D40: never one all-logs number). */
  log: LogType;
  /** Admins who may delete get the Open / Delete menu; null hides it. */
  onDelete?: OnDelete;
  toolbar?: ReactNode;
  empty?: ReactNode;
  loading?: boolean;
  /** Another value (a new search or status) starts again at page 1, without remounting the toolbar. */
  resetKey?: string;
}

/**
 * The admin projects list as one sortable table, 50 rows a page (about 100 projects): photo thumb, code and name, status,
 * the file and submittals of the log in view, rows to review, last import and members. A row opens the project's settings.
 */
export function ProjectsTable({ projects, log, onDelete = null, toolbar, empty, loading = false, resetKey = '' }: Props) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortState | null>(null);
  const [paging, setPaging] = useState({ key: resetKey, page: 1 });
  const page = paging.key === resetKey ? paging.page : 1;
  const setPage = (next: number) => setPaging({ key: resetKey, page: next });
  const columns = useMemo(() => columnsFor(log, onDelete), [log, onDelete]);
  const sorted = useMemo(() => sortProjects(projects, sort, log), [projects, sort, log]);
  const shown = pageOf(sorted, page);
  const open = useCallback((p: ProjectAdminRow) => void navigate(projectHref(p.code)), [navigate]);
  return (
    <DataTable
      caption={m.caption}
      columns={columns}
      rows={shown.rows}
      getRowId={(p) => p.id}
      loading={loading}
      sort={sort}
      onSortChange={(next) => {
        setSort(next);
        setPage(1);
      }}
      pagination={sorted.length > PROJECTS_PAGE_SIZE ? { page: shown.page, pageSize: PROJECTS_PAGE_SIZE, total: sorted.length, onPageChange: setPage } : undefined}
      onRowClick={open}
      layout="fixed"
      minTableWidth="20rem"
      // Phones: one block per project (name first, every other column as a labelled line), so the fixed
      // status, count and menu columns never squeeze the project's name to nothing at 360 px.
      stacked
      scroll="page"
      toolbar={toolbar}
      empty={empty}
    />
  );
}
