import type { Project, Submittal, SubmittalPage } from '@innovo/contracts';
import { Button, DataTable, EmptyState, ErrorState, type PaginationState, type SortState, cx, linkClass } from '@innovo/ui';
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { useStableHandler } from '@/shared/react';
import { useExpanded } from '../hooks/use-expanded';
import { useRegisterRows } from '../hooks/use-submittals';
import type { RegisterScope } from '../hooks/use-register-scope';
import type { RegisterState } from '../hooks/use-register-state';
import { useWide } from '../hooks/use-wide';
import { hasActiveFilters, NO_FILTERS } from '../lib/url-state';
import { registerMessages } from '../messages';
import { registerColumns } from './register-columns';
import { RegisterTotal } from './register-header-tools';
import { RowRevisions } from './revision-history';
import { useTableKeys } from './table-keys';
import { busyMessageOf } from '@/shared/api';

const text = registerMessages.table;

interface RegisterTableProps {
  scope: RegisterScope;
  /** The projects of the rows, as they load: an open revision ribbon needs its project's settings. */
  projects: ReadonlyMap<string, Project>;
  state: RegisterState;
  toolbar: ReactNode;
  /** Opens a row in the drawer (with the row → drawer transition); a revision from a row's ribbon names its project. */
  onOpenRow: (id: string, projectId?: string) => void;
}

/** Beside the toolbar of a table: no rings (they are for a first-run empty page). */
function EmptyRegister({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  if (filtered) {
    return (
      <EmptyState
        graphic={false}
        title={text.filteredEmptyTitle}
        description={text.filteredEmptyDescription}
        action={
          <Button variant="secondary" onClick={onClear}>
            {text.clearFilters}
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      graphic={false}
      title={text.emptyTitle}
      description={text.emptyDescription}
      action={
        <Link href="/import" className={linkClass}>
          {text.importLink}
        </Link>
      }
    />
  );
}

function paginationOf(data: SubmittalPage | undefined, state: RegisterState): PaginationState {
  return {
    page: data?.page ?? state.query.page ?? 1,
    pageSize: data?.pageSize ?? state.query.pageSize ?? 50,
    total: data?.total ?? 0,
    onPageChange: state.setPage,
    onPageSizeChange: state.setPageSize,
  };
}

/** Stable (module level): the table's rows are memoised, so they only re-render when their own props change. */
const rowIdOf = (row: Submittal): string => row.id;

/** Columns that fit the table's width, the open revision ribbons, and the row keys (all on the wrapper element). */
function useRegisterColumns({ scope, projects, onOpenRow }: Pick<RegisterTableProps, 'scope' | 'projects' | 'onOpenRow'>) {
  const { ref, wide } = useWide<HTMLDivElement>();
  const revisions = useExpanded();
  const { names } = scope;
  const allProjects = scope.projectId === null;
  const columns = useMemo(
    () => registerColumns(names, { allProjects, wide, expanded: revisions.expanded, onToggleRevisions: revisions.toggle }),
    [names, allProjects, wide, revisions.expanded, revisions.toggle],
  );
  useTableKeys(ref);
  const openRow = useStableHandler(onOpenRow);
  const expansion = useMemo(
    () => ({
      renderExpansion: (row: Submittal) => {
        const project = projects.get(row.projectId);
        if (!project) return null;
        return <RowRevisions project={project} submittalId={row.id} submittalRef={row.submittalRef} onSelect={(id) => openRow(id, row.projectId)} />;
      },
      expandedRowIds: [...revisions.expanded],
      onExpandedChange: revisions.set,
    }),
    [projects, openRow, revisions.expanded, revisions.set],
  );
  return { ref, columns, expansion };
}

/** Rows kept from another project while this project's rows load cannot be opened. */
const fromOtherProject = (items: readonly Submittal[] | undefined, projectId: string | null): boolean =>
  projectId !== null && (items ?? []).some((r) => r.projectId !== projectId);

const sortStateOf = ({ sort }: RegisterTableProps['state']['query']): SortState | null =>
  sort ? { columnId: sort.field, direction: sort.direction } : null;

/** D55: the rows on screen stay while the next page, filter or project loads, dimmed and busy (no skeleton). */
const DIM = 'transition-opacity duration-(--motion-base)';

/** Fits the width it has (no sideways scroll at 1440), one card per row on a phone, the page scrolls. */
const TABLE_LAYOUT = { layout: 'fixed', minTableWidth: '52rem', density: 'compact', scroll: 'page', stacked: true, showSummary: false } as const;

/**
 * The register table: server-side sort, filter and pagination; loading, empty and error states. Its columns fit the
 * width it has (no sideways scroll at 1440); `j` / `k` move between rows, Enter opens one, `→` opens its revisions.
 */
export function RegisterTable({ scope, projects, state, toolbar, onOpenRow }: RegisterTableProps) {
  const { query, openId } = state;
  const { data, isPending, isPlaceholderData, isError, error, refetch } = useRegisterRows(scope.projectId, query);
  const items = data?.items;
  const { ref, columns, expansion } = useRegisterColumns({ scope, projects, onOpenRow });
  const onRowClick = useStableHandler((row: Submittal) =>
    isPlaceholderData && fromOtherProject(items, scope.projectId) ? undefined : onOpenRow(row.id),
  );
  return (
    <div className="flex flex-col gap-3">
      {toolbar}
      <div ref={ref} aria-busy={isPlaceholderData || undefined} className={cx('min-w-0', DIM, isPlaceholderData && 'opacity-60')}>
        {isError ? (
          <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error) ?? text.loadFailedMessage} onRetry={() => void refetch()} />
        ) : (
          <DataTable
            caption={text.caption}
            columns={columns}
            {...TABLE_LAYOUT}
            {...expansion}
            rows={items ?? []}
            getRowId={rowIdOf}
            loading={isPending}
            empty={<EmptyRegister filtered={hasActiveFilters(query)} onClear={() => state.setFilters(NO_FILTERS)} />}
            sort={sortStateOf(query)}
            onSortChange={state.setSort}
            onRowClick={onRowClick}
            selectedRowId={openId}
            pagination={paginationOf(data, state)}
          />
        )}
      </div>
      <RegisterTotal projectId={scope.projectId} query={query} />
    </div>
  );
}
