import type { Project, Submittal } from '@innovo/contracts';
import type { Column } from '@innovo/ui';
import { registerMessages } from '../../messages';
import { disciplineColumn, overdueColumn, reviewDatesColumn, titleColumn } from '../column-sets';
import { RefCell, StatusCell } from '../ref-cell';

const text = registerMessages.records;

export interface RecordsColumnOptions {
  projects: ReadonlyMap<string, Project>;
  expanded: ReadonlySet<string>;
  onToggleRevisions: (id: string) => void;
}

/** The project code (its name on hover): the Register's first column on All projects (D49). */
export function projectColumn(projects: ReadonlyMap<string, Project>): Column<Submittal> {
  return {
    id: 'project',
    header: text.project,
    width: '6rem',
    cellTitle: (r) => projects.get(r.projectId)?.name,
    cell: (r) => <span className="ui-code-tag">{projects.get(r.projectId)?.code ?? '…'}</span>,
  };
}

/**
 * The register's columns for records across projects (D42): Ref (Rev attached), Status, Title, Disc., Submitted ·
 * Returned and Overdue. The rows are grouped by project (a header row per project, like Files), so the project is not a
 * column; the subcontractor is the page, so it is not one either.
 */
export function recordsColumns({ projects, expanded, onToggleRevisions }: RecordsColumnOptions): Column<Submittal>[] {
  return [
    {
      id: 'submittalRef',
      header: registerMessages.columns.reference,
      sortable: true,
      width: '13.25rem',
      wrap: true,
      cell: (r) => <RefCell submittal={r} expanded={expanded.has(r.id)} onToggleRevisions={onToggleRevisions} />,
    },
    {
      id: 'status',
      header: registerMessages.columns.status,
      sortable: true,
      width: '6.5rem',
      cell: (r) => {
        const project = projects.get(r.projectId);
        return project ? <StatusCell project={project} submittal={r} /> : <span className="text-fg-muted">{r.status ?? '-'}</span>;
      },
    },
    titleColumn(true),
    disciplineColumn,
    reviewDatesColumn,
    overdueColumn,
  ];
}
