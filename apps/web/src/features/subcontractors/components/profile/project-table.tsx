import type { SubcontractorKpis, SubcontractorProject } from '@innovo/contracts';
import { DataTable, EmptyState, Figure, type Column } from '@innovo/ui';
import { profileMessages } from '../../messages-profile';

const text = profileMessages.projects;
const c = text.columns;

const countColumn = (id: string, header: string, read: (k: SubcontractorKpis) => number): Column<SubcontractorProject> => ({
  id,
  header,
  align: 'end',
  width: id === 'reviseOrRejected' ? '9rem' : '7rem',
  cell: (p) => <Figure value={read(p.kpis)} format="count" animate="tween" mutedZero />,
});

const columns: readonly Column<SubcontractorProject>[] = [
  {
    id: 'project',
    header: c.project,
    truncate: true,
    cellTitle: (p) => p.name,
    cell: (p) => (
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="ui-code-tag shrink-0">{p.code}</span>
        <span className="truncate font-semibold">{p.name}</span>
      </span>
    ),
  },
  countColumn('total', c.total, (k) => k.total),
  countColumn('approved', c.approved, (k) => k.approved),
  countColumn('underReview', c.underReview, (k) => k.underReview),
  countColumn('reviseOrRejected', c.reviseOrRejected, (k) => k.reviseOrRejected),
  countColumn('overdue', c.overdue, (k) => k.overdue),
  {
    id: 'approvalRate',
    header: c.approvalRate,
    align: 'end',
    width: '8rem',
    cell: (p) => <Figure value={p.kpis.approvalRate} format="percent" animate="tween" />,
  },
];

interface ProjectTableProps {
  projects: readonly SubcontractorProject[];
  /** The project the page looks at: its row is marked. */
  focus: string | null;
  /** A row picks its project; the marked row goes back to all projects. */
  onFocus: (projectId: string | null) => void;
}

/**
 * Their figures per project, side by side (D42): counts as in Excel plus the approval rate (detailed tab rule), in the
 * API's order (largest first). Choosing a row shows their KPIs, history and records on that project.
 */
export function ProjectTable({ projects, focus, onFocus }: ProjectTableProps) {
  return (
    <DataTable
      caption={text.caption}
      columns={columns}
      rows={projects}
      getRowId={(p) => p.projectId}
      onRowClick={(p) => onFocus(p.projectId === focus ? null : p.projectId)}
      selectedRowId={focus}
      layout="fixed"
      minTableWidth="52rem"
      scroll="page"
      showSummary={false}
      empty={<EmptyState title={text.empty} />}
    />
  );
}
