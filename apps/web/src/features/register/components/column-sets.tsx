import type { Submittal } from '@innovo/contracts';
import { formatDate, formatShortDate, type Column } from '@innovo/ui';
import { dateOrDash, formatValue, titleOf } from '../lib/labels';
import { registerMessages } from '../messages';
import { OverdueCell } from './row-markers';

const c = registerMessages.columns;

const partsOf = (row: Submittal): string[] => [row.category, row.subcontractor].filter((part): part is string => Boolean(part));

/**
 * The title, with Category and Subcontractor as one muted line beneath when the table is too narrow for their columns.
 * A row without a title leads with that line instead: a lone dash on the main line with the only useful text small and
 * cut under it told nobody what the row was. With nothing to say at all, one muted dash.
 */
function TitleCell({ row, wide }: { row: Submittal; wide: boolean }) {
  const title = row.logType === 'MS' ? row.materialDescription : row.title;
  const parts = wide ? [] : partsOf(row);
  if (!title) {
    if (parts.length === 0) return <span className="text-fg-muted">–</span>;
    const line = parts.join(' · ');
    return (
      <span data-no-title="" title={line} className="line-clamp-2 min-w-0 break-words xl:line-clamp-1">
        {line}
      </span>
    );
  }
  return (
    <span className="block min-w-0">
      <span className="line-clamp-2 break-words xl:line-clamp-1">{title}</span>
      {parts.length > 0 && <span className="mt-0.5 block truncate text-xs text-fg-muted">{parts.join(' · ')}</span>}
    </span>
  );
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
    cell: (r) => <TitleCell row={r} wide={wide} />,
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
  width: '4.25rem',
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
    <span title={c.reviewDatesFull(formatDate(row.dateSubmitted), dateOrDash(row.dateReturned))} className="whitespace-nowrap">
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
  // As wide as the "SUBMITTED · RETURNED" header in the compact table; the Title gets the rest.
  width: '10.75rem',
  cell: (r) => <ReviewDates row={r} />,
};

export const overdueColumn: Column<Submittal> = {
  id: 'overdueDays',
  header: c.overdue,
  sortable: true,
  width: '5.75rem',
  align: 'end',
  cell: (row) => <OverdueCell submittal={row} />,
};
