import type { Submittal } from '@innovo/contracts';
import type { Column } from '@innovo/ui';
import { formatDate, formatShortDate, formatValue, titleOf } from '../lib/labels';
import { registerMessages } from '../messages';
import { OverdueCell } from './row-markers';

const c = registerMessages.columns;

/** Category and Subcontractor as one muted line under the title, when the table is too narrow for their columns. */
function SecondLine({ row }: { row: Submittal }) {
  const parts = [row.category, row.subcontractor].filter((part): part is string => Boolean(part));
  if (parts.length === 0) return null;
  return <span className="mt-0.5 block truncate text-xs text-fg-muted">{parts.join(' · ')}</span>;
}

/**
 * Title (SD) or material description (MS): the one column without a width, so it takes what is left; two lines below
 * 1280 px and one from 1280 px, so about 15 rows fit (full text in the tooltip and the drawer); Category and
 * Subcontractor beneath when the table is narrow.
 */
export function titleColumn(wide: boolean): Column<Submittal> {
  return {
    id: 'title',
    header: c.title,
    wrap: true,
    cellTitle: (r) => titleOf(r),
    cell: (r) => (
      <span className="block min-w-0">
        <span className="line-clamp-2 break-words xl:line-clamp-1">{titleOf(r)}</span>
        {!wide && <SecondLine row={r} />}
      </span>
    ),
  };
}

export const categoryColumn: Column<Submittal> = {
  id: 'category',
  header: c.category,
  sortable: true,
  width: '9rem',
  truncate: true,
  cellTitle: (r) => r.category ?? undefined,
  cell: (r) => <span className="text-fg-muted">{formatValue(r.category)}</span>,
};

export const disciplineColumn: Column<Submittal> = {
  id: 'discipline',
  header: c.disciplineShort,
  sortable: true,
  width: '5rem',
  cell: (r) => <span title={c.discipline}>{formatValue(r.discipline)}</span>,
};

export const subcontractorColumn: Column<Submittal> = {
  id: 'subcontractor',
  header: c.subcontractor,
  sortable: true,
  width: '9rem',
  truncate: true,
  cellTitle: (r) => r.subcontractor ?? undefined,
  cell: (r) => formatValue(r.subcontractor),
};

/** "25 May · 15 Jun" in one cell (full dates in the tooltip); a row not submitted yet shows its planned date, muted. */
function ReviewDates({ row }: { row: Submittal }) {
  if (row.dateSubmitted === null) {
    if (row.plannedSubmissionDate === null) return <span className="text-fg-muted">-</span>;
    return (
      <span className="text-fg-muted" title={c.plannedOn(formatDate(row.plannedSubmissionDate))}>
        {c.plannedShort(formatShortDate(row.plannedSubmissionDate))}
      </span>
    );
  }
  const returned = row.dateReturned === null ? null : formatShortDate(row.dateReturned);
  return (
    <span title={c.reviewDatesFull(formatDate(row.dateSubmitted), formatDate(row.dateReturned))} className="whitespace-nowrap">
      {formatShortDate(row.dateSubmitted)}
      <span className="text-fg-muted">{' · '}</span>
      {returned ?? <span className="text-fg-muted">{c.notReturned}</span>}
    </span>
  );
}

export const reviewDatesColumn: Column<Submittal> = {
  id: 'dateSubmitted',
  header: c.submittedReturned,
  sortable: true,
  // Wide enough for the "SUBMITTED · RETURNED" header at 1440 (it was cut at 10rem); Title gives up the width.
  width: '11.5rem',
  cell: (r) => <ReviewDates row={r} />,
};

export const overdueColumn: Column<Submittal> = {
  id: 'overdueDays',
  header: c.overdue,
  sortable: true,
  width: '6.5rem',
  align: 'end',
  cell: (row) => <OverdueCell submittal={row} />,
};
