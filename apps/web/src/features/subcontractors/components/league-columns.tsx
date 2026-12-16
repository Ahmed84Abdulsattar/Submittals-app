import { Figure, type Column } from '@innovo/ui';
import type { LeagueEntry, LeagueRow } from '../lib/list-view';
import { subcontractorsMessages } from '../messages';
import { DistributionBar } from './distribution-bar';

const c = subcontractorsMessages.table.columns;

/** A count as in Excel (detailed tab rule); it tweens when the page filters change it. Zeros are muted. */
function CountCell({ value }: { value: number }) {
  return <Figure value={value} format="count" animate="tween" mutedZero />;
}

const countColumn = (id: string, header: string, width: string, read: (s: LeagueRow) => number): Column<LeagueEntry> => ({
  id,
  header,
  sortable: true,
  align: 'end',
  width,
  cell: (r) => <CountCell value={read(r.row)} />,
});

/**
 * Name with its split bar beneath (audit 2026-11-23 P1): the bar used to be its own 11rem column, and with every count
 * column fixed the name was left 56 px ("Al…"). One column keeps the name readable at 1440 and the bar next to whom it
 * describes. Across projects, screens below 1536 px say under the name in how many (its column would leave the name 80 px).
 */
const nameColumn = (acrossProjects: boolean): Column<LeagueEntry> => ({
  id: 'name',
  header: c.name,
  sortable: true,
  wrap: true,
  cellTitle: (r) => r.row.name,
  cell: (r) => (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="line-clamp-2 font-semibold">{r.row.name}</span>
      {acrossProjects && <span className="text-xs text-fg-muted 2xl:hidden">{subcontractorsMessages.table.inProjects(r.row.projectCount ?? 0)}</span>}
      <DistributionBar row={r.row} />
    </span>
  ),
});

const approvalRateColumn: Column<LeagueEntry> = {
  id: 'approvalRate',
  header: c.approvalRate,
  sortable: true,
  align: 'end',
  width: '8.75rem',
  cell: (r) => <Figure value={r.row.approvalRate} format="percent" animate="tween" />,
};

/**
 * The league table (docs/design/v2-direction.md 14.3): name, total (across projects also how many projects),
 * the distribution bar, the counts, then the approval rate the template shows. Every figure is the API's.
 * No row number: it changed with the sorting and read like a ranking; their place by approval rate is on their own page.
 */
export function leagueColumns(acrossProjects: boolean): readonly Column<LeagueEntry>[] {
  return [
    nameColumn(acrossProjects),
    ...(acrossProjects ? [{ ...countColumn('projectCount', c.projectCount, '6.25rem', (s) => s.projectCount ?? 0), hideBelow: '2xl' as const }] : []),
    countColumn('total', c.total, '4.75rem', (s) => s.total),
    countColumn('approved', c.approved, '6.5rem', (s) => s.approved),
    countColumn('underReview', c.underReview, '8.25rem', (s) => s.underReview),
    countColumn('reviseOrRejected', c.reviseOrRejected, '10.25rem', (s) => s.reviseOrRejected),
    countColumn('overdue', c.overdue, '6rem', (s) => s.overdue),
    approvalRateColumn,
  ];
}
