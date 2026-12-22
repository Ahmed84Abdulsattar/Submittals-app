import type { Submittal } from '@innovo/contracts';
import type { Column } from '@innovo/ui';
import { registerMessages } from '../../messages';
import { disciplineColumn, overdueColumn, reviewDatesColumn, titleColumn } from '../column-sets';
import { RefCell, StatusCell } from '../ref-cell';

const text = registerMessages.records;

/** Code and name of the projects by id, from the project list. */
export type ProjectNames = ReadonlyMap<string, { readonly code: string; readonly name: string }>;

export interface RecordsColumnOptions {
  expanded: ReadonlySet<string>;
  onToggleRevisions: (id: string) => void;
}

/** The project code (its name for screen readers): the Register's first column on All projects (D49). */
export function projectColumn(names: ProjectNames): Column<Submittal> {
  return {
    id: 'project',
    header: text.project,
    width: '6rem',
    cell: (r) => (
      <>
        <span className="ui-code-tag">{names.get(r.projectId)?.code ?? '…'}</span>
        <span className="sr-only">{names.get(r.projectId)?.name}</span>
      </>
    ),
  };
}

/**
 * The register's columns for records across projects (D42): Ref (Rev attached), Status, Title, Disc., Submitted ·
 * Returned and Overdue. The rows are grouped by project (a header row per project, like Files), so the project is not a
 * column; the subcontractor is the page, so it is not one either.
 */
export function recordsColumns({ expanded, onToggleRevisions }: RecordsColumnOptions): Column<Submittal>[] {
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
      cell: (r) => <StatusCell submittal={r} />,
    },
    titleColumn(true),
    disciplineColumn,
    reviewDatesColumn,
    overdueColumn,
  ];
}
