'use client';

import { useState } from 'react';
import { Card, DataTable, Input, ShowAll, type SortState } from '@innovo/ui';
import type { KpiSummary, LogType, ProjectSummary } from '@innovo/contracts';
import { matchesText } from '@/shared/search';
import { projectHref } from '@/shared/navigation';
import { DEFAULT_SORT, nextSort, sortProjects, type ProjectRow } from '../lib/project-order';
import { dashboardMessages } from '../messages';
import { NoRowsLine } from './no-rows-line';
import { projectColumns, type RowLinks } from './project-row-cells';
import { StackedRows } from './project-rows-stacked';
import { useNavigate } from '@/shared/layout';

const text = dashboardMessages.projects;

/** Rows before "Show all": ten in the table, five cards on a phone (a card is as tall as four rows). */
const FIRST_ROWS = 10;
const FIRST_CARDS = 5;
/** With more projects than this, the card can be searched. */
const SEARCH_ABOVE = 10;

interface ProjectRowsProps {
  rows: KpiSummary['byProject'];
  projects: readonly ProjectSummary[];
  /** The log in view: a project opens on the same log (D40). */
  logType: LogType;
}

function SearchProjects({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Input
      type="search"
      icon="search"
      label={text.search}
      hideLabel
      placeholder={text.searchPlaceholder}
      wrapperClassName="w-64 max-w-full"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

interface ListProps {
  rows: readonly ProjectRow[];
  links: RowLinks;
  open: boolean;
  onToggle: () => void;
}

/** "Show all 100 projects" under a shortened list; nothing when every row is already there. */
function More({ rows, first, open, onToggle }: Pick<ListProps, 'rows' | 'open' | 'onToggle'> & { first: number }) {
  if (rows.length <= first) return null;
  return <ShowAll open={open} count={rows.length} noun={text.noun} onToggle={onToggle} />;
}

function Rows({ rows, links, open, onToggle, sort, onSort }: ListProps & { sort: SortState; onSort: (sort: SortState) => void }) {
  const navigate = useNavigate();
  const first = (n: number) => (open ? rows : rows.slice(0, n));
  return (
    <>
      <div className="p-4 md:hidden">
        <StackedRows rows={first(FIRST_CARDS)} links={links} />
        <More {...{ rows, open, onToggle }} first={FIRST_CARDS} />
      </div>
      <div className="hidden md:block">
        <DataTable
          caption={text.caption}
          columns={projectColumns(links)}
          rows={first(FIRST_ROWS)}
          getRowId={(r) => r.projectId}
          onRowClick={(r) => void navigate(links.hrefOf(r))}
          sort={sort}
          onSortChange={(asked) => onSort(nextSort(sort, asked))}
          scroll="page"
        />
        <div className="px-4 pb-4 empty:hidden sm:px-6">
          <More {...{ rows, open, onToggle }} first={FIRST_ROWS} />
        </div>
      </div>
    </>
  );
}

/**
 * The portfolio table: one row per project with its summary figures (cards on phones), the most overdue first. It stays
 * short with 100 projects: the first ones, then "Show all", a search, and one line for those without rows in this log.
 */
export function ProjectRows({ rows, projects, logType }: ProjectRowsProps) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [open, setOpen] = useState(false);
  const links: RowLinks = {
    syncOf: (projectId) => projects.find((p) => p.id === projectId)?.lastSyncedAt ?? null,
    hrefOf: (row) => projectHref(row.code, logType),
  };
  const searchable = rows.length > SEARCH_ABOVE;
  const query = searchable ? search.trim() : '';
  const found = rows.filter((r) => matchesText(query, r.code, r.name));
  const withRows = sortProjects(found.filter((r) => r.tiles.total > 0), sort);
  const empty = found.filter((r) => r.tiles.total === 0);
  return (
    <Card title={text.heading} headingLevel={3} flush actions={searchable && <SearchProjects value={search} onChange={setSearch} />}>
      <p role="status" className="sr-only">{query !== '' && text.found(found.length)}</p>
      {query !== '' && withRows.length === 0 ? (
        <p className="m-0 px-4 py-6 text-sm text-fg-muted sm:px-6">{empty.length === 0 ? text.noMatch : text.noMatchWithRows}</p>
      ) : (
        <Rows rows={withRows} links={links} open={open} onToggle={() => setOpen((v) => !v)} sort={sort} onSort={setSort} />
      )}
      <NoRowsLine rows={empty} hrefOf={links.hrefOf} searching={query !== ''} />
    </Card>
  );
}
