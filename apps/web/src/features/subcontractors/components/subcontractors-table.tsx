'use client';

import { useMemo } from 'react';
import { Button, DataTable, EmptyState } from '@innovo/ui';
import { leagueOf, pageOf, PAGE_SIZE_OPTIONS, type LeagueRow, type ListView } from '../lib/list-view';
import { subcontractorsMessages } from '../messages';
import { leagueColumns } from './league-columns';

const text = subcontractorsMessages.table;

interface SubcontractorsTableProps {
  rows: readonly LeagueRow[];
  view: ListView;
  onViewChange: (patch: Partial<ListView>) => void;
  /** Rows of every project (the directory): adds the Projects column. */
  acrossProjects: boolean;
  /** True when the page filters or the search narrow the rows (an empty table then offers to clear them). */
  filtered: boolean;
  /** Clears the search and the page filters. */
  onClear: () => void;
  /** Opens a subcontractor's page (row click, Enter or Space). */
  onOpen: (row: LeagueRow) => void;
}

function Empty({ filtered, onClear }: Pick<SubcontractorsTableProps, 'filtered' | 'onClear'>) {
  if (!filtered) return <EmptyState graphic={false} title={text.emptyTitle} description={text.emptyDescription} />;
  return (
    <EmptyState
      graphic={false}
      title={text.filteredEmptyTitle}
      description={text.filteredEmptyDescription}
      action={
        <Button variant="secondary" icon="x" onClick={onClear}>
          {text.clear}
        </Button>
      }
    />
  );
}

/**
 * The league table (docs/design/v2-direction.md 14.3): search, sort and paging only reorder the list the API returned
 * (no new figures). Changing the order or the filters moves rows to their new places (re-rank FLIP, 12 ms per row of
 * distance) and the sorted column carries a brief tint.
 */
export function SubcontractorsTable(props: SubcontractorsTableProps) {
  const { rows, view, onViewChange, acrossProjects, filtered, onClear, onOpen } = props;
  const league = useMemo(() => leagueOf(rows, view), [rows, view]);
  const columns = useMemo(() => leagueColumns(acrossProjects), [acrossProjects]);
  const page = Math.min(view.page, Math.max(1, Math.ceil(league.length / view.pageSize)));
  return (
    <DataTable
      caption={text.caption}
      columns={columns}
      rows={pageOf(league, page, view.pageSize)}
      getRowId={(r) => r.row.key}
      onRowClick={(r) => onOpen(r.row)}
      sort={view.sort}
      onSortChange={(sort) => onViewChange({ sort, page: 1 })}
      reRank
      layout="fixed"
      minTableWidth={acrossProjects ? '60rem' : '56rem'}
      density="compact"
      stacked
      scroll="page"
      empty={<Empty filtered={filtered} onClear={onClear} />}
      pagination={{
        page,
        pageSize: view.pageSize,
        total: league.length,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onPageChange: (next) => onViewChange({ page: next }),
        onPageSizeChange: (pageSize) => onViewChange({ pageSize, page: 1 }),
      }}
    />
  );
}
