'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { PackageBreakdown, PackageCounts } from '@innovo/contracts';
import { DataTable, Figure, type Column, type SortState } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { NOT_SET_KEY, canOpenInRegister, packageRows, registerHref, rowIdOf, type PackageRow } from '../lib/package-rows';
import { packagesMessages } from '../messages';

const text = packagesMessages.table;
const c = text.columns;

type CountKey = Exclude<keyof PackageCounts, 'approvalRate'>;

/** A count as in Excel (detailed tab rule); the approval rate is the only percentage here. */
const countColumn = (id: CountKey, width: string): Column<PackageRow> => ({
  id,
  header: c[id],
  sortable: true,
  align: 'end',
  width,
  cell: (r) => <Figure value={r.item[id]} format="count" animate="tween" mutedZero className={r.kind === 'all' ? 'font-semibold' : undefined} />,
});

const LINK = 'ui-focus rounded-sm font-semibold underline decoration-line underline-offset-4 hover:decoration-current';

function NameCell({ row, data }: { row: PackageRow; data: PackageBreakdown }) {
  if (row.kind === 'all') {
    return <Link href={registerHref(data.projectId, data.logType)} className={LINK}>{text.allPackages}</Link>;
  }
  const { item } = row;
  const name = item.key === NOT_SET_KEY ? packagesMessages.notSet : item.name;
  if (!canOpenInRegister(item)) return <span title={text.comma} className="font-semibold">{name}</span>;
  return (
    <Link href={registerHref(data.projectId, data.logType, item)} title={text.open(name)} className={LINK}>
      {name}
    </Link>
  );
}

function columnsOf(data: PackageBreakdown): readonly Column<PackageRow>[] {
  return [
    { id: 'name', header: c.name, sortable: true, wrap: true, cell: (r) => <NameCell row={r} data={data} /> },
    // Compact columns, each as wide as its header: all eight fit a 1366 px laptop, the approval rate included.
    countColumn('total', '4.75rem'),
    countColumn('approved', '6.5rem'),
    countColumn('underReview', '8.25rem'),
    countColumn('reviseOrRejected', '10.25rem'),
    countColumn('overdue', '6rem'),
    countColumn('lateVsPlan', '7.75rem'),
    {
      id: 'approvalRate',
      header: c.approvalRate,
      sortable: true,
      align: 'end',
      width: '8.75rem',
      cell: (r) => <Figure value={r.item.approvalRate} format="percent" animate="tween" className={r.kind === 'all' ? 'font-semibold' : undefined} />,
    },
  ];
}

/**
 * One row per package in the order of the project's Lists, the whole log last. A package's name opens the register on
 * its submittals. Sorting only reorders what the API returned; the last row stays last.
 */
export function PackagesTable({ data }: { data: PackageBreakdown }) {
  const [sort, setSort] = useState<SortState | null>(null);
  const columns = useMemo(() => columnsOf(data), [data]);
  const rows = useMemo(() => packageRows(data, sort), [data, sort]);
  return (
    <DataTable
      caption={text.caption(logTypeLabel(data.logType))}
      columns={columns}
      rows={rows}
      getRowId={rowIdOf}
      sort={sort}
      onSortChange={setSort}
      layout="fixed"
      minTableWidth="59rem"
      density="compact"
      scroll="page"
      stacked
      showSummary={false}
    />
  );
}
