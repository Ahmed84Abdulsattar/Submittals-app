import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { LogType } from '@innovo/contracts';
import { UPDATE_PAGE_SIZE } from '@innovo/domain';
import { DataTable, EmptyState, type Column } from '@innovo/ui';
import { SearchField } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { SubmittalRef } from '@/shared/project';
import { updatesMessages as text } from '../messages';

interface GroupRow {
  readonly id: string;
  readonly submittalRef: string;
  readonly rev: number;
  readonly title: string | null;
  readonly subcontractor: string | null;
}

/** The three columns every list of this page has. */
export const rowColumns = <Row extends GroupRow>(): Column<Row>[] => [
  { id: 'submittalRef', header: text.columns.reference, width: '16rem', wrap: true, stack: 'title', cell: (r) => <SubmittalRef submittalRef={r.submittalRef} rev={r.rev} /> },
  { id: 'title', header: text.columns.title, wrap: true, clamp: 2, cellTitle: (r) => r.title ?? undefined, cell: (r) => r.title ?? '–' },
  { id: 'subcontractor', header: text.columns.subcontractor, width: '12rem', truncate: true, cellTitle: (r) => r.subcontractor ?? undefined, cell: (r) => r.subcontractor ?? '–' },
];

/** Where one list stands: the rows of the page shown, and what is searched for. */
interface ListPlace<Row> {
  group: { readonly count: number; readonly found: number; readonly items: readonly Row[] };
  q: string;
  page: number;
  onSearch: (q: string) => void;
  onPage: (page: number) => void;
}

interface GroupListProps<Row extends GroupRow> extends ListPlace<Row> {
  title: string;
  hint?: string;
  columns: readonly Column<Row>[];
  /** The next page or search is on its way. */
  busy: boolean;
  projectId: string;
  logType: LogType;
}

type HeadProps = Pick<GroupListProps<GroupRow>, 'title' | 'hint' | 'group' | 'q' | 'onSearch'>;

/** What the list is, what to do about it, and a search once it is longer than a page. */
function ListHead({ title, hint, group, q, onSearch }: HeadProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 className="m-0 text-title font-semibold">{title}</h2>
        {hint !== undefined && <p className="m-0 max-w-prose text-pretty text-sm text-fg-muted">{hint}</p>}
        <p role="status" className="m-0 text-sm text-fg-muted empty:hidden">
          {q !== '' && text.search.found(group.found, group.count)}
        </p>
      </div>
      {group.count > UPDATE_PAGE_SIZE && (
        <div className="flex w-full sm:w-80">
          <SearchField label={text.search.label} placeholder={text.search.placeholder} value={q} onSearch={(next) => onSearch(next ?? '')} />
        </div>
      )}
    </div>
  );
}

/** The list got shorter (a new file was read) and this page is gone: the last one there is. */
function useLastPage({ group, page, onPage }: Pick<ListPlace<unknown>, 'group' | 'page' | 'onPage'>, busy: boolean) {
  const last = Math.ceil(group.found / UPDATE_PAGE_SIZE);
  const gone = !busy && last > 0 && page > last;
  useEffect(() => {
    if (gone) onPage(last);
  }, [gone, last, onPage]);
}

/** The chosen list, one page at a time; a row opens the submittal in the register. */
export function GroupList<Row extends GroupRow>({ title, hint, columns, busy, projectId, logType, ...place }: GroupListProps<Row>) {
  const router = useRouter();
  const { group, page, onPage } = place;
  useLastPage(place, busy);
  const open = (id: string) => router.push(`/submittals?${new URLSearchParams({ project: projectId, logType, open: id }).toString()}`);
  return (
    <section aria-label={title} className="space-y-3">
      <ListHead {...{ title, hint, group }} q={place.q} onSearch={place.onSearch} />
      <Refreshing busy={busy}>
        <DataTable
          caption={title}
          columns={columns}
          rows={group.items}
          getRowId={(r) => r.id}
          onRowClick={(r) => open(r.id)}
          layout="fixed"
          minTableWidth="54rem"
          scroll="page"
          stacked
          empty={<EmptyState title={text.search.none} description={text.search.noneHint} graphic={false} />}
          pagination={{ page, pageSize: UPDATE_PAGE_SIZE, total: group.found, onPageChange: onPage }}
        />
      </Refreshing>
    </section>
  );
}
