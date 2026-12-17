'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { UpdateGroupIdSchema, type PortfolioUpdates, type UpdateGroupId } from '@innovo/contracts';
import { DataTable, EmptyState, Figure, Input, inlineLinkClass, type Column, type SortState } from '@innovo/ui';
import { PROJECT_PARAM, logTypeLabel } from '@/shared/filters';
import { useFirstRows } from '@/shared/lists';
import { matchesText } from '@/shared/search';
import { PERIOD_PARAM } from '../hooks/use-period';
import { updatesMessages } from '../messages';

const text = updatesMessages.all;
type ProjectLine = PortfolioUpdates['projects'][number];

/** Rows before "Show all", and the number of projects from which the list can be searched. */
const FIRST_ROWS = 20;
const SEARCH_ABOVE = 10;
/** The busiest projects lead. */
const MOST_CHANGES: SortState = { columnId: 'listed', direction: 'desc' };

const WIDTH: Record<UpdateGroupId, string> = {
  APPROVED: '7.25rem',
  REJECTED: '6.5rem',
  SUBMITTED: '5.25rem',
  NEWLY_OVERDUE: '6.5rem',
  NEW: '5rem',
  PLAN_MOVED: '6.25rem',
  OTHER: '5.5rem',
  REMOVED: '7rem',
};

const countColumn = (id: string, header: string, width: string, of: (line: ProjectLine) => number): Column<ProjectLine> => ({
  id,
  header,
  width,
  align: 'end',
  wrapHeader: true,
  sortable: true,
  cell: (line) => <Figure value={of(line)} format="count" mutedZero />,
});

function columnsOf(hrefOf: (line: ProjectLine) => string): Column<ProjectLine>[] {
  return [
    {
      id: 'project',
      header: text.project,
      sortable: true,
      wrap: true,
      cell: (line) => (
        <>
          <Link href={hrefOf(line)} className={inlineLinkClass}>
            {line.name}
          </Link>
          <span className="block text-caption text-fg-muted">{line.code}</span>
        </>
      ),
    },
    countColumn('listed', text.listed, '6.25rem', (line) => line.listed),
    ...UpdateGroupIdSchema.options.map((id) => countColumn(id, text.columns[id], WIDTH[id], (line) => line.groups[id])),
  ];
}

/** Only reorders the lines of the API; ties keep the order of the project codes. */
function sorted(lines: readonly ProjectLine[], { columnId, direction }: SortState): ProjectLine[] {
  const factor = direction === 'asc' ? 1 : -1;
  if (columnId === 'project') return [...lines].sort((a, b) => a.name.localeCompare(b.name) * factor);
  const group = UpdateGroupIdSchema.options.find((id) => id === columnId);
  const of = (line: ProjectLine) => (group === undefined ? line.listed : line.groups[group]);
  return [...lines].sort((a, b) => (of(a) - of(b)) * factor);
}

const hrefIn = (data: PortfolioUpdates) => (line: ProjectLine) =>
  `/updates?${new URLSearchParams({ [PROJECT_PARAM]: line.projectId, logType: data.logType, [PERIOD_PARAM]: data.period }).toString()}`;

function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Input
      type="search"
      icon="search"
      label={text.search}
      hideLabel
      placeholder={text.searchPlaceholder}
      wrapperClassName="w-72 max-w-full"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** One line per project with how much changed, the busiest first; a line opens the project on the same log and period. */
export function ProjectsOverview({ data }: { data: PortfolioUpdates }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(MOST_CHANGES);
  const changed = data.projects.filter((line) => line.listed > 0);
  const quiet = data.projects.filter((line) => line.listed === 0);
  const searchable = changed.length > SEARCH_ABOVE;
  const found = changed.filter((line) => !searchable || matchesText(search, line.code, line.name));
  const { shown, toggle } = useFirstRows(sorted(found, sort), FIRST_ROWS);
  const hrefOf = hrefIn(data);
  if (changed.length === 0) return <EmptyState title={text.empty} description={updatesMessages.changed.emptyHint} graphic={false} />;
  return (
    <div className="space-y-4">
      {searchable && <Search value={search} onChange={setSearch} />}
      <p role="status" className="sr-only">{search.trim() !== '' && text.found(found.length)}</p>
      {found.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.noMatch}</p>
      ) : (
        <DataTable
          caption={`${text.caption}, ${logTypeLabel(data.logType)}`}
          columns={columnsOf(hrefOf)}
          rows={shown}
          getRowId={(line) => line.projectId}
          onRowClick={(line) => router.push(hrefOf(line))}
          sort={sort}
          onSortChange={(next) => setSort(next ?? MOST_CHANGES)}
          layout="fixed"
          minTableWidth="65rem"
          density="compact"
          scroll="page"
          stacked
          showSummary={false}
        />
      )}
      {toggle}
      {quiet.length > 0 && <p className="text-sm text-fg-muted text-pretty">{text.quiet(quiet.map((line) => line.code))}</p>}
    </div>
  );
}
