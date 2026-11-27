import type { Project, Submittal } from '@innovo/contracts';
import type { Column } from '@innovo/ui';
import { registerMessages } from '../messages';
import {
  categoryColumn,
  disciplineColumn,
  overdueColumn,
  reviewDatesColumn,
  subcontractorColumn,
  titleColumn,
} from './column-sets';
import { projectColumn } from './records/records-columns';
import { RefCell, StatusCell } from './ref-cell';

const text = registerMessages.columns;

export interface RegisterColumnOptions {
  /** All projects (D49): the project code comes first. */
  allProjects: boolean;
  /** The table is wide enough for Category and Subcontractor columns; otherwise they sit under the title. */
  wide: boolean;
  /** Ids of rows whose revision ribbon is open. */
  expanded: ReadonlySet<string>;
  onToggleRevisions: (id: string) => void;
}

function referenceColumn(options: RegisterColumnOptions): Column<Submittal> {
  return {
    id: 'submittalRef',
    header: text.reference,
    sortable: true,
    width: '12rem',
    cell: (r) => (
      <RefCell
        submittal={r}
        expanded={options.expanded.has(r.id)}
        onToggleRevisions={options.onToggleRevisions}
      />
    ),
  };
}

function statusColumn(projects: ReadonlyMap<string, Project>): Column<Submittal> {
  return {
    id: 'status',
    header: text.status,
    sortable: true,
    width: '6.5rem',
    cell: (r) => {
      const project = projects.get(r.projectId);
      return project ? <StatusCell project={project} submittal={r} /> : <span className="text-fg-muted">{r.status ?? '-'}</span>;
    },
  };
}

/**
 * Register columns (docs/design/v2-direction.md 14.3): the project code with All projects (D49), then Ref (Rev
 * attached) · Status (+ time in state) · Title (free width) · Category · Disc. · Subcontractor · Submitted · Returned ·
 * Overdue, then the row chevron. Every other field of the row is in the drawer and the Excel export. Narrow tables move
 * Category and Subcontractor under the title. Status names come from each row's own project.
 */
export function registerColumns(projects: ReadonlyMap<string, Project>, options: RegisterColumnOptions): Column<Submittal>[] {
  const wide = options.wide;
  return [
    ...(options.allProjects ? [projectColumn(projects)] : []),
    referenceColumn(options),
    statusColumn(projects),
    titleColumn(wide),
    ...(wide ? [categoryColumn] : []),
    disciplineColumn,
    ...(wide ? [subcontractorColumn] : []),
    reviewDatesColumn,
    overdueColumn,
  ];
}
