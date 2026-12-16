'use client';

import { useCallback, useState } from 'react';
import type { Idea } from '@innovo/contracts';
import { Button, EmptyState, Pagination, Reveal, Skeleton } from '@innovo/ui';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { useCan } from '@/shared/session';
import { DeleteIdea } from './components/delete-idea';
import { IdeaForm, type FormTarget } from './components/idea-form';
import { IdeaList } from './components/idea-list';
import { IdeasToolbar } from './components/ideas-toolbar';
import { PAGE_SIZES, hasFilters, useIdeaSearch } from './hooks/use-idea-search';
import { ideasMessages as m } from './messages';

/** The list's own shape: a vote box and three lines per row. */
function ListSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[3.5rem_1fr] gap-x-4">
          <Skeleton className="h-14 w-14" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface BodyProps {
  search: ReturnType<typeof useIdeaSearch>;
  openId: string | null;
  onToggle: (idea: Idea) => void;
  onCollapse: () => void;
  canWrite: boolean;
  canReview: boolean;
  onEdit: (idea: Idea) => void;
  onDelete: (idea: Idea) => void;
}

/** The loaded list with paging, or the empty state (which says whether a filter hides everything). */
function IdeasBody({ search, ...list }: BodyProps) {
  const { ideas, filters, paging } = search;
  const items = ideas.data?.items ?? [];
  const total = ideas.data?.total ?? 0;
  if (total === 0) {
    const filtered = hasFilters(filters);
    return (
      <EmptyState
        title={filtered ? m.empty.filteredTitle : m.empty.title}
        description={filtered ? m.empty.filteredDescription : m.empty.description}
        graphic={false}
      />
    );
  }
  return (
    <Reveal className="space-y-4">
      <IdeaList ideas={items} {...list} />
      {total > Math.min(...PAGE_SIZES) && (
        <Pagination
          page={ideas.data?.page ?? 1}
          pageSize={paging.pageSize}
          total={total}
          pageSizeOptions={PAGE_SIZES}
          onPageChange={search.setPage}
          onPageSizeChange={search.setPageSize}
          className="border-fg/6!"
        />
      )}
    </Reveal>
  );
}

/** Title row; everyone except viewers posts ideas. */
function Header({ canWrite, onNew }: { canWrite: boolean; onNew: () => void }) {
  return (
    <ScreenHeader
      title={m.title}
      projectName={m.subtitle}
      aside={
        canWrite && (
          <Button icon="plus" onClick={onNew}>
            {m.newIdea}
          </Button>
        )
      }
    />
  );
}

/**
 * The Ideas board `/ideas` (ADR-0021): company-wide, most votes first, read in place. Everyone except viewers posts,
 * comments and votes; admins set the status. What a user may do with one idea comes from the API (`canEdit`, `canDelete`).
 */
export function IdeasPage() {
  const canWrite = useCan('ideas:write');
  const canReview = useCan('ideas:review');
  const search = useIdeaSearch();
  const [openId, setOpenId] = useState<string | null>(null);
  const [target, setTarget] = useState<FormTarget | null>(null);
  const [removing, setRemoving] = useState<Idea | null>(null);
  const collapse = useCallback(() => setOpenId(null), []);
  const { ideas } = search;
  return (
    <div className="space-y-5">
      <Header canWrite={canWrite} onNew={() => setTarget({ kind: 'create' })} />
      <IdeasToolbar {...search} />
      <div className="max-w-[45rem]">
        <ReportBoundary isLoading={ideas.isPending} error={ideas.error} onRetry={() => void ideas.refetch()} skeleton={<ListSkeleton />}>
          <IdeasBody
            {...{ search, openId, canWrite, canReview }}
            onToggle={(idea) => setOpenId((id) => (id === idea.id ? null : idea.id))}
            onCollapse={collapse}
            onEdit={(idea) => setTarget({ kind: 'edit', idea })}
            onDelete={setRemoving}
          />
        </ReportBoundary>
      </div>
      <IdeaForm target={target} onClose={() => setTarget(null)} />
      <DeleteIdea
        idea={removing}
        onClose={() => setRemoving(null)}
        onDeleted={(ideaId) => {
          setRemoving(null);
          search.afterDelete(ideaId);
          collapse();
        }}
      />
    </div>
  );
}
