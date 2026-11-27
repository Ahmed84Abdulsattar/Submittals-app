import { Figure, type Column } from '@innovo/ui';
import type { LeagueRow, RankedRow } from '../lib/list-view';
import { subcontractorsMessages } from '../messages';
import { DistributionBar } from './distribution-bar';

const c = subcontractorsMessages.table.columns;

/** A count as in Excel (detailed tab rule); it tweens when the page filters change it. Zeros are muted. */
function CountCell({ value }: { value: number }) {
  return <Figure value={value} format="count" animate="tween" mutedZero />;
}

const countColumn = (id: string, header: string, width: string, read: (s: LeagueRow) => number): Column<RankedRow> => ({
  id,
  header,
  sortable: true,
  align: 'end',
  width,
  cell: (r) => <CountCell value={read(r.row)} />,
});

const rankColumn: Column<RankedRow> = {
  id: 'rank',
  header: c.rank,
  align: 'end',
  width: '3.5rem',
  cell: (r) => (
    <span data-testid="league-rank" className="text-caption text-fg-muted">
      <Figure value={r.rank} format="count" animate="tween" />
    </span>
  ),
};

/**
 * Name with its split bar beneath (audit 2026-11-23 P1): the bar used to be its own 11rem column, and with every count
 * column fixed the name was left 56 px ("Al…"). One column keeps the name readable at 1440 and the bar next to whom it
 * describes.
 */
const nameColumn: Column<RankedRow> = {
  id: 'name',
  header: c.name,
  sortable: true,
  cellTitle: (r) => r.row.name,
  cell: (r) => (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="truncate font-semibold">{r.row.name}</span>
      <DistributionBar row={r.row} />
    </span>
  ),
};

const approvalRateColumn: Column<RankedRow> = {
  id: 'approvalRate',
  header: c.approvalRate,
  sortable: true,
  align: 'end',
  width: '8rem',
  cell: (r) => <Figure value={r.row.approvalRate} format="percent" animate="tween" />,
};

/**
 * The league table (docs/design/v2-direction.md 14.3): rank, name, total (across projects also how many projects),
 * the distribution bar, the counts, then the approval rate the template shows. Every figure is the API's; only the rank
 * is the row's place in the current order.
 */
export function leagueColumns(acrossProjects: boolean): readonly Column<RankedRow>[] {
  return [
    rankColumn,
    nameColumn,
    ...(acrossProjects ? [countColumn('projectCount', c.projectCount, '6.5rem', (s) => s.projectCount ?? 0)] : []),
    countColumn('total', c.total, '5.5rem', (s) => s.total),
    countColumn('approved', c.approved, '7rem', (s) => s.approved),
    countColumn('underReview', c.underReview, '8rem', (s) => s.underReview),
    countColumn('reviseOrRejected', c.reviseOrRejected, '9rem', (s) => s.reviseOrRejected),
    countColumn('overdue', c.overdue, '6.5rem', (s) => s.overdue),
    approvalRateColumn,
  ];
}
